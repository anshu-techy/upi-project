import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastContainer, type ToastItem } from './components/common/ToastContainer';
import { LandingPage } from './components/landing/LandingPage';
import { AuthPortal } from './components/auth/AuthPortal';
import { ConsoleShell, type ConsoleTab } from './components/layout/ConsoleShell';
import { DashboardOverview } from './components/dashboard/DashboardOverview';
import { PaymentComposer } from './components/payments/PaymentComposer';
import { MeshVisualizer } from './components/network/MeshVisualizer';
import { BridgeSyncView } from './components/network/BridgeSyncView';
import { TransactionLedger } from './components/transactions/TransactionLedger';
import { SecurityCenter } from './components/security/SecurityCenter';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { apiClient, setAuthToken } from './services/apiClient';
import type { Account, AuthUser, DashboardSummary, MeshState } from './types/meshpay';

type AppView = 'landing' | 'auth' | 'console';

function MeshPayApp() {
  const [view, setView] = useState<AppView>('landing');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [meshState, setMeshState] = useState<MeshState | null>(null);
  const [loadingConsole, setLoadingConsole] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshConsoleData = useCallback(async () => {
    if (!user) return;
    setLoadingConsole(true);
    try {
      const [sum, accs, mesh] = await Promise.all([
        apiClient.getDashboardSummary(),
        apiClient.getAccounts(),
        apiClient.getMeshState(),
      ]);
      setSummary(sum);
      setAccounts(accs);
      setMeshState(mesh);
    } catch (err) {
      notify('error', 'Sync Error', err instanceof Error ? err.message : 'Unable to fetch console data');
    } finally {
      setLoadingConsole(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (view === 'console' && user) {
      void refreshConsoleData();

      const es = new EventSource('/api/events/stream');
      es.onmessage = () => {
        void refreshConsoleData();
      };
      return () => {
        es.close();
      };
    }
  }, [view, user, refreshConsoleData]);

  const handleLaunchConsole = () => {
    if (user) {
      setView('console');
    } else {
      setView('auth');
    }
  };

  const handleAuthenticated = (authedUser: AuthUser) => {
    setUser(authedUser);
    setView('console');
    notify('success', `Signed in as ${authedUser.fullName}`, `Role: ${authedUser.role}`);
  };

  const handleLogout = async () => {
    try {
      await apiClient.logout();
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setUser(null);
    setSummary(null);
    setView('landing');
    notify('info', 'Signed Out', 'In-memory session token cleared.');
  };

  return (
    <>
      {view === 'landing' && <LandingPage onLaunchConsole={handleLaunchConsole} />}

      {view === 'auth' && (
        <AuthPortal
          onAuthenticated={handleAuthenticated}
          onBackToLanding={() => setView('landing')}
        />
      )}

      {view === 'console' && user && (
        <ConsoleShell
          user={user}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={handleLogout}
        >
          {activeTab === 'overview' && (
            <DashboardOverview
              summary={summary}
              accounts={accounts}
              user={user}
              loading={loadingConsole}
              onRefresh={refreshConsoleData}
              onNavigate={setActiveTab}
              onNotify={notify}
            />
          )}

          {activeTab === 'composer' && (
            <PaymentComposer
              accounts={accounts}
              devices={meshState?.devices ?? []}
              user={user}
              onAfterAction={refreshConsoleData}
              onNavigate={setActiveTab}
              onNotify={notify}
            />
          )}

          {activeTab === 'mesh' && (
            <MeshVisualizer
              meshState={meshState}
              user={user}
              onRefresh={refreshConsoleData}
              onNotify={notify}
            />
          )}

          {activeTab === 'bridge' && (
            <BridgeSyncView
              user={user}
              onAfterAction={refreshConsoleData}
              onNotify={notify}
            />
          )}

          {activeTab === 'ledger' && <TransactionLedger onNotify={notify} />}

          {activeTab === 'security' && (
            <SecurityCenter
              user={user}
              onAfterAction={refreshConsoleData}
              onNotify={notify}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView onNavigate={setActiveTab} onNotify={notify} />
          )}
        </ConsoleShell>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MeshPayApp />
    </ErrorBoundary>
  );
}
