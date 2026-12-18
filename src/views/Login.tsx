import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../contexts/ThemeContext';
import GoogleSignInButton from '../components/GoogleSignInButton';
import RemoveAccountModal from '../components/RemoveAccountModal';

type AuthMode = 'signin' | 'signup';

const Login: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: AuthMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isRemoveAccountOpen, setIsRemoveAccountOpen] = useState(false);

  const auth = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const selectedPlan = searchParams.get('plan');

  const enteringDemoRef = useRef(false);

  const isPendingVerification = Boolean(
    auth.currentUser && !auth.isDemoMode && !auth.currentUser.emailVerified
  );

  const { isDemoMode, logout } = auth;

  // Visiting /login while already in Demo Mode exits and resets the demo sandbox
  // (skipped when the user just clicked "Preview Demo Workspace" on this page)
  useEffect(() => {
    if (isDemoMode && !enteringDemoRef.current) {
      void logout();
    }
  }, [isDemoMode, logout]);

  // Redirect already-verified real users straight to the workspace
  useEffect(() => {
    if (
      auth.currentUser &&
      !auth.isDemoMode &&
      auth.currentUser.emailVerified &&
      searchParams.get('verified') !== '1'
    ) {
      navigate('/dashboard', { replace: true });
    }
  }, [auth.currentUser, auth.isDemoMode, navigate, searchParams]);

  // Countdown timer for verification email resend button
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  // Handle redirect back from Firebase email verification link (?verified=1)
  useEffect(() => {
    if (searchParams.get('verified') !== '1') return;
    let cancelled = false;

    const confirmVerification = async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (auth.currentUser && !auth.isDemoMode) {
        setCheckingVerification(true);
        try {
          const verified = await auth.refreshAuthUser();
          if (cancelled) return;
          if (verified) {
            navigate('/dashboard', { replace: true });
            return;
          }
        } catch {
          // Fall through to notice below
        } finally {
          if (!cancelled) setCheckingVerification(false);
        }
      }

      setNotice('Email verified! Sign in below to access your approved workspace.');
      setMode('signin');
      setSearchParams({}, { replace: true });
    };

    void confirmVerification();
    return () => {
      cancelled = true;
    };
  }, [searchParams, auth, navigate, setSearchParams]);

  // Handle redirect after complete account removal (?accountDeleted=1)
  useEffect(() => {
    if (searchParams.get('accountDeleted') !== '1') return;
    let cancelled = false;
    const notifyDeleted = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setNotice('Your account and all associated workspace data have been permanently removed.');
      setError('');
      setMode('signin');
      setSearchParams({}, { replace: true });
    };
    void notifyDeleted();
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams]);

  const getFriendlyErrorMessage = (message: string) => {
    if (message.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in popup was closed before finishing. Try again or preview the Demo Workspace below.';
    }
    if (message.includes('auth/popup-blocked')) {
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    }
    if (message.includes('auth/unauthorized-domain')) {
      return 'Google sign-in is not enabled on this domain yet. Please use Demo Workspace below or contact support@lyndaplus.co.uk.';
    }
    if (message.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In to access your workspace.';
    }
    if (
      message.includes('auth/invalid-credential') ||
      message.includes('auth/wrong-password') ||
      message.includes('auth/user-not-found')
    ) {
      return 'Invalid email or password. Double-check your credentials or reset your password.';
    }
    if (message.includes('auth/weak-password')) {
      return 'Please choose a stronger password with at least 8 characters.';
    }
    if (message.includes('auth/invalid-email')) {
      return 'Please enter a valid work email address.';
    }
    if (message.includes('auth/operation-not-allowed')) {
      return 'Email & password sign-in is not enabled in Firebase Authentication yet. Enable the Email/Password provider in Firebase Console or continue with Google.';
    }
    if (message.includes('auth/too-many-requests')) {
      return 'Too many attempts. Please wait a minute before trying again.';
    }
    return message || 'Unable to authenticate right now. Please try again.';
  };

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid work email address.');
      return;
    }

    if (mode === 'signup') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    try {
      setLoading(true);
      if (mode === 'signup') {
        await auth.signUpWithEmail(trimmedEmail, password, fullName.trim() || undefined);
        setNotice(
          `Verification link sent to ${trimmedEmail}. Click the link in your email to approve your account.`
        );
        setResendCooldown(60);
      } else {
        const user = await auth.signInWithEmail(trimmedEmail, password);
        if (user.emailVerified) {
          navigate('/dashboard');
        } else {
          setNotice(
            'Your account requires email verification before entering the workspace. Click the link sent to your inbox or resend it below.'
          );
        }
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(getFriendlyErrorMessage(errorMessage));
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    setError('');
    setNotice('');
    setCheckingVerification(true);
    try {
      const verified = await auth.refreshAuthUser();
      if (verified) {
        navigate('/dashboard', { replace: true });
      } else {
        setError(
          'Your email address is not verified yet. Open the verification email in your inbox (check spam/junk), click the approval link, then try again.'
        );
      }
    } catch (err: unknown) {
      setError(getFriendlyErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setNotice('');
    setResendingEmail(true);
    try {
      await auth.resendVerificationEmail();
      setNotice(
        `A fresh verification link has been sent to ${auth.currentUser?.email || 'your email'}.`
      );
      setResendCooldown(60);
    } catch (err: unknown) {
      setError(getFriendlyErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSignOutPending = async () => {
    setError('');
    setNotice('');
    await auth.logout();
    setPassword('');
    setConfirmPassword('');
    setSearchParams({}, { replace: true });
  };

  const handlePasswordReset = async () => {
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter your work email above first, then click Forgot password.');
      return;
    }
    try {
      setLoading(true);
      await auth.requestPasswordReset(trimmedEmail);
      setNotice(`Password reset instructions have been sent to ${trimmedEmail}.`);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(getFriendlyErrorMessage(errorMessage));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setError('');
      setNotice('');
      setLoading(true);
      await auth.signInWithGoogle();
      navigate('/dashboard');
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(getFriendlyErrorMessage(errorMessage));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccess = async () => {
    try {
      setError('');
      setNotice('');
      setLoading(true);
      enteringDemoRef.current = true;
      window.sessionStorage.setItem('lyndaplus_pre_demo_theme', theme);
      await auth.loginAsDemo();
      navigate('/dashboard');
    } catch (err: unknown) {
      enteringDemoRef.current = false;
      setError(getFriendlyErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]">
      {/* Minimal Top Bar */}
      <header className="h-16 px-6 md:px-10 flex items-center justify-between border-b border-[var(--sys-outline-variant)]">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--sys-on-surface)] no-underline hover:text-[var(--sys-primary)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>LyndaPlus</span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            to="/guide"
            className="text-xs font-medium text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] no-underline whitespace-nowrap"
          >
            How-To Guide
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--sys-radius-sm)] sys-btn-secondary cursor-pointer"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        {isPendingVerification ? (
          <div className="w-full max-w-md space-y-6">
            <div className="space-y-2">
              <div className="w-12 h-12 rounded-[var(--sys-radius-md)] bg-[var(--sys-primary-container)] text-[var(--sys-primary)] flex items-center justify-center mb-3">
                <MailCheck className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-bold text-[var(--sys-on-surface)]">
                Verify your email address
              </h1>
              <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                Your account must be verified via the email link before workspace access is approved.
              </p>
            </div>

            <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
              <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2 text-xs text-[var(--sys-on-surface-secondary)]">
                <p className="font-semibold text-[var(--sys-on-surface)]">
                  Verification link sent to:{' '}
                  <span className="font-mono text-[var(--sys-primary)]">
                    {auth.currentUser?.email}
                  </span>
                </p>
                <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                  <li>Open your inbox (or spam/junk folder) for the LyndaPlus verification email.</li>
                  <li>Click the verification link to approve your account.</li>
                  <li>Return here and click the button below to enter your workspace.</li>
                </ol>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--sys-danger-bg)',
                    color: 'var(--sys-danger-fg)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--sys-success-bg)',
                    color: 'var(--sys-success-fg)',
                  }}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={checkingVerification}
                  onClick={() => void handleCheckVerification()}
                  className="w-full min-h-[44px] px-5 py-2.5 text-sm sys-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {checkingVerification ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>
                    {checkingVerification ? 'Checking Verification...' : "I've Verified — Continue"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={resendingEmail || resendCooldown > 0}
                  onClick={() => void handleResendVerification()}
                  className="w-full min-h-[42px] px-5 py-2 text-xs sys-btn-secondary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {resendingEmail && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {resendCooldown > 0
                      ? `Resend Verification Link (${resendCooldown}s)`
                      : 'Resend Verification Link'}
                  </span>
                </button>
              </div>

              <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setIsRemoveAccountOpen(true)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--sys-danger-fg)] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Unverified Account</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOutPending()}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out &amp; switch</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md space-y-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-[var(--sys-on-surface)]">
                {mode === 'signin' ? 'Sign in to LyndaPlus' : 'Create your LyndaPlus account'}
              </h1>
              {selectedPlan && (
                <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--sys-radius-xs)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-xs font-medium text-[var(--sys-primary)] capitalize">
                  Selected plan: {selectedPlan}
                </p>
              )}
              <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                {mode === 'signin'
                  ? 'Access your research studies, session recordings, and synthesis workspace.'
                  : 'Create an account and confirm your email link to activate your research workspace.'}
              </p>
            </div>

            <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
              {/* Sign In / Create Account Switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1 p-1 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => handleModeChange('signin')}
                  className={`min-h-[38px] text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                      : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => handleModeChange('signup')}
                  className={`min-h-[38px] text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                      : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--sys-danger-bg)',
                    color: 'var(--sys-danger-fg)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--sys-success-bg)',
                    color: 'var(--sys-success-fg)',
                  }}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
              )}

              {/* Email & Password Form */}
              <form onSubmit={handleEmailSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                    >
                      Full name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      autoComplete="name"
                      maxLength={80}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full h-11 px-3.5 text-sm sys-input"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                  >
                    Work email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.co.uk"
                    className="w-full h-11 px-3.5 text-sm sys-input"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                    >
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handlePasswordReset()}
                        className="text-xs font-medium text-[var(--sys-primary)] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' ? 8 : undefined}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                      className="w-full h-11 pl-3.5 pr-11 text-sm sys-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                    >
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full h-11 px-3.5 text-sm sys-input"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] px-5 py-2.5 text-sm sys-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{mode === 'signin' ? 'Sign In' : 'Create Account & Send Link'}</span>
                </button>

                {mode === 'signup' && (
                  <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] text-center leading-relaxed">
                    We&apos;ll email you a verification link. Workspace access unlocks once your email is confirmed.
                  </p>
                )}
              </form>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-[var(--sys-outline-variant)]" />
                <span className="px-3 text-xs text-[var(--sys-on-surface-tertiary)]">
                  or continue with
                </span>
                <div className="flex-1 border-t border-[var(--sys-outline-variant)]" />
              </div>

              <div className="space-y-3">
                <GoogleSignInButton
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  label={
                    loading
                      ? 'Connecting Google...'
                      : mode === 'signup'
                        ? 'Sign up with Google'
                        : 'Sign in with Google'
                  }
                />

                <button
                  type="button"
                  onClick={handleDemoAccess}
                  disabled={loading}
                  className="w-full min-h-[44px] px-5 py-2.5 text-sm sys-btn-secondary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Preview Demo Workspace</span>
                </button>
                <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] text-center">
                  Ephemeral sandbox with sample studies — resets all changes automatically on exit.
                </p>
              </div>

              <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs text-[var(--sys-on-surface-secondary)]">
                <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0 mt-0.5" />
                <span>
                  Google Drive tokens are held strictly in browser memory for your active session and never written to local storage.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>

      <RemoveAccountModal
        open={isRemoveAccountOpen}
        onClose={() => setIsRemoveAccountOpen(false)}
        onDeleted={() => {
          setIsRemoveAccountOpen(false);
          setPassword('');
          setConfirmPassword('');
          setError('');
          setNotice('Your account and all associated workspace data have been permanently removed.');
          setMode('signin');
          setSearchParams({}, { replace: true });
        }}
      />
    </div>
  );
};

export default Login;
