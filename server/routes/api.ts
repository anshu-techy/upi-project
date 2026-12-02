import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { EventEmitter } from 'node:events';
import type { HybridCryptoService } from '../crypto.ts';
import { MeshPayDatabase, paiseToRupees, rupeesToPaise } from '../db.ts';
import type { BridgeIngestionService } from '../services/ingestionService.ts';
import type { MeshSimulatorService } from '../services/meshService.ts';
import type { UserRecord, UserRole } from '../types.ts';

interface AuthenticatedRequest extends Request {
  user?: UserRecord;
  tokenHash?: string;
}

export function createApiRouter(deps: {
  db: MeshPayDatabase;
  crypto: HybridCryptoService;
  ingestion: BridgeIngestionService;
  mesh: MeshSimulatorService;
}) {
  const { db, crypto: cryptoSvc, ingestion, mesh } = deps;
  const router = express.Router();
  const liveEvents = new EventEmitter();
  liveEvents.setMaxListeners(100);

  const broadcastUpdate = (topic: string, payload?: unknown) => {
    liveEvents.emit('update', { topic, payload, at: Date.now() });
  };

  // --- Sliding-window in-memory rate limiter ---
  const rateBuckets = new Map<string, number[]>();
  const rateLimit = (maxRequests: number, windowMs: number, bucketName: string) => {
    return (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const key = `${bucketName}:${ip}`;
      const now = Date.now();
      const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
      if (timestamps.length >= maxRequests) {
        db.db
          .prepare(
            'INSERT INTO security_events (event_type, severity, bridge_node_id, packet_hash, detail, created_at) VALUES (?, ?, ?, NULL, ?, ?)'
          )
          .run('RATE_LIMIT', 'MEDIUM', ip, `Rate limit exceeded on ${bucketName} (${maxRequests}/${Math.round(windowMs / 1000)}s).`, now);
        res.status(429).json({ error: 'Too many requests. Please slow down.' });
        return;
      }
      timestamps.push(now);
      rateBuckets.set(key, timestamps);
      next();
    };
  };

  const logAudit = (actorEmail: string, actorRole: string, action: string, resource: string, detail: string) => {
    db.db
      .prepare('INSERT INTO audit_logs (actor_email, actor_role, action, resource, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(actorEmail, actorRole, action, resource, detail, Date.now());
  };

  const extractUser = (req: AuthenticatedRequest): UserRecord | null => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const verified = cryptoSvc.verifySessionSignature(token);
    if (!verified) return null;

    const sess = db.db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
      .get(verified.tokenHash) as { user_id: number; expires_at: number } | undefined;
    if (!sess || sess.expires_at < Date.now()) return null;

    const userRow = db.db
      .prepare('SELECT id, email, full_name, role, vpa, created_at FROM users WHERE id = ?')
      .get(sess.user_id) as
      | { id: number; email: string; full_name: string; role: UserRole; vpa: string | null; created_at: number }
      | undefined;
    if (!userRow) return null;

    req.tokenHash = verified.tokenHash;
    return {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      vpa: userRow.vpa,
      createdAt: userRow.created_at,
    };
  };

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = extractUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.user = user;
    next();
  };

  const requireRole = (...roles: UserRole[]) => {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      if (!roles.includes(req.user.role)) {
        res.status(403).json({ error: 'Insufficient permissions for this action' });
        return;
      }
      next();
    };
  };

  // ------------------------------------------------------------------ Health & Key
  router.get('/health', (_req, res) => {
    const accountsCount = (db.db.prepare('SELECT COUNT(*) as c FROM accounts').get() as { c: number }).c;
    res.json({
      status: 'UP',
      service: 'meshpay-core',
      database: 'SQLite-WAL',
      accountsCount,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/server-key', (_req, res) => {
    res.json({
      publicKey: cryptoSvc.getPublicKeyBase64(),
      algorithm: 'RSA-2048 / OAEP-SHA256',
      hybridScheme: 'RSA-OAEP encrypts an AES-256-GCM session key',
      keyFingerprint: cryptoSvc.getPublicKeyFingerprint(),
    });
  });

  // ------------------------------------------------------------------ Live SSE Updates
  router.get('/events/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const onUpdate = (evt: unknown) => {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };
    liveEvents.on('update', onUpdate);
    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      liveEvents.off('update', onUpdate);
    });
  });

  // ------------------------------------------------------------------ Auth
  router.get('/auth/bootstrap-status', (_req, res) => {
    const adminRow = db.db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMIN'")
      .get() as { c: number };
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    res.json({
      needsAdminSetup: adminRow.c === 0 && envPasscode.length === 0,
      envPasscodeConfigured: envPasscode.length > 0,
    });
  });

  router.post('/auth/bootstrap-admin', rateLimit(20, 60_000, 'auth-bootstrap'), (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    if (envPasscode.length > 0) {
      res.status(409).json({ error: 'Admin passcode is configured via environment secret.' });
      return;
    }

    const { email, fullName, password } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = cryptoSvc.hashPassword(password);
    const now = Date.now();

    const created = db.runInTransaction(() => {
      const existingAdmin = db.db
        .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMIN'")
        .get() as { c: number };
      if (existingAdmin.c > 0) {
        return null;
      }
      const info = db.db
        .prepare(
          'INSERT INTO users (email, full_name, password_hash, role, vpa, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(normalizedEmail, fullName.trim(), passwordHash, 'ADMIN', 'alice@demo', now);
      return Number(info.lastInsertRowid);
    });

    if (created === null) {
      res.status(409).json({ error: 'Admin workspace is already claimed. Please sign in.' });
      return;
    }

    const session = cryptoSvc.issueSessionToken(created);
    db.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(session.tokenHash, created, session.expiresAt, now);

    logAudit(normalizedEmail, 'ADMIN', 'BOOTSTRAP_ADMIN', 'users', 'Initial admin workspace claimed');
    res.status(201).json({
      token: session.token,
      user: {
        id: created,
        email: normalizedEmail,
        fullName: fullName.trim(),
        role: 'ADMIN' as UserRole,
        vpa: 'alice@demo',
        createdAt: now,
      },
    });
  });

  router.post('/auth/register', rateLimit(30, 60_000, 'auth-register'), (req, res) => {
    const { email, fullName, password, role } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    const assignedRole: UserRole = role === 'AUDITOR' ? 'AUDITOR' : 'OPERATOR';
    const normalizedEmail = email.trim().toLowerCase();

    const existing = db.db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = cryptoSvc.hashPassword(password);
    const now = Date.now();
    const info = db.db
      .prepare('INSERT INTO users (email, full_name, password_hash, role, vpa, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(normalizedEmail, fullName.trim(), passwordHash, assignedRole, null, now);
    const userId = Number(info.lastInsertRowid);

    const session = cryptoSvc.issueSessionToken(userId);
    db.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(session.tokenHash, userId, session.expiresAt, now);

    logAudit(normalizedEmail, assignedRole, 'REGISTER', 'users', `Registered new ${assignedRole} account`);
    res.status(201).json({
      token: session.token,
      user: {
        id: userId,
        email: normalizedEmail,
        fullName: fullName.trim(),
        role: assignedRole,
        vpa: null,
        createdAt: now,
      },
    });
  });

  router.post('/auth/login', rateLimit(30, 60_000, 'auth-login'), (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const now = Date.now();

    // Support environment-configured ADMIN_PASSCODE override for admin access
    if (envPasscode.length > 0 && normalizedEmail === 'admin@meshpay.local') {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        let adminUser = db.db
          .prepare('SELECT id, email, full_name, role, vpa, created_at FROM users WHERE email = ?')
          .get(normalizedEmail) as
          | { id: number; email: string; full_name: string; role: UserRole; vpa: string | null; created_at: number }
          | undefined;

        if (!adminUser) {
          const info = db.db
            .prepare('INSERT INTO users (email, full_name, password_hash, role, vpa, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(normalizedEmail, 'MeshPay Admin', cryptoSvc.hashPassword(envPasscode), 'ADMIN', 'alice@demo', now);
          adminUser = {
            id: Number(info.lastInsertRowid),
            email: normalizedEmail,
            full_name: 'MeshPay Admin',
            role: 'ADMIN',
            vpa: 'alice@demo',
            created_at: now,
          };
        }

        const session = cryptoSvc.issueSessionToken(adminUser.id);
        db.db
          .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
          .run(session.tokenHash, adminUser.id, session.expiresAt, now);

        logAudit(normalizedEmail, 'ADMIN', 'LOGIN', 'sessions', 'Admin signed in via configured passcode');
        res.json({
          token: session.token,
          user: {
            id: adminUser.id,
            email: adminUser.email,
            fullName: adminUser.full_name,
            role: adminUser.role,
            vpa: adminUser.vpa,
            createdAt: adminUser.created_at,
          },
        });
        return;
      }
    }

    const userRow = db.db
      .prepare('SELECT id, email, full_name, password_hash, role, vpa, created_at FROM users WHERE email = ?')
      .get(normalizedEmail) as
      | {
          id: number;
          email: string;
          full_name: string;
          password_hash: string;
          role: UserRole;
          vpa: string | null;
          created_at: number;
        }
      | undefined;

    if (!userRow || !cryptoSvc.verifyPassword(password, userRow.password_hash)) {
      db.db
        .prepare(
          'INSERT INTO security_events (event_type, severity, bridge_node_id, packet_hash, detail, created_at) VALUES (?, ?, ?, NULL, ?, ?)'
        )
        .run('AUTH_FAILURE', 'MEDIUM', req.ip || 'web', `Failed login attempt for ${normalizedEmail}`, now);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = cryptoSvc.issueSessionToken(userRow.id);
    db.db
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(session.tokenHash, userRow.id, session.expiresAt, now);

    logAudit(userRow.email, userRow.role, 'LOGIN', 'sessions', 'User authenticated');
    res.json({
      token: session.token,
      user: {
        id: userRow.id,
        email: userRow.email,
        fullName: userRow.full_name,
        role: userRow.role,
        vpa: userRow.vpa,
        createdAt: userRow.created_at,
      },
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.tokenHash) {
      db.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    }
    if (req.user) {
      logAudit(req.user.email, req.user.role, 'LOGOUT', 'sessions', 'Session revoked');
    }
    res.json({ status: 'logged_out' });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ------------------------------------------------------------------ Backward-Compatible Accounts & Transactions
  router.get('/accounts', (_req, res) => {
    const rows = db.db
      .prepare('SELECT vpa, holder_name, balance_paise, version, created_at FROM accounts ORDER BY vpa ASC')
      .all() as Array<{ vpa: string; holder_name: string; balance_paise: number; version: number; created_at: number }>;

    res.json(
      rows.map((r) => ({
        vpa: r.vpa,
        holderName: r.holder_name,
        balance: paiseToRupees(r.balance_paise),
        version: r.version,
        createdAt: r.created_at,
      }))
    );
  });

  router.post('/accounts', requireAuth, requireRole('ADMIN', 'OPERATOR'), (req: AuthenticatedRequest, res) => {
    const { vpa, holderName, initialBalance } = req.body ?? {};
    if (typeof vpa !== 'string' || !/^[a-z0-9._-]{2,32}@[a-z0-9.-]{2,24}$/i.test(vpa.trim())) {
      res.status(400).json({ error: 'VPA must follow format name@domain (e.g. priya@demo).' });
      return;
    }
    if (typeof holderName !== 'string' || holderName.trim().length < 2) {
      res.status(400).json({ error: 'Holder name must be at least 2 characters.' });
      return;
    }
    const bal = Number(initialBalance ?? 1000);
    if (!Number.isFinite(bal) || bal < 0 || bal > 1000000) {
      res.status(400).json({ error: 'Initial balance must be between 0 and 1,000,000.' });
      return;
    }

    const cleanVpa = vpa.trim().toLowerCase();
    const exists = db.db.prepare('SELECT vpa FROM accounts WHERE vpa = ?').get(cleanVpa);
    if (exists) {
      res.status(409).json({ error: 'VPA already exists.' });
      return;
    }

    const now = Date.now();
    db.db
      .prepare('INSERT INTO accounts (vpa, holder_name, balance_paise, version, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(cleanVpa, holderName.trim(), rupeesToPaise(bal), now);

    logAudit(req.user!.email, req.user!.role, 'CREATE_ACCOUNT', cleanVpa, `Created account with ₹${bal.toFixed(2)}`);
    broadcastUpdate('accounts');

    res.status(201).json({
      vpa: cleanVpa,
      holderName: holderName.trim(),
      balance: bal,
      version: 0,
      createdAt: now,
    });
  });

  router.get('/transactions', (_req, res) => {
    const rows = db.db
      .prepare('SELECT * FROM transactions ORDER BY id DESC LIMIT 20')
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapTransactionRow));
  });

  router.get('/transactions/query', requireAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const bridge = typeof req.query.bridge === 'string' ? req.query.bridge.trim() : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize || 12)));

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (q) {
      where.push('(LOWER(sender_vpa) LIKE ? OR LOWER(receiver_vpa) LIKE ? OR LOWER(packet_hash) LIKE ? OR LOWER(COALESCE(reference, \'\')) LIKE ? OR CAST(id AS TEXT) = ?)');
      const like = `%${q}%`;
      params.push(like, like, like, like, q);
    }
    if (status === 'SETTLED' || status === 'REJECTED') {
      where.push('status = ?');
      params.push(status);
    }
    if (bridge && bridge !== 'ALL') {
      where.push('bridge_node_id = ?');
      params.push(bridge);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const totalRow = db.db
      .prepare(`SELECT COUNT(*) as c FROM transactions ${whereSql}`)
      .get(...params) as { c: number };

    const offset = (page - 1) * pageSize;
    const rows = db.db
      .prepare(`SELECT * FROM transactions ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    res.json({
      items: rows.map(mapTransactionRow),
      total: totalRow.c,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalRow.c / pageSize)),
    });
  });

  // ------------------------------------------------------------------ Demo & Mesh Simulator
  router.post('/demo/send', rateLimit(120, 60_000, 'demo-send'), (req, res) => {
    try {
      const { senderVpa, receiverVpa, amount, pin, ttl, startDevice, reference } = req.body ?? {};
      if (typeof senderVpa !== 'string' || typeof receiverVpa !== 'string') {
        res.status(400).json({ error: 'senderVpa and receiverVpa are required.' });
        return;
      }
      if (senderVpa === receiverVpa) {
        res.status(400).json({ error: 'Sender and receiver accounts must differ.' });
        return;
      }
      const parsedAmount = Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 500000) {
        res.status(400).json({ error: 'Amount must be between ₹0.01 and ₹500,000.' });
        return;
      }

      const senderExists = db.db.prepare('SELECT vpa FROM accounts WHERE vpa = ?').get(senderVpa);
      const receiverExists = db.db.prepare('SELECT vpa FROM accounts WHERE vpa = ?').get(receiverVpa);
      if (!senderExists || !receiverExists) {
        res.status(400).json({ error: 'Unknown sender or receiver VPA.' });
        return;
      }

      const parsedTtl = ttl == null ? 5 : Math.min(10, Math.max(1, Number(ttl)));
      const deviceId = typeof startDevice === 'string' && startDevice.trim() ? startDevice.trim() : 'phone-alice';

      const packet = mesh.createEncryptedPacket({
        senderVpa,
        receiverVpa,
        amount: Number(parsedAmount.toFixed(2)),
        pin: typeof pin === 'string' ? pin : '0000',
        ttl: parsedTtl,
        reference: typeof reference === 'string' ? reference : undefined,
      });

      mesh.injectPacket(deviceId, packet);
      const user = extractUser(req as AuthenticatedRequest);
      if (user) {
        logAudit(user.email, user.role, 'INJECT_PACKET', packet.packetId.slice(0, 8), `${senderVpa} -> ${receiverVpa} ₹${parsedAmount.toFixed(2)}`);
      }
      broadcastUpdate('mesh', { packetId: packet.packetId });

      res.json({
        packetId: packet.packetId,
        packetHash: cryptoSvc.hashCiphertext(packet.ciphertext),
        ciphertextPreview: `${packet.ciphertext.slice(0, 64)}...`,
        ttl: packet.ttl,
        injectedAt: deviceId,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create packet' });
    }
  });

  router.get('/mesh/state', (_req, res) => {
    const devices = mesh.getDevices();
    const networkEvents = db.db
      .prepare('SELECT * FROM network_events ORDER BY id DESC LIMIT 25')
      .all() as Array<Record<string, unknown>>;

    res.json({
      devices,
      idempotencyCacheSize: ingestion.getIdempotencyCacheSize(),
      networkEvents: networkEvents.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        sourceDevice: e.source_device,
        targetDevice: e.target_device,
        packetId: e.packet_id,
        detail: e.detail,
        createdAt: e.created_at,
      })),
    });
  });

  router.post('/mesh/gossip', (_req, res) => {
    const result = mesh.gossipOnce();
    broadcastUpdate('mesh', { transfers: result.transfers });
    res.json(result);
  });

  router.post('/mesh/flush', async (_req, res) => {
    const result = await mesh.flushBridges();
    broadcastUpdate('settlement', result);
    res.json(result);
  });

  router.post('/mesh/reset', (req, res) => {
    mesh.resetMesh();
    const user = extractUser(req as AuthenticatedRequest);
    if (user) {
      logAudit(user.email, user.role, 'RESET_MESH', 'mesh', 'Cleared mesh packet queues and idempotency cache');
    }
    broadcastUpdate('mesh');
    res.json({ status: 'mesh and idempotency cache cleared' });
  });

  router.post('/devices/:deviceId/toggle-internet', requireAuth, requireRole('ADMIN', 'OPERATOR'), (req: AuthenticatedRequest, res) => {
    try {
      const mode = req.body?.mode as 'bridge' | 'offline' | 'simulated_outage' | undefined;
      const updated = mesh.toggleDeviceInternet(String(req.params.deviceId), mode);
      logAudit(req.user!.email, req.user!.role, 'TOGGLE_DEVICE', updated.deviceId, `Internet=${updated.hasInternet}, Outage=${updated.simulatedOffline}`);
      broadcastUpdate('mesh');
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Device not found' });
    }
  });

  // ------------------------------------------------------------------ Production Bridge Endpoint
  router.post('/bridge/ingest', rateLimit(180, 60_000, 'bridge-ingest'), (req, res) => {
    const bridgeNodeId = String(req.header('X-Bridge-Node-Id') || 'unknown').slice(0, 64);
    const hopCount = Math.max(0, Number(req.header('X-Hop-Count') || 0));
    const body = req.body ?? {};
    const result = ingestion.ingest(
      {
        packetId: String(body.packetId || 'unknown'),
        ttl: Number(body.ttl ?? 0),
        createdAt: Number(body.createdAt ?? Date.now()),
        ciphertext: String(body.ciphertext || ''),
      },
      bridgeNodeId,
      hopCount
    );
    broadcastUpdate('settlement', result);
    res.json(result);
  });

  // ------------------------------------------------------------------ Dashboard, Bridge Sync, Analytics, Security & Audit
  router.get('/dashboard/summary', requireAuth, (_req, res) => {
    const accountsCount = (db.db.prepare('SELECT COUNT(*) as c FROM accounts').get() as { c: number }).c;
    const totalTx = (db.db.prepare('SELECT COUNT(*) as c FROM transactions').get() as { c: number }).c;
    const settledTx = (db.db.prepare("SELECT COUNT(*) as c FROM transactions WHERE status = 'SETTLED'").get() as { c: number }).c;
    const rejectedTx = (db.db.prepare("SELECT COUNT(*) as c FROM transactions WHERE status = 'REJECTED'").get() as { c: number }).c;
    const volumeRow = db.db
      .prepare("SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE status = 'SETTLED'")
      .get() as { total: number };
    const pendingPackets = (db.db.prepare("SELECT COUNT(DISTINCT packet_id) as c FROM device_packets WHERE packet_id IN (SELECT packet_id FROM payment_packets WHERE status = 'IN_MESH')").get() as { c: number }).c;
    const totalDevices = (db.db.prepare('SELECT COUNT(*) as c FROM devices').get() as { c: number }).c;
    const onlineBridges = (db.db.prepare('SELECT COUNT(*) as c FROM devices WHERE has_internet = 1 AND simulated_offline = 0').get() as { c: number }).c;
    const securityAlerts = (db.db.prepare("SELECT COUNT(*) as c FROM security_events WHERE severity IN ('HIGH', 'CRITICAL')").get() as { c: number }).c;

    const recentTransactions = (
      db.db.prepare('SELECT * FROM transactions ORDER BY id DESC LIMIT 6').all() as Array<Record<string, unknown>>
    ).map(mapTransactionRow);

    const recentEvents = db.db
      .prepare('SELECT * FROM network_events ORDER BY id DESC LIMIT 8')
      .all() as Array<Record<string, unknown>>;

    res.json({
      totalAccounts: accountsCount,
      totalTransactions: totalTx,
      settledTransactions: settledTx,
      rejectedTransactions: rejectedTx,
      settledVolume: paiseToRupees(volumeRow.total),
      pendingPackets,
      connectedDevices: totalDevices,
      onlineBridges,
      securityAlerts,
      idempotencyCacheSize: ingestion.getIdempotencyCacheSize(),
      recentTransactions,
      recentEvents: recentEvents.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        sourceDevice: e.source_device,
        targetDevice: e.target_device,
        detail: e.detail,
        createdAt: e.created_at,
      })),
    });
  });

  router.get('/bridge/status', requireAuth, (_req, res) => {
    const bridges = mesh.getDevices().filter((d) => d.hasInternet);
    const pendingOnBridges = (
      db.db
        .prepare(
          `SELECT COUNT(*) as c FROM device_packets dp
           JOIN devices d ON dp.device_id = d.device_id
           JOIN payment_packets pp ON dp.packet_id = pp.packet_id
           WHERE d.has_internet = 1 AND pp.status = 'IN_MESH'`
        )
        .get() as { c: number }
    ).c;

    const uploads = db.db
      .prepare('SELECT * FROM bridge_uploads ORDER BY id DESC LIMIT 40')
      .all() as Array<Record<string, unknown>>;

    const counts = db.db
      .prepare(
        `SELECT outcome, COUNT(*) as c FROM bridge_uploads GROUP BY outcome`
      )
      .all() as Array<{ outcome: string; c: number }>;

    res.json({
      bridges,
      pendingPacketCount: pendingOnBridges,
      countsByOutcome: Object.fromEntries(counts.map((c) => [c.outcome, c.c])),
      uploads: uploads.map((u) => ({
        id: u.id,
        bridgeNodeId: u.bridge_node_id,
        packetId: u.packet_id,
        packetHash: u.packet_hash,
        hopCount: u.hop_count,
        outcome: u.outcome,
        reason: u.reason,
        transactionId: u.transaction_id,
        attemptNumber: u.attempt_number,
        latencyMs: u.latency_ms,
        retryable: u.retryable === 1,
        createdAt: u.created_at,
      })),
    });
  });

  router.post('/bridge/retry/:id', requireAuth, requireRole('ADMIN', 'OPERATOR'), (req: AuthenticatedRequest, res) => {
    try {
      const uploadId = Number(req.params.id);
      const result = mesh.retryUpload(uploadId);
      logAudit(req.user!.email, req.user!.role, 'RETRY_BRIDGE_UPLOAD', String(uploadId), `Outcome=${result.outcome}`);
      broadcastUpdate('settlement', result);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Retry failed' });
    }
  });

  router.get('/analytics', requireAuth, (_req, res) => {
    const txs = db.db
      .prepare('SELECT id, sender_vpa, receiver_vpa, amount_paise, hop_count, status, bridge_node_id, settled_at FROM transactions ORDER BY settled_at ASC')
      .all() as Array<{
      id: number;
      sender_vpa: string;
      receiver_vpa: string;
      amount_paise: number;
      hop_count: number;
      status: 'SETTLED' | 'REJECTED';
      bridge_node_id: string;
      settled_at: number;
    }>;

    // Group transactions into minute buckets or chronological sequence
    const bucketMap = new Map<string, { label: string; settled: number; rejected: number; volume: number }>();
    for (const tx of txs) {
      const d = new Date(tx.settled_at);
      const label = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const existing = bucketMap.get(label) ?? { label, settled: 0, rejected: 0, volume: 0 };
      if (tx.status === 'SETTLED') {
        existing.settled++;
        existing.volume = Number((existing.volume + paiseToRupees(tx.amount_paise)).toFixed(2));
      } else {
        existing.rejected++;
      }
      bucketMap.set(label, existing);
    }

    const hopMap = new Map<number, number>();
    for (const tx of txs) {
      hopMap.set(tx.hop_count, (hopMap.get(tx.hop_count) ?? 0) + 1);
    }

    const bridgeStats = db.db
      .prepare('SELECT bridge_node_id, outcome, COUNT(*) as count FROM bridge_uploads GROUP BY bridge_node_id, outcome')
      .all() as Array<{ bridge_node_id: string; outcome: string; count: number }>;

    const networkByType = db.db
      .prepare('SELECT event_type, COUNT(*) as count FROM network_events GROUP BY event_type')
      .all() as Array<{ event_type: string; count: number }>;

    const accountBalances = (
      db.db.prepare('SELECT vpa, holder_name, balance_paise FROM accounts ORDER BY balance_paise DESC').all() as Array<{
        vpa: string;
        holder_name: string;
        balance_paise: number;
      }>
    ).map((a) => ({
      vpa: a.vpa,
      holderName: a.holder_name,
      balance: paiseToRupees(a.balance_paise),
    }));

    res.json({
      timeline: Array.from(bucketMap.values()),
      hopDistribution: Array.from(hopMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([hops, count]) => ({ hops: `${hops} hops`, count })),
      bridgeOutcomes: bridgeStats,
      networkActivity: networkByType.map((n) => ({ type: n.event_type, count: n.count })),
      accountBalances,
    });
  });

  router.get('/security/events', requireAuth, (_req, res) => {
    const events = db.db
      .prepare('SELECT * FROM security_events ORDER BY id DESC LIMIT 50')
      .all() as Array<Record<string, unknown>>;

    const summary = db.db
      .prepare('SELECT event_type, COUNT(*) as count FROM security_events GROUP BY event_type')
      .all() as Array<{ event_type: string; count: number }>;

    res.json({
      cryptoSpec: {
        asymmetricAlgorithm: 'RSA-2048 OAEP (SHA-256 + MGF1)',
        symmetricAlgorithm: 'AES-256-GCM (96-bit IV, 128-bit Auth Tag)',
        idempotencyHash: 'SHA-256 over Base64 Ciphertext',
        publicKeyFingerprint: cryptoSvc.getPublicKeyFingerprint(),
        freshnessWindowSeconds: Number(process.env.PACKET_MAX_AGE_SECONDS || 86400),
        idempotencyTtlSeconds: Number(process.env.IDEMPOTENCY_TTL_SECONDS || 86400),
      },
      summary: Object.fromEntries(summary.map((s) => [s.event_type, s.count])),
      events: events.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        severity: e.severity,
        bridgeNodeId: e.bridge_node_id,
        packetHash: e.packet_hash,
        detail: e.detail,
        createdAt: e.created_at,
      })),
    });
  });

  router.post('/security/simulate-attack', requireAuth, requireRole('ADMIN', 'OPERATOR'), async (req: AuthenticatedRequest, res) => {
    const scenario = String(req.body?.scenario || '');
    if (scenario === 'TAMPER_CIPHERTEXT') {
      const pkt = mesh.createEncryptedPacket({
        senderVpa: 'alice@demo',
        receiverVpa: 'bob@demo',
        amount: 25,
        pin: '1234',
        ttl: 4,
        reference: 'security-tamper-drill',
      });
      const mid = Math.floor(pkt.ciphertext.length / 2);
      const flipped = pkt.ciphertext[mid] === 'A' ? 'B' : 'A';
      pkt.ciphertext = pkt.ciphertext.slice(0, mid) + flipped + pkt.ciphertext.slice(mid + 1);
      const outcome = ingestion.ingest(pkt, 'security-drill-bridge', 2);
      logAudit(req.user!.email, req.user!.role, 'SECURITY_DRILL', 'TAMPER_CIPHERTEXT', `Outcome=${outcome.outcome} (${outcome.reason})`);
      broadcastUpdate('security');
      res.json({ scenario, results: [outcome] });
      return;
    }

    if (scenario === 'STALE_REPLAY') {
      const staleTimestamp = Date.now() - 1000 * 60 * 60 * 48; // 48 hours old
      const pkt = mesh.createEncryptedPacket({
        senderVpa: 'alice@demo',
        receiverVpa: 'bob@demo',
        amount: 25,
        pin: '1234',
        ttl: 4,
        reference: 'security-replay-drill',
        signedAtOverride: staleTimestamp,
      });
      const outcome = ingestion.ingest(pkt, 'security-drill-bridge', 3);
      logAudit(req.user!.email, req.user!.role, 'SECURITY_DRILL', 'STALE_REPLAY', `Outcome=${outcome.outcome} (${outcome.reason})`);
      broadcastUpdate('security');
      res.json({ scenario, results: [outcome] });
      return;
    }

    if (scenario === 'CONCURRENT_3_BRIDGE_STORM') {
      const pkt = mesh.createEncryptedPacket({
        senderVpa: 'alice@demo',
        receiverVpa: 'bob@demo',
        amount: 10,
        pin: '1234',
        ttl: 5,
        reference: 'concurrent-3-bridge-drill',
      });
      const results = await Promise.all([
        Promise.resolve().then(() => ingestion.ingest(pkt, 'bridge-alpha', 2)),
        Promise.resolve().then(() => ingestion.ingest(pkt, 'bridge-beta', 3)),
        Promise.resolve().then(() => ingestion.ingest(pkt, 'bridge-gamma', 2)),
      ]);
      logAudit(req.user!.email, req.user!.role, 'SECURITY_DRILL', 'CONCURRENT_3_BRIDGE_STORM', `1 settled, 2 duplicates dropped`);
      broadcastUpdate('settlement');
      res.json({ scenario, results });
      return;
    }

    res.status(400).json({ error: 'Unknown security scenario.' });
  });

  router.get('/audit-logs', requireAuth, (_req, res) => {
    const logs = db.db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 60')
      .all() as Array<Record<string, unknown>>;
    res.json(
      logs.map((l) => ({
        id: l.id,
        actorEmail: l.actor_email,
        actorRole: l.actor_role,
        action: l.action,
        resource: l.resource,
        detail: l.detail,
        createdAt: l.created_at,
      }))
    );
  });

  return router;
}

function mapTransactionRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    packetHash: String(row.packet_hash),
    packetId: row.packet_id ? String(row.packet_id) : null,
    senderVpa: String(row.sender_vpa),
    receiverVpa: String(row.receiver_vpa),
    amount: paiseToRupees(Number(row.amount_paise)),
    reference: row.reference ? String(row.reference) : null,
    signedAt: new Date(Number(row.signed_at)).toISOString(),
    settledAt: new Date(Number(row.settled_at)).toISOString(),
    bridgeNodeId: String(row.bridge_node_id),
    hopCount: Number(row.hop_count),
    status: String(row.status) as 'SETTLED' | 'REJECTED',
    failureReason: row.failure_reason ? String(row.failure_reason) : null,
  };
}
