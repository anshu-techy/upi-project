import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export class MeshPayDatabase {
  public readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath ?? process.env.MESHPAY_DB_PATH?.trim() ?? path.resolve(process.cwd(), 'data', 'meshpay.db');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'AUDITOR')),
        vpa TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS accounts (
        vpa TEXT PRIMARY KEY,
        holder_name TEXT NOT NULL,
        balance_paise INTEGER NOT NULL CHECK (balance_paise >= 0),
        version INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS devices (
        device_id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        has_internet INTEGER NOT NULL DEFAULT 0,
        simulated_offline INTEGER NOT NULL DEFAULT 0,
        zone TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        battery_pct INTEGER NOT NULL DEFAULT 88,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payment_packets (
        packet_id TEXT PRIMARY KEY,
        packet_hash TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        ttl INTEGER NOT NULL,
        initial_ttl INTEGER NOT NULL,
        origin_device_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'IN_MESH',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_packets_hash ON payment_packets(packet_hash);

      CREATE TABLE IF NOT EXISTS device_packets (
        device_id TEXT NOT NULL,
        packet_id TEXT NOT NULL,
        ttl_remaining INTEGER NOT NULL,
        hop_count INTEGER NOT NULL DEFAULT 0,
        received_at INTEGER NOT NULL,
        PRIMARY KEY (device_id, packet_id),
        FOREIGN KEY (device_id) REFERENCES devices(device_id) ON DELETE CASCADE,
        FOREIGN KEY (packet_id) REFERENCES payment_packets(packet_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        packet_hash TEXT NOT NULL UNIQUE,
        packet_id TEXT,
        sender_vpa TEXT NOT NULL,
        receiver_vpa TEXT NOT NULL,
        amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
        reference TEXT,
        signed_at INTEGER NOT NULL,
        settled_at INTEGER NOT NULL,
        bridge_node_id TEXT NOT NULL,
        hop_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('SETTLED', 'REJECTED')),
        failure_reason TEXT,
        FOREIGN KEY (sender_vpa) REFERENCES accounts(vpa),
        FOREIGN KEY (receiver_vpa) REFERENCES accounts(vpa)
      );
      CREATE INDEX IF NOT EXISTS idx_tx_settled_at ON transactions(settled_at DESC);
      CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        packet_hash TEXT PRIMARY KEY,
        outcome TEXT NOT NULL,
        transaction_id INTEGER,
        claimed_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys(expires_at);

      CREATE TABLE IF NOT EXISTS bridge_uploads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bridge_node_id TEXT NOT NULL,
        packet_id TEXT NOT NULL,
        packet_hash TEXT NOT NULL,
        hop_count INTEGER NOT NULL,
        outcome TEXT NOT NULL,
        reason TEXT,
        transaction_id INTEGER,
        attempt_number INTEGER NOT NULL DEFAULT 1,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        retryable INTEGER NOT NULL DEFAULT 0,
        ciphertext TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bridge_uploads_created ON bridge_uploads(created_at DESC);

      CREATE TABLE IF NOT EXISTS network_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        source_device TEXT,
        target_device TEXT,
        packet_id TEXT,
        detail TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_network_events_created ON network_events(created_at DESC);

      CREATE TABLE IF NOT EXISTS security_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
        bridge_node_id TEXT,
        packet_hash TEXT,
        detail TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_email TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        resource TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    `);
  }

  private seedDefaults(): void {
    const accountCount = (this.db.prepare('SELECT COUNT(*) as c FROM accounts').get() as { c: number }).c;
    const now = Date.now();
    if (accountCount === 0) {
      const insertAcc = this.db.prepare(
        'INSERT INTO accounts (vpa, holder_name, balance_paise, version, created_at) VALUES (?, ?, ?, 0, ?)'
      );
      insertAcc.run('alice@demo', 'Alice Sharma', 500000, now);
      insertAcc.run('bob@demo', 'Bob Verma', 100000, now);
      insertAcc.run('carol@demo', 'Carol Nair', 250000, now);
      insertAcc.run('dave@demo', 'Dave Patel', 50000, now);
    }

    const deviceCount = (this.db.prepare('SELECT COUNT(*) as c FROM devices').get() as { c: number }).c;
    if (deviceCount === 0) {
      const insertDev = this.db.prepare(
        'INSERT INTO devices (device_id, label, has_internet, simulated_offline, zone, x, y, battery_pct, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)'
      );
      insertDev.run('phone-alice', 'Alice Phone', 0, 'Basement Level B2', 140, 260, 84, now);
      insertDev.run('phone-stranger1', 'Commuter Node 01', 0, 'Subway Corridor', 310, 150, 72, now);
      insertDev.run('phone-stranger2', 'Merchant POS Relay', 0, 'Stairwell Access', 310, 360, 91, now);
      insertDev.run('phone-stranger3', 'Lobby Handheld', 0, 'Ground Lobby', 490, 255, 66, now);
      insertDev.run('phone-bridge', 'Street 4G Bridge', 1, 'Outdoor Gate', 680, 165, 95, now);
      insertDev.run('phone-bridge-2', 'Rooftop 5G Relay', 1, 'Upper Concourse', 680, 345, 89, now);
    }
  }

  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error if already aborted
      }
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
