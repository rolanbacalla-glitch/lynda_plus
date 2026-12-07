import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../contexts/ThemeContext';
import GoogleSignInButton from '../components/GoogleSignInButton';

type AuthMode = 'signin' | 'signup';

const Login: React.FC = () => {
  const [searchParams] = useSearchParams();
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

  const auth = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const selectedPlan = searchParams.get('plan');

  // Visiting /login while in Demo Mode exits and resets the demo sandbox
  useEffect(() => {
    if (auth.isDemoMode) {
      void auth.logout();
    }
  }, [auth]);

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
      return 'Too many failed attempts. Please wait a moment and try again.';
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
      } else {
        await auth.signInWithEmail(trimmedEmail, password);
      }
      navigate('/dashboard');
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(getFriendlyErrorMessage(errorMessage));
    } finally {
      setLoading(false);
    }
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
      window.sessionStorage.setItem('lyndaplus_pre_demo_theme', theme);
      await auth.loginAsDemo();
      navigate('/dashboard');
    } catch (err: unknown) {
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

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--sys-radius-sm)] sys-btn-secondary cursor-pointer"
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-[var(--sys-on-surface)]">
              {mode === 'signin' ? 'Sign in to LyndaPlus' : 'Create your LyndaPlus account'}
            </h1>
            {selectedPlan && (
              <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-xs font-medium text-[var(--sys-primary)] capitalize">
                Selected plan: {selectedPlan}
              </p>
            )}
            <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
              {mode === 'signin'
                ? 'Access your research studies, session recordings, and synthesis workspace.'
                : 'Start running privacy-shielded user research with zero-PII synthesis.'}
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
                <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
              </button>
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
      </main>
    </div>
  );
};

export default Login;
