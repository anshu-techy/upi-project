import { useState } from 'react';
import { Send, CheckCircle2, Radio, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { Account, AuthUser, VirtualDevice } from '../../types/meshpay';
import type { ConsoleTab } from '../layout/ConsoleShell';

interface PaymentComposerProps {
  accounts: Account[];
  devices: VirtualDevice[];
  user: AuthUser;
  onAfterAction: () => Promise<void>;
  onNavigate: (tab: ConsoleTab) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function PaymentComposer({
  accounts,
  devices,
  user,
  onAfterAction,
  onNavigate,
  onNotify,
}: PaymentComposerProps) {
  const [senderVpa, setSenderVpa] = useState(accounts[0]?.vpa ?? 'alice@demo');
  const [receiverVpa, setReceiverVpa] = useState(accounts[1]?.vpa ?? 'bob@demo');
  const [amount, setAmount] = useState('500');
  const [reference, setReference] = useState('coffee-kiosk-b2');
  const [demoPin, setDemoPin] = useState('1234');
  const [startDevice, setStartDevice] = useState(devices[0]?.deviceId ?? 'phone-alice');
  const [ttl, setTtl] = useState('5');
  const [submitting, setSubmitting] = useState(false);
  const [simStepLoading, setSimStepLoading] = useState(false);

  const [lastPacket, setLastPacket] = useState<{
    packetId: string;
    packetHash: string;
    ciphertextPreview: string;
    ttl: number;
    injectedAt: string;
    stage: 'INJECTED' | 'GOSSIPED' | 'FLUSHED';
    gossipTransfers?: number;
    flushSummary?: string;
  } | null>(null);

  const [formError, setFormError] = useState<string | null>(null);

  const isReadOnly = user.role === 'AUDITOR';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (senderVpa === receiverVpa) {
      setFormError('Sender and receiver accounts must be different.');
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 500000) {
      setFormError('Amount must be between ₹0.01 and ₹500,000.');
      return;
    }
    if (!/^\d{4,6}$/.test(demoPin.trim())) {
      setFormError('Demo authorization code must be 4 to 6 digits (never use a real UPI PIN).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.sendDemoPacket({
        senderVpa,
        receiverVpa,
        amount: parsedAmount,
        pin: demoPin.trim(),
        ttl: Number(ttl),
        startDevice,
        reference: reference.trim() || undefined,
      });
      setLastPacket({
        ...res,
        stage: 'INJECTED',
      });
      onNotify('success', 'Encrypted Packet Injected', `Packet ${res.packetId.slice(0, 8)} queued at ${res.injectedAt}.`);
      await onAfterAction();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create packet';
      setFormError(msg);
      onNotify('error', 'Packet Creation Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickGossip = async () => {
    setSimStepLoading(true);
    try {
      const r = await apiClient.gossipOnce();
      setLastPacket((prev) =>
        prev ? { ...prev, stage: 'GOSSIPED', gossipTransfers: r.transfers } : prev
      );
      onNotify('info', 'Gossip Round Complete', `${r.transfers} packet transfer(s) across mesh peers.`);
      await onAfterAction();
    } catch (err) {
      onNotify('error', 'Gossip Failed', err instanceof Error ? err.message : 'Error running gossip');
    } finally {
      setSimStepLoading(false);
    }
  };

  const handleQuickFlush = async () => {
    setSimStepLoading(true);
    try {
      const r = await apiClient.flushBridges();
      const summary = r.results.map((x) => `${x.bridgeNode}: ${x.outcome}`).join(' · ');
      setLastPacket((prev) =>
        prev ? { ...prev, stage: 'FLUSHED', flushSummary: summary || 'No packets on bridges' } : prev
      );
      onNotify('success', 'Bridge Sync Executed', `${r.uploadsAttempted} upload attempt(s) processed.`);
      await onAfterAction();
    } catch (err) {
      onNotify('error', 'Bridge Sync Failed', err instanceof Error ? err.message : 'Error syncing bridges');
    } finally {
      setSimStepLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Offline Payment Composer</h1>
        <p className="text-sm text-[#8290AA] mt-1">
          Build a simulated payment instruction, encrypt it with the server&apos;s RSA-2048 + AES-256-GCM hybrid
          envelope, and inject it into an offline mesh device.
        </p>
      </div>

      {isReadOnly && (
        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-4 flex items-center gap-3 text-xs text-[#8290AA]">
          <ShieldAlert className="w-4 h-4 text-[#22D3EE] shrink-0" />
          <span>Auditor role has read-only access. Sign in as an Operator or Admin to inject packets.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-[#121A2B] border border-[#202B40] rounded-xl p-6 space-y-5"
        >
          {formError && (
            <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#FCA5A5]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="sender-vpa" className="block text-xs font-medium text-[#8290AA]">
                Sender Account
              </label>
              <select
                id="sender-vpa"
                value={senderVpa}
                onChange={(e) => setSenderVpa(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono focus:outline-none focus:border-[#8B5CF6]"
              >
                {accounts.map((a) => (
                  <option key={a.vpa} value={a.vpa}>
                    {a.vpa} (₹{a.balance.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="receiver-vpa" className="block text-xs font-medium text-[#8290AA]">
                Receiver Account
              </label>
              <select
                id="receiver-vpa"
                value={receiverVpa}
                onChange={(e) => setReceiverVpa(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono focus:outline-none focus:border-[#8B5CF6]"
              >
                {accounts.map((a) => (
                  <option key={a.vpa} value={a.vpa}>
                    {a.vpa} (₹{a.balance.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tx-amount" className="block text-xs font-medium text-[#8290AA]">
                Amount (INR)
              </label>
              <input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono tabular-nums focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-pin" className="block text-xs font-medium text-[#8290AA]">
                Demo Auth Code
              </label>
              <input
                id="demo-pin"
                type="password"
                maxLength={6}
                value={demoPin}
                onChange={(e) => setDemoPin(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono tabular-nums focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="packet-ttl" className="block text-xs font-medium text-[#8290AA]">
                Max Hop TTL
              </label>
              <select
                id="packet-ttl"
                value={ttl}
                onChange={(e) => setTtl(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono tabular-nums focus:outline-none focus:border-[#8B5CF6]"
              >
                {[2, 3, 4, 5, 6, 8].map((val) => (
                  <option key={val} value={val}>
                    {val} hops
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tx-reference" className="block text-xs font-medium text-[#8290AA]">
                Optional Reference
              </label>
              <input
                id="tx-reference"
                type="text"
                maxLength={64}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                disabled={isReadOnly}
                placeholder="e.g. merchant-stall-04"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="origin-device" className="block text-xs font-medium text-[#8290AA]">
                Origin Offline Device
              </label>
              <select
                id="origin-device"
                value={startDevice}
                onChange={(e) => setStartDevice(e.target.value)}
                disabled={isReadOnly}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] font-mono focus:outline-none focus:border-[#8B5CF6]"
              >
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.deviceId} ({d.zone})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-[#8290AA]">
            Security reminder: Demo Auth Code is hashed locally for simulation realism. Never enter a real
            banking or UPI PIN.
          </p>

          <button
            type="submit"
            disabled={submitting || isReadOnly}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Encrypting & Injecting...' : 'Encrypt & Inject Packet'}</span>
          </button>
        </form>

        {/* Packet Lifecycle Panel */}
        <div className="lg:col-span-5 bg-[#121A2B] border border-[#202B40] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-display font-semibold text-[#EDF2FF]">Packet Lifecycle Inspector</h2>
            <p className="text-xs text-[#8290AA] mt-0.5">
              Track cryptographic sealing, mesh propagation, and bridge settlement.
            </p>
          </div>

          {!lastPacket ? (
            <div className="py-10 px-4 text-center border border-dashed border-[#202B40] rounded-lg space-y-2">
              <p className="text-sm text-[#EDF2FF]">Awaiting Packet Creation</p>
              <p className="text-xs text-[#8290AA]">
                Submit the form to generate a fresh UUID nonce, AES-256-GCM payload, and RSA-2048 wrapped key.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-[#080B14] border border-[#202B40] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#8290AA]">Packet ID</span>
                  <span className="font-mono text-[#22D3EE]">{lastPacket.packetId.slice(0, 12)}...</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8290AA]">SHA-256 Idempotency Hash</span>
                  <span className="font-mono text-[#EDF2FF]">{lastPacket.packetHash.slice(0, 14)}...</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#8290AA]">Injected Device</span>
                  <span className="font-mono text-[#EDF2FF]">
                    {lastPacket.injectedAt} · TTL {lastPacket.ttl}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#202B40]">
                  <p className="text-[#8290AA] mb-1">Ciphertext Wire Preview</p>
                  <p className="font-mono text-[11px] text-[#8290AA] break-all">
                    {lastPacket.ciphertextPreview}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5 text-[#10B981]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>01. Encrypted &amp; injected at {lastPacket.injectedAt}</span>
                </div>
                <div
                  className={`flex items-center gap-2.5 ${
                    lastPacket.stage === 'GOSSIPED' || lastPacket.stage === 'FLUSHED'
                      ? 'text-[#10B981]'
                      : 'text-[#8290AA]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    02. Mesh gossip propagation{' '}
                    {lastPacket.gossipTransfers != null ? `(${lastPacket.gossipTransfers} transfers)` : '(pending)'}
                  </span>
                </div>
                <div
                  className={`flex items-center gap-2.5 ${
                    lastPacket.stage === 'FLUSHED' ? 'text-[#10B981]' : 'text-[#8290AA]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    03. Bridge uplink &amp; settlement{' '}
                    {lastPacket.flushSummary ? `(${lastPacket.flushSummary})` : '(pending)'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={simStepLoading}
                  onClick={handleQuickGossip}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] hover:border-[#22D3EE] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>Run Gossip Round</span>
                </button>
                <button
                  type="button"
                  disabled={simStepLoading}
                  onClick={handleQuickFlush}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Sync Bridges</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('mesh')}
                  className="px-3 py-2 text-xs font-medium text-[#22D3EE] hover:text-[#EDF2FF] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Inspect Topology
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
