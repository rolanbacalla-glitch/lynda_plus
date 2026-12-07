import React, { useEffect, useState } from 'react';
import { X, Check, Cloud, CreditCard, ExternalLink, Loader2, Ticket } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { createCheckoutSession, openBillingPortal } from '../services/billingService';
import { normalizeVoucherCode, redeemVoucherCode } from '../services/adminService';

interface BuyCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPurchase: (amount: number) => void;
  userEmail?: string;
}

const CREDIT_PACKS = [
  {
    id: 'quick',
    amount: 5,
    price: '£19',
    rate: '£3.80 / hr',
    label: 'Single Study Pack',
    desc: 'Covers 5 hours of live recording & transcript synthesis.',
    featured: false,
  },
  {
    id: 'team',
    amount: 20,
    price: '£69',
    rate: '£3.45 / hr',
    label: 'Sprint Research Pack',
    desc: 'Ideal for weekly continuous discovery and highlight reels.',
    featured: true,
  },
  {
    id: 'scale',
    amount: 100,
    price: '£299',
    rate: '£2.99 / hr',
    label: 'Quarterly Scale Pack',
    desc: 'Best value for multi-squad research operations.',
    featured: false,
  },
];

const BuyCreditsModal: React.FC<BuyCreditsModalProps> = ({
  isOpen,
  onClose,
  onPurchase,
  userEmail,
}) => {
  if (!isOpen) return null;

  return (
    <BuyCreditsModalContent
      onClose={onClose}
      onPurchase={onPurchase}
      userEmail={userEmail}
    />
  );
};

