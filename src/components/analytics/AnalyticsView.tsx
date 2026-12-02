import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { AnalyticsResponse } from '../../types/meshpay';
import type { ConsoleTab } from '../layout/ConsoleShell';
import { CardSkeleton } from '../common/Skeleton';

interface AnalyticsViewProps {
  onNavigate: (tab: ConsoleTab) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function AnalyticsView({ onNavigate, onNotify }: AnalyticsViewProps) {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const res = await apiClient.getAnalytics();
      setData(res);
    } catch (err) {
      onNotify('error', 'Analytics Error', err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, []);

  if (loading && !data) {
    return <CardSkeleton rows={5} />;
  }

  const hasTx = (data?.timeline.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Settlement &amp; Mesh Analytics</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Real-time visualizations aggregated directly from SQLite transactions, hops, and bridge uploads.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAnalytics()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] whitespace-nowrap cursor-pointer self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Charts</span>
        </button>
      </div>

      {!hasTx && (
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[#EDF2FF]">No settled transaction telemetry yet</p>
          <p className="text-xs text-[#8290AA]">
            Create a simulated offline payment and flush it through a bridge to populate settlement volume and hop distribution charts.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('composer')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] cursor-pointer"
          >
            Create Simulated Payment
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Volume Over Time */}
        <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Settled Volume Over Time</h2>
            <p className="text-xs text-[#8290AA]">Cumulative INR value committed per time bucket</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.timeline ?? []}>
                <CartesianGrid stroke="#202B40" strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#8290AA" fontSize={11} />
                <YAxis stroke="#8290AA" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1220',
                    borderColor: '#202B40',
                    color: '#EDF2FF',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="volume" stroke="#22D3EE" fill="#22D3EE" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Settled vs Rejected */}
        <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Settled vs. Rejected</h2>
            <p className="text-xs text-[#8290AA]">Transaction outcomes across settlement windows</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.timeline ?? []}>
                <CartesianGrid stroke="#202B40" strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#8290AA" fontSize={11} />
                <YAxis stroke="#8290AA" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1220',
                    borderColor: '#202B40',
                    color: '#EDF2FF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="settled" name="Settled" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rejected" name="Rejected" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Hop Count Distribution */}
        <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Packet Hop Distribution</h2>
            <p className="text-xs text-[#8290AA]">Number of mesh relays traversed before bridge upload</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.hopDistribution ?? []}>
                <CartesianGrid stroke="#202B40" strokeDasharray="3 3" />
                <XAxis dataKey="hops" stroke="#8290AA" fontSize={11} />
                <YAxis stroke="#8290AA" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1220',
                    borderColor: '#202B40',
                    color: '#EDF2FF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Transactions" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Account Balances */}
        <section className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Account Liquidity Distribution</h2>
            <p className="text-xs text-[#8290AA]">Current settled virtual account balances (INR)</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.accountBalances ?? []} layout="vertical">
                <CartesianGrid stroke="#202B40" strokeDasharray="3 3" />
                <XAxis type="number" stroke="#8290AA" fontSize={11} />
                <YAxis type="category" dataKey="vpa" stroke="#8290AA" fontSize={11} width={100} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1220',
                    borderColor: '#202B40',
                    color: '#EDF2FF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="balance" name="Balance (INR)" fill="#22D3EE" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
