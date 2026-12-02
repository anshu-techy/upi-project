import { useState } from 'react';
import {
  LayoutDashboard,
  Send,
  Network,
  Radio,
  ReceiptText,
  ShieldAlert,
  BarChart3,
  LogOut,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import type { AuthUser } from '../../types/meshpay';

export type ConsoleTab =
  | 'overview'
  | 'composer'
  | 'mesh'
  | 'bridge'
  | 'ledger'
  | 'security'
  | 'analytics';

interface ConsoleShellProps {
  user: AuthUser;
  activeTab: ConsoleTab;
  onSelectTab: (tab: ConsoleTab) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: ConsoleTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'composer', label: 'Payment Composer', icon: Send },
  { id: 'mesh', label: 'Mesh Topology', icon: Network },
  { id: 'bridge', label: 'Bridge Sync', icon: Radio },
  { id: 'ledger', label: 'Transaction Ledger', icon: ReceiptText },
  { id: 'security', label: 'Security Center', icon: ShieldAlert },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function ConsoleShell({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}: ConsoleShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#080B14] text-[#EDF2FF] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0D1220] border-r border-[#202B40] shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-[#202B40]">
          <span className="text-lg font-display font-bold tracking-tight text-[#EDF2FF] whitespace-nowrap">
            MeshPay
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#8B5CF6]/15 text-[#EDF2FF] border border-[#8B5CF6]/40'
                    : 'text-[#8290AA] hover:text-[#EDF2FF] hover:bg-[#121A2B] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#22D3EE]' : 'text-[#8290AA]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#202B40] space-y-3">
          <div className="px-2">
            <p className="text-sm font-medium text-[#EDF2FF] truncate">{user.fullName}</p>
            <p className="text-xs text-[#8290AA] truncate">
              {user.email} · {user.role}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#8290AA] hover:text-[#EDF2FF] hover:bg-[#121A2B] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-[#0D1220] border-r border-[#202B40] flex flex-col z-50">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#202B40]">
              <span className="text-lg font-display font-bold text-[#EDF2FF]">MeshPay</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="text-[#8290AA] hover:text-[#EDF2FF]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#8B5CF6]/15 text-[#EDF2FF] border border-[#8B5CF6]/40'
                        : 'text-[#8290AA] hover:text-[#EDF2FF]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#202B40]">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#8290AA] hover:text-[#EDF2FF]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-6 bg-[#080B14]/90 backdrop-blur-md border-b border-[#202B40] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-[#202B40] text-[#8290AA] hover:text-[#EDF2FF]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-[#8290AA] truncate">
              <span>MeshPay</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="text-[#EDF2FF] font-medium">{activeItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role !== 'AUDITOR' && (
              <button
                type="button"
                onClick={() => onSelectTab('composer')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Payment</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
