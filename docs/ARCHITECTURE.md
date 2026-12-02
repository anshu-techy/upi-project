# MeshPay Architecture & Repository Audit

## 1. Original Repository Audit (`anshu-techy/UPI_WITHOUT_INTERNET`)

The original repository implemented a Spring Boot 3.3.5 prototype (`com.demo.upimesh`) with a single-file Thymeleaf `dashboard.html` UI and an H2 in-memory database.

### What Worked Well
- **Hybrid Cryptography (`HybridCryptoService`)**: RSA-2048 OAEP-SHA256 wrapping an ephemeral AES-256-GCM key with 96-bit IV and 128-bit authentication tag.
- **Ciphertext-Hash Idempotency**: Hashing the immutable Base64 ciphertext (`SHA-256`) rather than mutable outer routing headers (`packetId`).
- **Optimistic Locking**: `@Version` on `Account` preventing concurrent balance drift.
- **Freshness Check**: Rejecting stale (`> 86400s`) and future-dated (`< -300s`) `signedAt` timestamps.

### Identified Gaps & Remediations
1. **Ephemeral State**: Mesh devices, packet queues, and idempotency keys lived only in JVM `ConcurrentHashMap` memory and H2 `create-drop`. **Fix**: Replaced with persistent normalized SQLite WAL tables (`users`, `sessions`, `accounts`, `devices`, `payment_packets`, `device_packets`, `transactions`, `idempotency_keys`, `bridge_uploads`, `network_events`, `security_events`, `audit_logs`) and provided PostgreSQL `V1__init_meshpay.sql` migration.
2. **Missing Authentication & RBAC**: All UI endpoints were unauthenticated. **Fix**: Implemented `scrypt`-hashed user registration, first-run Admin Workspace claim (`POST /api/auth/bootstrap-admin`), HMAC-signed Bearer sessions stored strictly in client memory, and RBAC (`ADMIN`, `OPERATOR`, `AUDITOR`).
3. **No Retry Queue or Security Observability**: Failed bridge uploads were silent and tamper/replay rejections only printed to stdout. **Fix**: Persisted `bridge_uploads` with retryable failures, `security_events`, and `audit_logs`.
4. **Legacy Single-Page HTML**: Migrated `dashboard.html` to a modular React + TypeScript + Tailwind + Recharts application preserving 100% backward compatibility with the original REST API contracts.

---

## 2. Cryptographic Wire Protocol

```text
Base64( [256B RSA-2048-OAEP(SHA-256) Encrypted AES Key] || [12B GCM IV] || [AES-256-GCM Ciphertext] || [16B Auth Tag] )
```

- **Outer Routing Fields**: `packetId`, `ttl`, `createdAt` (readable by intermediate mesh nodes for TTL decrement and gossip deduplication).
- **Encrypted Inner Payload (`PaymentInstruction`)**: `senderVpa`, `receiverVpa`, `amount`, `pinHash`, `nonce`, `signedAt`, `reference`.

---

## 3. Honest Architectural Limitations

This platform demonstrates **mesh-routed deferred settlement** for education and architecture evaluation. It does **not** settle real bank funds over NPCI/UPI rails:
1. Offline receivers cannot verify sender liquidity at the moment of handoff without a hardware-backed pre-funded enclave (such as UPI Lite).
2. A malicious sender can double-sign conflicting offline packets before any bridge reaches the backend; the first packet settles and subsequent packets are `REJECTED` at online reconciliation.
3. Background BLE GATT peripheral advertising is OS-restricted on modern Android/iOS; physical relay transport is simulated here.
