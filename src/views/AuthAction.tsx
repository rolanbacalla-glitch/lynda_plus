import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { auth, reloadCurrentUser } from '../firebase';
import BrandMark from '../components/BrandMark';

const AuthAction: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const mode = searchParams.get('mode') || '';
  const oobCode = searchParams.get('oobCode') || '';

  const [status, setStatus] = useState<'loading' | 'success' | 'reset-form' | 'error'>('loading');
  const [message, setMessage] = useState('Confirming your secure verification link...');
  const [resetEmail, setResetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submittingReset, setSubmittingReset] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!oobCode || !mode) {
        setStatus('error');
        setMessage('This link is missing required verification parameters. Request a fresh email from Sign In.');
        return;
      }

      if (mode === 'verifyEmail') {
        try {
          await applyActionCode(auth, oobCode);
          await reloadCurrentUser().catch(() => null);
          if (!cancelled) {
            setStatus('success');
            setMessage('Your email address has been verified. You can now enter your LyndaPlus workspace.');
          }
        } catch (err) {
          if (!cancelled) {
            const raw = err instanceof Error ? err.message : '';
            setStatus('error');
            setMessage(
              raw.includes('expired') || raw.includes('invalid-action-code')
                ? 'This verification link has expired or was already used. Sign in to resend a fresh link.'
                : 'Unable to verify your email with this link. Please try requesting a new verification email.'
            );
          }
        }
        return;
      }

      if (mode === 'resetPassword') {
        try {
          const email = await verifyPasswordResetCode(auth, oobCode);
          if (!cancelled) {
            setResetEmail(email);
            setStatus('reset-form');
            setMessage(`Choose a new password for ${email}.`);
          }
        } catch {
          if (!cancelled) {
            setStatus('error');
            setMessage('This password reset link is invalid or has expired. Please request a new reset email.');
          }
        }
        return;
      }

      setStatus('error');
      setMessage('Unsupported verification action. Please return to Sign In.');
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [mode, oobCode]);

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setMessage('Please enter a new password of at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage('Passwords do not match.');
      return;
    }
    setSubmittingReset(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('success');
      setMessage('Your password has been updated. You can now sign in with your new password.');
    } catch {
      setStatus('error');
      setMessage('Unable to reset password with this link. It may have expired.');
    } finally {
      setSubmittingReset(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full rounded-[var(--sys-radius-lg)] sys-surface-lowest p-8 space-y-6 text-center">
        <div className="flex justify-center">
          <Link to="/" className="no-underline">
            <BrandMark size="md" />
          </Link>
        </div>

        {status === 'loading' && (
          <div className="py-6 space-y-3">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-[var(--sys-primary)]" />
            <h1 className="text-lg font-bold text-[var(--sys-on-surface)]">Verifying your link</h1>
            <p className="text-sm text-[var(--sys-on-surface-secondary)]">{message}</p>
          </div>
        )}

        {status === 'success' && (
          <div className="py-4 space-y-4">
            <CheckCircle2
              className="w-10 h-10 mx-auto"
              style={{ color: 'var(--sys-success-fg)' }}
            />
            <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">
              {mode === 'resetPassword' ? 'Password Updated' : 'Email Verified'}
            </h1>
            <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
              {message}
            </p>
            <button
              type="button"
              onClick={() => navigate(auth.currentUser?.emailVerified ? '/dashboard' : '/login?verified=1')}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-sm sys-btn-primary cursor-pointer"
            >
              <span>
                {auth.currentUser?.emailVerified ? 'Open Workspace' : 'Continue to Sign In'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {status === 'reset-form' && (
          <form onSubmit={handleResetSubmit} className="space-y-4 text-left">
            <div className="text-center space-y-1">
              <KeyRound className="w-8 h-8 mx-auto text-[var(--sys-primary)]" />
              <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">Set New Password</h1>
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                Account: <span className="font-mono">{resetEmail}</span>
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new-pw" className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                New Password
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-10 px-3 text-sm sys-input"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="confirm-pw" className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                Confirm New Password
              </label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 px-3 text-sm sys-input"
              />
            </div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">{message}</p>
            <button
              type="submit"
              disabled={submittingReset}
              className="w-full min-h-[42px] px-5 py-2.5 text-sm sys-btn-primary cursor-pointer disabled:opacity-50"
            >
              {submittingReset ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        {status === 'error' && (
          <div className="py-4 space-y-4">
            <AlertCircle
              className="w-10 h-10 mx-auto"
              style={{ color: 'var(--sys-danger-fg)' }}
            />
            <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">Verification Link Issue</h1>
            <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
              {message}
            </p>
            <Link
              to="/login"
              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-sm sys-btn-primary no-underline"
            >
              <span>Return to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default AuthAction;
