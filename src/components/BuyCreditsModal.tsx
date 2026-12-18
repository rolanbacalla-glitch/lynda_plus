import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Cloud,
  CreditCard,
  ExternalLink,
  Loader2,
  Plus,
  ShieldCheck,
  Shuffle,
  Ticket,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  createCheckoutSession,
  fetchBillingStatus,
  openBillingPortal,
  type BillingStatusResult,
} from '../services/billingService';
import {
  createVoucher,
  generateRandomVoucherCode,
  normalizeVoucherCode,
  redeemVoucherCode,
  type VoucherRewardType,
} from '../services/adminService';

interface BuyCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPurchase: (amount: number) => void;
  onSetPool?: (hours: number) => Promise<void>;
  currentHours?: number;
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

const OWNER_QUICK_GRANTS = [25, 100, 500, 1000, 10000] as const;

const BuyCreditsModal: React.FC<BuyCreditsModalProps> = ({
  isOpen,
  onClose,
  onPurchase,
  onSetPool,
  currentHours,
  userEmail,
}) => {
  if (!isOpen) return null;

  return (
    <BuyCreditsModalContent
      onClose={onClose}
      onPurchase={onPurchase}
      onSetPool={onSetPool}
      currentHours={currentHours}
      userEmail={userEmail}
    />
  );
};

