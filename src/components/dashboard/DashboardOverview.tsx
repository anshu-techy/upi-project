import { useState } from 'react';
import { Plus, RefreshCw, ArrowUpRight } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { Account, AuthUser, DashboardSummary } from '../../types/meshpay';
import type { ConsoleTab } from '../layout/ConsoleShell';
import { KpiGridSkeleton, CardSkeleton } from '../common/Skeleton';

interface DashboardOverviewProps {
  summary: DashboardSummary | null;
  accounts: Account[];
  user: AuthUser;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: ConsoleTab) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function DashboardOverview({
  summary,
  accounts,
  user,
  loading,
  onRefresh,
  onNavigate,
  onNotify,
}: DashboardOverviewProps) {
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [vpa, setVpa] = useState('');
  const [holderName, setHolderName] = useState('');
  const [initialBalance, setInitialBalance] = useState('1500');
  const [creating, setCreating] = useState(false);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiClient.createAccount({
        vpa: vpa.trim(),
        holderName: holderName.trim(),
        initialBalance: Number(initialBalance),
      });
      onNotify('success', 'Virtual Account Created', `${vpa.trim()} is ready for simulated mesh transfers.`);
      setVpa('');
      setHolderName('');
      setInitialBalance('1500');
      setShowNewAccount(false);
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Account Creation Failed', err instanceof Error ? err.message : 'Unable to create account');
    } finally {
      setCreating(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <KpiGridSkeleton />
        <CardSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Mesh Operations Overview</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Live database metrics across virtual accounts, simulated mesh devices, and bridge settlement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Settled Volume</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#EDF2FF] font-mono tabular-nums">
            ₹{(summary?.settledVolume ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
          <p className="mt-2 text-xs text-[#8290AA] tabular-nums">
            {summary?.settledTransactions ?? 0} settled · {summary?.rejectedTransactions ?? 0} rejected
          </p>
        </div>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Simulated Transactions</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#EDF2FF] font-mono tabular-nums">
            {summary?.totalTransactions ?? 0}
          </p>
          <p className="mt-2 text-xs text-[#8290AA] tabular-nums">
            {summary?.idempotencyCacheSize ?? 0} active idempotency hashes
          </p>
        </div>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Mesh Queue &amp; Nodes</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#22D3EE] font-mono tabular-nums">
            {summary?.pendingPackets ?? 0} pending
          </p>
          <p className="mt-2 text-xs text-[#8290AA] tabular-nums">
            {summary?.connectedDevices ?? 0} virtual devices · {summary?.onlineBridges ?? 0} bridges online
          </p>
        </div>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5">
          <p className="text-xs text-[#8290AA]">Virtual Accounts</p>
          <p className="mt-2 text-2xl font-display font-bold text-[#EDF2FF] font-mono tabular-nums">
            {summary?.totalAccounts ?? accounts.length}
          </p>
          <p className="mt-2 text-xs text-[#8290AA] tabular-nums">
            {summary?.securityAlerts ?? 0} high-severity security alerts
          </p>
        </div>
      </div>

      {/* Main Split: Accounts & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Accounts */}
        <section className="lg:col-span-5 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Virtual Accounts</h2>
              <p className="text-xs text-[#8290AA]">Optimistically locked ledger balances</p>
            </div>
            {user.role !== 'AUDITOR' && (
              <button
                type="button"
                onClick={() => setShowNewAccount((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Account</span>
              </button>
            )}
          </div>

          {showNewAccount && (
            <form onSubmit={handleCreateAccount} className="p-4 rounded-lg bg-[#080B14] border border-[#202B40] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={vpa}
                  onChange={(e) => setVpa(e.target.value)}
                  placeholder="priya@demo"
                  required
                  className="px-3 py-2 text-xs rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] focus:outline-none focus:border-[#8B5CF6]"
                />
                <input
                  type="text"
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Priya Rao"
                  required
                  className="px-3 py-2 text-xs rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  placeholder="Initial INR balance"
                  required
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] font-mono tabular-nums focus:outline-none focus:border-[#8B5CF6]"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {creating ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#202B40] text-xs text-[#8290AA]">
                  <th className="py-2.5 font-medium">VPA</th>
                  <th className="py-2.5 font-medium">Holder</th>
                  <th className="py-2.5 font-medium text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202B40]/60 text-sm">
                {accounts.map((acc) => (
                  <tr key={acc.vpa} className="hover:bg-[#0D1220]/50">
                    <td className="py-2.5 font-mono text-xs text-[#22D3EE]">{acc.vpa}</td>
                    <td className="py-2.5 text-[#EDF2FF]">{acc.holderName}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#10B981]">
                      ₹{acc.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Transactions */}
        <section className="lg:col-span-7 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Recent Settlements</h2>
              <p className="text-xs text-[#8290AA]">Latest packets finalized through bridge ingestion</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#22D3EE] hover:text-[#EDF2FF] transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Full Ledger</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!summary || summary.recentTransactions.length === 0 ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-[#202B40] rounded-lg">
              <p className="text-sm text-[#8290AA]">No simulated transactions settled yet.</p>
              {user.role !== 'AUDITOR' && (
                <button
                  type="button"
                  onClick={() => onNavigate('composer')}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] transition-colors cursor-pointer"
                >
                  Compose First Offline Packet
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#202B40] text-xs text-[#8290AA]">
                    <th className="py-2.5 font-medium">ID</th>
                    <th className="py-2.5 font-medium">Route</th>
                    <th className="py-2.5 font-medium text-right">Amount</th>
                    <th className="py-2.5 font-medium">Bridge</th>
                    <th className="py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202B40]/60 text-xs">
                  {summary.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#0D1220]/50">
                      <td className="py-2.5 font-mono tabular-nums text-[#8290AA]">#{tx.id}</td>
                      <td className="py-2.5 text-[#EDF2FF]">
                        <span className="font-mono">{tx.senderVpa}</span>
                        <span className="mx-1.5 text-[#8290AA]">-&gt;</span>
                        <span className="font-mono">{tx.receiverVpa}</span>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#EDF2FF]">
                        ₹{tx.amount.toFixed(2)}
                      </td>
                      <td className="py-2.5 font-mono text-[#8290AA]">
                        {tx.bridgeNodeId} · {tx.hopCount}h
                      </td>
                      <td className="py-2.5 font-medium">
                        <span className={tx.status === 'SETTLED' ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Recent Network Activity */}
      <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Recent Network Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('mesh')}
            className="text-xs font-medium text-[#22D3EE] hover:text-[#EDF2FF] transition-colors cursor-pointer"
          >
            Open Mesh Topology
          </button>
        </div>

        {!summary || summary.recentEvents.length === 0 ? (
          <p className="text-xs text-[#8290AA] py-4">
            No mesh activity recorded yet. Inject a packet in Payment Composer or run a gossip round.
          </p>
        ) : (
          <div className="divide-y divide-[#202B40]/60">
            {summary.recentEvents.map((evt) => (
              <div key={evt.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-[#22D3EE] shrink-0">{evt.eventType}</span>
                  <span className="text-[#EDF2FF] truncate">{evt.detail}</span>
                </div>
                <span className="font-mono tabular-nums text-[#8290AA] shrink-0">
                  {new Date(evt.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
