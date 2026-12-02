import { useEffect, useState } from 'react';
import { ArrowLeft, Lock, Shield, UserPlus } from 'lucide-react';
import { apiClient, setAuthToken } from '../../services/apiClient';
import type { AuthUser, BootstrapStatus } from '../../types/meshpay';

interface AuthPortalProps {
  onAuthenticated: (user: AuthUser) => void;
  onBackToLanding: () => void;
}

export function AuthPortal({ onAuthenticated, onBackToLanding }: AuthPortalProps) {
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [mode, setMode] = useState<'login' | 'register' | 'bootstrap'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'OPERATOR' | 'AUDITOR'>('OPERATOR');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getBootstrapStatus()
      .then((status) => {
        setBootstrap(status);
        if (status.needsAdminSetup) {
          setMode('bootstrap');
        }
      })
      .catch(() => {
        setBootstrap({ needsAdminSetup: false, envPasscodeConfigured: false });
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if ((mode === 'register' || mode === 'bootstrap') && fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (password.length < 8 && !(mode === 'login' && bootstrap?.envPasscodeConfigured)) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      let res: { token: string; user: AuthUser };
      if (mode === 'bootstrap') {
        res = await apiClient.bootstrapAdmin({
          email: email.trim(),
          fullName: fullName.trim(),
          password,
        });
      } else if (mode === 'register') {
        res = await apiClient.register({
          email: email.trim(),
          fullName: fullName.trim(),
          password,
          role,
        });
      } else {
        res = await apiClient.login({
          email: email.trim(),
          password,
        });
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080B14] text-[#EDF2FF] flex flex-col justify-center px-6 py-12">
      <div className="max-w-md w-full mx-auto space-y-6">
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#8290AA] hover:text-[#EDF2FF] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to MeshPay Overview</span>
        </button>

        <div className="bg-[#121A2B] border border-[#202B40] rounded-xl p-7 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-display font-bold text-[#EDF2FF]">
              {mode === 'bootstrap'
                ? 'Initialize Admin Workspace'
                : mode === 'register'
                ? 'Create Operator Account'
                : 'Sign In to MeshPay'}
            </h1>
            <p className="text-sm text-[#8290AA]">
              {mode === 'bootstrap'
                ? 'Claim the initial administrator account for this MeshPay instance. Passwords are salted and hashed via scrypt.'
                : 'Sessions are verified server-side and held exclusively in memory.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#080B14] border border-[#202B40] rounded-lg">
            {bootstrap?.needsAdminSetup && (
              <button
                type="button"
                onClick={() => {
                  setMode('bootstrap');
                  setError(null);
                }}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'bootstrap'
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-[#8290AA] hover:text-[#EDF2FF]'
                }`}
              >
                Admin Setup
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'login' ? 'bg-[#8B5CF6] text-white' : 'text-[#8290AA] hover:text-[#EDF2FF]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'register' ? 'bg-[#8B5CF6] text-white' : 'text-[#8290AA] hover:text-[#EDF2FF]'
              }`}
            >
              Register
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'register' || mode === 'bootstrap') && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#8290AA]">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] placeholder-[#8290AA]/50 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#8290AA]">
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mode === 'login' && bootstrap?.envPasscodeConfigured ? 'admin@meshpay.local' : 'operator@meshpay.org'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] placeholder-[#8290AA]/50 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#8290AA]">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] placeholder-[#8290AA]/50 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-role" className="block text-xs font-medium text-[#8290AA]">
                  Access Role
                </label>
                <select
                  id="auth-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'OPERATOR' | 'AUDITOR')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#080B14] border border-[#202B40] text-[#EDF2FF] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="OPERATOR">Operator (Compose, Gossip, Bridge Sync)</option>
                  <option value="AUDITOR">Auditor (Read-Only Ledger &amp; Security View)</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {mode === 'bootstrap' ? (
                <Shield className="w-4 h-4" />
              ) : mode === 'register' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? 'Verifying...'
                  : mode === 'bootstrap'
                  ? 'Claim Admin & Enter Console'
                  : mode === 'register'
                  ? 'Create Account & Enter'
                  : 'Sign In'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
