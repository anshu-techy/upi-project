export type UserRole = 'ADMIN' | 'OPERATOR' | 'AUDITOR';

export interface UserRecord {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  vpa: string | null;
  createdAt: number;
}

export interface MeshPacket {
  packetId: string;
  ttl: number;
  createdAt: number;
  ciphertext: string;
}

export interface PaymentInstruction {
  senderVpa: string;
  receiverVpa: string;
  amount: number;
  pinHash: string;
  nonce: string;
  signedAt: number;
  reference?: string;
}

export interface IngestResult {
  outcome: 'SETTLED' | 'DUPLICATE_DROPPED' | 'INVALID';
  packetHash: string;
  reason: string | null;
  transactionId: number | null;
  transactionStatus?: 'SETTLED' | 'REJECTED';
}

export interface AccountDto {
  vpa: string;
  holderName: string;
  balance: number;
  version: number;
  createdAt: number;
}

export interface TransactionDto {
  id: number;
  packetHash: string;
  packetId: string | null;
  senderVpa: string;
  receiverVpa: string;
  amount: number;
  reference: string | null;
  signedAt: string;
  settledAt: string;
  bridgeNodeId: string;
  hopCount: number;
  status: 'SETTLED' | 'REJECTED';
  failureReason: string | null;
}

export interface VirtualDeviceDto {
  deviceId: string;
  label: string;
  hasInternet: boolean;
  simulatedOffline: boolean;
  zone: string;
  x: number;
  y: number;
  batteryPct: number;
  packetCount: number;
  packetIds: string[];
  packets: Array<{
    packetId: string;
    ttlRemaining: number;
    hopCount: number;
    receivedAt: number;
  }>;
}
