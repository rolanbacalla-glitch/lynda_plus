import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Check,
  Clock,
  Copy,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ROOT_ADMIN_EMAIL } from '../../contexts/AuthContextInstance';
import type { DataResidencyRegion } from '../../contexts/ResearchContext';
import {
  approvePendingUserAccount,
  createUserAccountByAdmin,
  createWorkgroup,
  deleteUserCompletelyByAdmin,
  deleteWorkgroup,
  fetchAdminAuthUsers,
  getDefaultQuotaForPlan,
  resetAllActiveUsersQuotasByAdmin,
  resetUserHoursQuotaByAdmin,
  updateUserAccount,
  updateWorkgroup,
  type AuthDirectoryUser,
  type UserAccountRecord,
  type UserAccountStatus,
  type UserPlanTier,
  type UserRole,
  type WorkgroupPlan,
  type WorkgroupRecord,
} from '../../services/adminService';

export interface DelegatedAdminSummary {
  uid: string;
  email: string;
  displayName: string;
  grantedBy?: string;
}

export interface PendingAdminDelete {
  label: string;
  description: string;
  severity?: 'warning' | 'danger';
  confirmLabel?: string;
  impactDetails?: string[];
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export type PendingAdminAction = PendingAdminDelete;

interface AdminUsersWorkgroupsTabProps {
  userAccounts: UserAccountRecord[];
  workgroups: WorkgroupRecord[];
  adminAccounts: DelegatedAdminSummary[];
  currentAdminEmail: string;
  currentUserUid: string | null;
  isRootAdmin: boolean;
  isCloudSynced: boolean;
  onGrantAdmin: (uid: string, email: string, displayName: string) => Promise<void>;
  onRevokeAdmin: (uid: string) => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onRequestDelete: (req: PendingAdminDelete) => void;
}

const DATA_RESIDENCY_OPTIONS: DataResidencyRegion[] = [
  'EU-West (London)',
  'EU-Central (Frankfurt)',
  'UK-South',
];

function shortUid(uid: string): string {
  return uid.length > 14 ? `${uid.slice(0, 7)}…${uid.slice(-4)}` : uid;
}

const AdminUsersWorkgroupsTab: React.FC<AdminUsersWorkgroupsTabProps> = ({
  userAccounts,
  workgroups,
  adminAccounts,
  currentAdminEmail,
  currentUserUid,
  isRootAdmin,
  isCloudSynced,
  onGrantAdmin,
  onRevokeAdmin,
  onNotice,
  onError,
  onRequestDelete,
}) => {
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | UserAccountStatus>('All');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [quotaInputVersion, setQuotaInputVersion] = useState(0);
  const [authUsers, setAuthUsers] = useState<AuthDirectoryUser[]>([]);
  const [loadingAuthUsers, setLoadingAuthUsers] = useState(false);
  const [authIamRequired, setAuthIamRequired] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<
    (UserAccountRecord & { hasFirestoreDoc: boolean }) | null
  >(null);
  const [resetCustomValue, setResetCustomValue] = useState('0');
  const [resettingQuota, setResettingQuota] = useState(false);

  // Add / provision user form (unrestricted for Root Admin / Admins)
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserUid, setNewUserUid] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('Editor');
  const [newUserPlan, setNewUserPlan] = useState<UserPlanTier>('Enterprise');
  const [newUserWorkgroupId, setNewUserWorkgroupId] = useState('');
  const [newUserStatus, setNewUserStatus] = useState<UserAccountStatus>('Active');
  const [newUserHours, setNewUserHours] = useState('100');
  const [creatingUser, setCreatingUser] = useState(false);

  // Create workgroup form
  const [wgName, setWgName] = useState('');
  const [wgPlan, setWgPlan] = useState<WorkgroupPlan>('Growth');
  const [wgSeats, setWgSeats] = useState('25');
  const [wgHours, setWgHours] = useState('250');
  const [wgResidency, setWgResidency] = useState<DataResidencyRegion>('EU-West (London)');
  const [wgLeadEmail, setWgLeadEmail] = useState('');
  const [wgLockPrivacy, setWgLockPrivacy] = useState(true);
  const [creatingWg, setCreatingWg] = useState(false);

  // Grant delegated admin form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [grantingAdmin, setGrantingAdmin] = useState(false);

  const delegatedUidSet = useMemo(
    () => new Set(adminAccounts.map((a) => a.uid)),
    [adminAccounts]
  );

