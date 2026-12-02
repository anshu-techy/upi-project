import { useEffect, useState } from 'react';
import { ShieldCheck, AlertTriangle, RefreshCw, Zap } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { AuditLogEntry, AuthUser, SecurityOverviewResponse } from '../../types/meshpay';
import { CardSkeleton } from '../common/Skeleton';

interface SecurityCenterProps {
  user: AuthUser;
  onAfterAction: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function SecurityCenter({ user, onAfterAction, onNotify }: SecurityCenterProps) {
  const [overview, setOverview] = useState<SecurityOverviewResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningDrill, setRunningDrill] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sec, audits] = await Promise.all([
        apiClient.getSecurityOverview(),
        apiClient.getAuditLogs(),
      ]);
      setOverview(sec);
      setAuditLogs(audits);
    } catch (err) {
      onNotify('error', 'Failed to Load Security Data', err instanceof Error ? err.message : 'Error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const runDrill = async (scenario: 'TAMPER_CIPHERTEXT' | 'STALE_REPLAY' | 'CONCURRENT_3_BRIDGE_STORM') => {
    setRunningDrill(scenario);
    try {
      const res = await apiClient.simulateAttack(scenario);
      const summary = res.results.map((r) => `${r.outcome}${r.reason ? ` (${r.reason})` : ''}`).join(' · ');
      onNotify('info', 'Security Drill Verified', summary);
      await onAfterAction();
      await loadData();
    } catch (err) {
      onNotify('error', 'Security Drill Failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setRunningDrill(null);
    }
  };

  if (loading && !overview) {
    return <CardSkeleton rows={5} />;
  }

  const isReadOnly = user.role === 'AUDITOR';
  const spec = overview?.cryptoSpec;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Security Center</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Cryptographic envelope controls, replay &amp; tamper telemetry, and operator audit logs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] whitespace-nowrap cursor-pointer self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Events</span>
        </button>
      </div>

      {/* Cryptographic Controls & Public Metadata (zero private keys exposed) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#EDF2FF]">
            <ShieldCheck className="w-4 h-4 text-[#10B981]" />
            <h2 className="text-sm font-semibold">Hybrid Envelope</h2>
          </div>
          <p className="text-xs font-mono text-[#22D3EE]">{spec?.asymmetricAlgorithm}</p>
          <p className="text-xs font-mono text-[#8290AA]">{spec?.symmetricAlgorithm}</p>
          <p className="text-[11px] text-[#8290AA] pt-1">
            Public Key Fingerprint: <span className="font-mono text-[#EDF2FF]">{spec?.publicKeyFingerprint}</span>
          </p>
        </div>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[#EDF2FF]">Replay &amp; Freshness Gate</h2>
          <p className="text-xs text-[#8290AA]">
            Max Packet Age: <span className="font-mono tabular-nums text-[#EDF2FF]">{spec?.freshnessWindowSeconds}s</span>
          </p>
          <p className="text-xs text-[#8290AA]">
            Idempotency Window: <span className="font-mono tabular-nums text-[#EDF2FF]">{spec?.idempotencyTtlSeconds}s</span>
          </p>
          <p className="text-xs text-[#8290AA]">
            Hash Key: <span className="font-mono text-[#22D3EE]">{spec?.idempotencyHash}</span>
          </p>
        </div>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[#EDF2FF]">Event Breakdown</h2>
          <div className="grid grid-cols-2 gap-y-1.5 text-xs">
            <span className="text-[#8290AA]">Tamper Detected</span>
            <span className="text-right font-mono tabular-nums text-[#EF4444]">
              {overview?.summary.TAMPER_DETECTED ?? 0}
            </span>
            <span className="text-[#8290AA]">Replay Rejected</span>
            <span className="text-right font-mono tabular-nums text-[#EF4444]">
              {overview?.summary.REPLAY_REJECTED ?? 0}
            </span>
            <span className="text-[#8290AA]">Duplicate Dropped</span>
            <span className="text-right font-mono tabular-nums text-[#22D3EE]">
              {overview?.summary.DUPLICATE_DROPPED ?? 0}
            </span>
            <span className="text-[#8290AA]">Auth Failures</span>
            <span className="text-right font-mono tabular-nums text-[#EDF2FF]">
              {overview?.summary.AUTH_FAILURE ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* Controlled Adversarial Verification Drills */}
      <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">
              Adversarial Verification Lab
            </h2>
            <p className="text-xs text-[#8290AA]">
              Execute live backend tests against /api/bridge/ingest to verify AEAD tamper rejection, replay freshness, and concurrent bridge idempotency.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isReadOnly || runningDrill !== null}
            onClick={() => runDrill('TAMPER_CIPHERTEXT')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#EF4444] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444]" />
            <span>{runningDrill === 'TAMPER_CIPHERTEXT' ? 'Testing...' : 'Test Tampered Ciphertext'}</span>
          </button>

          <button
            type="button"
            disabled={isReadOnly || runningDrill !== null}
            onClick={() => runDrill('STALE_REPLAY')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#EF4444] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444]" />
            <span>{runningDrill === 'STALE_REPLAY' ? 'Testing...' : 'Test Stale Replay Attack'}</span>
          </button>

          <button
            type="button"
            disabled={isReadOnly || runningDrill !== null}
            onClick={() => runDrill('CONCURRENT_3_BRIDGE_STORM')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#22D3EE] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>
              {runningDrill === 'CONCURRENT_3_BRIDGE_STORM' ? 'Testing...' : 'Test 3-Bridge Duplicate Storm'}
            </span>
          </button>
        </div>
      </section>

      {/* Security Events & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Security Event Log</h2>
          {!overview || overview.events.length === 0 ? (
            <p className="text-xs text-[#8290AA] py-6 text-center border border-dashed border-[#202B40] rounded-lg">
              No security events recorded yet. Run one of the verification drills above to inspect real detection telemetry.
            </p>
          ) : (
            <div className="divide-y divide-[#202B40]/60 max-h-96 overflow-y-auto pr-1">
              {overview.events.map((ev) => (
                <div key={ev.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#EDF2FF]">
                      {ev.eventType} ·{' '}
                      <span
                        className={
                          ev.severity === 'HIGH' || ev.severity === 'CRITICAL'
                            ? 'text-[#EF4444]'
                            : ev.severity === 'MEDIUM'
                            ? 'text-[#22D3EE]'
                            : 'text-[#8290AA]'
                        }
                      >
                        {ev.severity}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[#8290AA]">
                      {new Date(ev.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#8290AA]">{ev.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Operator Audit Trail</h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#8290AA] py-6 text-center border border-dashed border-[#202B40] rounded-lg">
              No audit records yet.
            </p>
          ) : (
            <div className="divide-y divide-[#202B40]/60 max-h-96 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[#22D3EE]">{log.action}</span>
                    <span className="font-mono tabular-nums text-[#8290AA]">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#EDF2FF]">{log.detail}</p>
                  <p className="text-[11px] text-[#8290AA]">
                    {log.actorEmail} · {log.actorRole}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
