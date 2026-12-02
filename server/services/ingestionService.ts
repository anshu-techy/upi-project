import type { HybridCryptoService } from '../crypto.ts';
import { MeshPayDatabase, rupeesToPaise } from '../db.ts';
import type { IngestResult, MeshPacket, PaymentInstruction } from '../types.ts';

export class BridgeIngestionService {
  private readonly db: MeshPayDatabase;
  private readonly crypto: HybridCryptoService;
  private readonly maxAgeSeconds: number;
  private readonly idempotencyTtlSeconds: number;

  constructor(
    db: MeshPayDatabase,
    crypto: HybridCryptoService,
    options?: { maxAgeSeconds?: number; idempotencyTtlSeconds?: number }
  ) {
    this.db = db;
    this.crypto = crypto;
    this.maxAgeSeconds =
      options?.maxAgeSeconds ?? Number(process.env.PACKET_MAX_AGE_SECONDS || 86400);
    this.idempotencyTtlSeconds =
      options?.idempotencyTtlSeconds ?? Number(process.env.IDEMPOTENCY_TTL_SECONDS || 86400);
  }

  ingest(
    packet: MeshPacket,
    bridgeNodeId: string,
    hopCount: number,
    attemptNumber = 1
  ): IngestResult {
    const startMs = Date.now();
    if (!packet || typeof packet.ciphertext !== 'string' || packet.ciphertext.trim().length === 0) {
      return this.recordInvalid('?', packet?.packetId ?? 'unknown', bridgeNodeId, hopCount, 'missing_ciphertext', attemptNumber, startMs);
    }

    const packetHash = this.crypto.hashCiphertext(packet.ciphertext);
    const now = Date.now();
    const expiresAt = now + this.idempotencyTtlSeconds * 1000;

    // 1. Atomic Idempotency Gate
    const claimed = this.db.runInTransaction(() => {
      this.db.db.prepare('DELETE FROM idempotency_keys WHERE expires_at <= ?').run(now);
      const existing = this.db.db
        .prepare('SELECT packet_hash FROM idempotency_keys WHERE packet_hash = ?')
        .get(packetHash) as { packet_hash: string } | undefined;
      if (existing) {
        return false;
      }
      this.db.db
        .prepare(
          'INSERT INTO idempotency_keys (packet_hash, outcome, transaction_id, claimed_at, expires_at) VALUES (?, ?, NULL, ?, ?)'
        )
        .run(packetHash, 'PROCESSING', now, expiresAt);
      return true;
    });

    if (!claimed) {
      this.db.db
        .prepare(
          `INSERT INTO bridge_uploads
           (bridge_node_id, packet_id, packet_hash, hop_count, outcome, reason, transaction_id, attempt_number, latency_ms, retryable, created_at)
           VALUES (?, ?, ?, ?, 'DUPLICATE_DROPPED', NULL, NULL, ?, ?, 0, ?)`
        )
        .run(
          bridgeNodeId,
          packet.packetId ?? 'unknown',
          packetHash,
          hopCount,
          attemptNumber,
          Date.now() - startMs,
          Date.now()
        );

      this.logSecurityEvent(
        'DUPLICATE_DROPPED',
        'LOW',
        bridgeNodeId,
        packetHash,
        `Bridge ${bridgeNodeId} submitted duplicate packet hash ${packetHash.slice(0, 12)}...; atomically dropped.`
      );

      return {
        outcome: 'DUPLICATE_DROPPED',
        packetHash,
        reason: null,
        transactionId: null,
      };
    }

    // 2. Hybrid Decryption & AEAD Tag Verification
    let instruction: PaymentInstruction;
    try {
      instruction = this.crypto.decrypt(packet.ciphertext);
    } catch {
      this.db.db
        .prepare('UPDATE idempotency_keys SET outcome = ? WHERE packet_hash = ?')
        .run('INVALID', packetHash);
      this.logSecurityEvent(
        'TAMPER_DETECTED',
        'HIGH',
        bridgeNodeId,
        packetHash,
        `RSA-OAEP / AES-256-GCM decryption failed on ${bridgeNodeId}. Ciphertext modified or malformed.`
      );
      return this.recordInvalid(
        packetHash,
        packet.packetId ?? 'unknown',
        bridgeNodeId,
        hopCount,
        'decryption_failed',
        attemptNumber,
        startMs
      );
    }

    // 3. Timestamp Freshness & Replay Window Check
    const ageSeconds = (now - instruction.signedAt) / 1000;
    if (ageSeconds > this.maxAgeSeconds) {
      this.db.db
        .prepare('UPDATE idempotency_keys SET outcome = ? WHERE packet_hash = ?')
        .run('INVALID', packetHash);
      this.logSecurityEvent(
        'REPLAY_REJECTED',
        'HIGH',
        bridgeNodeId,
        packetHash,
        `Stale packet rejected (${Math.round(ageSeconds)}s old, window ${this.maxAgeSeconds}s) from ${bridgeNodeId}.`
      );
      return this.recordInvalid(
        packetHash,
        packet.packetId ?? 'unknown',
        bridgeNodeId,
        hopCount,
        'stale_packet',
        attemptNumber,
        startMs
      );
    }
    if (ageSeconds < -300) {
      this.db.db
        .prepare('UPDATE idempotency_keys SET outcome = ? WHERE packet_hash = ?')
        .run('INVALID', packetHash);
      this.logSecurityEvent(
        'FUTURE_DATED',
        'MEDIUM',
        bridgeNodeId,
        packetHash,
        `Future-dated packet rejected (skew ${Math.round(-ageSeconds)}s) from ${bridgeNodeId}.`
      );
      return this.recordInvalid(
        packetHash,
        packet.packetId ?? 'unknown',
        bridgeNodeId,
        hopCount,
        'future_dated',
        attemptNumber,
        startMs
      );
    }

    // 4. Atomic Ledger Settlement
    try {
      const settled = this.db.runInTransaction(() => {
        if (!Number.isFinite(instruction.amount) || instruction.amount <= 0) {
          throw new Error('Amount must be positive');
        }
        if (instruction.senderVpa === instruction.receiverVpa) {
          throw new Error('Sender and receiver VPA must differ');
        }

        const amountPaise = rupeesToPaise(instruction.amount);
        if (amountPaise <= 0) {
          throw new Error('Amount must be at least 0.01');
        }

        const sender = this.db.db
          .prepare('SELECT vpa, balance_paise, version FROM accounts WHERE vpa = ?')
          .get(instruction.senderVpa) as { vpa: string; balance_paise: number; version: number } | undefined;
        if (!sender) {
          throw new Error(`Unknown sender VPA: ${instruction.senderVpa}`);
        }

        const receiver = this.db.db
          .prepare('SELECT vpa, balance_paise, version FROM accounts WHERE vpa = ?')
          .get(instruction.receiverVpa) as { vpa: string; balance_paise: number; version: number } | undefined;
        if (!receiver) {
          throw new Error(`Unknown receiver VPA: ${instruction.receiverVpa}`);
        }

        const settledAt = Date.now();
        if (sender.balance_paise < amountPaise) {
          const txInfo = this.db.db
            .prepare(
              `INSERT INTO transactions
               (packet_hash, packet_id, sender_vpa, receiver_vpa, amount_paise, reference, signed_at, settled_at, bridge_node_id, hop_count, status, failure_reason)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED', 'insufficient_balance')`
            )
            .run(
              packetHash,
              packet.packetId ?? null,
              sender.vpa,
              receiver.vpa,
              amountPaise,
              instruction.reference ?? null,
              instruction.signedAt,
              settledAt,
              bridgeNodeId,
              hopCount
            );
          const txId = Number(txInfo.lastInsertRowid);
          this.db.db
            .prepare('UPDATE idempotency_keys SET outcome = ?, transaction_id = ? WHERE packet_hash = ?')
            .run('SETTLED', txId, packetHash);
          this.db.db
            .prepare('UPDATE payment_packets SET status = ? WHERE packet_id = ?')
            .run('REJECTED', packet.packetId ?? '');
          return { txId, status: 'REJECTED' as const };
        }

        const debit = this.db.db
          .prepare('UPDATE accounts SET balance_paise = balance_paise - ?, version = version + 1 WHERE vpa = ? AND version = ?')
          .run(amountPaise, sender.vpa, sender.version);
        if (debit.changes === 0) {
          throw new Error('Optimistic lock conflict on sender account');
        }

        const credit = this.db.db
          .prepare('UPDATE accounts SET balance_paise = balance_paise + ?, version = version + 1 WHERE vpa = ? AND version = ?')
          .run(amountPaise, receiver.vpa, receiver.version);
        if (credit.changes === 0) {
          throw new Error('Optimistic lock conflict on receiver account');
        }

        const txInfo = this.db.db
          .prepare(
            `INSERT INTO transactions
             (packet_hash, packet_id, sender_vpa, receiver_vpa, amount_paise, reference, signed_at, settled_at, bridge_node_id, hop_count, status, failure_reason)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SETTLED', NULL)`
          )
          .run(
            packetHash,
            packet.packetId ?? null,
            sender.vpa,
            receiver.vpa,
            amountPaise,
            instruction.reference ?? null,
            instruction.signedAt,
            settledAt,
            bridgeNodeId,
            hopCount
          );

        const txId = Number(txInfo.lastInsertRowid);
        this.db.db
          .prepare('UPDATE idempotency_keys SET outcome = ?, transaction_id = ? WHERE packet_hash = ?')
          .run('SETTLED', txId, packetHash);
        this.db.db
          .prepare('UPDATE payment_packets SET status = ? WHERE packet_id = ?')
          .run('SETTLED', packet.packetId ?? '');

        return { txId, status: 'SETTLED' as const };
      });

      if (settled.status === 'REJECTED') {
        this.logSecurityEvent(
          'INSUFFICIENT_FUNDS',
          'MEDIUM',
          bridgeNodeId,
          packetHash,
          `Offline payment ${instruction.senderVpa} -> ${instruction.receiverVpa} (₹${instruction.amount.toFixed(2)}) rejected at settlement due to insufficient balance.`
        );
      }

      this.db.db
        .prepare(
          `INSERT INTO bridge_uploads
           (bridge_node_id, packet_id, packet_hash, hop_count, outcome, reason, transaction_id, attempt_number, latency_ms, retryable, created_at)
           VALUES (?, ?, ?, ?, 'SETTLED', ?, ?, ?, ?, 0, ?)`
        )
        .run(
          bridgeNodeId,
          packet.packetId ?? 'unknown',
          packetHash,
          hopCount,
          settled.status === 'REJECTED' ? 'insufficient_balance' : null,
          settled.txId,
          attemptNumber,
          Date.now() - startMs,
          Date.now()
        );

      return {
        outcome: 'SETTLED',
        packetHash,
        reason: null,
        transactionId: settled.txId,
        transactionStatus: settled.status,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'settlement_error';
      this.db.db
        .prepare('UPDATE idempotency_keys SET outcome = ? WHERE packet_hash = ?')
        .run('INVALID', packetHash);
      return this.recordInvalid(
        packetHash,
        packet.packetId ?? 'unknown',
        bridgeNodeId,
        hopCount,
        msg,
        attemptNumber,
        startMs
      );
    }
  }

  recordTransportFailure(
    packet: MeshPacket,
    bridgeNodeId: string,
    hopCount: number,
    reason: string,
    attemptNumber = 1
  ): IngestResult {
    const packetHash = this.crypto.hashCiphertext(packet.ciphertext);
    this.db.db
      .prepare(
        `INSERT INTO bridge_uploads
         (bridge_node_id, packet_id, packet_hash, hop_count, outcome, reason, transaction_id, attempt_number, latency_ms, retryable, ciphertext, created_at)
         VALUES (?, ?, ?, ?, 'UPLOAD_FAILED', ?, NULL, ?, 0, 1, ?, ?)`
      )
      .run(
        bridgeNodeId,
        packet.packetId,
        packetHash,
        hopCount,
        reason,
        attemptNumber,
        JSON.stringify(packet),
        Date.now()
      );

    return {
      outcome: 'INVALID',
      packetHash,
      reason,
      transactionId: null,
    };
  }

  private recordInvalid(
    packetHash: string,
    packetId: string,
    bridgeNodeId: string,
    hopCount: number,
    reason: string,
    attemptNumber: number,
    startMs: number
  ): IngestResult {
    this.db.db
      .prepare(
        `INSERT INTO bridge_uploads
         (bridge_node_id, packet_id, packet_hash, hop_count, outcome, reason, transaction_id, attempt_number, latency_ms, retryable, created_at)
         VALUES (?, ?, ?, ?, 'INVALID', ?, NULL, ?, ?, 0, ?)`
      )
      .run(
        bridgeNodeId,
        packetId,
        packetHash,
        hopCount,
        reason,
        attemptNumber,
        Date.now() - startMs,
        Date.now()
      );
    return {
      outcome: 'INVALID',
      packetHash,
      reason,
      transactionId: null,
    };
  }

  private logSecurityEvent(
    eventType: string,
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    bridgeNodeId: string,
    packetHash: string,
    detail: string
  ): void {
    this.db.db
      .prepare(
        'INSERT INTO security_events (event_type, severity, bridge_node_id, packet_hash, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(eventType, severity, bridgeNodeId, packetHash, detail, Date.now());
  }

  getIdempotencyCacheSize(): number {
    const now = Date.now();
    const row = this.db.db
      .prepare('SELECT COUNT(*) as c FROM idempotency_keys WHERE expires_at > ?')
      .get(now) as { c: number };
    return row.c;
  }

  clearIdempotency(): void {
    this.db.db.prepare('DELETE FROM idempotency_keys').run();
  }
}
