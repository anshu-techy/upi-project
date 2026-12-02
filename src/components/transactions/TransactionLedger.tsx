import { useEffect, useState } from 'react';
import { Search, Download, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { PaginatedTransactions, Transaction } from '../../types/meshpay';
import { CardSkeleton } from '../common/Skeleton';

interface TransactionLedgerProps {
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function TransactionLedger({ onNotify }: TransactionLedgerProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SETTLED' | 'REJECTED'>('ALL');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedTransactions | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  const fetchTransactions = async (nextPage = page) => {
    setLoading(true);
    try {
      const res = await apiClient.queryTransactions({
        q: query,
        status: statusFilter,
        page: nextPage,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      onNotify('error', 'Ledger Query Failed', err instanceof Error ? err.message : 'Unable to load ledger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTransactions(1);
    setPage(1);
  }, [statusFilter]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void fetchTransactions(1);
  };

  const exportCsv = () => {
    if (!data || data.items.length === 0) return;
    const header = 'id,senderVpa,receiverVpa,amount,status,bridgeNodeId,hopCount,packetHash,settledAt\n';
    const rows = data.items
      .map(
        (t) =>
          `${t.id},${t.senderVpa},${t.receiverVpa},${t.amount.toFixed(2)},${t.status},${t.bridgeNodeId},${t.hopCount},${t.packetHash},${t.settledAt}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meshpay-ledger-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Transaction Ledger</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Immutable settlement ledger indexed by SHA-256 ciphertext idempotency hash.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={!data || data.items.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] disabled:opacity-50 whitespace-nowrap cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download CSV</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <form onSubmit={handleSearch} className="flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8290AA] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search VPA, packet hash, reference, or ID..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] placeholder-[#8290AA]/60 focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] whitespace-nowrap cursor-pointer"
          >
            Search
          </button>
        </form>

        <div className="flex items-center gap-1 p-1 bg-[#080B14] border border-[#202B40] rounded-lg self-start md:self-auto">
          {(['ALL', 'SETTLED', 'REJECTED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[#8290AA] hover:text-[#EDF2FF]'
              }`}
            >
              {status === 'ALL' ? 'All' : status === 'SETTLED' ? 'Settled' : 'Rejected'}
            </button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <CardSkeleton rows={6} />
      ) : !data || data.items.length === 0 ? (
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-medium text-[#EDF2FF]">No matching transactions</p>
          <p className="text-xs text-[#8290AA]">
            Adjust your search filter or flush offline mesh packets from the Bridge Sync view.
          </p>
        </div>
      ) : (
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#202B40] text-xs text-[#8290AA] bg-[#0D1220]">
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Sender</th>
                  <th className="py-3 px-4 font-medium">Receiver</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Bridge</th>
                  <th className="py-3 px-4 font-medium text-right">Hops</th>
                  <th className="py-3 px-4 font-medium text-right">Settled At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202B40]/60 text-xs">
                {data.items.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedTx(tx)}
                    className="hover:bg-[#0D1220]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-[#8290AA]">#{tx.id}</td>
                    <td className="py-3 px-4 font-mono text-[#EDF2FF]">{tx.senderVpa}</td>
                    <td className="py-3 px-4 font-mono text-[#22D3EE]">{tx.receiverVpa}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#EDF2FF]">
                      ₹{tx.amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span className={tx.status === 'SETTLED' ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#8290AA]">{tx.bridgeNodeId}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#8290AA]">
                      {tx.hopCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#8290AA]">
                      {new Date(tx.settledAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-[#202B40] flex items-center justify-between text-xs text-[#8290AA]">
            <span className="tabular-nums">
              Page {data.page} of {data.totalPages} · {data.total} total record(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  const next = page - 1;
                  setPage(next);
                  void fetchTransactions(next);
                }}
                className="p-1.5 rounded border border-[#202B40] hover:border-[#8B5CF6] disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void fetchTransactions(next);
                }}
                className="p-1.5 rounded border border-[#202B40] hover:border-[#8B5CF6] disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Detail Drawer */}
      {selectedTx && (
        <div className="bg-[#121A2B] border border-[#8B5CF6]/50 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-semibold text-[#EDF2FF]">
                Transaction #{selectedTx.id} Cryptographic Receipt
              </h2>
              <p className="text-xs text-[#8290AA]">
                {selectedTx.senderVpa} -&gt; {selectedTx.receiverVpa} · ₹{selectedTx.amount.toFixed(2)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTx(null)}
              className="text-[#8290AA] hover:text-[#EDF2FF] cursor-pointer"
              aria-label="Close detail"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#080B14] border border-[#202B40] space-y-2">
              <p className="text-[#8290AA]">Idempotency Ciphertext Hash (SHA-256)</p>
              <p className="font-mono text-[#22D3EE] break-all">{selectedTx.packetHash}</p>
              {selectedTx.reference && (
                <>
                  <p className="text-[#8290AA] pt-2">Payment Reference</p>
                  <p className="font-mono text-[#EDF2FF]">{selectedTx.reference}</p>
                </>
              )}
            </div>
            <div className="p-3.5 rounded-lg bg-[#080B14] border border-[#202B40] space-y-2">
              <div className="flex justify-between">
                <span className="text-[#8290AA]">Signed Offline At</span>
                <span className="font-mono tabular-nums text-[#EDF2FF]">
                  {new Date(selectedTx.signedAt).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8290AA]">Settled Online At</span>
                <span className="font-mono tabular-nums text-[#EDF2FF]">
                  {new Date(selectedTx.settledAt).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8290AA]">Bridge &amp; Hops</span>
                <span className="font-mono text-[#EDF2FF]">
                  {selectedTx.bridgeNodeId} · {selectedTx.hopCount} hop(s)
                </span>
              </div>
              {selectedTx.failureReason && (
                <div className="flex justify-between text-[#EF4444]">
                  <span>Failure Reason</span>
                  <span className="font-mono">{selectedTx.failureReason}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
