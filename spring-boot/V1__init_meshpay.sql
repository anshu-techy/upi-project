-- Flyway V1 migration for PostgreSQL deployment of the Spring Boot MeshPay core
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'AUDITOR')),
  vpa VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  vpa VARCHAR(128) PRIMARY KEY,
  holder_name VARCHAR(255) NOT NULL,
  balance NUMERIC(19, 2) NOT NULL CHECK (balance >= 0),
  version BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id BIGSERIAL PRIMARY KEY,
  packet_hash CHAR(64) NOT NULL UNIQUE,
  packet_id VARCHAR(64),
  sender_vpa VARCHAR(128) NOT NULL REFERENCES accounts(vpa),
  receiver_vpa VARCHAR(128) NOT NULL REFERENCES accounts(vpa),
  amount NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
  reference VARCHAR(128),
  signed_at TIMESTAMPTZ NOT NULL,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  bridge_node_id VARCHAR(128) NOT NULL,
  hop_count INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL CHECK (status IN ('SETTLED', 'REJECTED')),
  failure_reason VARCHAR(128)
);

CREATE INDEX IF NOT EXISTS idx_tx_settled_at ON transactions(settled_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  packet_hash CHAR(64) PRIMARY KEY,
  outcome VARCHAR(32) NOT NULL,
  transaction_id BIGINT,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bridge_uploads (
  id BIGSERIAL PRIMARY KEY,
  bridge_node_id VARCHAR(128) NOT NULL,
  packet_id VARCHAR(64) NOT NULL,
  packet_hash CHAR(64) NOT NULL,
  hop_count INT NOT NULL,
  outcome VARCHAR(32) NOT NULL,
  reason VARCHAR(255),
  transaction_id BIGINT,
  attempt_number INT NOT NULL DEFAULT 1,
  latency_ms INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS security_events (
  id BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  bridge_node_id VARCHAR(128),
  packet_hash CHAR(64),
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_email VARCHAR(255) NOT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(64) NOT NULL,
  resource VARCHAR(128) NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
