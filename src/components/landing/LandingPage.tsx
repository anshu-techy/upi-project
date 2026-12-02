import { useState } from 'react';
import { ArrowRight, ShieldCheck, Radio, Lock, Server, Layers, Check } from 'lucide-react';

interface LandingPageProps {
  onLaunchConsole: () => void;
}

export function LandingPage({ onLaunchConsole }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [archImgFailed, setArchImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#080B14] text-[#EDF2FF]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#080B14]/90 backdrop-blur-md border-b border-[#202B40]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-display font-bold tracking-tight text-[#EDF2FF] whitespace-nowrap shrink-0"
          >
            MeshPay
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#8290AA]">
            <a href="#workflow" className="hover:text-[#EDF2FF] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#architecture" className="hover:text-[#EDF2FF] transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <a href="#security" className="hover:text-[#EDF2FF] transition-colors whitespace-nowrap shrink-0">
              Security Model
            </a>
            <a href="#limitations" className="hover:text-[#EDF2FF] transition-colors whitespace-nowrap shrink-0">
              Scope & Limits
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onLaunchConsole}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Console
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-medium text-[#22D3EE] tracking-wide">
                  Mesh-Routed Deferred Settlement Simulation · Educational Architecture
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-[#EDF2FF] leading-[1.1]"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Payments that keep moving, even when connectivity doesn&apos;t.
                </h1>
                <p className="text-base text-[#8290AA] leading-relaxed max-w-xl">
                  MeshPay demonstrates how encrypted payment packets can be created offline, forwarded
                  across nearby peer devices via simulated Bluetooth mesh gossip, and settled atomically
                  when any bridge node regains internet connectivity.
                </p>
              </div>

              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onLaunchConsole}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Open Simulation Console</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#architecture"
                    className="px-4 py-3 text-sm font-medium text-[#EDF2FF] hover:text-[#22D3EE] transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspect Architecture
                  </a>
                </div>

                <p className="text-xs text-[#8290AA] leading-relaxed border-t border-[#202B40] pt-4">
                  Simulation notice: This platform models offline packet transport and server-side
                  idempotent settlement for technical evaluation. Ordinary UPI bank transfers require
                  authorized NPCI / issuer rails or hardware-backed pre-funded wallets.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-[#202B40] bg-[#121A2B]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_mesh_network_1796226562597.jpg"
                    alt="Isometric visualization of offline mesh devices forwarding encrypted payment packets to a cellular bridge tower"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#121A2B] to-[#0D1220]">
                    <Radio className="w-10 h-10 text-[#22D3EE] mb-3" />
                    <p className="text-sm font-medium text-[#EDF2FF]">Peer-to-Peer Mesh Relay Topology</p>
                    <p className="text-xs text-[#8290AA] mt-1">Offline packet encapsulation to 4G/5G bridge uplink</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column summary strip below hero */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#202B40] rounded-xl bg-[#121A2B] divide-y sm:divide-y-0 sm:divide-x divide-[#202B40]">
            <div className="p-5">
              <p className="text-xs text-[#8290AA]">Envelope Encryption</p>
              <p className="mt-1.5 text-lg font-display font-semibold text-[#EDF2FF] font-mono tabular-nums">
                RSA-2048 + AES-256
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#8290AA]">Deduplication Key</p>
              <p className="mt-1.5 text-lg font-display font-semibold text-[#EDF2FF] font-mono tabular-nums">
                SHA-256 Ciphertext
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#8290AA]">Replay Freshness Window</p>
              <p className="mt-1.5 text-lg font-display font-semibold text-[#EDF2FF] font-mono tabular-nums">
                24 Hours Bounded
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#8290AA]">Settlement Guarantee</p>
              <p className="mt-1.5 text-lg font-display font-semibold text-[#EDF2FF] font-mono tabular-nums">
                ACID + Optimistic Lock
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="border-t border-[#202B40] bg-[#0D1220]/60 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-medium text-[#8B5CF6]">Transport Lifecycle</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#EDF2FF]" style={{ textWrap: 'balance' }}>
                Four deterministic stages from basement checkout to ledger finality
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                {
                  step: '01. Encrypt Offline',
                  title: 'Hybrid Packet Sealing',
                  body: 'Sender constructs a signed PaymentInstruction with a unique UUID nonce and timestamp, then seals it using a one-time AES-256-GCM key wrapped by the server RSA-2048 OAEP public key.',
                },
                {
                  step: '02. Mesh Gossip',
                  title: 'TTL-Bounded Forwarding',
                  body: 'Nearby offline nodes exchange held packets over simulated BLE peers. Intermediates read only routing headers (packetId, TTL) while decrementing hop counts.',
                },
                {
                  step: '03. Bridge Uplink',
                  title: 'Concurrent Bridge Flush',
                  body: 'When any carrier device regains 4G/5G signal, it POSTs queued packets to /api/bridge/ingest. Multiple bridges may deliver the identical packet simultaneously.',
                },
                {
                  step: '04. Atomic Settle',
                  title: 'Idempotent Ledger Commit',
                  body: 'The backend atomically claims the SHA-256 ciphertext hash, verifies AEAD tag integrity and freshness, and debits/credits accounts inside a single database transaction.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="bg-[#121A2B] border border-[#202B40] rounded-xl p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <p className="text-xs font-mono text-[#22D3EE]">{item.step}</p>
                    <h3 className="text-lg font-display font-semibold text-[#EDF2FF]">{item.title}</h3>
                    <p className="text-sm text-[#8290AA] leading-relaxed">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Architecture & Security */}
        <section id="architecture" className="border-t border-[#202B40] py-20">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-[#202B40] bg-[#121A2B]">
                {!archImgFailed ? (
                  <img
                    src="/src/assets/images/architecture_vault_node_1796226563542.jpg"
                    alt="Hardware security module cross-section illustrating cryptographic packet verification"
                    referrerPolicy="no-referrer"
                    onError={() => setArchImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#121A2B]">
                    <Lock className="w-10 h-10 text-[#8B5CF6] mb-3" />
                    <p className="text-sm font-medium text-[#EDF2FF]">Hybrid Cryptographic Enclave</p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-6" id="security">
              <div>
                <p className="text-xs font-medium text-[#22D3EE]">Defense in Depth</p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-[#EDF2FF]">
                  Built to survive untrusted relays, packet tampering, and duplicate storms
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
                  <div className="flex items-center gap-2 text-[#EDF2FF]">
                    <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                    <h3 className="text-sm font-semibold">Tamper-Evident AEAD</h3>
                  </div>
                  <p className="text-xs text-[#8290AA] leading-relaxed">
                    AES-256-GCM authentication tags reject any single-bit modification introduced by
                    malicious relay devices before decryption completes.
                  </p>
                </div>

                <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
                  <div className="flex items-center gap-2 text-[#EDF2FF]">
                    <Layers className="w-4 h-4 text-[#8B5CF6]" />
                    <h3 className="text-sm font-semibold">Ciphertext-Hash Idempotency</h3>
                  </div>
                  <p className="text-xs text-[#8290AA] leading-relaxed">
                    Deduplication hashes the immutable encrypted blob rather than mutable outer packetId
                    headers, stopping concurrent multi-bridge double settlement.
                  </p>
                </div>

                <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
                  <div className="flex items-center gap-2 text-[#EDF2FF]">
                    <Server className="w-4 h-4 text-[#22D3EE]" />
                    <h3 className="text-sm font-semibold">Optimistic Account Versioning</h3>
                  </div>
                  <p className="text-xs text-[#8290AA] leading-relaxed">
                    Every virtual account maintains a monotonic version field inside ACID SQL transactions
                    so concurrent debits can never drift balances.
                  </p>
                </div>

                <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-5 space-y-2">
                  <div className="flex items-center gap-2 text-[#EDF2FF]">
                    <Lock className="w-4 h-4 text-[#8B5CF6]" />
                    <h3 className="text-sm font-semibold">Replay & Skew Protection</h3>
                  </div>
                  <p className="text-xs text-[#8290AA] leading-relaxed">
                    Signed timestamps are validated against a bounded freshness window and clock-skew cap,
                    rejecting replayed packets immediately.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Honest Scope & Limitations */}
        <section id="limitations" className="border-t border-[#202B40] bg-[#0D1220]/60 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-xs font-medium text-[#22D3EE]">Engineering Transparency</p>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-[#EDF2FF]">
                  What deferred mesh settlement cannot guarantee without hardware wallets
                </h2>
                <p className="text-sm text-[#8290AA] leading-relaxed">
                  Without an online bank check or a pre-funded secure element (such as UPI Lite), an
                  offline receiver cannot verify the sender&apos;s balance at handoff time, and a malicious
                  sender could sign conflicting offline packets before any bridge reaches the ledger.
                </p>
              </div>
              <div className="lg:col-span-5 space-y-2.5 text-xs text-[#8290AA]">
                <div className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  <span>Real RSA-2048 OAEP + AES-256-GCM encryption &amp; tamper detection</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  <span>Real SQLite ACID persistence, idempotency gate &amp; optimistic locking</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  <span>Simulated BLE mesh transport &amp; virtual demo accounts (no real bank rails)</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#202B40] py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#8290AA]">
          <p>MeshPay · Offline Payment Mesh &amp; Deferred Settlement Simulation</p>
          <div className="flex items-center gap-6">
            <a href="#workflow" className="hover:text-[#EDF2FF] transition-colors">
              Workflow
            </a>
            <a href="#architecture" className="hover:text-[#EDF2FF] transition-colors">
              Architecture
            </a>
            <button
              type="button"
              onClick={onLaunchConsole}
              className="text-[#22D3EE] hover:text-[#EDF2FF] transition-colors cursor-pointer"
            >
              Open Console
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
