import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { createApp } from '../server.ts';
import type { MeshPayDatabase } from '../server/db.ts';

describe('MeshPay API End-to-End Integration', () => {
  let server: http.Server;
  let baseUrl: string;
  let db: MeshPayDatabase;

  beforeEach(async () => {
    const instance = createApp({ dbPath: ':memory:' });
    db = instance.db;
    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('executes full auth, RBAC, offline packet injection, gossip, bridge flush, and ledger verification', async () => {
    // 1. Bootstrap status & first-run Admin claim
    const statusRes = await fetch(`${baseUrl}/api/auth/bootstrap-status`).then((r) => r.json());
    expect(statusRes.needsAdminSetup).toBe(true);

    const adminRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'lead@meshpay.org',
        fullName: 'Lead Architect',
        password: 'StrongPassword123',
      }),
    });
    expect(adminRes.status).toBe(201);
    const adminBody = (await adminRes.json()) as { token: string; user: { role: string } };
    expect(adminBody.user.role).toBe('ADMIN');

    // Second bootstrap attempt is locked
    const lockRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'attacker@meshpay.org',
        fullName: 'Attacker',
        password: 'StrongPassword123',
      }),
    });
    expect(lockRes.status).toBe(409);

    // 2. Register Auditor and verify RBAC enforcement
    const auditorRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'auditor@meshpay.org',
        fullName: 'Compliance Auditor',
        password: 'AuditPassword123',
        role: 'AUDITOR',
      }),
    });
    expect(auditorRes.status).toBe(201);
    const auditorBody = (await auditorRes.json()) as { token: string };

    const forbiddenCreate = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auditorBody.token}`,
      },
      body: JSON.stringify({ vpa: 'new@demo', holderName: 'Blocked', initialBalance: 500 }),
    });
    expect(forbiddenCreate.status).toBe(403);

    // 3. Inject packet, run gossip, flush bridges
    const sendRes = await fetch(`${baseUrl}/api/demo/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        senderVpa: 'alice@demo',
        receiverVpa: 'bob@demo',
        amount: 250,
        pin: '1234',
        ttl: 5,
        startDevice: 'phone-alice',
      }),
    });
    expect(sendRes.status).toBe(200);

    const gossipRes = await fetch(`${baseUrl}/api/mesh/gossip`, { method: 'POST' }).then((r) => r.json());
    expect(gossipRes.transfers).toBeGreaterThan(0);

    const flushRes = await fetch(`${baseUrl}/api/mesh/flush`, { method: 'POST' }).then((r) => r.json());
    // 2 default bridge nodes both hold the packet -> 1 settled, 1 duplicate dropped
    expect(flushRes.uploadsAttempted).toBe(2);
    const settled = flushRes.results.filter((r: { outcome: string }) => r.outcome === 'SETTLED');
    const dupes = flushRes.results.filter((r: { outcome: string }) => r.outcome === 'DUPLICATE_DROPPED');
    expect(settled).toHaveLength(1);
    expect(dupes).toHaveLength(1);

    // 4. Verify balances and dashboard summary
    const accounts = (await fetch(`${baseUrl}/api/accounts`).then((r) => r.json())) as Array<{
      vpa: string;
      balance: number;
    }>;
    const alice = accounts.find((a) => a.vpa === 'alice@demo');
    const bob = accounts.find((a) => a.vpa === 'bob@demo');
    expect(alice?.balance).toBe(4750);
    expect(bob?.balance).toBe(1250);

    const summary = await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${adminBody.token}` },
    }).then((r) => r.json());
    expect(summary.settledTransactions).toBe(1);
    expect(summary.settledVolume).toBe(250);
  });
});
