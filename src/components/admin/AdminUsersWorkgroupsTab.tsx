import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { ROOT_ADMIN_EMAIL } from '../../contexts/AuthContextInstance';
import type { DataResidencyRegion } from '../../contexts/ResearchContext';
import {
  createWorkgroup,
  deleteUserAccount,
  deleteWorkgroup,
  updateUserAccount,
  updateWorkgroup,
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
  onConfirm: () => void | Promise<void>;
}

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

  // Create workgroup form
  const [wgName, setWgName] = useState('');
  const [wgPlan, setWgPlan] = useState<WorkgroupPlan>('Growth');
  const [wgSeats, setWgSeats] = useState('15');
  const [wgHours, setWgHours] = useState('100');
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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return userAccounts.filter((u) => {
      if (roleFilter !== 'All' && u.role !== roleFilter) return false;
      if (statusFilter !== 'All' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [userAccounts, userSearch, roleFilter, statusFilter]);

  const memberCountByWorkgroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of userAccounts) {
      if (u.workgroupId) {
        map.set(u.workgroupId, (map.get(u.workgroupId) || 0) + 1);
      }
    }
    return map;
  }, [userAccounts]);

  const handleUpdateUser = async (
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
      return;
    }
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
    } finally {
      setBusyUid(null);
    }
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
        seatLimit: Number(wgSeats) || 10,
        monthlyHoursQuota: Number(wgHours) || 50,
        dataResidency: wgResidency,
        privacyShieldLocked: wgLockPrivacy,
        leadEmail: wgLeadEmail,
        createdBy: currentAdminEmail,
      });
      setWgName('');
      setWgLeadEmail('');
      onNotice(`Workgroup "${wgName.trim()}" created.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create workgroup.');
    } finally {
      setCreatingWg(false);
    }
  };

  const handleGrantAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantingAdmin(true);
    try {
      await onGrantAdmin(newAdminUid, newAdminEmail, newAdminName);
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      onNotice(`Delegated admin access granted to ${newAdminEmail.trim()}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not grant admin access.');
    } finally {
      setGrantingAdmin(false);
    }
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
              User Accounts Directory ({userAccounts.length})
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Verified users register automatically on sign-in. Control roles, plan tiers, workgroup
              assignment, monthly hours quota, and account suspension from one table.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sys-on-surface-tertiary)]" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filter by email, name, UID…"
                className="pl-8 pr-3 py-1.5 text-xs sys-input w-56"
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
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
              <option value="Pending">Pending</option>
            </select>
          </div>
        </div>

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
                    No user accounts match the current filter. Verified users appear here as soon as
                    they sign in.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isRoot = user.email.toLowerCase() === ROOT_ADMIN_EMAIL.toLowerCase();
                  const isBusy = busyUid === user.uid;
                  return (
                    <tr
                      key={user.uid}
                      className="hover:bg-[var(--sys-surface-low)]/60 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--sys-on-surface)] flex items-center gap-1.5">
                          <span>{user.displayName}</span>
                          {isRoot && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                              · Root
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
                          disabled={isRoot || isBusy}
                          value={isRoot ? 'Admin' : user.role}
                          onChange={(e) =>
                            void handleUpdateUser(user, { role: e.target.value as UserRole })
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
                          disabled={isBusy}
                          value={user.plan}
                          onChange={(e) =>
                            void handleUpdateUser(user, { plan: e.target.value as UserPlanTier })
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
                          disabled={isBusy}
                          value={user.workgroupId}
                          onChange={(e) =>
                            void handleUpdateUser(user, { workgroupId: e.target.value })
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
                        <div className="inline-flex items-center gap-1">
                          <input
                            key={`${user.uid}-${user.hoursQuota}`}
                            type="number"
                            min={0}
                            max={10000}
                            step={5}
                            aria-label={`Hours quota for ${user.email}`}
                            disabled={isBusy}
                            defaultValue={user.hoursQuota}
                            onBlur={(e) => {
                              const next = Number(e.target.value);
                              if (Number.isFinite(next) && next !== user.hoursQuota) {
                                void handleUpdateUser(user, { hoursQuota: next });
                              }
                            }}
                            className="w-20 px-2 py-1 text-xs font-mono sys-input"
                          />
                          <span className="text-[11px] text-[var(--sys-on-surface-tertiary)]">h</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Status for ${user.email}`}
                          disabled={isRoot || isBusy}
                          value={user.status}
                          onChange={(e) =>
                            void handleUpdateUser(user, {
                              status: e.target.value as UserAccountStatus,
                            })
                          }
                          className={`px-2 py-1 text-xs sys-input disabled:opacity-60 ${
                            user.status === 'Suspended'
                              ? 'text-[var(--sys-danger-fg)] border-[var(--sys-danger-fg)]/40'
                              : ''
                          }`}
                        >
                          <option value="Active">Active</option>
                          <option value="Suspended">Suspended</option>
                          <option value="Pending">Pending</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isRoot ? (
                          <span className="text-[11px] font-medium text-[var(--sys-on-surface-tertiary)]">
                            Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              onRequestDelete({
                                label: `Remove ${user.email}`,
                                description:
                                  'Deletes this user directory record from Firestore. If they are also a delegated admin, revoke their admin entry first.',
                                onConfirm: async () => {
                                  await deleteUserAccount(user.uid);
                                  onNotice(`Removed ${user.email} from directory.`);
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--sys-danger-fg)] hover:bg-[var(--sys-danger-bg)] rounded-[var(--sys-radius-sm)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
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
              Organise teams or client squads with dedicated seat limits, synthesis quotas, and
              regional residency policies.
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
                  max={10000}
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
                  max={100000}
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
                        {wg.plan} · {assignedCount}/{wg.seatLimit} seats · {wg.monthlyHoursQuota}h/mo ·{' '}
                        {wg.dataResidency}
                        {wg.leadEmail ? ` · Lead: ${wg.leadEmail}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateWorkgroup(wg.id, {
                              privacyShieldLocked: !wg.privacyShieldLocked,
                            });
                            onNotice(
                              `Privacy Shield lock ${
                                !wg.privacyShieldLocked ? 'enabled' : 'disabled'
                              } for ${wg.name}.`
                            );
                          } catch (err) {
                            onError(err instanceof Error ? err.message : 'Update failed.');
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
                      >
                        {wg.privacyShieldLocked ? 'Privacy Locked' : 'Privacy Flexible'}
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const nextStatus = wg.status === 'Active' ? 'Archived' : 'Active';
                          try {
                            await updateWorkgroup(wg.id, { status: nextStatus });
                            onNotice(`${wg.name} marked ${nextStatus}.`);
                          } catch (err) {
                            onError(err instanceof Error ? err.message : 'Update failed.');
                          }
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
                              'Removes this workgroup record. Assigned users will remain in the directory as unassigned.',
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
                  Permanent Root Administrator · Full Project &amp; Security Rules Control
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
                        label: `Revoke admin for ${admin.email}`,
                        description:
                          'Removes delegated admin privileges immediately. Their workspace data remains intact.',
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
    </div>
  );
};

export default AdminUsersWorkgroupsTab;
