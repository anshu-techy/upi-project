import crypto from 'node:crypto';
import type { HybridCryptoService } from '../crypto.ts';
import type { MeshPayDatabase } from '../db.ts';
import type { BridgeIngestionService } from './ingestionService.ts';
import type { MeshPacket, PaymentInstruction, VirtualDeviceDto } from '../types.ts';

export class MeshSimulatorService {
  private readonly db: MeshPayDatabase;
  private readonly crypto: HybridCryptoService;
  private readonly ingestion: BridgeIngestionService;

  constructor(
    db: MeshPayDatabase,
    crypto: HybridCryptoService,
    ingestion: BridgeIngestionService
  ) {
    this.db = db;
    this.crypto = crypto;
    this.ingestion = ingestion;
  }

  createEncryptedPacket(params: {
    senderVpa: string;
    receiverVpa: string;
    amount: number;
    pin: string;
    ttl?: number;
    reference?: string;
    signedAtOverride?: number;
  }): MeshPacket {
    const instruction: PaymentInstruction = {
      senderVpa: params.senderVpa,
      receiverVpa: params.receiverVpa,
      amount: params.amount,
      pinHash: this.crypto.sha256Hex(params.pin || '0000'),
      nonce: crypto.randomUUID(),
      signedAt: params.signedAtOverride ?? Date.now(),
      ...(params.reference ? { reference: params.reference.slice(0, 64) } : {}),
    };

    const ciphertext = this.crypto.encrypt(instruction);
    return {
      packetId: crypto.randomUUID(),
      ttl: params.ttl ?? 5,
      createdAt: Date.now(),
      ciphertext,
    };
  }

  injectPacket(startDeviceId: string, packet: MeshPacket): void {
    const device = this.db.db
      .prepare('SELECT device_id FROM devices WHERE device_id = ?')
      .get(startDeviceId) as { device_id: string } | undefined;
    if (!device) {
      throw new Error(`Unknown device: ${startDeviceId}`);
    }

    const packetHash = this.crypto.hashCiphertext(packet.ciphertext);
    const now = Date.now();
    this.db.runInTransaction(() => {
      this.db.db
        .prepare(
          'INSERT INTO payment_packets (packet_id, packet_hash, ciphertext, ttl, initial_ttl, origin_device_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          packet.packetId,
          packetHash,
          packet.ciphertext,
          packet.ttl,
          packet.ttl,
          startDeviceId,
          'IN_MESH',
          now
        );

      this.db.db
        .prepare(
          'INSERT OR IGNORE INTO device_packets (device_id, packet_id, ttl_remaining, hop_count, received_at) VALUES (?, ?, ?, 0, ?)'
        )
        .run(startDeviceId, packet.packetId, packet.ttl, now);

      this.db.db
        .prepare(
          'INSERT INTO network_events (event_type, source_device, target_device, packet_id, detail, created_at) VALUES (?, ?, NULL, ?, ?, ?)'
        )
        .run(
          'INJECT',
          startDeviceId,
          packet.packetId,
          `Packet ${packet.packetId.slice(0, 8)} injected at ${startDeviceId} (TTL ${packet.ttl})`,
          now
        );
    });
  }

