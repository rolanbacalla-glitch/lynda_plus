import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useResearch } from '../contexts/ResearchContext';
import { useTheme } from '../contexts/ThemeContext';
import type { TeamMember } from '../data/mockData';
import {
  getIntegrationConfig,
  saveIntegrationConfig,
  testJiraConnection,
  testLinearConnection,
  testSlackWebhook,
  type IntegrationConfig,
} from '../services/integrationService';
import { verifyCheckoutSession } from '../services/billingService';
import RemoveAccountModal from '../components/RemoveAccountModal';
import { getAccountAuthProviderKind } from '../firebase';

const CREDITED_STRIPE_SESSIONS_KEY = 'lynda_credited_stripe_sessions';
const inFlightStripeSessions = new Set<string>();

function readCreditedStripeSessions(): string[] {
  try {
    const raw = window.sessionStorage.getItem(CREDITED_STRIPE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function markStripeSessionCredited(sessionId: string): void {
  try {
    const existing = readCreditedStripeSessions();
    if (!existing.includes(sessionId)) {
      window.sessionStorage.setItem(
        CREDITED_STRIPE_SESSIONS_KEY,
        JSON.stringify([...existing.slice(-25), sessionId])
      );
    }
  } catch {
    // Ignore restricted storage environments.
  }
}

const ROLE_GUIDE: { name: TeamMember['role']; desc: string }[] = [
  {
    name: 'Admin',
    desc: 'Full workspace authority: manage governance policies, data residency, lifecycle overrides, seats, and delegated admins.',
  },
  {
    name: 'Editor',
    desc: 'Create studies, moderate live sessions, and promote insights to tracked action items.',
  },
  {
    name: 'Viewer',
    desc: 'Watch highlight reels, inspect synthesis reports, and leave comments.',
  },
];

const TeamSettings: React.FC = () => {
  const { isAdmin, isRootAdmin, isDemoMode, currentUser } = useAuth();
  const {
    teamMembers,
    workspaceSettings,
    addCredits,
    inviteTeamMember,
    updateTeamRole,
    removeTeamMember,
    updateWorkspaceSettings,
  } = useResearch();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isRemoveAccountOpen, setIsRemoveAccountOpen] = useState(false);
  const [billingBanner, setBillingBanner] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [verifyingBilling, setVerifyingBilling] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [pendingWarning, setPendingWarning] = useState<{
    label: string;
    description: string;
    severity: 'warning' | 'danger';
    confirmLabel: string;
    impactDetails?: string[];
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamMember['role']>('Editor');
  const [integrationConfig, setIntegrationConfig] = useState<IntegrationConfig>(() =>
    getIntegrationConfig()
  );
  const [integrationsSaved, setIntegrationsSaved] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [testingLinear, setTestingLinear] = useState(false);
  const [linearStatus, setLinearStatus] = useState<{
    ok: boolean;
    message: string;
    teams?: Array<{ id: string; name: string; key: string }>;
  } | null>(null);
  const [testingJira, setTestingJira] = useState(false);
  const [jiraStatus, setJiraStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingSlack, setTestingSlack] = useState(false);
  const [slackStatus, setSlackStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const billingStatus = searchParams.get('billing');
    const sessionId = searchParams.get('session_id');
    if (!billingStatus) return;

    let cancelled = false;

    const reconcile = async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (billingStatus === 'cancelled') {
        setBillingBanner({
          tone: 'info',
          message: 'Stripe Checkout was cancelled. No synthesis hours were charged or added.',
        });
        setSearchParams({}, { replace: true });
        return;
      }

      if (billingStatus !== 'success') {
        return;
      }

      if (isDemoMode) {
        setBillingBanner({
          tone: 'info',
          message: 'Billing reconciliation is disabled in Demo Workspace mode.',
        });
        setSearchParams({}, { replace: true });
        return;
      }

      if (!sessionId) {
        setBillingBanner({
          tone: 'error',
          message:
            'Missing Stripe Checkout session verification token. Credits are only applied after server verification.',
        });
        setSearchParams({}, { replace: true });
        return;
      }

      if (
        readCreditedStripeSessions().includes(sessionId) ||
        inFlightStripeSessions.has(sessionId)
      ) {
        setSearchParams({}, { replace: true });
        return;
      }

      inFlightStripeSessions.add(sessionId);
      setVerifyingBilling(true);

      try {
        const result = await verifyCheckoutSession(sessionId);
        if (cancelled) return;
        if (result.verified) {
          markStripeSessionCredited(result.sessionId);
          if (!result.alreadyClaimed) {
            if (!result.serverCredited) {
              addCredits(result.hours);
            }
            setBillingBanner({
              tone: 'success',
              message: `Payment verified with Stripe. +${result.hours} synthesis hours (${result.packLabel}) have been added to your account.`,
            });
          } else {
            setBillingBanner({
              tone: 'info',
              message: `Stripe checkout session for ${result.packLabel} was already reconciled.`,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setBillingBanner({
            tone: 'error',
            message:
              err instanceof Error
                ? err.message
                : 'Unable to verify Stripe payment right now. Please contact support if you were charged.',
          });
        }
      } finally {
        inFlightStripeSessions.delete(sessionId);
        if (!cancelled) {
          setVerifyingBilling(false);
          setSearchParams({}, { replace: true });
        }
      }
    };

    void reconcile();
    return () => {
      cancelled = true;
    };
  }, [searchParams, isDemoMode, addCredits, setSearchParams]);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !inviteEmail.trim()) return;
    const email = inviteEmail.trim();
    const role = inviteRole;
    if (role === 'Admin') {
      setIsInviteOpen(false);
      setPendingWarning({
        label: `Invite ${email} as Administrator`,
        description:
          'Granting Administrator permissions gives this team member authority over workspace roles, security policies, and research data.',
        severity: 'danger',
        confirmLabel: 'Confirm Admin Invite',
        impactDetails: [`Email: ${email}`, `Assigned Role: Admin`],
        onConfirm: () => {
          inviteTeamMember(email, role);
          setInviteEmail('');
          setInviteRole('Editor');
        },
      });
      return;
    }
    inviteTeamMember(email, role);
    setInviteEmail('');
    setInviteRole('Editor');
    setIsInviteOpen(false);
  };

  const handleTogglePolicy = (
    key: 'samlSsoEnforced' | 'privacyShieldDefault',
    next: boolean
  ) => {
    if (!isAdmin) return;
    const label = key === 'samlSsoEnforced' ? 'SAML SSO Enforcement' : 'Privacy Shield Default';
    setPendingWarning({
      label: `${next ? 'Enable' : 'Disable'} ${label}`,
      description: !next
        ? `Disabling ${label} weakens workspace-wide security governance for all members.`
        : `Enabling ${label} enforces this governance control across the workspace immediately.`,
      severity: !next ? 'danger' : 'warning',
      confirmLabel: `${next ? 'Enable' : 'Disable'} Policy`,
      impactDetails: [`Policy: ${label}`, `Status: ${!next ? 'Enabled' : 'Disabled'} → ${next ? 'Enabled' : 'Disabled'}`],
      onConfirm: async () => {
        setSavingPolicy(true);
        try {
          await updateWorkspaceSettings({ [key]: next });
        } finally {
          setSavingPolicy(false);
        }
      },
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
            Team & Workspace Settings
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
            Manage researcher permissions, security controls, and interface appearance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
          {isAdmin && (
            <Link
              to="/dashboard/admin"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap no-underline"
            >
              <span>Admin Console</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setIsInviteOpen(true)}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Invite Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Stripe Checkout Verification Banner */}
      {(verifyingBilling || billingBanner) && (
        <div
          className={`px-4 py-3 rounded-[var(--sys-radius-md)] border flex items-center justify-between gap-3 text-xs ${
            verifyingBilling || billingBanner?.tone === 'info'
              ? 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)]'
              : billingBanner?.tone === 'success'
                ? 'border-[var(--sys-primary)]/30 bg-[var(--sys-primary-container)] text-[var(--sys-on-surface)]'
                : 'border-[var(--sys-danger-fg)]/30 bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {verifyingBilling ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--sys-primary)] shrink-0" />
            ) : billingBanner?.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {verifyingBilling
                ? 'Verifying Stripe Checkout payment with server…'
                : billingBanner?.message}
            </span>
          </div>
          {!verifyingBilling && billingBanner && (
            <button
              type="button"
              onClick={() => setBillingBanner(null)}
              className="p-1 text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
              aria-label="Dismiss billing notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Role Authority Banner */}
      <div className="px-4 py-3 rounded-[var(--sys-radius-md)] sys-surface-lowest flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5">
          {isAdmin ? (
            <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
          ) : (
            <Lock className="w-4 h-4 text-[var(--sys-on-surface-tertiary)] shrink-0" />
          )}
          <span className="text-[var(--sys-on-surface-secondary)]">
            {isAdmin ? (
              <>
                Signed in as{' '}
                <strong className="text-[var(--sys-on-surface)]">
                  {isRootAdmin ? 'Root Administrator' : 'Workspace Administrator'}
                </strong>{' '}
                ({currentUser?.email}). You have full authority over workspace roles, security
                policies, and records.
              </>
            ) : (
              <>
                Workspace governance controls are read-only for standard accounts. Sign in with an
                authorised administrator account to modify roles or policies.
              </>
            )}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Roster */}
        <section className="lg:col-span-8 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-5 border-b border-[var(--sys-outline-variant)] flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Workspace Members</h2>
            <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
              {teamMembers.length} seats used
            </span>
          </div>

          <div className="divide-y divide-[var(--sys-outline-variant)]">
            {teamMembers.map((member) => (
              <div
                key={member.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={member.avatar}
                    alt={member.name}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-[var(--sys-radius-sm)] object-cover border border-[var(--sys-outline-variant)] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--sys-on-surface)] truncate">
                      {member.name}
                    </p>
                    <p className="text-xs text-[var(--sys-on-surface-tertiary)] truncate">
                      {member.email} · {member.lastActive}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {isAdmin ? (
                    <>
                      <select
                        value={member.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as TeamMember['role'];
                          if (nextRole === member.role) return;
                          const isEscalationOrDemotion =
                            nextRole === 'Admin' || member.role === 'Admin';
                          setPendingWarning({
                            label: `Change role for ${member.name}`,
                            description:
                              nextRole === 'Admin'
                                ? 'Promoting this member to Admin grants full authority over team governance and workspace data.'
                                : member.role === 'Admin'
                                ? 'Demoting an Admin removes their administrative permissions across the workspace.'
                                : 'Updating a team member’s role immediately changes what studies and controls they can access.',
                            severity: isEscalationOrDemotion ? 'danger' : 'warning',
                            confirmLabel: `Set Role to ${nextRole}`,
                            impactDetails: [
                              `Member: ${member.name} (${member.email})`,
                              `Role: ${member.role} → ${nextRole}`,
                            ],
                            onConfirm: () => updateTeamRole(member.id, nextRole),
                          });
                        }}
                        aria-label={`Change role for ${member.name}`}
                        className="h-9 px-3 text-xs font-semibold sys-input"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Editor">Editor</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingWarning({
                            label: `Remove ${member.name} from workspace`,
                            description:
                              'Removing this member revokes their seat and workspace access immediately.',
                            severity: 'danger',
                            confirmLabel: 'Remove Member',
                            impactDetails: [
                              `Member: ${member.name} (${member.email})`,
                              `Current Role: ${member.role}`,
                            ],
                            onConfirm: () => removeTeamMember(member.id),
                          })
                        }
                        aria-label={`Remove ${member.name}`}
                        title={`Remove ${member.name}`}
                        className="w-9 h-9 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] inline-flex items-center justify-center text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-mono font-semibold text-[var(--sys-on-surface-secondary)] px-2.5 py-1.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                      {member.role}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Sidebar: Appearance, Role Guide & Compliance */}
        <div className="lg:col-span-4 space-y-6">
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-4">
            <h2 className="text-sm font-bold text-[var(--sys-on-surface)]">Appearance</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`min-h-[42px] px-3 py-2 text-xs font-semibold rounded-[var(--sys-radius-md)] border inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  theme === 'light'
                    ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                    : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-secondary)]'
                }`}
              >
                <Sun className="w-4 h-4" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`min-h-[42px] px-3 py-2 text-xs font-semibold rounded-[var(--sys-radius-md)] border inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  theme === 'dark'
                    ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                    : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-secondary)]'
                }`}
              >
                <Moon className="w-4 h-4" />
                <span>Dark</span>
              </button>
            </div>
          </section>

          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-4">
            <h2 className="text-sm font-bold text-[var(--sys-on-surface)]">Role Permissions</h2>
            <div className="space-y-3.5">
              {ROLE_GUIDE.map((r) => (
                <div key={r.name}>
                  <p className="text-xs font-semibold text-[var(--sys-primary)]">{r.name}</p>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed mt-0.5">
                    {r.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-3">
            <h2 className="text-sm font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)]" />
              <span>Security Governance</span>
            </h2>
            <div className="text-xs space-y-2 text-[var(--sys-on-surface-secondary)]">
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--sys-outline-variant)]">
                <span>SAML SSO Enforcement</span>
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={savingPolicy}
                    onClick={() =>
                      void handleTogglePolicy(
                        'samlSsoEnforced',
                        !workspaceSettings.samlSsoEnforced
                      )
                    }
                    className="font-mono font-semibold underline cursor-pointer"
                    style={{
                      color: workspaceSettings.samlSsoEnforced
                        ? 'var(--sys-success-fg)'
                        : 'var(--sys-on-surface-tertiary)',
                    }}
                  >
                    {workspaceSettings.samlSsoEnforced ? 'Active' : 'Disabled'}
                  </button>
                ) : (
                  <span
                    className="font-mono font-semibold"
                    style={{
                      color: workspaceSettings.samlSsoEnforced
                        ? 'var(--sys-success-fg)'
                        : 'var(--sys-on-surface-tertiary)',
                    }}
                  >
                    {workspaceSettings.samlSsoEnforced ? 'Active' : 'Disabled'}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--sys-outline-variant)]">
                <span>Privacy Shield Default</span>
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={savingPolicy}
                    onClick={() =>
                      void handleTogglePolicy(
                        'privacyShieldDefault',
                        !workspaceSettings.privacyShieldDefault
                      )
                    }
                    className="font-mono font-semibold underline cursor-pointer"
                    style={{
                      color: workspaceSettings.privacyShieldDefault
                        ? 'var(--sys-success-fg)'
                        : 'var(--sys-on-surface-tertiary)',
                    }}
                  >
                    {workspaceSettings.privacyShieldDefault ? 'Enabled' : 'Disabled'}
                  </button>
                ) : (
                  <span
                    className="font-mono font-semibold"
                    style={{
                      color: workspaceSettings.privacyShieldDefault
                        ? 'var(--sys-success-fg)'
                        : 'var(--sys-on-surface-tertiary)',
                    }}
                  >
                    {workspaceSettings.privacyShieldDefault ? 'Enabled' : 'Disabled'}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span>Data Residency</span>
                <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                  {workspaceSettings.dataResidency}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Invite Modal (Admin only) */}
      {isAdmin && isInviteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setIsInviteOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleInvite}
            className="relative z-10 w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="invite-modal-title" className="text-lg font-bold text-[var(--sys-on-surface)]">
                Invite Team Member
              </h2>
              <button
                type="button"
                onClick={() => setIsInviteOpen(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="invite-email"
                  className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                >
                  Work Email
                </label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@company.co.uk"
                  className="w-full h-11 px-3.5 text-sm sys-input"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                  Workspace Role
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['Viewer', 'Editor', 'Admin'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setInviteRole(r)}
                      className={`min-h-[40px] text-xs font-semibold rounded-[var(--sys-radius-sm)] border cursor-pointer transition-colors ${
                        inviteRole === r
                          ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                          : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-secondary)]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsInviteOpen(false)}
                className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs sys-btn-primary cursor-pointer">
                Send Invitation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Serious-Action Warning Modal */}
      {pendingWarning && (() => {
        const isDanger = pendingWarning.severity === 'danger';
        const accentBg = isDanger ? 'var(--sys-danger-bg)' : 'var(--sys-warning-bg)';
        const accentFg = isDanger ? 'var(--sys-danger-fg)' : 'var(--sys-warning-fg)';
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-warning-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setPendingWarning(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl">
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-[var(--sys-radius-sm)] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: accentBg, color: accentFg }}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <p
                    className="text-[11px] font-mono uppercase tracking-wider font-semibold"
                    style={{ color: accentFg }}
                  >
                    {isDanger ? 'Serious Action Warning' : 'Confirmation Warning'}
                  </p>
                  <h2
                    id="team-warning-title"
                    className="text-base font-bold text-[var(--sys-on-surface)]"
                  >
                    {pendingWarning.label}?
                  </h2>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                    {pendingWarning.description}
                  </p>
                </div>
              </div>

              {pendingWarning.impactDetails && pendingWarning.impactDetails.length > 0 && (
                <div
                  className="rounded-[var(--sys-radius-md)] border p-3 space-y-1 text-xs"
                  style={{
                    backgroundColor: accentBg,
                    borderColor: accentFg,
                    color: accentFg,
                  }}
                >
                  {pendingWarning.impactDetails.map((detail) => (
                    <p key={detail} className="font-mono text-[11px] leading-snug">
                      • {detail}
                    </p>
                  ))}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingWarning(null)}
                  className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = pendingWarning;
                    setPendingWarning(null);
                    await action.onConfirm();
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-[var(--sys-radius-sm)] cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accentFg, color: '#ffffff' }}
                >
                  {pendingWarning.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Client-side Integrations (Linear & Jira) */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
              Issue Tracker Integrations
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-0.5">
              {isDemoMode
                ? 'Demo Preview resets settings on exit. Sign in with Google to configure Linear or Jira session credentials.'
                : 'Configure session-scoped credentials in this browser to push insights directly to Linear or Jira.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isDemoMode}
            onClick={() => {
              saveIntegrationConfig(integrationConfig, isDemoMode);
              setIntegrationsSaved(true);
              window.setTimeout(() => setIntegrationsSaved(false), 2000);
            }}
            className="px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed self-start sm:self-auto"
          >
            {integrationsSaved ? 'Saved' : isDemoMode ? 'Disabled in Demo' : 'Save Credentials'}
          </button>
        </div>

        <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${isDemoMode ? 'opacity-60' : ''}`}>
          <div className="space-y-3 p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--sys-on-surface-secondary)]">
                Linear
              </h3>
              <button
                type="button"
                disabled={isDemoMode || testingLinear || !integrationConfig.linearApiKey.trim()}
                onClick={async () => {
                  setTestingLinear(true);
                  setLinearStatus(null);
                  try {
                    const res = await testLinearConnection(integrationConfig, isDemoMode);
                    setLinearStatus(res);
                    if (res.ok && res.teams?.[0] && !integrationConfig.linearTeamId.trim()) {
                      setIntegrationConfig((c) => ({ ...c, linearTeamId: res.teams![0].id }));
                    }
                  } catch (err) {
                    setLinearStatus({
                      ok: false,
                      message: err instanceof Error ? err.message : 'Unable to test Linear connection.',
                    });
                  } finally {
                    setTestingLinear(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testingLinear && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{testingLinear ? 'Testing...' : 'Test Linear'}</span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                Personal API Key
              </label>
              <input
                type="password"
                disabled={isDemoMode}
                value={integrationConfig.linearApiKey}
                onChange={(e) =>
                  setIntegrationConfig((c) => ({ ...c, linearApiKey: e.target.value }))
                }
                placeholder="lin_api_..."
                className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                Team ID
              </label>
              <input
                type="text"
                disabled={isDemoMode}
                value={integrationConfig.linearTeamId}
                onChange={(e) =>
                  setIntegrationConfig((c) => ({ ...c, linearTeamId: e.target.value }))
                }
                placeholder="e.g. 9f8a7b6c-..."
                className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
              />
            </div>
            {linearStatus && (
              <div
                role="status"
                className="p-2.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] text-xs space-y-2"
                style={{
                  backgroundColor: linearStatus.ok ? 'var(--sys-success-bg)' : 'var(--sys-danger-bg)',
                  color: linearStatus.ok ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
                }}
              >
                <p className="inline-flex items-center gap-1.5 font-medium">
                  {linearStatus.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{linearStatus.message}</span>
                </p>
                {linearStatus.teams && linearStatus.teams.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {linearStatus.teams.slice(0, 6).map((team) => (
                      <button
                        key={team.id}
                        type="button"
                        onClick={() =>
                          setIntegrationConfig((c) => ({ ...c, linearTeamId: team.id }))
                        }
                        className="px-2 py-0.5 text-[11px] font-mono rounded-[var(--sys-radius-xs)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] border border-[var(--sys-outline-variant)] cursor-pointer hover:border-[var(--sys-primary)]"
                      >
                        {team.key} · {team.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--sys-on-surface-secondary)]">
                Jira Cloud
              </h3>
              <button
                type="button"
                disabled={
                  isDemoMode ||
                  testingJira ||
                  !integrationConfig.jiraBaseUrl.trim() ||
                  !integrationConfig.jiraEmail.trim() ||
                  !integrationConfig.jiraApiToken.trim()
                }
                onClick={async () => {
                  setTestingJira(true);
                  setJiraStatus(null);
                  try {
                    const res = await testJiraConnection(integrationConfig, isDemoMode);
                    setJiraStatus(res);
                  } catch (err) {
                    setJiraStatus({
                      ok: false,
                      message: err instanceof Error ? err.message : 'Unable to test Jira connection.',
                    });
                  } finally {
                    setTestingJira(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testingJira && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{testingJira ? 'Testing...' : 'Test Jira'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                  Site URL
                </label>
                <input
                  type="url"
                  disabled={isDemoMode}
                  value={integrationConfig.jiraBaseUrl}
                  onChange={(e) =>
                    setIntegrationConfig((c) => ({ ...c, jiraBaseUrl: e.target.value }))
                  }
                  placeholder="https://your-org.atlassian.net"
                  className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                  Project Key
                </label>
                <input
                  type="text"
                  disabled={isDemoMode}
                  value={integrationConfig.jiraProjectKey}
                  onChange={(e) =>
                    setIntegrationConfig((c) => ({ ...c, jiraProjectKey: e.target.value }))
                  }
                  placeholder="e.g. UX"
                  className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                  Account Email
                </label>
                <input
                  type="email"
                  disabled={isDemoMode}
                  value={integrationConfig.jiraEmail}
                  onChange={(e) =>
                    setIntegrationConfig((c) => ({ ...c, jiraEmail: e.target.value }))
                  }
                  placeholder="you@company.com"
                  className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
                  API Token
                </label>
                <input
                  type="password"
                  disabled={isDemoMode}
                  value={integrationConfig.jiraApiToken}
                  onChange={(e) =>
                    setIntegrationConfig((c) => ({ ...c, jiraApiToken: e.target.value }))
                  }
                  placeholder="ATATT3x..."
                  className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
                />
              </div>
            </div>
            {jiraStatus && (
              <div
                role="status"
                className="p-2.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] text-xs"
                style={{
                  backgroundColor: jiraStatus.ok ? 'var(--sys-success-bg)' : 'var(--sys-danger-bg)',
                  color: jiraStatus.ok ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
                }}
              >
                <p className="inline-flex items-center gap-1.5 font-medium">
                  {jiraStatus.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{jiraStatus.message}</span>
                </p>
              </div>
            )}
          </div>
        </div>

        <div className={`space-y-3 p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] ${isDemoMode ? 'opacity-60' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--sys-on-surface-secondary)]">
                Slack Channel Alerts
              </h3>
              <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] mt-0.5">
                Post verified research insights and critical clip timestamps directly to a Slack channel.
              </p>
            </div>
            <button
              type="button"
              disabled={isDemoMode || testingSlack || !integrationConfig.slackWebhookUrl.trim()}
              onClick={async () => {
                setTestingSlack(true);
                setSlackStatus(null);
                try {
                  const res = await testSlackWebhook(integrationConfig, isDemoMode);
                  setSlackStatus(res);
                } catch (err) {
                  setSlackStatus({
                    ok: false,
                    message: err instanceof Error ? err.message : 'Unable to verify Slack webhook.',
                  });
                } finally {
                  setTestingSlack(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {testingSlack && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{testingSlack ? 'Testing...' : 'Test Slack'}</span>
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--sys-on-surface-secondary)] mb-1">
              Incoming Webhook URL
            </label>
            <input
              type="url"
              disabled={isDemoMode}
              value={integrationConfig.slackWebhookUrl}
              onChange={(e) =>
                setIntegrationConfig((c) => ({ ...c, slackWebhookUrl: e.target.value }))
              }
              placeholder="https://hooks.slack.com/services/T0000/B0000/XXXX"
              className="w-full h-9 px-3 text-xs sys-input disabled:cursor-not-allowed"
            />
          </div>
          {slackStatus && (
            <div
              role="status"
              className="p-2.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] text-xs"
              style={{
                backgroundColor: slackStatus.ok ? 'var(--sys-success-bg)' : 'var(--sys-danger-bg)',
                color: slackStatus.ok ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
              }}
            >
              <p className="inline-flex items-center gap-1.5 font-medium">
                {slackStatus.ok && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{slackStatus.message}</span>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Account & Permanent Removal */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
              Account &amp; Data Removal
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed max-w-2xl">
              {isDemoMode
                ? 'Demo Preview accounts are temporary and automatically cleared when you sign out.'
                : `Signed in as ${currentUser?.email || 'your account'} (${
                    getAccountAuthProviderKind(currentUser) === 'google'
                      ? 'Google Sign-In'
                      : 'Email & Password'
                  }). Permanently remove your login, workspace profile, and all owned studies, responses, sessions, and AI dry-run records.`}
            </p>
          </div>
          <button
            type="button"
            disabled={isDemoMode || !currentUser}
            onClick={() => setIsRemoveAccountOpen(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold rounded-[var(--sys-radius-sm)] border border-[var(--sys-danger-fg)]/40 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed self-start sm:self-auto shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove Account</span>
          </button>
        </div>
      </section>

      <RemoveAccountModal
        open={isRemoveAccountOpen}
        onClose={() => setIsRemoveAccountOpen(false)}
        onDeleted={() => {
          setIsRemoveAccountOpen(false);
          navigate('/login?accountDeleted=1', { replace: true });
        }}
      />
    </div>
  );
};

export default TeamSettings;
