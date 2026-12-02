import type {
  Account,
  AnalyticsResponse,
  AuditLogEntry,
  AuthUser,
  BootstrapStatus,
  BridgeStatusResponse,
  DashboardSummary,
  MeshState,
  PaginatedTransactions,
  SecurityOverviewResponse,
  Transaction,
  VirtualDevice,
} from '../types/meshpay';

// Auth bearer token is kept strictly in JS memory (never localStorage or sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  return data as T;
}

export const apiClient = {
  getBootstrapStatus: () => request<BootstrapStatus>('/api/auth/bootstrap-status'),

  bootstrapAdmin: (payload: { email: string; fullName: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { email: string; fullName: string; password: string; role: 'OPERATOR' | 'AUDITOR' }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ status: string }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  getServerKey: () =>
    request<{ publicKey: string; algorithm: string; hybridScheme: string; keyFingerprint: string }>('/api/server-key'),

  getDashboardSummary: () => request<DashboardSummary>('/api/dashboard/summary'),

  getAccounts: () => request<Account[]>('/api/accounts'),

  createAccount: (payload: { vpa: string; holderName: string; initialBalance: number }) =>
    request<Account>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRecentTransactions: () => request<Transaction[]>('/api/transactions'),

  queryTransactions: (params: { q?: string; status?: string; bridge?: string; page?: number; pageSize?: number }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.status) qs.set('status', params.status);
    if (params.bridge) qs.set('bridge', params.bridge);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return request<PaginatedTransactions>(`/api/transactions/query?${qs.toString()}`);
  },

  getMeshState: () => request<MeshState>('/api/mesh/state'),

  sendDemoPacket: (payload: {
    senderVpa: string;
    receiverVpa: string;
    amount: number;
    pin: string;
    ttl?: number;
    startDevice?: string;
    reference?: string;
  }) =>
    request<{
      packetId: string;
      packetHash: string;
      ciphertextPreview: string;
      ttl: number;
      injectedAt: string;
    }>('/api/demo/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  gossipOnce: () =>
    request<{
      transfers: number;
      deviceCounts: Record<string, number>;
      hops: Array<{ from: string; to: string; packetId: string; ttlRemaining: number }>;
    }>('/api/mesh/gossip', { method: 'POST' }),

  flushBridges: () =>
    request<{
      uploadsAttempted: number;
      results: Array<{
        bridgeNode: string;
        packetId: string;
        outcome: string;
        reason: string;
        transactionId: number;
      }>;
    }>('/api/mesh/flush', { method: 'POST' }),

  resetMesh: () => request<{ status: string }>('/api/mesh/reset', { method: 'POST' }),

  toggleDeviceInternet: (deviceId: string, mode?: 'bridge' | 'offline' | 'simulated_outage') =>
    request<VirtualDevice>(`/api/devices/${encodeURIComponent(deviceId)}/toggle-internet`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  getBridgeStatus: () => request<BridgeStatusResponse>('/api/bridge/status'),

  retryBridgeUpload: (uploadId: number) =>
    request<{ uploadId: number; outcome: string; reason: string | null; transactionId: number | null }>(
      `/api/bridge/retry/${uploadId}`,
      { method: 'POST' }
    ),

  getAnalytics: () => request<AnalyticsResponse>('/api/analytics'),

  getSecurityOverview: () => request<SecurityOverviewResponse>('/api/security/events'),

  simulateAttack: (scenario: 'TAMPER_CIPHERTEXT' | 'STALE_REPLAY' | 'CONCURRENT_3_BRIDGE_STORM') =>
    request<{
      scenario: string;
      results: Array<{ outcome: string; packetHash: string; reason: string | null; transactionId: number | null }>;
    }>('/api/security/simulate-attack', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),

  getAuditLogs: () => request<AuditLogEntry[]>('/api/audit-logs'),
};