  gossipOnce(): {
    transfers: number;
    deviceCounts: Record<string, number>;
    hops: Array<{ from: string; to: string; packetId: string; ttlRemaining: number }>;
  } {
    const devices = this.db.db
      .prepare('SELECT device_id, x, y FROM devices ORDER BY x ASC, y ASC')
      .all() as Array<{ device_id: string; x: number; y: number }>;

    const heldRows = this.db.db
      .prepare('SELECT device_id, packet_id, ttl_remaining, hop_count FROM device_packets')
      .all() as Array<{ device_id: string; packet_id: string; ttl_remaining: number; hop_count: number }>;

    const snapshot = new Map<string, Array<{ packet_id: string; ttl_remaining: number; hop_count: number }>>();
    const heldSet = new Map<string, Set<string>>();

    for (const d of devices) {
      snapshot.set(d.device_id, []);
      heldSet.set(d.device_id, new Set());
    }
    for (const row of heldRows) {
      snapshot.get(row.device_id)?.push(row);
      heldSet.get(row.device_id)?.add(row.packet_id);
    }

    let transfers = 0;
    const hops: Array<{ from: string; to: string; packetId: string; ttlRemaining: number }> = [];
    const now = Date.now();

    this.db.runInTransaction(() => {
      const insertDP = this.db.db.prepare(
        'INSERT OR IGNORE INTO device_packets (device_id, packet_id, ttl_remaining, hop_count, received_at) VALUES (?, ?, ?, ?, ?)'
      );
      const insertEvt = this.db.db.prepare(
        'INSERT INTO network_events (event_type, source_device, target_device, packet_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      );

      for (const src of devices) {
        const pkts = snapshot.get(src.device_id) ?? [];
        for (const pkt of pkts) {
          if (pkt.ttl_remaining <= 0) continue;
          for (const dst of devices) {
            if (dst.device_id === src.device_id) continue;
            const dstSet = heldSet.get(dst.device_id)!;
            if (dstSet.has(pkt.packet_id)) continue;

            const nextTtl = pkt.ttl_remaining - 1;
            const nextHop = pkt.hop_count + 1;
            insertDP.run(dst.device_id, pkt.packet_id, nextTtl, nextHop, now);
            dstSet.add(pkt.packet_id);
            transfers++;
            hops.push({
              from: src.device_id,
              to: dst.device_id,
              packetId: pkt.packet_id.slice(0, 8),
              ttlRemaining: nextTtl,
            });
            insertEvt.run(
              'GOSSIP_HOP',
              src.device_id,
              dst.device_id,
              pkt.packet_id,
              `${src.device_id} -> ${dst.device_id} forwarded ${pkt.packet_id.slice(0, 8)} (TTL ${nextTtl}, hop ${nextHop})`,
              now
            );
          }
        }
      }
    });

    const countRows = this.db.db
      .prepare(
        `SELECT d.device_id, COUNT(dp.packet_id) as cnt
         FROM devices d LEFT JOIN device_packets dp ON d.device_id = dp.device_id
         GROUP BY d.device_id`
      )
      .all() as Array<{ device_id: string; cnt: number }>;

    const deviceCounts: Record<string, number> = {};
    for (const r of countRows) {
      deviceCounts[r.device_id] = r.cnt;
    }

    return { transfers, deviceCounts, hops };
  }

  async flushBridges(): Promise<{
    uploadsAttempted: number;
    results: Array<{
      bridgeNode: string;
      packetId: string;
      outcome: string;
      reason: string;
      transactionId: number;
    }>;
  }> {
    const uploads = this.db.db
      .prepare(
        `SELECT d.device_id as bridge_node_id, d.simulated_offline, dp.hop_count, dp.ttl_remaining,
                pp.packet_id, pp.ciphertext, pp.created_at
         FROM devices d
         JOIN device_packets dp ON d.device_id = dp.device_id
         JOIN payment_packets pp ON dp.packet_id = pp.packet_id
         WHERE d.has_internet = 1`
      )
      .all() as Array<{
      bridge_node_id: string;
      simulated_offline: number;
      hop_count: number;
      ttl_remaining: number;
      packet_id: string;
      ciphertext: string;
      created_at: number;
    }>;

    const results = await Promise.all(
      uploads.map(async (up) => {
        const packet: MeshPacket = {
          packetId: up.packet_id,
          ttl: up.ttl_remaining,
          createdAt: up.created_at,
          ciphertext: up.ciphertext,
        };

        if (up.simulated_offline === 1) {
          const failRes = this.ingestion.recordTransportFailure(
            packet,
            up.bridge_node_id,
            up.hop_count,
            'bridge_uplink_offline'
          );
          return {
            bridgeNode: up.bridge_node_id,
            packetId: up.packet_id.slice(0, 8),
            outcome: 'UPLOAD_FAILED',
            reason: failRes.reason ?? 'bridge_uplink_offline',
            transactionId: -1,
          };
        }

        const r = this.ingestion.ingest(packet, up.bridge_node_id, up.hop_count);
        this.db.db
          .prepare(
            'INSERT INTO network_events (event_type, source_device, target_device, packet_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            'BRIDGE_UPLOAD',
            up.bridge_node_id,
            'settlement-core',
            up.packet_id,
            `Bridge ${up.bridge_node_id} uploaded ${up.packet_id.slice(0, 8)} -> ${r.outcome}`,
            Date.now()
          );

        return {
          bridgeNode: up.bridge_node_id,
          packetId: up.packet_id.slice(0, 8),
          outcome: r.outcome,
          reason: r.reason ?? '',
          transactionId: r.transactionId ?? -1,
        };
      })
    );

    return {
      uploadsAttempted: uploads.length,
      results,
    };
  }

  retryUpload(uploadId: number): {
    uploadId: number;
    outcome: string;
    reason: string | null;
    transactionId: number | null;
  } {
    const row = this.db.db
      .prepare('SELECT * FROM bridge_uploads WHERE id = ?')
      .get(uploadId) as
      | {
          id: number;
          bridge_node_id: string;
          packet_id: string;
          hop_count: number;
          attempt_number: number;
          retryable: number;
          ciphertext: string | null;
        }
      | undefined;

    if (!row) {
      throw new Error('Upload record not found');
    }
    if (!row.retryable || !row.ciphertext) {
      throw new Error('Upload is not retryable');
    }

    const packet = JSON.parse(row.ciphertext) as MeshPacket;
    const res = this.ingestion.ingest(packet, row.bridge_node_id, row.hop_count, row.attempt_number + 1);
    this.db.db
      .prepare('UPDATE bridge_uploads SET retryable = 0 WHERE id = ?')
      .run(uploadId);

    return {
      uploadId,
      outcome: res.outcome,
      reason: res.reason,
      transactionId: res.transactionId,
    };
  }

  toggleDeviceInternet(deviceId: string, mode?: 'bridge' | 'offline' | 'simulated_outage'): VirtualDeviceDto {
    const dev = this.db.db
      .prepare('SELECT * FROM devices WHERE device_id = ?')
      .get(deviceId) as
      | {
          device_id: string;
          has_internet: number;
          simulated_offline: number;
        }
      | undefined;

    if (!dev) {
      throw new Error(`Unknown device: ${deviceId}`);
    }

    let nextInternet = dev.has_internet;
    let nextSimOffline = dev.simulated_offline;

    if (mode === 'bridge') {
      nextInternet = 1;
      nextSimOffline = 0;
    } else if (mode === 'offline') {
      nextInternet = 0;
      nextSimOffline = 0;
    } else if (mode === 'simulated_outage') {
      nextInternet = 1;
      nextSimOffline = dev.simulated_offline ? 0 : 1;
    } else {
      nextInternet = dev.has_internet ? 0 : 1;
      nextSimOffline = 0;
    }

    this.db.db
      .prepare('UPDATE devices SET has_internet = ?, simulated_offline = ? WHERE device_id = ?')
      .run(nextInternet, nextSimOffline, deviceId);

    this.db.db
      .prepare(
        'INSERT INTO network_events (event_type, source_device, target_device, packet_id, detail, created_at) VALUES (?, ?, NULL, NULL, ?, ?)'
      )
      .run(
        'DEVICE_TOGGLE',
        deviceId,
        `${deviceId} switched to ${nextInternet ? (nextSimOffline ? 'Bridge (Uplink Outage)' : '4G Bridge') : 'Offline Mesh Node'}`,
        Date.now()
      );

    return this.getDevices().find((d) => d.deviceId === deviceId)!;
  }

  getDevices(): VirtualDeviceDto[] {
    const devs = this.db.db
      .prepare('SELECT * FROM devices ORDER BY x ASC, y ASC')
      .all() as Array<{
      device_id: string;
      label: string;
      has_internet: number;
      simulated_offline: number;
      zone: string;
      x: number;
      y: number;
      battery_pct: number;
    }>;

    const packets = this.db.db
      .prepare('SELECT device_id, packet_id, ttl_remaining, hop_count, received_at FROM device_packets ORDER BY received_at DESC')
      .all() as Array<{
      device_id: string;
      packet_id: string;
      ttl_remaining: number;
      hop_count: number;
      received_at: number;
    }>;

    const byDevice = new Map<string, typeof packets>();
    for (const p of packets) {
      const list = byDevice.get(p.device_id) ?? [];
      list.push(p);
      byDevice.set(p.device_id, list);
    }

    return devs.map((d) => {
      const held = byDevice.get(d.device_id) ?? [];
      return {
        deviceId: d.device_id,
        label: d.label,
        hasInternet: d.has_internet === 1,
        simulatedOffline: d.simulated_offline === 1,
        zone: d.zone,
        x: d.x,
        y: d.y,
        batteryPct: d.battery_pct,
        packetCount: held.length,
        packetIds: held.map((p) => p.packet_id.slice(0, 8)),
        packets: held.map((p) => ({
          packetId: p.packet_id,
          ttlRemaining: p.ttl_remaining,
          hopCount: p.hop_count,
          receivedAt: p.received_at,
        })),
      };
    });
  }

  resetMesh(): void {
    this.db.runInTransaction(() => {
      this.db.db.prepare('DELETE FROM device_packets').run();
      this.db.db.prepare('DELETE FROM payment_packets').run();
      this.ingestion.clearIdempotency();
      this.db.db
        .prepare(
          'INSERT INTO network_events (event_type, source_device, target_device, packet_id, detail, created_at) VALUES (?, NULL, NULL, NULL, ?, ?)'
        )
        .run('RESET', 'Mesh queues and idempotency cache cleared', Date.now());
    });
  }
}