const BuyCreditsModalContent: React.FC<Omit<BuyCreditsModalProps, 'isOpen'>> = ({
  onClose,
  onPurchase,
  onSetPool,
  currentHours = 0,
  userEmail,
}) => {
  const { isDemoMode, isAdmin, isRootAdmin, signInWithGoogle } = useAuth();
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [isPortalLoading, setIsPortalLoading] = useState(false);
  const [isOwnerUpdating, setIsOwnerUpdating] = useState(false);
  const [ownerPoolDraft, setOwnerPoolDraft] = useState<string | null>(null);
  const [pendingLowerPool, setPendingLowerPool] = useState<number | null>(null);
  const [voucherInput, setVoucherInput] = useState('');
  const [redeemingVoucher, setRedeemingVoucher] = useState(false);
  const [showVoucherGenerator, setShowVoucherGenerator] = useState(false);
  const [genCode, setGenCode] = useState('');
  const [genRewardType, setGenRewardType] = useState<VoucherRewardType>('Hours');
  const [genRewardValue, setGenRewardValue] = useState('25');
  const [genMaxRedemptions, setGenMaxRedemptions] = useState('1');
  const [genExpiresAt, setGenExpiresAt] = useState('');
  const [genNote, setGenNote] = useState('');
  const [creatingVoucher, setCreatingVoucher] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatusResult | null>(null);

  const displayedOwnerPool = ownerPoolDraft ?? currentHours.toFixed(1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (isDemoMode || isRootAdmin) return;
    let cancelled = false;
    void fetchBillingStatus()
      .then((res) => {
        if (!cancelled) setBillingStatus(res);
      })
      .catch(() => {
        // Non-blocking check
      });
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, isRootAdmin]);

  const isBusy =
    busyPackId !== null ||
    isPortalLoading ||
    redeemingVoucher ||
    isOwnerUpdating ||
    creatingVoucher;
  const stripeUnavailable = Boolean(billingStatus && !billingStatus.stripeConfigured);
  const unavailableGuidance = isAdmin
    ? billingStatus?.stripeMessage ||
      'Live card checkout is unavailable until STRIPE_SECRET_KEY (sk_test_... or sk_live_...) is set in Environment Secrets.'
    : 'Live card checkout is not enabled for this workspace yet. Redeem a voucher code below or ask a workspace administrator to allocate synthesis hours.';

  const applyOwnerPool = async (nextHours: number, summaryText: string) => {
    setIsOwnerUpdating(true);
    setErrorMessage(null);
    setPendingLowerPool(null);
    try {
      if (onSetPool) {
        await onSetPool(nextHours);
      } else {
        onPurchase(Math.max(0, nextHours - currentHours));
      }
      setOwnerPoolDraft(null);
      setStatusMessage(summaryText);
    } catch (err) {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update workspace hours.');
    } finally {
      setIsOwnerUpdating(false);
    }
  };

  const handleOwnerQuickGrant = async (delta: number) => {
    const nextTotal = Math.min(1000000, Number((currentHours + delta).toFixed(1)));
    await applyOwnerPool(
      nextTotal,
      `+${delta.toLocaleString('en-GB')}h granted directly (Owner override — no Stripe payment). Pool is now ${nextTotal.toLocaleString('en-GB')}h.`
    );
  };

  const handleOwnerSetExact = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(displayedOwnerPool);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
      setErrorMessage('Enter a synthesis pool amount between 0 and 1,000,000 hours.');
      return;
    }
    if (parsed < currentHours) {
      setPendingLowerPool(parsed);
      return;
    }
    await applyOwnerPool(
      parsed,
      `Workspace synthesis pool updated directly to ${parsed.toLocaleString('en-GB')}h.`
    );
  };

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
        if (!result.serverCredited) {
          onPurchase(result.rewardValue);
        }
        setStatusMessage(
          `Voucher ${result.code} applied! +${result.rewardValue} synthesis hours added to your account.`
        );
      } else if (result.rewardType === 'PercentOff') {
        setStatusMessage(
          `Voucher ${result.code} redeemed (${result.rewardValue}% discount recorded).`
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

  const handleToggleVoucherGenerator = () => {
    const next = !showVoucherGenerator;
    setShowVoucherGenerator(next);
    if (next && !genCode) {
      setGenCode(generateRandomVoucherCode('LP'));
    }
  };

  const handleQuickCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isDemoMode) return;
    const cleanCode = normalizeVoucherCode(genCode);
    if (cleanCode.length < 3) {
      setErrorMessage('Voucher code must be at least 3 characters.');
      return;
    }
    setCreatingVoucher(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const created = await createVoucher({
        code: cleanCode,
        description: genNote,
        rewardType: genRewardType,
        rewardValue: Number(genRewardValue) || 10,
        maxRedemptions: Number(genMaxRedemptions) || 1,
        expiresAt: genExpiresAt,
        createdBy: userEmail || 'admin@lyndaplus.app',
      });
      navigator.clipboard.writeText(created).catch(() => {});
      setVoucherInput(created);
      setGenCode(generateRandomVoucherCode('LP'));
      setGenNote('');
      setStatusMessage(
        `Voucher ${created} created and copied to clipboard. You can share it or click Redeem above to test it.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create voucher code.');
    } finally {
      setCreatingVoucher(false);
    }
  };

  const isAllowedStripeRedirect = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      return (
        parsed.protocol === 'https:' &&
        (host === 'checkout.stripe.com' || host === 'billing.stripe.com')
      );
    } catch {
      return false;
    }
  };

  const handleSelectPack = async (packId: string, amount: number) => {
    if (isDemoMode) {
      setErrorMessage(
        'Billing and credit top-ups are disabled in Demo Preview (12.4h sandbox pool resets on exit).'
      );
      return;
    }
    if (stripeUnavailable) {
      setErrorMessage(unavailableGuidance);
      return;
    }
    setBusyPackId(packId);
    setErrorMessage(null);
    setStatusMessage('Preparing your checkout session…');

    try {
      const result = await createCheckoutSession(packId, userEmail);
      if (result.mode === 'live' && result.url) {
        if (!isAllowedStripeRedirect(result.url)) {
          throw new Error('Checkout redirect URL did not match Stripe Checkout.');
        }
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
    if (stripeUnavailable) {
      setErrorMessage(unavailableGuidance);
      return;
    }
    setIsPortalLoading(true);
    setErrorMessage(null);
    setStatusMessage('Connecting to the billing portal…');

    try {
      const result = await openBillingPortal(userEmail);
      if (result.mode === 'live' && result.url) {
        if (!isAllowedStripeRedirect(result.url)) {
          throw new Error('Billing portal redirect URL did not match Stripe Billing.');
        }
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

  return createPortal(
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

      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] shadow-xl">
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              {isRootAdmin && !isDemoMode && (
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--sys-primary)] font-semibold mb-1">
                  Root Admin (Owner) · Stripe Bypassed
                </p>
              )}
              <h2
                id="credits-modal-title"
                className="text-xl font-bold text-[var(--sys-on-surface)]"
              >
                {isRootAdmin && !isDemoMode
                  ? 'Owner Synthesis Hours Allocation'
                  : 'Add Synthesis Hours'}
              </h2>
              <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
                {isRootAdmin && !isDemoMode
                  ? 'As Root Owner, payment is not required. Add or set workspace synthesis hours directly with zero Stripe checkout.'
                  : `Credits apply immediately to transcription, Privacy Shield redaction, and thematic synthesis. Current balance: ${currentHours.toFixed(1)}h.`}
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

          {isRootAdmin && !isDemoMode ? (
            <div className="space-y-5">
              <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-primary-container)]/40 border border-[var(--sys-primary)]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[var(--sys-primary)] shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-[var(--sys-on-surface)]">
                      Current Workspace Synthesis Pool:{' '}
                      <span className="font-mono text-[var(--sys-primary)]">
                        {currentHours.toLocaleString('en-GB', {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                        h
                      </span>
                    </p>
                    <p className="text-[var(--sys-on-surface-secondary)]">
                      Owner allocations sync immediately to Firestore with no billing or card charges.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
                  Instant Unrestricted Top-Up
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
                  {OWNER_QUICK_GRANTS.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleOwnerQuickGrant(amount)}
                      className="px-3 py-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] hover:border-[var(--sys-primary)] text-center transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="block text-sm font-bold font-mono text-[var(--sys-on-surface)]">
                        +{amount.toLocaleString('en-GB')}h
                      </span>
                      <span className="block text-[10px] text-[var(--sys-on-surface-tertiary)] mt-0.5">
                        Owner Comp
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleOwnerSetExact} className="space-y-2.5">
                <label
                  htmlFor="owner-exact-hours"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]"
                >
                  Set Exact Workspace Pool (0 – 1,000,000h)
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    id="owner-exact-hours"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.5"
                    disabled={isBusy}
                    value={displayedOwnerPool}
                    onChange={(e) => {
                      setOwnerPoolDraft(e.target.value);
                      setPendingLowerPool(null);
                    }}
                    className="flex-1 px-3.5 py-2 text-sm font-mono sys-input"
                  />
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="px-5 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isOwnerUpdating ? 'Updating…' : 'Apply Pool Balance'}
                  </button>
                </div>
              </form>

              {pendingLowerPool !== null && (
                <div
                  role="alert"
                  className="rounded-[var(--sys-radius-md)] bg-[var(--sys-warning-bg)] border border-[var(--sys-warning-fg)]/40 p-4 space-y-3 text-xs text-[var(--sys-warning-fg)]"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">Warning: Reducing Workspace Synthesis Pool</p>
                      <p>
                        You are about to reduce the workspace pool from{' '}
                        <span className="font-mono font-semibold">{currentHours.toFixed(1)}h</span>{' '}
                        down to{' '}
                        <span className="font-mono font-semibold">
                          {pendingLowerPool.toFixed(1)}h
                        </span>
                        . Team members relying on shared hours will see the lower balance immediately.
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingLowerPool(null)}
                      className="px-3 py-1.5 rounded-[var(--sys-radius-sm)] border border-[var(--sys-warning-fg)]/30 font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void applyOwnerPool(
                          pendingLowerPool,
                          `Workspace synthesis pool reduced to ${pendingLowerPool.toLocaleString('en-GB')}h.`
                        )
                      }
                      className="px-3 py-1.5 rounded-[var(--sys-radius-sm)] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--sys-warning-fg)', color: '#ffffff' }}
                    >
                      Confirm Pool Reduction
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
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

              {!isDemoMode && stripeUnavailable && (
                <div
                  role="status"
                  className="rounded-[var(--sys-radius-md)] bg-[var(--sys-warning-bg)] border border-[var(--sys-warning-fg)]/40 px-4 py-3 text-xs text-[var(--sys-warning-fg)] flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">Card Checkout Not Ready Yet</p>
                    <p>{unavailableGuidance}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
                {CREDIT_PACKS.map((pack) => {
                  const isPackBusy = busyPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={isDemoMode || isBusy || stripeUnavailable}
                      onClick={() => void handleSelectPack(pack.id, pack.amount)}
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
            </>
          )}

          <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-3.5 space-y-3">
            <form
              onSubmit={handleRedeemVoucher}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-on-surface-secondary)] shrink-0">
                <Ticket className="w-4 h-4 text-[var(--sys-primary)]" aria-hidden="true" />
                <span>{isRootAdmin && !isDemoMode ? 'Test Voucher Code' : 'Voucher Code'}</span>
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

            {isAdmin && !isDemoMode && (
              <div className="pt-2.5 border-t border-[var(--sys-outline-variant)] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleToggleVoucherGenerator}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {showVoucherGenerator
                        ? 'Hide Voucher Generator'
                        : 'Create / Generate Voucher'}
                    </span>
                  </button>
                  <Link
                    to="/dashboard/admin?tab=billing"
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] no-underline"
                  >
                    <span>Batch Generator &amp; Manage All</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>

                {showVoucherGenerator && (
                  <form
                    onSubmit={handleQuickCreateVoucher}
                    className="rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] p-3 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        required
                        value={genCode}
                        disabled={isBusy}
                        onChange={(e) => setGenCode(normalizeVoucherCode(e.target.value))}
                        placeholder="LP-XXXX-XXXX"
                        aria-label="New voucher code"
                        className="flex-1 px-3 py-1.5 text-xs font-mono tracking-wider sys-input"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setGenCode(generateRandomVoucherCode('LP'))}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap"
                      >
                        <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Generate Code</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <select
                        value={genRewardType}
                        disabled={isBusy}
                        onChange={(e) => setGenRewardType(e.target.value as VoucherRewardType)}
                        aria-label="Reward type"
                        className="px-2.5 py-1.5 text-xs sys-input"
                      >
                        <option value="Hours">Bonus Hours</option>
                        <option value="PercentOff">% Discount</option>
                        <option value="PlanUpgrade">Plan Upgrade (Days)</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        disabled={isBusy}
                        value={genRewardValue}
                        onChange={(e) => setGenRewardValue(e.target.value)}
                        placeholder="Value"
                        aria-label="Reward value"
                        className="px-2.5 py-1.5 text-xs font-mono sys-input"
                      />
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        disabled={isBusy}
                        value={genMaxRedemptions}
                        onChange={(e) => setGenMaxRedemptions(e.target.value)}
                        placeholder="Max uses"
                        aria-label="Max redemptions"
                        className="px-2.5 py-1.5 text-xs font-mono sys-input"
                      />
                      <input
                        type="date"
                        disabled={isBusy}
                        value={genExpiresAt}
                        onChange={(e) => setGenExpiresAt(e.target.value)}
                        aria-label="Expiry date"
                        className="px-2.5 py-1.5 text-xs sys-input"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        disabled={isBusy}
                        value={genNote}
                        onChange={(e) => setGenNote(e.target.value)}
                        placeholder="Optional campaign or recipient note"
                        aria-label="Campaign note"
                        className="flex-1 px-3 py-1.5 text-xs sys-input"
                      />
                      <button
                        type="submit"
                        disabled={isBusy || genCode.length < 3}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs sys-btn-primary cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{creatingVoucher ? 'Creating…' : 'Create & Copy'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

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
              className="rounded-[var(--sys-radius-md)] bg-[var(--sys-danger-bg)] border border-[var(--sys-danger-fg)] px-4 py-3 text-xs text-[var(--sys-danger-fg)]"
            >
              {errorMessage}
            </div>
          )}

          {!(isRootAdmin && !isDemoMode) && (
            <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--sys-on-surface-tertiary)]">
              <span className="inline-flex items-center gap-2 text-[var(--sys-on-surface-secondary)] font-medium">
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                Unused hours roll over across billing cycles
              </span>
              <button
                type="button"
                disabled={isDemoMode || isBusy || stripeUnavailable}
                onClick={() => void handleOpenPortal()}
                className="inline-flex items-center gap-1.5 text-[var(--sys-primary)] font-semibold hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed self-start sm:self-auto"
              >
                <span>Manage Billing</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default BuyCreditsModal;
