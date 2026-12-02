# MeshPay API Reference

## Backward-Compatible Core Endpoints

| Method | Path | Description | Auth |
|---|---|---|---|
| `GET` | `/api/health` | Service and database health check | Public |
| `GET` | `/api/server-key` | RSA-2048 SPKI public key (Base64) & fingerprint | Public |
| `GET` | `/api/accounts` | List all virtual accounts & balances | Public |
| `GET` | `/api/transactions` | Latest 20 transactions | Public |
| `GET` | `/api/mesh/state` | Current virtual device topology, queues & network events | Public |
| `POST` | `/api/demo/send` | Encrypt `PaymentInstruction` & inject packet into mesh | Public (rate-limited) |
| `POST` | `/api/mesh/gossip` | Execute one TTL-bounded gossip round | Public |
| `POST` | `/api/mesh/flush` | Concurrent upload from online bridge nodes | Public |
| `POST` | `/api/mesh/reset` | Clear mesh queues and idempotency keys | Public |
| `POST` | `/api/bridge/ingest` | Production bridge ingestion endpoint (`X-Bridge-Node-Id`, `X-Hop-Count`) | Public (rate-limited) |

## Authentication & Console Endpoints

| Method | Path | Description | Auth |
|---|---|---|---|
| `GET` | `/api/auth/bootstrap-status` | Check if initial admin setup is unclaimed | Public |
| `POST` | `/api/auth/bootstrap-admin` | One-time atomic admin account creation | Public (locks after claim) |
| `POST` | `/api/auth/register` | Register `OPERATOR` or `AUDITOR` user | Public (rate-limited) |
| `POST` | `/api/auth/login` | Authenticate & issue Bearer session token | Public (rate-limited) |
| `POST` | `/api/auth/logout` | Revoke active Bearer session | Bearer |
| `GET` | `/api/auth/me` | Fetch authenticated user profile | Bearer |
| `GET` | `/api/dashboard/summary` | Real database KPI summary & recent events | Bearer |
| `POST` | `/api/accounts` | Create new virtual VPA account | `ADMIN` / `OPERATOR` |
| `GET` | `/api/transactions/query` | Search, filter, and paginate ledger | Bearer |
| `GET` | `/api/bridge/status` | Bridge queue metrics & upload history | Bearer |
| `POST` | `/api/bridge/retry/:id` | Retry failed bridge upload | `ADMIN` / `OPERATOR` |
| `POST` | `/api/devices/:deviceId/toggle-internet` | Switch device between Offline BLE, 4G Bridge, Outage | `ADMIN` / `OPERATOR` |
| `GET` | `/api/analytics` | Time-series, hop counts, and balance charts | Bearer |
| `GET` | `/api/security/events` | Crypto telemetry & security event feed | Bearer |
| `POST` | `/api/security/simulate-attack` | Run tamper, replay, or 3-bridge duplicate drill | `ADMIN` / `OPERATOR` |
| `GET` | `/api/audit-logs` | Operator audit trail | Bearer |
| `GET` | `/api/events/stream` | Server-Sent Events stream for live dashboard refresh | Public |
