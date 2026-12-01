import React, { useEffect, useState } from 'react';
import type { LocalUser } from '../services/localBackend';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import type { CampusThemeTokens } from '../theme';

type AuthTab = 'signin' | 'signup' | 'reset' | 'resetConfirm';

interface AuthModalProps {
  open: boolean;
  user: LocalUser | null;
  isAdmin: boolean;
  themeTokens: CampusThemeTokens;
  onClose: () => void;
  onSignInGoogle: () => Promise<void> | void;
  onSignInApple: () => Promise<void> | void;
  onSignInPassword: (identifier: string, password: string) => Promise<unknown>;
  onSignUpPassword: (opts: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<unknown>;
  onResetPassword: (identifier: string) => Promise<string>;
  onResendVerification: () => Promise<boolean>;
  onRefreshUser: () => Promise<boolean>;
  onSignOut: () => Promise<void> | void;
  providers?: { google: boolean; apple: boolean; emailDelivery: boolean } | null;
  authNotice?: string | null;
  pendingResetToken?: string | null;
  onConfirmPasswordReset?: (token: string, password: string) => Promise<unknown>;
  onClearResetToken?: () => void;
  onClearAuthNotice?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  user,
  isAdmin,
  themeTokens,
  onClose,
  onSignInGoogle,
  onSignInApple,
  onSignInPassword,
  onSignUpPassword,
  onResetPassword,
  onResendVerification,
  onRefreshUser,
  onSignOut,
  providers = null,
  authNotice = null,
  pendingResetToken = null,
  onConfirmPasswordReset,
  onClearResetToken,
  onClearAuthNotice,
}) => {
  const [tab, setTab] = useState<AuthTab>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setStatusMsg(null);
  }, [open, tab]);

  useEffect(() => {
    if (!open || !pendingResetToken) return;
    setResetToken(pendingResetToken);
    setTab('resetConfirm');
  }, [open, pendingResetToken]);

  if (!open) return null;

  const isSignedAccount = Boolean(user && Boolean(user)) && !pendingResetToken;

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await onSignInPassword(identifier, password);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await onSignUpPassword({ username, email, password, displayName });
      setStatusMsg('Account created. Check the verification message below or your inbox.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const message = await onResetPassword(identifier);
      setStatusMsg(message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!onConfirmPasswordReset) {
      setErrorMsg('Password reset is not available right now.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await onConfirmPasswordReset(resetToken, newPassword);
      setStatusMsg('Password updated. Sign in with your new password.');
      setTab('signin');
      setNewPassword('');
      setConfirmPassword('');
      onClearResetToken?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const sent = await onResendVerification();
      setStatusMsg(
        sent
          ? 'Verification email sent. Click the link, then tap Refresh.'
          : 'A verification link was created, but email delivery is not configured. Ask the administrator for the link.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const ok = await onRefreshUser();
      setStatusMsg(ok ? 'Verified! Account recovery is unlocked.' : 'Email is still unverified.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not refresh status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 pointer-events-auto"
    >
      <div
        className={`w-full max-w-[430px] max-h-[90vh] overflow-y-auto rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 sm:p-5 space-y-4`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="auth-modal-title" className="font-display text-lg font-bold leading-tight">
              Campus Account & Sync
            </h2>
            <p className={`text-xs font-semibold ${themeTokens.inkMuted} mt-0.5`}>
              Carry your character, friends, and inbox across phone & desktop.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Signed-in Status Banner */}
        {isSignedAccount && user && (
          <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-extrabold truncate">
                    {user.displayName || user.email || 'Signed In'}
                  </span>
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-amber-500 text-white">
                      <Shield className="w-3 h-3" />
                      Admin
                    </span>
                  )}
                </div>
                {user.email && (
                  <div className={`text-[11px] font-semibold ${themeTokens.inkMuted} truncate`}>
                    {user.email} {user.emailVerified ? '· Verified' : '· Unverified'}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentDanger} cursor-pointer shrink-0`}
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            </div>

          </div>
        )}

        {authNotice && (
          <div
            role="status"
            className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-900 flex items-start gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{authNotice}</span>
            {onClearAuthNotice && (
              <button
                type="button"
                onClick={onClearAuthNotice}
                aria-label="Dismiss notice"
                className="ml-auto shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {isSignedAccount && user && !user.emailVerified && (
          <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2 text-[11px]`}>
            <div className="font-extrabold">Verify your email address</div>
            <p className={`font-semibold ${themeTokens.inkMuted}`}>
              Verification unlocks account recovery and admin privileges for the configured admin email.
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResend()}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-60`}
              >
                <Mail className="w-3 h-3" />
                <span>Send Verification Email</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRefresh()}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${themeTokens.surface} ${themeTokens.border} cursor-pointer disabled:opacity-60`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>I Verified — Refresh</span>
              </button>
            </div>
          </div>
        )}

        {/* Mode Tabs */}
        {!isSignedAccount && (
          <>
            <div
              role="tablist"
              aria-label="Account actions"
              className={`grid grid-cols-3 gap-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-1`}
            >
              {(
                [
                  { id: 'signin', label: 'Sign In' },
                  { id: 'signup', label: 'Create Account' },
                  { id: 'reset', label: 'Reset Pass' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => {
                    setTab(item.id);
                    onClearResetToken?.();
                  }}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    tab === item.id || (tab === 'resetConfirm' && item.id === 'reset')
                      ? themeTokens.accentPrimary
                      : `border border-transparent ${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-800"
              >
                {errorMsg}
              </div>
            )}

            {statusMsg && (
              <div
                role="status"
                className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-900 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            {tab === 'signin' && (
              <form onSubmit={handleSignInSubmit} className="space-y-2.5">
                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Username or Email
                  </span>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. sondre_ntnu or name@email.com"
                    className={`w-full px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/40`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Password
                  </span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className={`w-full px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/40`}
                  />
                </label>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('reset')}
                    className={`text-[11px] font-extrabold ${themeTokens.accentSecondaryText} hover:underline cursor-pointer`}
                  >
                    Forgot password?
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-60`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{busy ? 'Signing In...' : 'Sign In'}</span>
                  </button>
                </div>
              </form>
            )}

            {tab === 'signup' && (
              <form onSubmit={handleSignUpSubmit} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                      Username *
                    </span>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={32}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="sondre_99"
                      className={`w-full px-3 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                      Display Name
                    </span>
                    <input
                      type="text"
                      maxLength={48}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Sondre Solvik"
                      className={`w-full px-3 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Email Address *
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={`w-full px-3 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Password * (min 8 chars)
                  </span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className={`w-full px-3 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-60`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{busy ? 'Creating Account...' : 'Create Campus Account'}</span>
                </button>
              </form>
            )}

            {tab === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-2.5">
                <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
                  Enter your email and we will send a password reset link.
                </p>
                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Email Address
                  </span>
                  <input
                    type="email"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="name@email.com"
                    className={`w-full px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold ${themeTokens.accentSecondary} cursor-pointer disabled:opacity-60`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{busy ? 'Sending Reset Link...' : 'Send Password Reset Email'}</span>
                </button>
              </form>
            )}

            {tab === 'resetConfirm' && (
              <form onSubmit={handleConfirmReset} className="space-y-2.5">
                <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
                  Choose a new password for your campus account. The link works once and expires after 30 minutes.
                </p>
                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    New Password * (min 8 chars)
                  </span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className={`w-full px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted}`}>
                    Confirm Password
                  </span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className={`w-full px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold`}
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTab('signin');
                      onClearResetToken?.();
                    }}
                    className={`text-[11px] font-extrabold ${themeTokens.accentSecondaryText} hover:underline cursor-pointer`}
                  >
                    Back to sign in
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer disabled:opacity-60`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{busy ? 'Updating...' : 'Set New Password'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-current/15" />
              </div>
              <div className="relative flex justify-center">
                <span className={`px-2 text-[10px] font-extrabold ${themeTokens.surface} ${themeTokens.inkMuted}`}>
                  OR CONTINUE WITH
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || providers?.google === false}
                title={providers?.google === false ? 'Google sign-in is not configured on this server' : undefined}
                onClick={async () => {
                  await onSignInGoogle();
                  onClose();
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <span className="w-4 h-4 rounded-full bg-white text-[#4285F4] font-black text-[11px] flex items-center justify-center border border-black/10">
                  G
                </span>
                <span>Google</span>
              </button>
              <button
                type="button"
                disabled={busy || providers?.apple === false}
                title={providers?.apple === false ? 'Apple sign-in is not configured on this server' : undefined}
                onClick={async () => {
                  await onSignInApple();
                  onClose();
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <span className="w-4 h-4 rounded-full bg-black text-white flex items-center justify-center shrink-0" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-current">
                    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                  </svg>
                </span>
                <span>Apple</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