const BuyCreditsModalContent: React.FC<Omit<BuyCreditsModalProps, 'isOpen'>> = ({
  onClose,
  onPurchase,
  userEmail,
}) => {
  const { isDemoMode, signInWithGoogle } = useAuth();
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [isPortalLoading, setIsPortalLoading] = useState(false);
  const [voucherInput, setVoucherInput] = useState('');
  const [redeemingVoucher, setRedeemingVoucher] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isBusy = busyPackId !== null || isPortalLoading || redeemingVoucher;

  const handleRedeemVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      setErrorMessage('Sign in with a verified account to redeem voucher codes.');
      return;
    }
    if (!voucherInput.trim()) return;
    setRedeemingVoucher(true);
    setErrorMessage(null);
    setStatusMessage('Validating voucher code…');
    try {
      const result = await redeemVoucherCode(voucherInput);
      setVoucherInput('');
      if (result.rewardType === 'Hours') {
        onPurchase(result.rewardValue);
        setStatusMessage(
          `Voucher ${result.code} applied! +${result.rewardValue} synthesis hours added to your workspace.`
        );
      } else if (result.rewardType === 'PercentOff') {
        setStatusMessage(
          `Voucher ${result.code} redeemed (${result.rewardValue}% discount recorded). Contact your workspace admin for invoice application.`
        );
      } else {
        setStatusMessage(
          `Voucher ${result.code} redeemed (${result.rewardValue}-day plan upgrade unlocked).`
        );
      }
    } catch (err) {
      setStatusMessage(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to redeem voucher code.'
      );
    } finally {
      setRedeemingVoucher(false);
    }
  };

  const handleSelectPack = async (packId: string, amount: number) => {
    if (isDemoMode) {
      setErrorMessage(
        'Billing and credit top-ups are disabled in Demo Preview (12.4h sandbox pool resets on exit).'
      );
      return;
    }
    setBusyPackId(packId);
    setErrorMessage(null);
    setStatusMessage('Preparing your checkout session…');

    try {
      const result = await createCheckoutSession(packId, userEmail);
      if (result.mode === 'live' && result.url) {
        setStatusMessage(result.message);
        window.location.assign(result.url);
        return;
      }

      onPurchase(amount);
      setStatusMessage(
        `${result.message} (+${amount} synthesis hours added to your workspace.)`
      );
    } catch (err) {
      setStatusMessage(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to start checkout. Please try again shortly.'
      );
    } finally {
      setBusyPackId(null);
    }
  };

  const handleOpenPortal = async () => {
    if (isDemoMode) {
      setErrorMessage('Sign in with Google to manage workspace billing.');
      return;
    }
    setIsPortalLoading(true);
    setErrorMessage(null);
    setStatusMessage('Connecting to the billing portal…');

    try {
      const result = await openBillingPortal(userEmail);
      if (result.mode === 'live' && result.url) {
        setStatusMessage(result.message);
        window.location.assign(result.url);
        return;
      }

      setStatusMessage(result.message);
    } catch (err) {
      setStatusMessage(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to open the billing portal. Please try again shortly.'
      );
    } finally {
      setIsPortalLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="credits-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-2xl rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] shadow-xl overflow-hidden">
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2
                id="credits-modal-title"
                className="text-xl font-bold text-[var(--sys-on-surface)]"
              >
                Add Synthesis Hours
              </h2>
              <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
                Credits apply immediately to transcription, Privacy Shield redaction, and thematic synthesis.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-10 h-10 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {isDemoMode && (
            <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-primary-container)]/50 border border-[var(--sys-primary)]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[var(--sys-on-surface)]">
                  Demo Sandbox Pool (12.4h)
                </p>
                <p className="text-[var(--sys-on-surface-secondary)]">
                  Credit packs and billing checkout are disabled in Demo Preview and reset on exit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signInWithGoogle().catch(() => undefined)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
            {CREDIT_PACKS.map((pack) => {
              const isPackBusy = busyPackId === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  disabled={isDemoMode || isBusy}
                  onClick={() => handleSelectPack(pack.id, pack.amount)}
                  className={`text-left p-5 rounded-[var(--sys-radius-md)] border transition-colors flex flex-col justify-between gap-4 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    pack.featured
                      ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                      : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:border-[var(--sys-outline)]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{pack.label}</span>
                      {isPackBusy ? (
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        pack.featured && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-2xl font-bold font-mono">+{pack.amount} hrs</p>
                    <p className="text-xs opacity-80">
                      {pack.price} · {pack.rate}
                    </p>
                  </div>
                  <p className="text-xs leading-relaxed opacity-85">{pack.desc}</p>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleRedeemVoucher}
            className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-on-surface-secondary)] shrink-0">
              <Ticket className="w-4 h-4 text-[var(--sys-primary)]" aria-hidden="true" />
              <span>Voucher Code</span>
            </div>
            <input
              type="text"
              value={voucherInput}
              disabled={isDemoMode || isBusy}
              onChange={(e) => setVoucherInput(normalizeVoucherCode(e.target.value))}
              placeholder="Enter promo code (e.g. LAUNCH25)"
              aria-label="Voucher code"
              className="flex-1 px-3 py-1.5 text-xs font-mono tracking-wider sys-input disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isDemoMode || isBusy || voucherInput.length < 3}
              className="px-3.5 py-1.5 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {redeemingVoucher ? 'Applying…' : 'Redeem'}
            </button>
          </form>

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)] px-4 py-3 text-xs text-[var(--sys-on-surface)]"
            >
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-[var(--sys-radius-md)] bg-[var(--sys-danger-container,rgba(220,38,38,0.1))] border border-[var(--sys-danger-fg,#dc2626)] px-4 py-3 text-xs text-[var(--sys-danger-fg,#dc2626)]"
            >
              {errorMessage}
            </div>
          )}

          <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--sys-on-surface-tertiary)]">
            <span className="inline-flex items-center gap-2 text-[var(--sys-on-surface-secondary)] font-medium">
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              Unused hours roll over across billing cycles
            </span>
            <button
              type="button"
              disabled={isDemoMode || isBusy}
              onClick={handleOpenPortal}
              className="inline-flex items-center gap-1.5 text-[var(--sys-primary)] font-semibold hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed self-start sm:self-auto"
            >
              <span>Manage Billing</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BuyCreditsModal;
