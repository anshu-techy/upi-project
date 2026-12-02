export type UserRole = 'ADMIN' | 'OPERATOR' | 'AUDITOR';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  vpa: string | null;
  createdAt: number;
}

export interface BootstrapStatus {
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
}

export interface Account {
  vpa: string;
  holderName: string;
  balance: number;
  version: number;
  createdAt: number;
}

export interface Transaction {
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

export interface DevicePacketInfo {
  packetId: string;
  ttlRemaining: number;
  hopCount: number;
  receivedAt: number;
}

export interface VirtualDevice {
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
  packets: DevicePacketInfo[];
}

export interface NetworkEvent {
  id: number;
  eventType: string;
  sourceDevice: string | null;
  targetDevice: string | null;
  packetId: string | null;
  detail: string;
  createdAt: number;
}

export interface MeshState {
  devices: VirtualDevice[];
  idempotencyCacheSize: number;
  networkEvents: NetworkEvent[];
}

export interface DashboardSummary {
  totalAccounts: number;
  totalTransactions: number;
  settledTransactions: number;
  rejectedTransactions: number;
  settledVolume: number;
  pendingPackets: number;
  connectedDevices: number;
  onlineBridges: number;
  securityAlerts: number;
  idempotencyCacheSize: number;
  recentTransactions: Transaction[];
  recentEvents: NetworkEvent[];
}

export interface BridgeUploadRecord {
  id: number;
  bridgeNodeId: string;
  packetId: string;
  packetHash: string;
  hopCount: number;
  outcome: string;
  reason: string | null;
  transactionId: number | null;
  attemptNumber: number;
  latencyMs: number;
  retryable: boolean;
  createdAt: number;
}

export interface BridgeStatusResponse {
  bridges: VirtualDevice[];
  pendingPacketCount: number;
  countsByOutcome: Record<string, number>;
  uploads: BridgeUploadRecord[];
}

export interface AnalyticsResponse {
  timeline: Array<{ label: string; settled: number; rejected: number; volume: number }>;
  hopDistribution: Array<{ hops: string; count: number }>;
  bridgeOutcomes: Array<{ bridge_node_id: string; outcome: string; count: number }>;
  networkActivity: Array<{ type: string; count: number }>;
  accountBalances: Array<{ vpa: string; holderName: string; balance: number }>;
}

export interface SecurityEvent {
  id: number;
  eventType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  bridgeNodeId: string | null;
  packetHash: string | null;
  detail: string;
  createdAt: number;
}

export interface SecurityOverviewResponse {
  cryptoSpec: {
    asymmetricAlgorithm: string;
    symmetricAlgorithm: string;
    idempotencyHash: string;
    publicKeyFingerprint: string;
    freshnessWindowSeconds: number;
    idempotencyTtlSeconds: number;
  };
  summary: Record<string, number>;
  events: SecurityEvent[];
}

export interface AuditLogEntry {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string;
  detail: string;
  createdAt: number;
}

export interface PaginatedTransactions {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
