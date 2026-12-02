import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HybridCryptoService } from '../server/crypto.ts';
import { MeshPayDatabase } from '../server/db.ts';
import { BridgeIngestionService } from '../server/services/ingestionService.ts';
import { MeshSimulatorService } from '../server/services/meshService.ts';

describe('HybridCryptoService & BridgeIngestionService', () => {
  let db: MeshPayDatabase;
  let crypto: HybridCryptoService;
  let ingestion: BridgeIngestionService;
  let mesh: MeshSimulatorService;

  beforeEach(() => {
    db = new MeshPayDatabase(':memory:');
    crypto = new HybridCryptoService();
    ingestion = new BridgeIngestionService(db, crypto);
    mesh = new MeshSimulatorService(db, crypto, ingestion);
  });

  afterEach(() => {
    db.close();
  });

  it('encrypts and decrypts PaymentInstruction symmetrically', () => {
    const original = {
      senderVpa: 'alice@demo',
      receiverVpa: 'bob@demo',
      amount: 123.45,
      pinHash: crypto.sha256Hex('1234'),
      nonce: 'nonce-test-1',
      signedAt: Date.now(),
      reference: 'chai-stall',
    };

    const ciphertext = crypto.encrypt(original);
    const decrypted = crypto.decrypt(ciphertext);

    expect(decrypted.senderVpa).toBe(original.senderVpa);
    expect(decrypted.receiverVpa).toBe(original.receiverVpa);
    expect(decrypted.amount).toBe(123.45);
    expect(decrypted.nonce).toBe('nonce-test-1');
    expect(decrypted.reference).toBe('chai-stall');
  });

  it('rejects tampered ciphertext and logs TAMPER_DETECTED security event', () => {
    const packet = mesh.createEncryptedPacket({
      senderVpa: 'alice@demo',
      receiverVpa: 'bob@demo',
      amount: 50,
      pin: '1234',
      ttl: 5,
    });

    const mid = Math.floor(packet.ciphertext.length / 2);
    const replacement = packet.ciphertext[mid] === 'A' ? 'B' : 'A';
    packet.ciphertext =
      packet.ciphertext.slice(0, mid) + replacement + packet.ciphertext.slice(mid + 1);

    const res = ingestion.ingest(packet, 'bridge-x', 1);
    expect(res.outcome).toBe('INVALID');
    expect(res.reason).toBe('decryption_failed');

    const secEvt = db.db
      .prepare("SELECT event_type, severity FROM security_events WHERE event_type = 'TAMPER_DETECTED'")
      .get() as { event_type: string; severity: string } | undefined;
    expect(secEvt?.event_type).toBe('TAMPER_DETECTED');
    expect(secEvt?.severity).toBe('HIGH');
  });

  it('rejects stale packets outside replay freshness window', () => {
    const packet = mesh.createEncryptedPacket({
      senderVpa: 'alice@demo',
      receiverVpa: 'bob@demo',
      amount: 75,
      pin: '1234',
      ttl: 4,
      signedAtOverride: Date.now() - 1000 * 60 * 60 * 48,
    });

    const res = ingestion.ingest(packet, 'bridge-replay', 2);
    expect(res.outcome).toBe('INVALID');
    expect(res.reason).toBe('stale_packet');
  });

  it('settles a single packet delivered by 3 concurrent bridges exactly once', async () => {
    const aliceBefore = (
      db.db.prepare("SELECT balance_paise FROM accounts WHERE vpa = 'alice@demo'").get() as { balance_paise: number }
    ).balance_paise;
    const bobBefore = (
      db.db.prepare("SELECT balance_paise FROM accounts WHERE vpa = 'bob@demo'").get() as { balance_paise: number }
    ).balance_paise;

    const packet = mesh.createEncryptedPacket({
      senderVpa: 'alice@demo',
      receiverVpa: 'bob@demo',
      amount: 100,
      pin: '1234',
      ttl: 5,
    });

    const outcomes = await Promise.all([
      Promise.resolve().then(() => ingestion.ingest(packet, 'bridge-0', 3)),
      Promise.resolve().then(() => ingestion.ingest(packet, 'bridge-1', 3)),
      Promise.resolve().then(() => ingestion.ingest(packet, 'bridge-2', 3)),
    ]);

    const settledCount = outcomes.filter((o) => o.outcome === 'SETTLED').length;
    const dupCount = outcomes.filter((o) => o.outcome === 'DUPLICATE_DROPPED').length;
    expect(settledCount).toBe(1);
    expect(dupCount).toBe(2);

    const aliceAfter = (
      db.db.prepare("SELECT balance_paise FROM accounts WHERE vpa = 'alice@demo'").get() as { balance_paise: number }
    ).balance_paise;
    const bobAfter = (
      db.db.prepare("SELECT balance_paise FROM accounts WHERE vpa = 'bob@demo'").get() as { balance_paise: number }
    ).balance_paise;

    expect(aliceAfter).toBe(aliceBefore - 10000);
    expect(bobAfter).toBe(bobBefore + 10000);
  });

  it('records REJECTED transaction when sender lacks sufficient funds', () => {
    const packet = mesh.createEncryptedPacket({
      senderVpa: 'dave@demo', // starts with ₹500
      receiverVpa: 'alice@demo',
      amount: 9999,
      pin: '1234',
      ttl: 3,
    });

    const res = ingestion.ingest(packet, 'bridge-1', 1);
    expect(res.outcome).toBe('SETTLED');
    expect(res.transactionStatus).toBe('REJECTED');

    const daveAfter = (
      db.db.prepare("SELECT balance_paise FROM accounts WHERE vpa = 'dave@demo'").get() as { balance_paise: number }
    ).balance_paise;
    expect(daveAfter).toBe(50000);
  });
});