  const workgroupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const wg of workgroups) {
      map.set(wg.id, wg.name);
    }
    return map;
  }, [workgroups]);

  const loadAuthUsers = useCallback(async (manual = false) => {
    if (!isCloudSynced) return;
    setLoadingAuthUsers(true);
    try {
      const res = await fetchAdminAuthUsers();
      setAuthUsers(res.users);
      setAuthIamRequired(res.iamRequired);
      if (manual) {
        onNotice(
          res.iamRequired
            ? 'Synced Firestore directory. Grant Firebase Authentication Admin role to view unlinked Auth accounts.'
            : `Synced ${res.users.length} Firebase Authentication account(s).`
        );
      }
    } catch (err) {
      if (manual) {
        onError(err instanceof Error ? err.message : 'Unable to sync Auth users.');
      }
    } finally {
      setLoadingAuthUsers(false);
    }
  }, [isCloudSynced, onError, onNotice]);

  useEffect(() => {
    if (!isCloudSynced) return;
    let active = true;
    fetchAdminAuthUsers()
      .then((res) => {
        if (!active) return;
        setAuthUsers(res.users);
        setAuthIamRequired(res.iamRequired);
      })
      .catch(() => {
        // Silently defer to manual Sync Auth button if unavailable
      });
    return () => {
      active = false;
    };
  }, [isCloudSynced]);

  const combinedUsers = useMemo(() => {
    type DirectoryRow = UserAccountRecord & { hasFirestoreDoc: boolean };
    const byUid = new Map<string, DirectoryRow>();
    const authByUid = new Map<string, AuthDirectoryUser>();

    for (const au of authUsers) {
      authByUid.set(au.uid, au);
    }

    for (const u of userAccounts) {
      const linkedAuth = authByUid.get(u.uid);
      byUid.set(u.uid, {
        ...u,
        emailVerified: linkedAuth ? linkedAuth.emailVerified : u.emailVerified,
        hasFirestoreDoc: true,
      });
    }

    for (const au of authUsers) {
      if (!byUid.has(au.uid)) {
        byUid.set(au.uid, {
          uid: au.uid,
          email: au.email || '(no email)',
          displayName: au.displayName || au.email || 'Pending User',
          role: 'Editor',
          status: au.disabled ? 'Suspended' : 'Pending',
          plan: 'Free',
          workgroupId: '',
          provider: au.provider || 'password',
          emailVerified: au.emailVerified,
          hoursQuota: 0,
          createdAt: au.createdAt,
          updatedAt: au.lastSignInAt || au.createdAt,
          hasFirestoreDoc: false,
        });
      }
    }

    const list = Array.from(byUid.values());
    list.sort((a, b) => {
      const aPending = a.status === 'Pending' ? 0 : 1;
      const bPending = b.status === 'Pending' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return a.email.localeCompare(b.email);
    });
    return list;
  }, [userAccounts, authUsers]);

  const pendingUsersCount = useMemo(
    () => combinedUsers.filter((u) => u.status === 'Pending').length,
    [combinedUsers]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return combinedUsers.filter((u) => {
      if (roleFilter !== 'All' && u.role !== roleFilter) return false;
      if (statusFilter !== 'All' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [combinedUsers, userSearch, roleFilter, statusFilter]);

  const memberCountByWorkgroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of combinedUsers) {
      if (u.workgroupId) {
        map.set(u.workgroupId, (map.get(u.workgroupId) || 0) + 1);
      }
    }
    return map;
  }, [combinedUsers]);

  const executeUpdateUser = async (
    user: UserAccountRecord,
    patch: Partial<Pick<UserAccountRecord, 'role' | 'status' | 'plan' | 'workgroupId' | 'hoursQuota'>>
  ) => {
    const isRoot = user.email.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();
    setBusyUid(user.uid);
    try {
      await updateUserAccount(user.uid, patch);
      if (patch.role === 'Admin' && !delegatedUidSet.has(user.uid) && !isRoot) {
        await onGrantAdmin(user.uid, user.email, user.displayName);
      } else if (patch.role && patch.role !== 'Admin' && delegatedUidSet.has(user.uid) && !isRoot) {
        await onRevokeAdmin(user.uid);
      }
      onNotice(`Updated account settings for ${user.email}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update user account.');
      setQuotaInputVersion((v) => v + 1);
    } finally {
      setBusyUid(null);
    }
  };

  const requestUpdateUser = (
    user: UserAccountRecord,
    patch: Partial<Pick<UserAccountRecord, 'role' | 'status' | 'plan' | 'workgroupId' | 'hoursQuota'>>
  ) => {
    const isRoot = user.email.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();
    if (isRoot && (patch.role === 'Editor' || patch.role === 'Viewer' || patch.status === 'Suspended')) {
      onError('The permanent Root Admin account cannot be demoted or suspended.');
      return;
    }
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to modify user accounts.');
      setQuotaInputVersion((v) => v + 1);
      return;
    }

    const impactDetails: string[] = [];
    let severity: 'warning' | 'danger' = 'warning';
    let label = `Update account for ${user.email}`;
    let description =
      'Modifying a user account immediately updates their workspace permissions or allocations in Firestore.';
    let confirmLabel = 'Confirm Account Update';

    if (patch.role !== undefined && patch.role !== user.role) {
      impactDetails.push(`Role: ${user.role} → ${patch.role}`);
      if (patch.role === 'Admin') {
        severity = 'danger';
        label = `Promote ${user.email} to Admin`;
        description =
          'This grants full cross-workspace administrative authority, including user management, billing records, API keys, and study overrides.';
        confirmLabel = 'Grant Admin Role';
      } else if (user.role === 'Admin') {
        severity = 'danger';
        label = `Demote Admin ${user.email} to ${patch.role}`;
        description =
          'This immediately revokes delegated administrator privileges and removes access to the Admin Control Centre.';
        confirmLabel = 'Demote Admin';
      } else {
        label = `Change role for ${user.email}`;
        confirmLabel = 'Update Role';
      }
    }

    if (patch.status !== undefined && patch.status !== user.status) {
      impactDetails.push(`Account Status: ${user.status} → ${patch.status}`);
      if (patch.status === 'Suspended') {
        severity = 'danger';
        label = `Suspend account ${user.email}`;
        description =
          'Suspending this account immediately locks the user out of the workspace until reactivated by an administrator.';
        confirmLabel = 'Suspend Account';
      } else {
        label = `Set ${user.email} status to ${patch.status}`;
        confirmLabel = 'Update Status';
      }
    }

    const effectivePatch = { ...patch };
    if (patch.plan !== undefined && patch.plan !== user.plan) {
      impactDetails.push(`Plan Tier: ${user.plan} → ${patch.plan}`);
      label = `Change plan for ${user.email}`;
      confirmLabel = 'Update Plan';
      const oldDefault = getDefaultQuotaForPlan(user.plan, user.role, user.status);
      const newDefault = getDefaultQuotaForPlan(patch.plan, user.role, user.status);
      if (effectivePatch.hoursQuota === undefined && user.hoursQuota === oldDefault && newDefault !== oldDefault) {
        effectivePatch.hoursQuota = newDefault;
      }
    }

    if (patch.workgroupId !== undefined && patch.workgroupId !== user.workgroupId) {
      const prevWg = user.workgroupId ? workgroupNameById.get(user.workgroupId) || user.workgroupId : 'Unassigned';
      const nextWg = patch.workgroupId ? workgroupNameById.get(patch.workgroupId) || patch.workgroupId : 'Unassigned';
      impactDetails.push(`Workgroup: ${prevWg} → ${nextWg}`);
      label = `Reassign workgroup for ${user.email}`;
      confirmLabel = 'Confirm Reassignment';
    }

    if (effectivePatch.hoursQuota !== undefined && effectivePatch.hoursQuota !== user.hoursQuota) {
      impactDetails.push(
        `Monthly Hours Quota: ${user.hoursQuota.toLocaleString('en-GB')}h → ${effectivePatch.hoursQuota.toLocaleString('en-GB')}h`
      );
      if (patch.plan === undefined) {
        label = `Update hours quota for ${user.email}`;
        confirmLabel = 'Update Quota';
      }
      if (effectivePatch.hoursQuota < user.hoursQuota) {
        description =
          'Lowering this user’s hours quota immediately restricts their allocated synthesis allowance.';
      }
    }

    onRequestDelete({
      label,
      description,
      severity,
      confirmLabel,
      impactDetails,
      onConfirm: () => executeUpdateUser(user, effectivePatch),
      onCancel: () => {
        if (effectivePatch.hoursQuota !== undefined) {
          setQuotaInputVersion((v) => v + 1);
        }
      },
    });
  };

  const openResetQuotaModal = (user: UserAccountRecord & { hasFirestoreDoc: boolean }) => {
    const planDefault = getDefaultQuotaForPlan(user.plan, user.role, user.status);
    setResetTargetUser(user);
    setResetCustomValue(String(planDefault));
  };

  const handleApplyQuotaReset = async (targetHours: number) => {
    if (!resetTargetUser) return;
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to reset user quotas.');
      return;
    }
    setResettingQuota(true);
    try {
      const applied = await resetUserHoursQuotaByAdmin(resetTargetUser, targetHours);
      setQuotaInputVersion((v) => v + 1);
      onNotice(
        `Reset hours quota for ${resetTargetUser.email} to ${applied.toLocaleString('en-GB')}h.`
      );
      setResetTargetUser(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to reset hours quota.');
    } finally {
      setResettingQuota(false);
    }
  };

  const handleBulkResetActiveQuotas = () => {
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to reset user quotas.');
      return;
    }
    const activeTargets = combinedUsers.filter((u) => u.status === 'Active');
    if (activeTargets.length === 0) {
      onError('No Active users available to reset.');
      return;
    }
    onRequestDelete({
      label: `Reset hours quota for ${activeTargets.length} Active user${activeTargets.length === 1 ? '' : 's'}`,
      description:
        'Resets every Active user’s monthly synthesis hours quota back to their subscription plan default (Free 15h · Starter 40h · Growth 120h · Enterprise 500h · Admin 100h).',
      severity: 'warning',
      confirmLabel: 'Reset All Active Quotas',
      impactDetails: [
        `Affected Accounts: ${activeTargets.length} Active user${activeTargets.length === 1 ? '' : 's'}`,
        'Pending and Suspended user quotas remain unchanged.',
      ],
      onConfirm: async () => {
        const count = await resetAllActiveUsersQuotasByAdmin(combinedUsers, 'plan_default');
        setQuotaInputVersion((v) => v + 1);
        onNotice(`Reset hours quotas to plan defaults for ${count} active user account${count === 1 ? '' : 's'}.`);
      },
    });
  };

  const executeProvisionUser = async () => {
    setCreatingUser(true);
    try {
      const cleanEmail = newUserEmail.trim();
      const cleanName = newUserName.trim();
      const cleanUid = newUserUid.trim();
      const createdUid = await createUserAccountByAdmin({
        uid: cleanUid || undefined,
        email: cleanEmail,
        displayName: cleanName || cleanEmail.split('@')[0] || 'Workspace Member',
        role: newUserRole,
        status: newUserStatus,
        plan: newUserPlan,
        workgroupId: newUserWorkgroupId,
        hoursQuota: Number(newUserHours) || 0,
      });

      if (newUserRole === 'Admin' && cleanUid) {
        await onGrantAdmin(createdUid, cleanEmail, cleanName || cleanEmail);
      }

      setNewUserEmail('');
      setNewUserName('');
      setNewUserUid('');
      setNewUserRole('Editor');
      setNewUserPlan('Enterprise');
      setNewUserWorkgroupId('');
      setNewUserStatus('Active');
      setNewUserHours('100');
      setShowAddUser(false);
      onNotice(
        `Provisioned user ${cleanEmail} (${newUserRole} · ${newUserPlan}) without restriction.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add user account.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleProvisionUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to provision users.');
      return;
    }
    const cleanEmail = newUserEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      onError('Enter a valid email address for the new user.');
      return;
    }

    if (newUserRole === 'Admin') {
      onRequestDelete({
        label: `Provision new Admin account for ${cleanEmail}`,
        description:
          'You are creating a user with Administrator privileges. If a Firebase UID is supplied, they will immediately receive full Admin Console authority.',
        severity: 'danger',
        confirmLabel: 'Provision Admin Account',
        impactDetails: [
          `Email: ${cleanEmail}`,
          `Role: Admin · Plan: ${newUserPlan} · Quota: ${Number(newUserHours) || 0}h`,
          newUserUid.trim()
            ? `Linked Firebase UID: ${newUserUid.trim()} (will be added to /admins)`
            : 'No Firebase UID linked yet (directory record only until linked)',
        ],
        onConfirm: executeProvisionUser,
      });
      return;
    }

    void executeProvisionUser();
  };

  const handleCreateWorkgroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudSynced) {
      onError('Sign in with a verified cloud admin account to create workgroups.');
      return;
    }
    setCreatingWg(true);
    try {
      await createWorkgroup({
        name: wgName,
        plan: wgPlan,
        seatLimit: Number(wgSeats) || 25,
        monthlyHoursQuota: Number(wgHours) || 100,
        dataResidency: wgResidency,
        privacyShieldLocked: wgLockPrivacy,
        leadEmail: wgLeadEmail,
        createdBy: currentAdminEmail,
      });
      const createdName = wgName.trim();
      setWgName('');
      setWgLeadEmail('');
      onNotice(`Workgroup "${createdName}" created without billing restrictions.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create workgroup.');
    } finally {
      setCreatingWg(false);
    }
  };

  const handleGrantAdminSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const uid = newAdminUid.trim();
    const email = newAdminEmail.trim();
    const displayName = newAdminName.trim();
    if (!uid || !email) return;

    onRequestDelete({
      label: `Grant delegated Admin access to ${email}`,
      description:
        'Delegated administrators gain unrestricted control over all workspace studies, user accounts, workgroups, billing records, vouchers, API keys, and MCP endpoints.',
      severity: 'danger',
      confirmLabel: 'Grant Admin Access',
      impactDetails: [`Target Email: ${email}`, `Firebase UID: ${uid}`],
      onConfirm: async () => {
        setGrantingAdmin(true);
        try {
          await onGrantAdmin(uid, email, displayName);
          setNewAdminUid('');
          setNewAdminEmail('');
          setNewAdminName('');
          onNotice(`Delegated admin access granted to ${email}.`);
        } catch (err) {
          onError(err instanceof Error ? err.message : 'Could not grant admin access.');
        } finally {
          setGrantingAdmin(false);
        }
      },
    });
  };

  const handleCopyUid = () => {
    if (!currentUserUid) return;
    navigator.clipboard.writeText(currentUserUid).catch(() => {});
    setCopiedUid(true);
    window.setTimeout(() => setCopiedUid(false), 1800);
  };

  return (
    <div className="space-y-8">
      {/* 1. User Accounts Directory */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
        <div className="p-6 border-b border-[var(--sys-outline-variant)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--sys-primary)]" />
              User Accounts Directory ({combinedUsers.length})
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Inspect active, suspended, and pending signups, approve pending users, or permanently
              deny and remove any account from Authentication and Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingAuthUsers || !isCloudSynced}
              onClick={() => void loadAuthUsers(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAuthUsers ? 'animate-spin' : ''}`} />
              <span>Sync Auth Users</span>
            </button>
            <button
              type="button"
              disabled={!isCloudSynced || combinedUsers.length === 0}
              onClick={handleBulkResetActiveQuotas}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Quotas</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddUser((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-primary cursor-pointer whitespace-nowrap"
            >
              {showAddUser ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
              <span>{showAddUser ? 'Close Form' : 'Add User'}</span>
            </button>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sys-on-surface-tertiary)]" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filter by email, name, UID…"
                className="pl-8 pr-3 py-1.5 text-xs sys-input w-52"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
              className="px-2.5 py-1.5 text-xs sys-input"
            >
              <option value="All">All Roles</option>
              <option value="Admin">Admin</option>
              <option value="Editor">Editor</option>
              <option value="Viewer">Viewer</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | UserAccountStatus)}
              className="px-2.5 py-1.5 text-xs sys-input"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending ({pendingUsersCount})</option>
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
            </select>
          </div>
        </div>

        {(pendingUsersCount > 0 || authIamRequired) && (
          <div
            className="px-6 py-3 border-b border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: 'var(--sys-warning-bg)',
              color: 'var(--sys-warning-fg)',
            }}
          >
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {pendingUsersCount > 0
                  ? `${pendingUsersCount} pending account${pendingUsersCount === 1 ? '' : 's'} awaiting verification or administrator action.`
                  : 'Syncing Firebase Auth accounts requires Firebase Authentication Admin IAM permission.'}
              </span>
            </div>
            {pendingUsersCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'Pending' ? 'All' : 'Pending'))
                }
                className="px-3 py-1 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] border border-[var(--sys-outline)] font-semibold text-[11px] cursor-pointer self-start sm:self-auto"
              >
                {statusFilter === 'Pending'
                  ? 'Show All Users'
                  : `View Pending (${pendingUsersCount})`}
              </button>
            )}
          </div>
        )}

        {/* Unrestricted Admin User Provisioning Form */}
        {showAddUser && (
          <form
            onSubmit={handleProvisionUserSubmit}
            className="p-6 bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)] space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[var(--sys-primary)]" />
                  Provision User Account (Owner Unrestricted)
                </h3>
                <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
                  Create a directory account directly with any plan tier, workgroup, or hours quota
                  — no Stripe seat subscription required.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="add-user-email"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Email Address *
                </label>
                <input
                  id="add-user-email"
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="researcher@company.com"
                  className="w-full px-3 py-2 text-xs sys-input"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-name"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Display Name
                </label>
                <input
                  id="add-user-name"
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="e.g. Jordan Patel"
                  className="w-full px-3 py-2 text-xs sys-input"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-uid"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Firebase UID (optional)
                </label>
                <input
                  id="add-user-uid"
                  type="text"
                  value={newUserUid}
                  onChange={(e) => setNewUserUid(e.target.value)}
                  placeholder="Auto-generated if blank"
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-hours"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Hours Quota (0 – 1,000,000h)
                </label>
                <input
                  id="add-user-hours"
                  type="number"
                  min={0}
                  max={1000000}
                  step={5}
                  value={newUserHours}
                  onChange={(e) => setNewUserHours(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="add-user-role"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Role
                </label>
                <select
                  id="add-user-role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full px-2.5 py-2 text-xs sys-input"
                >
                  <option value="Editor">Editor</option>
                  <option value="Viewer">Viewer</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-plan"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Plan Tier
                </label>
                <select
                  id="add-user-plan"
                  value={newUserPlan}
                  onChange={(e) => setNewUserPlan(e.target.value as UserPlanTier)}
                  className="w-full px-2.5 py-2 text-xs sys-input"
                >
                  <option value="Free">Free</option>
                  <option value="Starter">Starter</option>
                  <option value="Growth">Growth</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-wg"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Workgroup
                </label>
                <select
                  id="add-user-wg"
                  value={newUserWorkgroupId}
                  onChange={(e) => setNewUserWorkgroupId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs sys-input"
                >
                  <option value="">Unassigned</option>
                  {workgroups.map((wg) => (
                    <option key={wg.id} value={wg.id}>
                      {wg.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-user-status"
                  className="text-[11px] font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Initial Status
                </label>
                <select
                  id="add-user-status"
                  value={newUserStatus}
                  onChange={(e) => setNewUserStatus(e.target.value as UserAccountStatus)}
                  className="w-full px-2.5 py-2 text-xs sys-input"
                >
                  <option value="Active">Active</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="px-3.5 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingUser || !newUserEmail.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingUser ? 'Provisioning…' : 'Create User Account'}</span>
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)] text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Workgroup</th>
                <th className="py-3 px-4">Hours Quota</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sys-outline-variant)]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 px-4 text-center text-[var(--sys-on-surface-secondary)]"
                  >
                    No user accounts match the current filter. Click &ldquo;Add User&rdquo; above or
                    wait for verified users to sign in.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isRoot = user.email.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();
                  const isSelf = currentUserUid === user.uid;
                  const isBusy = busyUid === user.uid;
                  const isPending = user.status === 'Pending';
                  const controlsDisabled = isRoot || isBusy || !user.hasFirestoreDoc;
                  return (
                    <tr
                      key={user.uid}
                      className="hover:bg-[var(--sys-surface-low)]/60 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--sys-on-surface)] flex items-center gap-1.5 flex-wrap">
                          <span>{user.displayName}</span>
                          {isRoot && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                              · Root
                            </span>
                          )}
                          {isPending && (
                            <span
                              className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-[var(--sys-radius-xs)]"
                              style={{
                                backgroundColor: 'var(--sys-warning-bg)',
                                color: 'var(--sys-warning-fg)',
                              }}
                            >
                              Pending
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--sys-on-surface-secondary)]">
                          {user.email}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--sys-on-surface-tertiary)]">
                          {shortUid(user.uid)} · {user.provider} ·{' '}
                          {user.emailVerified ? 'Verified' : 'Unverified'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Role for ${user.email}`}
                          disabled={controlsDisabled}
                          value={isRoot ? 'Admin' : user.role}
                          onChange={(e) =>
                            requestUpdateUser(user, { role: e.target.value as UserRole })
                          }
                          className="px-2 py-1 text-xs sys-input disabled:opacity-60"
                        >
                          <option value="Admin">Admin</option>
                          <option value="Editor">Editor</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Plan for ${user.email}`}
                          disabled={isBusy || !user.hasFirestoreDoc}
                          value={user.plan}
                          onChange={(e) =>
                            requestUpdateUser(user, { plan: e.target.value as UserPlanTier })
                          }
                          className="px-2 py-1 text-xs sys-input disabled:opacity-60"
                        >
                          <option value="Free">Free</option>
                          <option value="Starter">Starter</option>
                          <option value="Growth">Growth</option>
                          <option value="Enterprise">Enterprise</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Workgroup for ${user.email}`}
                          disabled={isBusy || !user.hasFirestoreDoc}
                          value={user.workgroupId}
                          onChange={(e) =>
                            requestUpdateUser(user, { workgroupId: e.target.value })
                          }
                          className="px-2 py-1 text-xs sys-input max-w-[160px] disabled:opacity-60"
                        >
                          <option value="">Unassigned</option>
                          {workgroups.map((wg) => (
                            <option key={wg.id} value={wg.id}>
                              {wg.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            key={`${user.uid}-${user.hoursQuota}-${quotaInputVersion}`}
                            type="number"
                            min={0}
                            max={1000000}
                            step={1}
                            aria-label={`Hours quota for ${user.email}`}
                            disabled={isBusy || !user.hasFirestoreDoc}
                            defaultValue={user.hoursQuota}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setQuotaInputVersion((v) => v + 1);
                              }
                            }}
                            onBlur={(e) => {
                              const next = Number(e.target.value);
                              if (
                                Number.isFinite(next) &&
                                next >= 0 &&
                                next <= 1000000 &&
                                next !== user.hoursQuota
                              ) {
                                requestUpdateUser(user, { hoursQuota: next });
                              } else if (!Number.isFinite(next) || next < 0 || next > 1000000) {
                                setQuotaInputVersion((v) => v + 1);
                              }
                            }}
                            className="w-20 px-2 py-1 text-xs font-mono sys-input disabled:opacity-60"
                          />
                          <span className="text-[11px] text-[var(--sys-on-surface-tertiary)]">h</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openResetQuotaModal(user)}
                            title={`Reset hours quota for ${user.email}`}
                            aria-label={`Reset hours quota for ${user.email}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] hover:border-[var(--sys-primary)] text-[11px] font-medium text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-primary)] cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Status for ${user.email}`}
                          disabled={controlsDisabled}
                          value={user.status}
                          onChange={(e) =>
                            requestUpdateUser(user, {
                              status: e.target.value as UserAccountStatus,
                            })
                          }
                          className={`px-2 py-1 text-xs sys-input disabled:opacity-60 ${
                            user.status === 'Suspended'
                              ? 'text-[var(--sys-danger-fg)] border-[var(--sys-danger-fg)]/40'
                              : user.status === 'Pending'
                                ? 'text-[var(--sys-warning-fg)] border-[var(--sys-warning-fg)]/40'
                                : ''
                          }`}
                        >
                          <option value="Active">Active</option>
                          <option value="Suspended">Suspended</option>
                          <option value="Pending">Pending</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isRoot || isSelf ? (
                          <span className="text-[11px] font-medium text-[var(--sys-on-surface-tertiary)]">
                            Protected
                          </span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isPending && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  if (!isCloudSynced) {
                                    onError('Sign in with a verified cloud admin account first.');
                                    return;
                                  }
                                  setBusyUid(user.uid);
                                  try {
                                    await approvePendingUserAccount({
                                      uid: user.uid,
                                      email: user.email,
                                      displayName: user.displayName,
                                      provider: user.provider,
                                      emailVerified: user.emailVerified,
                                    });
                                    onNotice(`Approved ${user.email} and activated account.`);
                                  } catch (err) {
                                    onError(
                                      err instanceof Error ? err.message : 'Unable to approve user.'
                                    );
                                  } finally {
                                    setBusyUid(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-[var(--sys-radius-sm)] cursor-pointer disabled:opacity-50"
                                style={{
                                  backgroundColor: 'var(--sys-success-bg)',
                                  color: 'var(--sys-success-fg)',
                                }}
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                onRequestDelete({
                                  label: isPending
                                    ? `Deny & delete pending user ${user.email}`
                                    : `Delete user account ${user.email}`,
                                  description:
                                    'Permanently deletes this user from Firebase Authentication and purges their workspace profile and owned research data from Firestore.',
                                  severity: 'danger',
                                  confirmLabel: isPending ? 'Deny & Delete User' : 'Delete User Account',
                                  impactDetails: [
                                    `User: ${user.displayName} (${user.email})`,
                                    `Status: ${user.status} · Verified: ${
                                      user.emailVerified ? 'Yes' : 'No'
                                    }`,
                                    `Role: ${user.role} · Plan: ${user.plan} · Quota: ${user.hoursQuota}h`,
                                  ],
                                  onConfirm: async () => {
                                    const result = await deleteUserCompletelyByAdmin(user.uid);
                                    setAuthUsers((prev) =>
                                      prev.filter((au) => au.uid !== user.uid)
                                    );
                                    if (result.iamRequired) {
                                      onNotice(
                                        `Removed ${user.email} from Firestore (${result.deletedDocsCount} records). Grant Firebase Authentication Admin IAM role to also delete their Auth login.`
                                      );
                                    } else {
                                      onNotice(
                                        `Permanently deleted ${user.email} (${result.deletedDocsCount} Firestore record${result.deletedDocsCount === 1 ? '' : 's'} & Auth login removed).`
                                      );
                                    }
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{isPending ? 'Deny & Delete' : 'Delete'}</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Workgroups / Departments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--sys-primary)]" />
              Create Workgroup
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Create unlimited teams or client squads with unrestricted seat caps, synthesis quotas,
              and regional residency policies.
            </p>
          </div>

          <form onSubmit={handleCreateWorkgroup} className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="wg-name"
                className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
              >
                Workgroup Name
              </label>
              <input
                id="wg-name"
                type="text"
                required
                value={wgName}
                onChange={(e) => setWgName(e.target.value)}
                placeholder="e.g. Core Checkout Research"
                className="w-full px-3 py-2 text-xs sys-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="wg-plan"
                  className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Plan Tier
                </label>
                <select
                  id="wg-plan"
                  value={wgPlan}
                  onChange={(e) => setWgPlan(e.target.value as WorkgroupPlan)}
                  className="w-full px-3 py-2 text-xs sys-input"
                >
                  <option value="Starter">Starter</option>
                  <option value="Growth">Growth</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="wg-residency"
                  className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Data Residency
                </label>
                <select
                  id="wg-residency"
                  value={wgResidency}
                  onChange={(e) => setWgResidency(e.target.value as DataResidencyRegion)}
                  className="w-full px-3 py-2 text-xs sys-input"
                >
                  {DATA_RESIDENCY_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="wg-seats"
                  className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Seat Limit
                </label>
                <input
                  id="wg-seats"
                  type="number"
                  min={1}
                  max={1000000}
                  value={wgSeats}
                  onChange={(e) => setWgSeats(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="wg-hours"
                  className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
                >
                  Monthly Hours Quota
                </label>
                <input
                  id="wg-hours"
                  type="number"
                  min={0}
                  max={10000000}
                  value={wgHours}
                  onChange={(e) => setWgHours(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono sys-input"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="wg-lead"
                className="text-xs font-medium text-[var(--sys-on-surface-secondary)]"
              >
                Workgroup Lead Email (optional)
              </label>
              <input
                id="wg-lead"
                type="email"
                value={wgLeadEmail}
                onChange={(e) => setWgLeadEmail(e.target.value)}
                placeholder="lead@company.com"
                className="w-full px-3 py-2 text-xs sys-input"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[var(--sys-on-surface)] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={wgLockPrivacy}
                onChange={(e) => setWgLockPrivacy(e.target.checked)}
                className="rounded"
              />
              <span>Enforce Privacy Shield PII redaction lock for this workgroup</span>
            </label>

            <button
              type="submit"
              disabled={creatingWg || !wgName.trim()}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingWg ? 'Creating Workgroup…' : 'Create Workgroup'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-6 border-b border-[var(--sys-outline-variant)]">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
              Active &amp; Archived Workgroups ({workgroups.length})
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
              Manage seat caps, regional routing, Privacy Shield locks, and archive status.
            </p>
          </div>
          <div className="divide-y divide-[var(--sys-outline-variant)]">
            {workgroups.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--sys-on-surface-secondary)]">
                No workgroups configured yet. Create your first department or client team on the left.
              </div>
            ) : (
              workgroups.map((wg) => {
                const assignedCount = memberCountByWorkgroup.get(wg.id) || 0;
                return (
                  <div
                    key={wg.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                          {wg.name}
                        </p>
                        <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)]">
                          /{wg.slug}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            wg.status === 'Active'
                              ? 'text-[var(--sys-success-fg)]'
                              : 'text-[var(--sys-on-surface-tertiary)]'
                          }`}
                        >
                          · {wg.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--sys-on-surface-secondary)] tabular-nums">
                        {wg.plan} · {assignedCount}/{wg.seatLimit.toLocaleString('en-GB')} seats ·{' '}
                        {wg.monthlyHoursQuota.toLocaleString('en-GB')}h/mo · {wg.dataResidency}
                        {wg.leadEmail ? ` · Lead: ${wg.leadEmail}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const unlocking = wg.privacyShieldLocked;
                          onRequestDelete({
                            label: `${unlocking ? 'Unlock' : 'Lock'} Privacy Shield for "${wg.name}"`,
                            description: unlocking
                              ? 'Disabling the Privacy Shield lock allows researchers in this workgroup to turn off automatic PII redaction on studies.'
                              : 'Locking Privacy Shield enforces mandatory PII redaction across all studies in this workgroup.',
                            severity: unlocking ? 'danger' : 'warning',
                            confirmLabel: unlocking ? 'Unlock Privacy Shield' : 'Enforce Privacy Lock',
                            impactDetails: [
                              `Workgroup: ${wg.name} (${assignedCount} assigned members)`,
                              `Privacy Shield Lock: ${wg.privacyShieldLocked ? 'Locked' : 'Flexible'} → ${!wg.privacyShieldLocked ? 'Locked' : 'Flexible'}`,
                            ],
                            onConfirm: async () => {
                              await updateWorkgroup(wg.id, {
                                privacyShieldLocked: !wg.privacyShieldLocked,
                              });
                              onNotice(
                                `Privacy Shield lock ${
                                  !wg.privacyShieldLocked ? 'enabled' : 'disabled'
                                } for ${wg.name}.`
                              );
                            },
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {wg.privacyShieldLocked ? 'Privacy Locked' : 'Privacy Flexible'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const nextStatus = wg.status === 'Active' ? 'Archived' : 'Active';
                          onRequestDelete({
                            label: `${nextStatus === 'Archived' ? 'Archive' : 'Restore'} workgroup "${wg.name}"`,
                            description:
                              nextStatus === 'Archived'
                                ? 'Archiving marks this workgroup inactive for new assignments while retaining its historical record.'
                                : 'Restoring returns this workgroup to Active status.',
                            severity: nextStatus === 'Archived' ? 'danger' : 'warning',
                            confirmLabel:
                              nextStatus === 'Archived' ? 'Archive Workgroup' : 'Restore Workgroup',
                            impactDetails: [
                              `Workgroup: ${wg.name} (${assignedCount} assigned members)`,
                              `Status: ${wg.status} → ${nextStatus}`,
                            ],
                            onConfirm: async () => {
                              await updateWorkgroup(wg.id, { status: nextStatus });
                              onNotice(`${wg.name} marked ${nextStatus}.`);
                            },
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {wg.status === 'Active' ? 'Archive' : 'Restore'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            label: `Delete workgroup "${wg.name}"`,
                            description:
                              'Permanently removes this workgroup record from Firestore. Assigned users will remain in the directory as unassigned.',
                            severity: 'danger',
                            confirmLabel: 'Delete Workgroup',
                            impactDetails: [
                              `Workgroup: ${wg.name} (/${wg.slug})`,
                              `Currently assigned members: ${assignedCount}`,
                            ],
                            onConfirm: async () => {
                              await deleteWorkgroup(wg.id);
                              onNotice(`Deleted workgroup "${wg.name}".`);
                            },
                          })
                        }
                        className="p-2 text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                        aria-label={`Delete ${wg.name}`}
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

      {/* 3. Authorised Administrators (Root + Delegated) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="p-6 border-b border-[var(--sys-outline-variant)]">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[var(--sys-primary)]" />
              Authorised Administrators
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
              Root Admin access is permanently enforced in Firestore Security Rules. Delegated
              admins receive full cross-workspace oversight and control.
            </p>
          </div>
          <div className="divide-y divide-[var(--sys-outline-variant)]">
            <div className="p-4 flex items-center justify-between gap-4 bg-[var(--sys-primary-container)]/30">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-[var(--sys-on-surface)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
                  <span>{ROOT_ADMIN_EMAIL}</span>
                </p>
                <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                  Permanent Root Administrator · Full Project &amp; Security Rules Control · Stripe Bypassed
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[var(--sys-primary)] shrink-0">
                Root Owner
              </span>
            </div>

            {adminAccounts.length === 0 ? (
              <div className="p-6 text-xs text-[var(--sys-on-surface-secondary)]">
                No delegated administrators configured. Promote a user in the directory above or
                grant access by Firebase UID on the right.
              </div>
            ) : (
              adminAccounts.map((admin) => (
                <div
                  key={admin.uid}
                  className="p-4 flex items-center justify-between gap-4"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                      {admin.displayName || admin.email}
                    </p>
                    <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                      {admin.email} · UID: <span className="font-mono">{shortUid(admin.uid)}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestDelete({
                        label: `Revoke admin access for ${admin.email}`,
                        description:
                          'Removes delegated admin privileges immediately. Their workspace data remains intact, but they will lose access to the Admin Control Centre.',
                        severity: 'danger',
                        confirmLabel: 'Revoke Admin Access',
                        impactDetails: [
                          `Admin: ${admin.displayName || admin.email}`,
                          `Firebase UID: ${admin.uid}`,
                        ],
                        onConfirm: async () => {
                          await onRevokeAdmin(admin.uid);
                          onNotice(`Revoked delegated admin access for ${admin.email}.`);
                        },
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer shrink-0"
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[var(--sys-primary)]" />
              Grant Delegated Admin by UID
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Add a verified collaborator&apos;s Firebase UID directly to `/admins/{'{uid}'}`.
            </p>
          </div>

          {currentUserUid && (
            <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
                  Your Firebase UID ({isRootAdmin ? 'Root Admin' : 'Admin'})
                </p>
                <p className="text-xs font-mono text-[var(--sys-on-surface)] truncate">
                  {currentUserUid}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs sys-btn-secondary shrink-0 cursor-pointer"
              >
                {copiedUid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUid ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}

          <form onSubmit={handleGrantAdminSubmit} className="space-y-3">
            <input
              type="text"
              required
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              placeholder="Firebase User UID"
              className="w-full px-3 py-2 text-xs font-mono sys-input"
            />
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="Collaborator email"
              className="w-full px-3 py-2 text-xs sys-input"
            />
            <input
              type="text"
              value={newAdminName}
              onChange={(e) => setNewAdminName(e.target.value)}
              placeholder="Display name (optional)"
              className="w-full px-3 py-2 text-xs sys-input"
            />
            <button
              type="submit"
              disabled={grantingAdmin || !newAdminUid.trim() || !newAdminEmail.trim()}
              className="w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
            >
              {grantingAdmin ? 'Granting Access…' : 'Grant Admin Access'}
            </button>
          </form>
        </section>
      </div>

      {resetTargetUser &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-quota-title"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
          >
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-xs"
              onClick={() => !resettingQuota && setResetTargetUser(null)}
              aria-hidden="true"
            />
            <div className="relative w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] shadow-2xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 id="reset-quota-title" className="text-base font-bold text-[var(--sys-on-surface)]">
                    Reset User Hours Quota
                  </h3>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
                    {resetTargetUser.displayName} ({resetTargetUser.email})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resettingQuota}
                  onClick={() => setResetTargetUser(null)}
                  aria-label="Close reset quota dialog"
                  className="p-1.5 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-3.5 text-xs flex items-center justify-between gap-2 tabular-nums">
                <span className="text-[var(--sys-on-surface-secondary)]">
                  Plan: <strong className="text-[var(--sys-on-surface)]">{resetTargetUser.plan}</strong> · Role:{' '}
                  <strong className="text-[var(--sys-on-surface)]">{resetTargetUser.role}</strong>
                </span>
                <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                  Current: {resetTargetUser.hoursQuota.toLocaleString('en-GB')}h
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                {(() => {
                  const planDefault = getDefaultQuotaForPlan(
                    resetTargetUser.plan,
                    resetTargetUser.role,
                    resetTargetUser.status
                  );
                  return (
                    <>
                      <button
                        type="button"
                        disabled={resettingQuota}
                        onClick={() => void handleApplyQuotaReset(planDefault)}
                        className="p-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-primary)]/40 bg-[var(--sys-primary-container)]/35 hover:border-[var(--sys-primary)] text-left cursor-pointer disabled:opacity-50"
                      >
                        <span className="block text-xs font-bold text-[var(--sys-on-surface)]">
                          Plan Default ({planDefault}h)
                        </span>
                        <span className="block text-[11px] text-[var(--sys-on-surface-secondary)] mt-0.5">
                          Restore {resetTargetUser.plan} allowance
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={resettingQuota}
                        onClick={() => void handleApplyQuotaReset(0)}
                        className="p-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] hover:border-[var(--sys-danger-fg)] text-left cursor-pointer disabled:opacity-50"
                      >
                        <span className="block text-xs font-bold text-[var(--sys-on-surface)]">
                          Reset to Zero (0h)
                        </span>
                        <span className="block text-[11px] text-[var(--sys-on-surface-secondary)] mt-0.5">
                          Clear remaining hours
                        </span>
                      </button>
                    </>
                  );
                })()}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(resetCustomValue);
                  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
                    onError('Enter a valid hours quota between 0 and 1,000,000.');
                    return;
                  }
                  void handleApplyQuotaReset(parsed);
                }}
                className="space-y-2.5"
              >
                <label
                  htmlFor="custom-reset-hours"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]"
                >
                  Or Set Custom Reset Balance (h)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="custom-reset-hours"
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.5"
                    disabled={resettingQuota}
                    value={resetCustomValue}
                    onChange={(e) => setResetCustomValue(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs font-mono sys-input"
                  />
                  <button
                    type="submit"
                    disabled={resettingQuota}
                    className="px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {resettingQuota ? 'Resetting…' : 'Apply Reset'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AdminUsersWorkgroupsTab;
