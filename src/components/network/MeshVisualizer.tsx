import { useState } from 'react';
import { RefreshCw, Radio, Trash2, Send, Wifi, WifiOff } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { AuthUser, MeshState, VirtualDevice } from '../../types/meshpay';

interface MeshVisualizerProps {
  meshState: MeshState | null;
  user: AuthUser;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const MESH_EDGES: Array<[string, string]> = [
  ['phone-alice', 'phone-stranger1'],
  ['phone-alice', 'phone-stranger2'],
  ['phone-stranger1', 'phone-stranger2'],
  ['phone-stranger1', 'phone-stranger3'],
  ['phone-stranger2', 'phone-stranger3'],
  ['phone-stranger3', 'phone-bridge'],
  ['phone-stranger3', 'phone-bridge-2'],
  ['phone-stranger1', 'phone-bridge'],
  ['phone-stranger2', 'phone-bridge-2'],
];

export function MeshVisualizer({ meshState, user, onRefresh, onNotify }: MeshVisualizerProps) {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('phone-alice');
  const [busy, setBusy] = useState(false);
  const [activePulse, setActivePulse] = useState<'gossip' | 'flush' | null>(null);

  const devices = meshState?.devices ?? [];
  const selectedDevice: VirtualDevice | undefined =
    devices.find((d) => d.deviceId === selectedDeviceId) ?? devices[0];

  const isReadOnly = user.role === 'AUDITOR';

  const triggerInjectSample = async () => {
    setBusy(true);
    try {
      const res = await apiClient.sendDemoPacket({
        senderVpa: 'alice@demo',
        receiverVpa: 'bob@demo',
        amount: 125,
        pin: '1234',
        ttl: 5,
        startDevice: 'phone-alice',
        reference: 'mesh-sim-sample',
      });
      onNotify('success', 'Packet Injected', `Packet ${res.packetId.slice(0, 8)} queued on phone-alice.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Inject Failed', err instanceof Error ? err.message : 'Unable to inject packet');
    } finally {
      setBusy(false);
    }
  };

  const triggerGossip = async () => {
    setBusy(true);
    setActivePulse('gossip');
    try {
      const r = await apiClient.gossipOnce();
      onNotify('info', 'Mesh Gossip Round', `${r.transfers} peer transfer(s) executed.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Gossip Failed', err instanceof Error ? err.message : 'Unable to run gossip');
    } finally {
      setTimeout(() => setActivePulse(null), 900);
      setBusy(false);
    }
  };

  const triggerFlush = async () => {
    setBusy(true);
    setActivePulse('flush');
    try {
      const r = await apiClient.flushBridges();
      const settledCount = r.results.filter((x) => x.outcome === 'SETTLED').length;
      const dupCount = r.results.filter((x) => x.outcome === 'DUPLICATE_DROPPED').length;
      const failCount = r.results.filter((x) => x.outcome === 'UPLOAD_FAILED').length;
      onNotify(
        failCount > 0 ? 'info' : 'success',
        'Bridge Sync Complete',
        `${r.uploadsAttempted} attempted · ${settledCount} settled · ${dupCount} duplicates dropped${failCount > 0 ? ` · ${failCount} failed` : ''}`
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Bridge Sync Failed', err instanceof Error ? err.message : 'Error flushing bridges');
    } finally {
      setTimeout(() => setActivePulse(null), 900);
      setBusy(false);
    }
  };

  const triggerReset = async () => {
    setBusy(true);
    try {
      await apiClient.resetMesh();
      onNotify('info', 'Mesh Cleared', 'Device packet queues and idempotency cache reset.');
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Reset Failed', err instanceof Error ? err.message : 'Error resetting mesh');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMode = async (deviceId: string, mode: 'bridge' | 'offline' | 'simulated_outage') => {
    setBusy(true);
    try {
      await apiClient.toggleDeviceInternet(deviceId, mode);
      onNotify('info', 'Device Connectivity Updated', `${deviceId} switched to ${mode.replace('_', ' ')}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', 'Toggle Failed', err instanceof Error ? err.message : 'Unable to update device');
    } finally {
      setBusy(false);
    }
  };

  const deviceMap = new Map(devices.map((d) => [d.deviceId, d]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">Interactive Mesh Topology</h1>
          <p className="text-sm text-[#8290AA] mt-1">
            Simulated BLE peer-to-peer packet propagation from offline basement zones to 4G/5G bridge relays.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy || isReadOnly}
            onClick={triggerInjectSample}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#8B5CF6] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span>Inject Sample Packet</span>
          </button>
          <button
            type="button"
            disabled={busy || isReadOnly}
            onClick={triggerGossip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EDF2FF] hover:border-[#22D3EE] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Run Gossip Round</span>
          </button>
          <button
            type="button"
            disabled={busy || isReadOnly}
            onClick={triggerFlush}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Sync Bridges</span>
          </button>
          <button
            type="button"
            disabled={busy || isReadOnly}
            onClick={triggerReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#121A2B] border border-[#202B40] text-[#EF4444] hover:border-[#EF4444]/60 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Reset Mesh</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* SVG Network Graph */}
        <div className="lg:col-span-8 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[#8290AA] mb-3">
            <span>
              Basement Offline Zone · BLE Mesh Relay · Outdoor Bridge Uplinks
            </span>
            <span className="font-mono tabular-nums">
              Cache: {meshState?.idempotencyCacheSize ?? 0} hashes
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 860 440"
              className="w-full h-auto min-w-[600px] rounded-lg bg-[#080B14] border border-[#202B40]"
              role="img"
              aria-label="MeshPay virtual device topology map"
            >
              {/* Zone Backdrops */}
              <rect x="20" y="20" width="540" height="400" rx="12" fill="#0D1220" stroke="#202B40" strokeDasharray="4 4" />
              <text x="38" y="46" fill="#8290AA" fontSize="11" fontFamily="JetBrains Mono, monospace">
                OFFLINE BASEMENT / SUBWAY MESH (NO INTERNET)
              </text>

              <rect x="580" y="20" width="260" height="400" rx="12" fill="#0D1220" stroke="#202B40" />
              <text x="598" y="46" fill="#22D3EE" fontSize="11" fontFamily="JetBrains Mono, monospace">
                BRIDGE UPLINK ZONE (4G / 5G)
              </text>

              {/* Edges */}
              {MESH_EDGES.map(([aId, bId]) => {
                const a = deviceMap.get(aId);
                const b = deviceMap.get(bId);
                if (!a || !b) return null;
                const activeTraffic = a.packetCount > 0 || b.packetCount > 0;
                return (
                  <g key={`${aId}-${bId}`}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={
                        activePulse === 'gossip' && activeTraffic
                          ? '#22D3EE'
                          : activeTraffic
                          ? '#8B5CF6'
                          : '#202B40'
                      }
                      strokeWidth={activeTraffic ? 2 : 1.25}
                      strokeOpacity={activeTraffic ? 0.8 : 0.7}
                      strokeDasharray={activePulse === 'gossip' ? '6 4' : undefined}
                    />
                  </g>
                );
              })}

              {/* Bridge to Settlement Core Uplinks */}
              {devices
                .filter((d) => d.hasInternet)
                .map((bridge) => (
                  <line
                    key={`uplink-${bridge.deviceId}`}
                    x1={bridge.x}
                    y1={bridge.y}
                    x2={790}
                    y2={255}
                    stroke={bridge.simulatedOffline ? '#EF4444' : activePulse === 'flush' ? '#10B981' : '#22D3EE'}
                    strokeWidth={bridge.packetCount > 0 ? 2.2 : 1.2}
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                ))}

              {/* Settlement Core Node */}
              <g transform="translate(790, 255)">
                <rect x="-36" y="-28" width="72" height="56" rx="10" fill="#121A2B" stroke="#10B981" strokeWidth="1.5" />
                <text x="0" y="-4" textAnchor="middle" fill="#EDF2FF" fontSize="10" fontWeight="600">
                  Ledger
                </text>
                <text x="0" y="12" textAnchor="middle" fill="#10B981" fontSize="9" fontFamily="JetBrains Mono, monospace">
                  CORE API
                </text>
              </g>

              {/* Device Nodes */}
              {devices.map((d) => {
                const isSelected = d.deviceId === selectedDevice?.deviceId;
                const strokeColor = d.hasInternet
                  ? d.simulatedOffline
                    ? '#EF4444'
                    : '#22D3EE'
                  : d.packetCount > 0
                  ? '#8B5CF6'
                  : '#202B40';

                return (
                  <g
                    key={d.deviceId}
                    transform={`translate(${d.x}, ${d.y})`}
                    onClick={() => setSelectedDeviceId(d.deviceId)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle r="38" fill="none" stroke="#8B5CF6" strokeWidth="1.5" strokeOpacity="0.6" />
                    )}
                    <rect
                      x="-54"
                      y="-28"
                      width="108"
                      height="56"
                      rx="10"
                      fill="#121A2B"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    <text
                      x="0"
                      y="-7"
                      textAnchor="middle"
                      fill="#EDF2FF"
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {d.deviceId}
                    </text>
                    <text
                      x="0"
                      y="9"
                      textAnchor="middle"
                      fill={d.hasInternet ? (d.simulatedOffline ? '#EF4444' : '#22D3EE') : '#8290AA'}
                      fontSize="10"
                    >
                      {d.hasInternet
                        ? d.simulatedOffline
                          ? 'Outage'
                          : '4G Bridge'
                        : 'Offline BLE'}
                    </text>
                    {d.packetCount > 0 && (
                      <g transform="translate(46, -24)">
                        <circle r="11" fill="#8B5CF6" />
                        <text
                          x="0"
                          y="4"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="10"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {d.packetCount}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected Device Inspector */}
        <div className="lg:col-span-4 bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-5">
          {selectedDevice ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-[#22D3EE]">{selectedDevice.deviceId}</p>
                  <h2 className="text-lg font-display font-semibold text-[#EDF2FF] mt-0.5">
                    {selectedDevice.label}
                  </h2>
                  <p className="text-xs text-[#8290AA] mt-0.5">
                    {selectedDevice.zone} · Battery {selectedDevice.batteryPct}%
                  </p>
                </div>
                {selectedDevice.hasInternet && !selectedDevice.simulatedOffline ? (
                  <Wifi className="w-5 h-5 text-[#22D3EE] shrink-0" />
                ) : (
                  <WifiOff className="w-5 h-5 text-[#8290AA] shrink-0" />
                )}
              </div>

              <div className="space-y-2 border-t border-[#202B40] pt-4">
                <p className="text-xs font-medium text-[#8290AA]">Connectivity Mode</p>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => handleToggleMode(selectedDevice.deviceId, 'offline')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      !selectedDevice.hasInternet
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-[#EDF2FF]'
                        : 'bg-[#080B14] border-[#202B40] text-[#8290AA] hover:text-[#EDF2FF]'
                    }`}
                  >
                    Offline BLE
                  </button>
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => handleToggleMode(selectedDevice.deviceId, 'bridge')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      selectedDevice.hasInternet && !selectedDevice.simulatedOffline
                        ? 'bg-[#22D3EE]/20 border-[#22D3EE] text-[#EDF2FF]'
                        : 'bg-[#080B14] border-[#202B40] text-[#8290AA] hover:text-[#EDF2FF]'
                    }`}
                  >
                    4G Bridge
                  </button>
                  <button
                    type="button"
                    disabled={busy || isReadOnly}
                    onClick={() => handleToggleMode(selectedDevice.deviceId, 'simulated_outage')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      selectedDevice.hasInternet && selectedDevice.simulatedOffline
                        ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#EDF2FF]'
                        : 'bg-[#080B14] border-[#202B40] text-[#8290AA] hover:text-[#EDF2FF]'
                    }`}
                  >
                    Outage
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#202B40] pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#EDF2FF]">Held Packet Queue</span>
                  <span className="font-mono tabular-nums text-[#8290AA]">
                    {selectedDevice.packetCount} packet(s)
                  </span>
                </div>

                {selectedDevice.packets.length === 0 ? (
                  <p className="text-xs text-[#8290AA] py-4 border border-dashed border-[#202B40] rounded-lg text-center">
                    No packets cached on this device.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {selectedDevice.packets.map((p) => (
                      <div
                        key={p.packetId}
                        className="p-3 rounded-lg bg-[#080B14] border border-[#202B40] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[#22D3EE]">{p.packetId.slice(0, 12)}...</span>
                          <span className="font-mono tabular-nums text-[#EDF2FF]">
                            TTL {p.ttlRemaining} · {p.hopCount} hops
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8290AA] font-mono tabular-nums">
                          Received {new Date(p.receivedAt).toLocaleTimeString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-[#8290AA]">Select a device node to inspect its packet queue.</p>
          )}
        </div>
      </div>
    </div>
  );
}
