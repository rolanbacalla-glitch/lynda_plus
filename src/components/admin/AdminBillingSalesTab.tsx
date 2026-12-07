import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Download,
  Plus,
  Receipt,
  ShieldCheck,
  Ticket,
  Trash2,
} from 'lucide-react';
import {
  createBillingRecord,
  createVoucher,
  deleteBillingRecord,
  deleteVoucher,
  exportBillingCsv,
  normalizeVoucherCode,
  toggleVoucherActive,
  updateBillingRecordStatus,
  type BillingKind,
  type BillingRecord,
  type BillingStatus,
  type VoucherRecord,
  type VoucherRewardType,
  type WorkgroupRecord,
} from '../../services/adminService';
import type { PendingAdminDelete } from './AdminUsersWorkgroupsTab';

interface AdminBillingSalesTabProps {
  billingRecords: BillingRecord[];
  vouchers: VoucherRecord[];
  workgroups: WorkgroupRecord[];
  credits: number;
  currentAdminEmail: string;
  isRootAdmin?: boolean;
  isCloudSynced: boolean;
  onSetSynthesisPool: (hours: number) => Promise<void>;
  onAddCredits: (hours: number) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onRequestDelete: (req: PendingAdminDelete) => void;
}

const AdminBillingSalesTab: React.FC<AdminBillingSalesTabProps> = ({
  billingRecords,
  vouchers,
  workgroups,
  credits,
  currentAdminEmail,
  isRootAdmin = false,
  isCloudSynced,
  onSetSynthesisPool,
  onAddCredits,
  onNotice,
  onError,
  onRequestDelete,
}) => {
  // Billing record form
  const [customerEmail, setCustomerEmail] = useState('');
  const [workgroupName, setWorkgroupName] = useState('');
  const [packName, setPackName] = useState('Quarterly Scale Pack (100h)');
  const [kind, setKind] = useState<BillingKind>('Enterprise Invoice');
  const [amountGbp, setAmountGbp] = useState('299');
  const [hoursGranted, setHoursGranted] = useState('100');
  const [status, setStatus] = useState<BillingStatus>('Paid');
  const [reference, setReference] = useState('');
  const [applyHoursToPool, setApplyHoursToPool] = useState(true);
  const [savingBill, setSavingBill] = useState(false);

  // Voucher form
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherDesc, setVoucherDesc] = useState('');
  const [rewardType, setRewardType] = useState<VoucherRewardType>('Hours');
  const [rewardValue, setRewardValue] = useState('25');
  const [maxRedemptions, setMaxRedemptions] = useState('50');
  const [expiresAt, setExpiresAt] = useState('');
  const [savingVoucher, setSavingVoucher] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Direct synthesis hours pool
  const [customPoolDraft, setCustomPoolDraft] = useState<string | null>(null);
  const displayedCustomPool = customPoolDraft ?? credits.toFixed(1);
  const [savingPool, setSavingPool] = useState(false);

  const metrics = useMemo(() => {
    let grossPaidGbp = 0;
    let pendingGbp = 0;
    let totalHoursGranted = 0;
    let paidOrders = 0;

    for (const r of billingRecords) {
      if (r.status === 'Paid') {
        grossPaidGbp += r.amountGbp;
        paidOrders += 1;
      } else if (r.status === 'Pending') {
        pendingGbp += r.amountGbp;
      }
      if (r.status === 'Paid' || r.status === 'Comp') {
        totalHoursGranted += r.hoursGranted;
      }
    }

    const activeVouchers = vouchers.filter((v) => v.active).length;
    const totalVoucherRedemptions = vouchers.reduce((sum, v) => sum + v.redemptionsUsed, 0);

    return {
      grossPaidGbp,
      pendingGbp,
      totalHoursGranted,
      paidOrders,
      activeVouchers,
      totalVoucherRedemptions,
    };
  }, [billingRecords, vouchers]);

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to record billing transactions.');
      return;
    }
    setSavingBill(true);
    try {
      const parsedHours = Number(hoursGranted) || 0;
      await createBillingRecord({
        customerEmail,
        workgroupName,
        packName,
        kind,
        amountGbp: Number(amountGbp) || 0,
        hoursGranted: parsedHours,
        status,
        reference,
        createdBy: currentAdminEmail,
      });
      if (applyHoursToPool && parsedHours > 0 && (status === 'Paid' || status === 'Comp')) {
        onAddCredits(parsedHours);
      }
      setCustomerEmail('');
      setReference('');
      onNotice(
        `Recorded ${kind} for ${customerEmail.trim()}${
          applyHoursToPool && parsedHours > 0 && (status === 'Paid' || status === 'Comp')
            ? ` and credited +${parsedHours}h.`
            : '.'
        }`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save billing record.');
    } finally {
      setSavingBill(false);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to create vouchers.');
      return;
    }
    setSavingVoucher(true);
    try {
      const code = await createVoucher({
        code: voucherCode,
        description: voucherDesc,
        rewardType,
        rewardValue: Number(rewardValue) || 10,
        maxRedemptions: Number(maxRedemptions) || 25,
        expiresAt,
        createdBy: currentAdminEmail,
      });
      setVoucherCode('');
      setVoucherDesc('');
      onNotice(`Voucher code "${code}" is now live and redeemable.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to create voucher.');
    } finally {
      setSavingVoucher(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const executeSetPool = async (nextHours: number) => {
    setSavingPool(true);
    try {
      await onSetSynthesisPool(nextHours);
      setCustomPoolDraft(null);
      onNotice(`Workspace synthesis pool updated to ${nextHours.toLocaleString('en-GB')}h.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update synthesis pool.');
    } finally {
      setSavingPool(false);
    }
  };

  const requestSetPool = (nextHours: number) => {
    if (!Number.isFinite(nextHours) || nextHours < 0 || nextHours > 1000000) {
      onError('Synthesis pool hours must be between 0 and 1,000,000.');
      return;
    }
    if (nextHours < credits) {
      onRequestDelete({
        label: `Reduce synthesis pool to ${nextHours.toFixed(1)}h`,
        description:
          'Lowering the workspace synthesis hours pool immediately reduces the shared balance available to researchers.',
        severity: 'warning',
        confirmLabel: 'Confirm Pool Reduction',
        impactDetails: [
          `Workspace Pool: ${credits.toFixed(1)}h → ${nextHours.toFixed(1)}h`,
        ],
        onConfirm: () => executeSetPool(nextHours),
      });
      return;
    }
    void executeSetPool(nextHours);
  };

  return (
    <div className="space-y-8">
      {isRootAdmin && (
        <div className="rounded-[var(--sys-radius-lg)] bg-[var(--sys-primary-container)]/40 border border-[var(--sys-primary)]/40 p-4 flex items-start gap-3 text-xs">
          <ShieldCheck className="w-5 h-5 text-[var(--sys-primary)] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold text-[var(--sys-on-surface)]">
              Root Owner Mode · Stripe Payment Not Required
            </p>
            <p className="text-[var(--sys-on-surface-secondary)]">
              Your account bypasses Stripe checkout completely. Allocate synthesis hours, issue
              comped enterprise grants, and manage customer invoices or vouchers directly without
              restriction.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
            Collected Revenue
          </p>
          <p className="text-2xl font-bold font-mono text-[var(--sys-on-surface)]">
            £{metrics.grossPaidGbp.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-xs text-[var(--sys-on-surface-secondary)]">
            {metrics.paidOrders} paid {metrics.paidOrders === 1 ? 'order' : 'orders'}
          </p>
        </div>

        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
            Pending Invoices
          </p>
          <p className="text-2xl font-bold font-mono text-[var(--sys-on-surface)]">
            £{metrics.pendingGbp.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-xs text-[var(--sys-on-surface-secondary)]">Awaiting settlement</p>
        </div>

        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
            Workspace Synthesis Pool
          </p>
          <p className="text-2xl font-bold font-mono text-[var(--sys-primary)]">
            {credits.toFixed(1)}h
          </p>
          <p className="text-xs text-[var(--sys-on-surface-secondary)]">
            {metrics.totalHoursGranted.toFixed(1)}h logged in ledger
          </p>
        </div>

        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
            Active Vouchers
          </p>
          <p className="text-2xl font-bold font-mono text-[var(--sys-on-surface)]">
            {metrics.activeVouchers}
          </p>
          <p className="text-xs text-[var(--sys-on-surface-secondary)]">
            {metrics.totalVoucherRedemptions} total redemptions
          </p>
        </div>
      </section>

      {/* Synthesis Pool Direct Override */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[var(--sys-primary)]" />
            Direct Synthesis Hours Override
          </h2>
          <p className="text-xs text-[var(--sys-on-surface-secondary)]">
            Top up or adjust the live workspace synthesis pool immediately without Stripe checkout.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingPool}
            onClick={() => requestSetPool(credits + 50)}
            className="px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
          >
            +50h
          </button>
          <button
            type="button"
            disabled={savingPool}
            onClick={() => requestSetPool(credits + 100)}
            className="px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
          >
            +100h
          </button>
          <button
            type="button"
            disabled={savingPool}
            onClick={() => requestSetPool(credits + 500)}
            className="px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
          >
            +500h
          </button>
          <button
            type="button"
            disabled={savingPool}
            onClick={() => requestSetPool(credits + 5000)}
            className="px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
          >
            +5,000h
          </button>
          <div className="inline-flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={1000000}
              step={0.5}
              value={displayedCustomPool}
              onChange={(e) => setCustomPoolDraft(e.target.value)}
              aria-label="Custom synthesis pool hours"
              className="w-28 px-2.5 py-1.5 text-xs font-mono sys-input"
            />
            <button
              type="button"
              disabled={savingPool}
              onClick={() => {
                const parsed = Number(displayedCustomPool);
                if (Number.isFinite(parsed) && parsed >= 0) {
                  requestSetPool(parsed);
                }
              }}
              className="px-3 py-1.5 text-xs sys-btn-primary cursor-pointer"
            >
              Set Pool
            </button>
          </div>
        </div>
      </section>

      {/* Sales & Billing Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[var(--sys-primary)]" />
              Record Sale or Invoice
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Log subscriptions, Stripe credit packs, enterprise invoices, or comp allocations.
            </p>
          </div>

          <form onSubmit={handleRecordSale} className="space-y-3">
            <input
              type="email"
              required
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="Customer email"
              className="w-full px-3 py-2 text-xs sys-input"
            />

            <select
              value={workgroupName}
              onChange={(e) => setWorkgroupName(e.target.value)}
              aria-label="Workgroup"
              className="w-full px-3 py-2 text-xs sys-input"
            >
              <option value="">Direct / No Workgroup</option>
              {workgroups.map((wg) => (
                <option key={wg.id} value={wg.name}>
                  {wg.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              required
              value={packName}
              onChange={(e) => setPackName(e.target.value)}
              placeholder="Plan or credit pack label"
              className="w-full px-3 py-2 text-xs sys-input"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as BillingKind)}
                aria-label="Billing type"
                className="px-2.5 py-2 text-xs sys-input"
              >
                <option value="Enterprise Invoice">Enterprise Invoice</option>
                <option value="Subscription">Subscription</option>
                <option value="Credit Pack">Credit Pack</option>
                <option value="Voucher Redemption">Voucher Redemption</option>
                <option value="Admin Adjustment">Admin Adjustment</option>
              </select>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as BillingStatus)}
                aria-label="Payment status"
                className="px-2.5 py-2 text-xs sys-input"
              >
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
                <option value="Comp">Comp</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                  Amount (£ GBP)
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.01"
                  value={amountGbp}
                  onChange={(e) => setAmountGbp(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                  Hours Granted
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.5"
                  value={hoursGranted}
                  onChange={(e) => setHoursGranted(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
            </div>

            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Stripe ID / PO / Invoice # (optional)"
              className="w-full px-3 py-2 text-xs font-mono sys-input"
            />

            <label className="flex items-center gap-2 text-xs text-[var(--sys-on-surface)] cursor-pointer">
              <input
                type="checkbox"
                checked={applyHoursToPool}
                onChange={(e) => setApplyHoursToPool(e.target.checked)}
              />
              <span>Auto-credit hours to workspace pool when Paid/Comp</span>
            </label>

            <button
              type="submit"
              disabled={savingBill}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{savingBill ? 'Saving Entry…' : 'Log Billing Entry'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-8 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-6 border-b border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                Billing &amp; Sales Ledger ({billingRecords.length})
              </h2>
              <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
                Track invoice status, credit packs, and revenue exports.
              </p>
            </div>
            <button
              type="button"
              disabled={billingRecords.length === 0}
              onClick={() => exportBillingCsv(billingRecords)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50 self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)] text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
                  <th className="py-3 px-4">Customer / Item</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sys-outline-variant)]">
                {billingRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-[var(--sys-on-surface-secondary)]"
                    >
                      No sales or invoices recorded yet. Add your first entry on the left.
                    </td>
                  </tr>
                ) : (
                  billingRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--sys-surface-low)]/50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--sys-on-surface)]">
                          {rec.packName}
                        </div>
                        <div className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                          {rec.customerEmail}
                          {rec.workgroupName ? ` · ${rec.workgroupName}` : ''}
                        </div>
                        {rec.reference && (
                          <div className="text-[10px] font-mono text-[var(--sys-on-surface-tertiary)]">
                            Ref: {rec.reference}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[var(--sys-on-surface-secondary)]">
                        {rec.kind}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <div className="font-semibold text-[var(--sys-on-surface)]">
                          £{rec.amountGbp.toFixed(2)}
                        </div>
                        {rec.hoursGranted > 0 && (
                          <div className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                            +{rec.hoursGranted}h
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Status for ${rec.packName}`}
                          value={rec.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as BillingStatus;
                            if (nextStatus === rec.status) return;
                            onRequestDelete({
                              label: `Change billing status for "${rec.packName}"`,
                              description:
                                nextStatus === 'Refunded'
                                  ? 'Marking this ledger entry as Refunded updates collected revenue reports and financial audit history.'
                                  : 'Updating a billing record status modifies financial ledger reporting immediately.',
                              severity: nextStatus === 'Refunded' ? 'danger' : 'warning',
                              confirmLabel:
                                nextStatus === 'Refunded'
                                  ? 'Mark as Refunded'
                                  : `Set Status to ${nextStatus}`,
                              impactDetails: [
                                `Customer: ${rec.customerEmail}`,
                                `Amount: £${rec.amountGbp.toFixed(2)} (+${rec.hoursGranted}h)`,
                                `Status: ${rec.status} → ${nextStatus}`,
                              ],
                              onConfirm: async () => {
                                await updateBillingRecordStatus(rec.id, nextStatus);
                                onNotice(`Updated ledger status to ${nextStatus}.`);
                              },
                            });
                          }}
                          className="px-2 py-1 text-xs sys-input"
                        >
                          <option value="Paid">Paid</option>
                          <option value="Pending">Pending</option>
                          <option value="Comp">Comp</option>
                          <option value="Refunded">Refunded</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onRequestDelete({
                              label: `Delete billing record "${rec.packName}"`,
                              description: `Permanently removes this £${rec.amountGbp.toFixed(2)} ledger entry for ${rec.customerEmail}. This cannot be undone.`,
                              severity: 'danger',
                              confirmLabel: 'Delete Billing Record',
                              impactDetails: [
                                `Customer: ${rec.customerEmail}`,
                                `Amount: £${rec.amountGbp.toFixed(2)} · Status: ${rec.status}`,
                              ],
                              onConfirm: async () => {
                                await deleteBillingRecord(rec.id);
                                onNotice('Billing record deleted.');
                              },
                            })
                          }
                          className="p-1.5 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                          aria-label={`Delete billing record ${rec.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Vouchers & Promo Codes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Ticket className="w-4 h-4 text-[var(--sys-primary)]" />
              Create Voucher Code
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Issue redeemable synthesis hours, percentage discounts, or plan upgrade codes.
              Verified users can redeem codes directly inside Add Synthesis Hours.
            </p>
          </div>

          <form onSubmit={handleCreateVoucher} className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="voucher-code"
                className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
              >
                Code (auto-uppercased)
              </label>
              <input
                id="voucher-code"
                type="text"
                required
                value={voucherCode}
                onChange={(e) => setVoucherCode(normalizeVoucherCode(e.target.value))}
                placeholder="e.g. LAUNCH25"
                className="w-full px-3 py-2 text-xs font-mono tracking-wider sys-input"
              />
            </div>

            <input
              type="text"
              value={voucherDesc}
              onChange={(e) => setVoucherDesc(e.target.value)}
              placeholder="Campaign or partner note"
              className="w-full px-3 py-2 text-xs sys-input"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={rewardType}
                onChange={(e) => setRewardType(e.target.value as VoucherRewardType)}
                aria-label="Voucher reward type"
                className="px-2.5 py-2 text-xs sys-input"
              >
                <option value="Hours">Bonus Hours</option>
                <option value="PercentOff">% Discount</option>
                <option value="PlanUpgrade">Plan Upgrade (Days)</option>
              </select>

              <input
                type="number"
                min={1}
                max={1000000}
                value={rewardValue}
                onChange={(e) => setRewardValue(e.target.value)}
                placeholder="Value"
                aria-label="Voucher reward value"
                className="px-3 py-2 text-xs font-mono sys-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                  Max Uses
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={maxRedemptions}
                  onChange={(e) => setMaxRedemptions(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                  Expires (optional)
                </label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 text-xs sys-input"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingVoucher || voucherCode.length < 3}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{savingVoucher ? 'Creating Voucher…' : 'Create Voucher'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-8 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-6 border-b border-[var(--sys-outline-variant)]">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
              Vouchers &amp; Promo Codes ({vouchers.length})
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Monitor live redemptions, pause campaigns immediately, or copy codes to share.
            </p>
          </div>
          <div className="divide-y divide-[var(--sys-outline-variant)]">
            {vouchers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--sys-on-surface-secondary)]">
                No voucher codes created yet. Generate a promo code on the left.
              </div>
            ) : (
              vouchers.map((v) => {
                const rewardSummary =
                  v.rewardType === 'Hours'
                    ? `+${v.rewardValue} synthesis hours`
                    : v.rewardType === 'PercentOff'
                    ? `${v.rewardValue}% off`
                    : `${v.rewardValue}-day plan upgrade`;
                return (
                  <div
                    key={v.code}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-sm text-[var(--sys-on-surface)]">
                          {v.code}
                        </span>
                        <span className="text-xs font-medium text-[var(--sys-primary)]">
                          {rewardSummary}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            v.active
                              ? 'text-[var(--sys-success-fg)]'
                              : 'text-[var(--sys-on-surface-tertiary)]'
                          }`}
                        >
                          · {v.active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--sys-on-surface-secondary)] tabular-nums">
                        {v.redemptionsUsed}/{v.maxRedemptions} redeemed
                        {v.expiresAt ? ` · Expires ${v.expiresAt}` : ' · No expiry'}
                        {v.description ? ` · ${v.description}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(v.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {copiedCode === v.code ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedCode === v.code ? 'Copied' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            label: `${v.active ? 'Pause' : 'Activate'} voucher "${v.code}"`,
                            description: v.active
                              ? 'Pausing this promo code immediately prevents users from redeeming it.'
                              : 'Activating this promo code allows verified users to redeem it immediately.',
                            severity: 'warning',
                            confirmLabel: v.active ? 'Pause Voucher' : 'Activate Voucher',
                            impactDetails: [
                              `Code: ${v.code} (${rewardSummary})`,
                              `Redemptions: ${v.redemptionsUsed}/${v.maxRedemptions}`,
                            ],
                            onConfirm: async () => {
                              await toggleVoucherActive(v.code, !v.active);
                              onNotice(`Voucher ${v.code} ${!v.active ? 'activated' : 'paused'}.`);
                            },
                          })
                        }
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {v.active ? 'Pause' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            label: `Delete voucher "${v.code}"`,
                            description:
                              'Deletes this promo code permanently so it can no longer be redeemed.',
                            severity: 'danger',
                            confirmLabel: 'Delete Voucher',
                            impactDetails: [
                              `Code: ${v.code} (${rewardSummary})`,
                              `Used ${v.redemptionsUsed} times`,
                            ],
                            onConfirm: async () => {
                              await deleteVoucher(v.code);
                              onNotice(`Deleted voucher "${v.code}".`);
                            },
                          })
                        }
                        className="p-1.5 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                        aria-label={`Delete voucher ${v.code}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default AdminBillingSalesTab;
