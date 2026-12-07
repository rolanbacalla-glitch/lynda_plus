import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Eye, EyeOff, Loader2, Trash2, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getAccountAuthProviderKind } from '../firebase';

interface RemoveAccountModalProps {
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}

const RemoveAccountModal: React.FC<RemoveAccountModalProps> = ({ open, onClose, onDeleted }) => {
  const { currentUser, isDemoMode, isRootAdmin, deleteAccount } = useAuth();
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open || !currentUser || isDemoMode) {
    return null;
  }

  const providerKind = getAccountAuthProviderKind(currentUser);
  const requiresPassword = providerKind === 'password';
  const phraseMatches = confirmPhrase.trim() === 'DELETE';
  const canSubmit = phraseMatches && (!requiresPassword || password.length > 0) && !submitting;

  const formatDeleteError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/invalid-credential')
    ) {
      return 'Incorrect password. Enter your current password and try again.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google verification popup was closed. Complete the confirmation popup to delete your account.';
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Your browser blocked the verification popup. Allow popups for this site and try again.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Too many verification attempts. Wait a minute and try again.';
    }
    if (msg.includes('auth/requires-recent-login')) {
      return 'Please sign out and sign back in, then retry removing your account.';
    }
    return msg || 'Unable to remove account right now. Please try again.';
  };

  const handleClose = () => {
    if (submitting) return;
    setConfirmPhrase('');
    setPassword('');
    setError('');
    onClose();
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError('');
    setSubmitting(true);
    try {
      await deleteAccount(requiresPassword ? password : undefined);
      setConfirmPhrase('');
      setPassword('');
      onDeleted();
    } catch (err) {
      setError(formatDeleteError(err));
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="remove-account-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={handleClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-[var(--sys-radius-sm)] flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <p
                className="text-[11px] font-mono uppercase tracking-wider font-semibold"
                style={{ color: 'var(--sys-danger-fg)' }}
              >
                Permanent Account Removal
              </p>
              <h2
                id="remove-account-title"
                className="text-base font-bold text-[var(--sys-on-surface)]"
              >
                Delete your account permanently?
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-[var(--sys-on-surface-secondary)] space-y-2 leading-relaxed">
          <p>
            This immediately and permanently deletes{' '}
            <strong className="font-mono text-[var(--sys-on-surface)]">{currentUser.email}</strong>{' '}
            and cannot be undone.
          </p>
          <ul className="list-disc list-inside space-y-1 text-[11px]">
            <li>Removes your login credentials and workspace account profile</li>
            <li>Deletes all studies, live study links, responses, sessions, and insights</li>
            <li>Deletes your panellists, tasks, Drive export logs, and AI dry-run records</li>
          </ul>
          {isRootAdmin && (
            <p
              className="p-2.5 rounded-[var(--sys-radius-sm)] border text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--sys-warning-bg)',
                borderColor: 'var(--sys-warning-fg)',
                color: 'var(--sys-warning-fg)',
              }}
            >
              Heads up: this is the workspace Root Administrator email. Deleting it removes all
              your personal records and authentication login.
            </p>
          )}
        </div>

        <form onSubmit={handleConfirm} className="space-y-3.5">
          {requiresPassword ? (
            <div className="space-y-1.5">
              <label
                htmlFor="remove-account-password"
                className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Current password
              </label>
              <div className="relative">
                <input
                  id="remove-account-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  disabled={submitting}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password to verify"
                  className="w-full h-10 pl-3 pr-10 text-xs sys-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
              You will be asked to confirm via Google sign-in before deletion proceeds.
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="remove-account-confirm-phrase"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Type <span className="font-mono text-[var(--sys-on-surface)]">DELETE</span> to confirm
            </label>
            <input
              id="remove-account-confirm-phrase"
              type="text"
              required
              autoComplete="off"
              disabled={submitting}
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder="DELETE"
              className="w-full h-10 px-3 text-xs font-mono sys-input"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--sys-danger-bg)',
                color: 'var(--sys-danger-fg)',
              }}
            >
              {error}
            </div>
          )}

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-[var(--sys-radius-sm)] cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
              style={{ backgroundColor: 'var(--sys-danger-fg)', color: '#ffffff' }}
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Removing Account…' : 'Permanently Delete Account'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default RemoveAccountModal;
