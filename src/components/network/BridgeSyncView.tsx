import { useEffect, useState } from 'react';
import { Radio, RotateCw, RefreshCw, AlertTriangle } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { AuthUser, BridgeStatusResponse } from '../../types/meshpay';
import { CardSkeleton } from '../common/Skeleton';

interface BridgeSyncViewProps {
  user: AuthUser;
  onAfterAction: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function BridgeSyncView({ user, onAfterAction, onNotify }: BridgeSyncViewProps) {
  const [status, setStatus] = useState<BridgeStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [flushing, setFlushing] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const data = await apiClient.getBridgeStatus();
      setStatus(data);
    } catch (err) {
      onNotify('error', 'Failed to Load Bridge Status', err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleFlush = async () => {
    setFlushing(true);
    try {
      const r = await apiClient.flushBridges();
      onNotify('success', 'Bridge Sync Executed', `${r.uploadsAttempted} bridge upload(s) processed.`);
      await onAfterAction();
      await loadStatus();
    } catch (err) {
      onNotify('error', 'Bridge Sync Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setFlushing(false);
    }
  };

  const handleRetry = async (uploadId: number) => {
    setRetryingId(uploadId);
    try {
      const r = await apiClient.retryBridgeUpload(uploadId);
      onNotify('success', 'Retry Completed', `Upload #${uploadId} resolved with outcome ${r.outcome}.`);
      await onAfterAction();
      await loadStatus();
    } catch (err) {
      onNotify('error', 'Retry Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setRetryingId(null);
    }
  };

  const handleToggleOutage = async (deviceId: string) => {
    try {
      await apiClient.toggleDeviceInternet(deviceId, 'simulated_outage');
      onNotify('info', 'Bridge Uplink Toggled', `Updated simulated outage flag on ${deviceId}.`);
      await onAfterAction();
      await loadStatus();
    } catch (err) {
      onNotify('error', 'Update Failed', err instanceof Error ? err.message : 'Error');
    }
  };

  if (loading && !status) {
    return <CardSkeleton rows={5} />;
  }

  const isReadOnly = user.role === 'AUDITOR';
  const counts = status?.countsByOutcome ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Bridge Synchronization</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Monitor internet-connected relay nodes, parallel upload outcomes, and retryable failures.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={flushing || isReadOnly}
            onClick={handleFlush}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{flushing ? 'Syncing...' : 'Flush Bridge Queues'}</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Pending on Bridges</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#22D3EE] font-mono tabular-nums">
            {status?.pendingPacketCount ?? 0}
          </p>
        </div>
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Settled Uploads</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#10B981] font-mono tabular-nums">
            {counts.SETTLED ?? 0}
          </p>
        </div>
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Duplicates Dropped</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#EDF2FF] font-mono tabular-nums">
            {counts.DUPLICATE_DROPPED ?? 0}
          </p>
        </div>
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Failed / Invalid</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#EF4444] font-mono tabular-nums">
            {(counts.UPLOAD_FAILED ?? 0) + (counts.INVALID ?? 0)}
          </p>
        </div>
      </div>

      {/* Bridge Nodes */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(status?.bridges ?? []).map((bridge) => (
          <div key={bridge.deviceId} className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#22D3EE]">{bridge.deviceId}</p>
              <p className="text-sm font-semibold text-[#EDF2FF]">{bridge.label}</p>
              <p className="text-xs text-[#8290AA]">
                {bridge.zone} · Queue: {bridge.packetCount} packet(s) · Status:{' '}
                <span className={bridge.simulatedOffline ? 'text-[#EF4444]' : 'text-[#10B981]'}>
                  {bridge.simulatedOffline ? 'Uplink Outage' : 'Online 4G/5G'}
                </span>
              </p>
            </div>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => handleToggleOutage(bridge.deviceId)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] whitespace-nowrap cursor-pointer"
              >
                {bridge.simulatedOffline ? 'Restore Uplink' : 'Simulate Outage'}
              </button>
            )}
          </div>
        ))}
      </section>

      {/* Upload History */}
      <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Synchronization History</h2>
            <p className="text-xs text-[#8290AA]">Every bridge POST attempt with retry tracking and latency</p>
          </div>
        </div>

        {!status || status.uploads.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-[#202B40] rounded-lg">
            <p className="text-sm text-[#8290AA]">No bridge uploads recorded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#202B40] text-xs text-[#8290AA]">
                  <th className="py-2.5 font-medium">Bridge</th>
                  <th className="py-2.5 font-medium">Packet</th>
                  <th className="py-2.5 font-medium">Outcome</th>
                  <th className="py-2.5 font-medium">Attempt</th>
                  <th className="py-2.5 font-medium text-right">Latency</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202B40]/60 text-xs">
                {status.uploads.map((u) => (
                  <tr key={u.id} className="hover:bg-[#0D1220]/50">
                    <td className="py-2.5 font-mono text-[#EDF2FF]">{u.bridgeNodeId}</td>
                    <td className="py-2.5 font-mono text-[#8290AA]">{u.packetId.slice(0, 8)}...</td>
                    <td className="py-2.5 font-medium">
                      <span
                        className={
                          u.outcome === 'SETTLED'
                            ? 'text-[#10B981]'
                            : u.outcome === 'DUPLICATE_DROPPED'
                            ? 'text-[#22D3EE]'
                            : 'text-[#EF4444]'
                        }
                      >
                        {u.outcome}
                      </span>
                      {u.reason && <span className="ml-2 text-[#8290AA]">({u.reason})</span>}
                    </td>
                    <td className="py-2.5 font-mono tabular-nums text-[#8290AA]">#{u.attemptNumber}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#8290AA]">{u.latencyMs}ms</td>
                    <td className="py-2.5 text-right">
                      {u.retryable && !isReadOnly ? (
                        <button
                          type="button"
                          disabled={retryingId === u.id}
                          onClick={() => handleRetry(u.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" />
                          <span>{retryingId === u.id ? 'Retrying...' : 'Retry'}</span>
                        </button>
                      ) : u.outcome === 'UPLOAD_FAILED' ? (
                        <span className="inline-flex items-center gap-1 text-[#8290AA]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Resolved</span>
                        </span>
                      ) : (
                        <span className="text-[#8290AA]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
