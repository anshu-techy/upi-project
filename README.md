# MeshPay — UPI Without Internet (Simulation Platform)

MeshPay is a full-stack offline payment transport simulation platform demonstrating how encrypted payment packets can be created without internet access, forwarded across nearby peer devices via simulated mesh gossip, and settled atomically when a bridge device reaches cellular/Wi-Fi connectivity.

> **Simulation Notice**: MeshPay is an educational and architectural simulation of *mesh-routed deferred settlement*. It does not connect to NPCI, RBI, or live bank settlement rails, and never collects real UPI PINs.

## Key Capabilities

- **Hybrid Envelope Encryption**: Ephemeral AES-256-GCM payload encryption paired with RSA-2048 OAEP-SHA256 key wrapping (`server/crypto.ts`).
- **Atomic Idempotency Gate**: Deduplicates concurrent bridge uploads by `SHA-256(ciphertext)` inside SQLite `BEGIN IMMEDIATE` transactions.
- **Replay & Tamper Protection**: Enforces 24-hour timestamp freshness windows, clock-skew bounds, and AEAD authentication tag verification.
- **Interactive Mesh Visualizer**: Real-time SVG topology map with offline nodes, 4G/5G bridges, outage toggles, and packet queue inspection.
- **Role-Based Console**: `scrypt`-hashed credentials, first-run Admin claim, `OPERATOR` and `AUDITOR` roles, security drill lab, and Recharts analytics.

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. On first launch, click **Launch Console** to claim the initial Admin account or register an Operator account.

## Verification & Tests

```bash
npm run lint   # TypeScript typecheck
npm test       # Vitest crypto, idempotency, concurrency, API, and UI tests
npm run build  # Production Vite build
```

## Docker Deployment

```bash
docker compose up --build
```

For full architecture details and API contracts, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/API.md`](docs/API.md).
