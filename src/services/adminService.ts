import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { DataResidencyRegion } from '../contexts/ResearchContext';
import { redeemVoucherWithServer, type StripeStatusReason } from './billingService';

export type UserRole = 'Admin' | 'Editor' | 'Viewer';
export type UserAccountStatus = 'Active' | 'Suspended' | 'Pending';
export type UserPlanTier = 'Free' | 'Starter' | 'Growth' | 'Enterprise';

export interface UserAccountRecord {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserAccountStatus;
  plan: UserPlanTier;
  workgroupId: string;
  provider: string;
  emailVerified: boolean;
  hoursQuota: number;
  createdAt?: string;
  updatedAt?: string;
}

export type WorkgroupPlan = 'Starter' | 'Growth' | 'Enterprise';
export type WorkgroupStatus = 'Active' | 'Archived';

export interface WorkgroupRecord {
  id: string;
  name: string;
  slug: string;
  plan: WorkgroupPlan;
  seatLimit: number;
  monthlyHoursQuota: number;
  dataResidency: DataResidencyRegion;
  privacyShieldLocked: boolean;
  status: WorkgroupStatus;
  leadEmail: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type BillingKind =
  | 'Subscription'
  | 'Credit Pack'
  | 'Enterprise Invoice'
  | 'Voucher Redemption'
  | 'Admin Adjustment';
export type BillingStatus = 'Paid' | 'Pending' | 'Refunded' | 'Comp';

export interface BillingRecord {
  id: string;
  customerEmail: string;
  workgroupName: string;
  packName: string;
  kind: BillingKind;
  amountGbp: number;
  hoursGranted: number;
  status: BillingStatus;
  reference: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type VoucherRewardType = 'Hours' | 'PercentOff' | 'PlanUpgrade';

export interface VoucherRecord {
  id: string;
  code: string;
  description: string;
  rewardType: VoucherRewardType;
  rewardValue: number;
  maxRedemptions: number;
  redemptionsUsed: number;
  expiresAt: string;
  active: boolean;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ApiKeyStatus = 'Active' | 'Revoked';

export interface ApiKeyRecord {
  id: string;
  label: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  status: ApiKeyStatus;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export type McpTransport = 'streamable-http' | 'sse';
export type McpAuthMode = 'Bearer' | 'API Key' | 'None';
export type McpServerStatus = 'Active' | 'Paused';

export interface McpServerRecord {
  id: string;
  name: string;
  endpointUrl: string;
  transport: McpTransport;
  authMode: McpAuthMode;
  capabilities: string[];
  status: McpServerStatus;
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SystemIntegrationStatus {
  geminiConfigured: boolean;
  ollamaConfigured?: boolean;
  ollamaModel?: string | null;
  activeAiProvider?: 'ollama' | 'gemini' | 'none';
  stripeConfigured: boolean;
  stripeStatusReason?: StripeStatusReason;
  stripeWebhookConfigured: boolean;
  figmaConfigured: boolean;
  emailDeliveryConfigured?: boolean;
  environment: string;
  firestoreRegion: string;
  serverTimeIso: string;
}

function clampStr(value: string, maxLen: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function formatTs(raw: unknown): string | undefined {
  if (raw instanceof Timestamp) {
    return raw.toDate().toISOString();
  }
  if (typeof raw === 'string') return raw;
  return undefined;
}

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(8);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function slugifyWorkgroup(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `team-${Date.now().toString(36)}`;
}

export function normalizeVoucherCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

const VOUCHER_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRandomVoucherCode(prefix = 'LP'): string {
  const cleanPrefix = normalizeVoucherCode(prefix)
    .replace(/-+$/g, '')
    .slice(0, 14);
  const bytes = new Uint8Array(8);
  window.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => VOUCHER_CHARSET[b % VOUCHER_CHARSET.length]);
  const blockA = chars.slice(0, 4).join('');
  const blockB = chars.slice(4, 8).join('');
  return cleanPrefix ? `${cleanPrefix}-${blockA}-${blockB}` : `LP-${blockA}-${blockB}`;
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return parsed.href.length >= 10 && parsed.href.length <= 512;
  } catch {
    return false;
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------
// Auto-sync signed-in user into /userAccounts/{uid} (including Pending signups)
// ---------------------------------------------------------------------------
export async function syncCurrentUserAccount(
  user: User,
  isAdminUser: boolean
): Promise<UserAccountRecord | null> {
  if (!user.uid || !user.email) {
    return null;
  }
  const ref = doc(db, 'userAccounts', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampStr(
      user.displayName || user.email.split('@')[0] || 'Workspace Member',
      120
    );
    const provider = clampStr(user.providerData?.[0]?.providerId || 'password', 40);
    const isVerified = Boolean(user.emailVerified);

    if (!snap.exists()) {
      const initial = {
        uid: user.uid,
        email: clampStr(user.email, 160),
        displayName,
        role: (isVerified && isAdminUser ? 'Admin' : 'Editor') as UserRole,
        status: (isVerified ? 'Active' : 'Pending') as UserAccountStatus,
        plan: (isVerified && isAdminUser ? 'Enterprise' : 'Free') as UserPlanTier,
        workgroupId: '',
        provider,
        emailVerified: isVerified,
        hoursQuota: isVerified ? (isAdminUser ? 100 : 15) : 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, initial);
      return {
        ...initial,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    const existing = snap.data();
    const existingStatus = (existing.status as UserAccountStatus) || 'Active';

    if (!isVerified) {
      return {
        uid: user.uid,
        email: String(existing.email || user.email),
        displayName: String(existing.displayName || displayName),
        role: (existing.role as UserRole) || 'Editor',
        status: existingStatus,
        plan: (existing.plan as UserPlanTier) || 'Free',
        workgroupId: String(existing.workgroupId || ''),
        provider: String(existing.provider || provider),
        emailVerified: Boolean(existing.emailVerified),
        hoursQuota: Number(existing.hoursQuota ?? 0),
        createdAt: formatTs(existing.createdAt),
        updatedAt: formatTs(existing.updatedAt),
      };
    }

    if (existingStatus === 'Pending' && existing.emailVerified === false) {
      const nextQuota = Math.min(15, Math.max(Number(existing.hoursQuota ?? 0), 15));
      await updateDoc(ref, {
        displayName,
        emailVerified: true,
        status: 'Active' as UserAccountStatus,
        hoursQuota: nextQuota,
        updatedAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        email: String(existing.email || user.email),
        displayName,
        role: (existing.role as UserRole) || 'Editor',
        status: 'Active',
        plan: (existing.plan as UserPlanTier) || 'Free',
        workgroupId: String(existing.workgroupId || ''),
        provider: String(existing.provider || provider),
        emailVerified: true,
        hoursQuota: nextQuota,
        createdAt: formatTs(existing.createdAt),
        updatedAt: new Date().toISOString(),
      };
    }

    // Only refresh safe self-profile fields so admin-assigned role/status/plan/workgroup are never overwritten
    await updateDoc(ref, {
      displayName,
      emailVerified: true,
      updatedAt: serverTimestamp(),
    });
    return {
      uid: user.uid,
      email: String(existing.email || user.email),
      displayName,
      role: (existing.role as UserRole) || 'Editor',
      status: existingStatus,
      plan: (existing.plan as UserPlanTier) || 'Free',
      workgroupId: String(existing.workgroupId || ''),
      provider: String(existing.provider || provider),
      emailVerified: true,
      hoursQuota: Number(existing.hoursQuota ?? 15),
      createdAt: formatTs(existing.createdAt),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn('User directory sync skipped:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Real-time Admin Collection Subscriptions
// ---------------------------------------------------------------------------
export function subscribeUserAccounts(
  onData: (items: UserAccountRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'userAccounts'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: UserAccountRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            email: String(data.email || ''),
            displayName: String(data.displayName || 'Member'),
            role: (data.role as UserRole) || 'Editor',
            status: (data.status as UserAccountStatus) || 'Active',
            plan: (data.plan as UserPlanTier) || 'Free',
            workgroupId: String(data.workgroupId || ''),
            provider: String(data.provider || 'password'),
            emailVerified: Boolean(data.emailVerified),
            hoursQuota: Number(data.hoursQuota ?? 0),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'userAccounts');
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export function subscribeWorkgroups(
  onData: (items: WorkgroupRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'workgroups'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: WorkgroupRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'Untitled Workgroup'),
            slug: String(data.slug || d.id),
            plan: (data.plan as WorkgroupPlan) || 'Growth',
            seatLimit: Number(data.seatLimit ?? 10),
            monthlyHoursQuota: Number(data.monthlyHoursQuota ?? 50),
            dataResidency: (data.dataResidency as DataResidencyRegion) || 'EU-West (London)',
            privacyShieldLocked: Boolean(data.privacyShieldLocked),
            status: (data.status as WorkgroupStatus) || 'Active',
            leadEmail: String(data.leadEmail || ''),
            createdBy: String(data.createdBy || ''),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'workgroups');
      } catch {
        // Logged
      }
    }
  );
}

export function subscribeBillingRecords(
  onData: (items: BillingRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'billingRecords'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: BillingRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            customerEmail: String(data.customerEmail || ''),
            workgroupName: String(data.workgroupName || ''),
            packName: String(data.packName || ''),
            kind: (data.kind as BillingKind) || 'Credit Pack',
            amountGbp: Number(data.amountGbp ?? 0),
            hoursGranted: Number(data.hoursGranted ?? 0),
            status: (data.status as BillingStatus) || 'Paid',
            reference: String(data.reference || ''),
            createdBy: String(data.createdBy || ''),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'billingRecords');
      } catch {
        // Logged
      }
    }
  );
}

export function subscribeVouchers(
  onData: (items: VoucherRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'vouchers'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: VoucherRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            code: String(data.code || d.id),
            description: String(data.description || ''),
            rewardType: (data.rewardType as VoucherRewardType) || 'Hours',
            rewardValue: Number(data.rewardValue ?? 10),
            maxRedemptions: Number(data.maxRedemptions ?? 10),
            redemptionsUsed: Number(data.redemptionsUsed ?? 0),
            expiresAt: String(data.expiresAt || ''),
            active: Boolean(data.active),
            createdBy: String(data.createdBy || ''),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'vouchers');
      } catch {
        // Logged
      }
    }
  );
}

export function subscribeApiKeys(
  onData: (items: ApiKeyRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'apiKeys'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: ApiKeyRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            label: String(data.label || 'Untitled Key'),
            keyPrefix: String(data.keyPrefix || ''),
            keyHash: String(data.keyHash || ''),
            scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
            status: (data.status as ApiKeyStatus) || 'Active',
            createdBy: String(data.createdBy || ''),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'apiKeys');
      } catch {
        // Logged
      }
    }
  );
}

export function subscribeMcpServers(
  onData: (items: McpServerRecord[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'mcpServers'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: McpServerRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'MCP Server'),
            endpointUrl: String(data.endpointUrl || ''),
            transport: (data.transport as McpTransport) || 'streamable-http',
            authMode: (data.authMode as McpAuthMode) || 'Bearer',
            capabilities: Array.isArray(data.capabilities) ? data.capabilities.map(String) : [],
            status: (data.status as McpServerStatus) || 'Active',
            notes: String(data.notes || ''),
            createdBy: String(data.createdBy || ''),
            createdAt: formatTs(data.createdAt),
            updatedAt: formatTs(data.updatedAt),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => {
      onError?.(err.message);
      try {
        handleFirestoreError(err, OperationType.LIST, 'mcpServers');
      } catch {
        // Logged
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Users CRUD
// ---------------------------------------------------------------------------
export async function createUserAccountByAdmin(input: {
  uid?: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserAccountStatus;
  plan: UserPlanTier;
  workgroupId: string;
  hoursQuota: number;
}): Promise<string> {
  const cleanEmail = clampStr(input.email, 160);
  if (cleanEmail.length < 3 || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address for the new user.');
  }
  const cleanUid = (input.uid || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const targetUid = cleanUid || makeDocId('usr');
  const displayName =
    clampStr(input.displayName, 120) || cleanEmail.split('@')[0] || 'Workspace Member';

  const ref = doc(db, 'userAccounts', targetUid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`A user account with UID "${targetUid}" already exists.`);
  }

  await setDoc(ref, {
    uid: targetUid,
    email: cleanEmail,
    displayName,
    role: input.role,
    status: input.status,
    plan: input.plan,
    workgroupId: clampStr(input.workgroupId, 128),
    provider: cleanUid ? 'admin-linked' : 'admin-provisioned',
    emailVerified: true,
    hoursQuota: clampNum(input.hoursQuota, 0, 1000000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return targetUid;
}

export async function updateUserAccount(
  uid: string,
  patch: Partial<Pick<UserAccountRecord, 'role' | 'status' | 'plan' | 'workgroupId' | 'hoursQuota' | 'displayName'>>
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.role !== undefined) payload.role = patch.role;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.plan !== undefined) payload.plan = patch.plan;
  if (patch.workgroupId !== undefined) payload.workgroupId = clampStr(patch.workgroupId, 128);
  if (patch.hoursQuota !== undefined) payload.hoursQuota = clampNum(patch.hoursQuota, 0, 1000000);
  if (patch.displayName !== undefined) payload.displayName = clampStr(patch.displayName, 120) || 'Member';
  await updateDoc(doc(db, 'userAccounts', uid), payload);
}

export async function deleteUserAccount(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'userAccounts', uid));
}

export function getDefaultQuotaForPlan(
  plan: UserPlanTier,
  role: UserRole,
  status: UserAccountStatus
): number {
  if (status === 'Pending') return 0;
  if (role === 'Admin') return 100;
  switch (plan) {
    case 'Enterprise':
      return 500;
    case 'Growth':
      return 120;
    case 'Starter':
      return 40;
    case 'Free':
    default:
      return 15;
  }
}

export async function resetUserHoursQuotaByAdmin(
  user: Pick<
    UserAccountRecord,
    'uid' | 'email' | 'displayName' | 'role' | 'status' | 'plan' | 'workgroupId' | 'provider' | 'emailVerified'
  >,
  targetHours: number
): Promise<number> {
  const safeHours = Number(clampNum(targetHours, 0, 1000000).toFixed(1));
  const ref = doc(db, 'userAccounts', user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, {
      hoursQuota: safeHours,
      updatedAt: serverTimestamp(),
    });
    return safeHours;
  }

  await setDoc(ref, {
    uid: user.uid,
    email: clampStr(user.email, 160) || 'member@lyndaplus.app',
    displayName: clampStr(user.displayName, 120) || 'Workspace Member',
    role: user.role,
    status: user.status,
    plan: user.plan,
    workgroupId: clampStr(user.workgroupId || '', 128),
    provider: clampStr(user.provider || 'password', 40),
    emailVerified: Boolean(user.emailVerified),
    hoursQuota: safeHours,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return safeHours;
}

export async function resetAllActiveUsersQuotasByAdmin(
  users: Array<UserAccountRecord & { hasFirestoreDoc?: boolean }>,
  mode: 'plan_default' | 'zero'
): Promise<number> {
  const targets = users.filter((u) => u.status === 'Active');
  if (targets.length === 0) return 0;

  let updatedCount = 0;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const user of chunk) {
      const nextQuota =
        mode === 'zero'
          ? 0
          : getDefaultQuotaForPlan(user.plan, user.role, user.status);
      const ref = doc(db, 'userAccounts', user.uid);
      if (user.hasFirestoreDoc === false) {
        batch.set(ref, {
          uid: user.uid,
          email: clampStr(user.email, 160) || 'member@lyndaplus.app',
          displayName: clampStr(user.displayName, 120) || 'Workspace Member',
          role: user.role,
          status: user.status,
          plan: user.plan,
          workgroupId: clampStr(user.workgroupId || '', 128),
          provider: clampStr(user.provider || 'password', 40),
          emailVerified: Boolean(user.emailVerified),
          hoursQuota: nextQuota,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(ref, {
          hoursQuota: nextQuota,
          updatedAt: serverTimestamp(),
        });
      }
      updatedCount += 1;
    }
    await batch.commit();
  }
  return updatedCount;
}

export interface AuthDirectoryUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  disabled: boolean;
  provider: string;
  createdAt: string;
  lastSignInAt: string;
}

export async function fetchAdminAuthUsers(): Promise<{
  users: AuthDirectoryUser[];
  iamRequired: boolean;
}> {
  const user = auth.currentUser;
  if (!user) return { users: [], iamRequired: false };
  const idToken = await user.getIdToken();
  const res = await fetch('/api/admin/auth-users', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Unable to fetch Auth users (${res.status}).`);
  }
  return (await res.json()) as { users: AuthDirectoryUser[]; iamRequired: boolean };
}

export async function approvePendingUserAccount(input: {
  uid: string;
  email: string;
  displayName: string;
  provider: string;
  emailVerified: boolean;
}): Promise<void> {
  const ref = doc(db, 'userAccounts', input.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const existingQuota = Number(snap.data()?.hoursQuota ?? 0);
    await updateDoc(ref, {
      status: 'Active' as UserAccountStatus,
      hoursQuota: existingQuota > 0 ? existingQuota : 15,
      updatedAt: serverTimestamp(),
    });
    return;
  }
  await setDoc(ref, {
    uid: input.uid,
    email: clampStr(input.email, 160),
    displayName: clampStr(input.displayName, 120) || 'Workspace Member',
    role: 'Editor' as UserRole,
    status: 'Active' as UserAccountStatus,
    plan: 'Free' as UserPlanTier,
    workgroupId: '',
    provider: clampStr(input.provider || 'password', 40),
    emailVerified: Boolean(input.emailVerified),
    hoursQuota: 15,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

const ADMIN_PURGE_COLLECTIONS = [
  'projects',
  'insights',
  'sessions',
  'participants',
  'tasks',
  'driveExports',
  'publicStudies',
  'studyResponses',
  'sessionAnalyses',
  'syntheticPersonas',
  'syntheticRuns',
] as const;

export async function deleteUserCompletelyByAdmin(targetUid: string): Promise<{
  deletedDocsCount: number;
  deletedAuth: boolean;
  iamRequired: boolean;
}> {
  const adminUser = auth.currentUser;
  if (!adminUser) {
    throw new Error('Administrator sign-in required.');
  }

  let deletedAuth = false;
  let iamRequired = false;
  const idToken = await adminUser.getIdToken();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });

  const payload = (await res.json().catch(() => ({}))) as {
    deletedAuth?: boolean;
    iamRequired?: boolean;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `Unable to delete Auth user (${res.status}).`);
  }

  deletedAuth = Boolean(payload.deletedAuth);
  iamRequired = Boolean(payload.iamRequired);

  let deletedDocsCount = 0;
  for (const colName of ADMIN_PURGE_COLLECTIONS) {
    while (true) {
      const q = query(collection(db, colName), where('ownerId', '==', targetUid), limit(400));
      const snap = await getDocs(q);
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      deletedDocsCount += snap.size;
      if (snap.size < 400) break;
    }
  }

  const accountRef = doc(db, 'userAccounts', targetUid);
  const accountSnap = await getDoc(accountRef);
  if (accountSnap.exists()) {
    await deleteDoc(accountRef);
    deletedDocsCount += 1;
  }

  const adminRef = doc(db, 'admins', targetUid);
  const adminSnap = await getDoc(adminRef);
  if (adminSnap.exists()) {
    await deleteDoc(adminRef);
    deletedDocsCount += 1;
  }

  return { deletedDocsCount, deletedAuth, iamRequired };
}

// ---------------------------------------------------------------------------
// Workgroups CRUD
// ---------------------------------------------------------------------------
export async function createWorkgroup(input: {
  name: string;
  plan: WorkgroupPlan;
  seatLimit: number;
  monthlyHoursQuota: number;
  dataResidency: DataResidencyRegion;
  privacyShieldLocked: boolean;
  leadEmail: string;
  createdBy: string;
}): Promise<string> {
  const id = makeDocId('wg');
  const cleanName = clampStr(input.name, 120);
  if (!cleanName) throw new Error('Workgroup name is required.');
  await setDoc(doc(db, 'workgroups', id), {
    name: cleanName,
    slug: slugifyWorkgroup(cleanName),
    plan: input.plan,
    seatLimit: Math.round(clampNum(input.seatLimit, 1, 1000000)),
    monthlyHoursQuota: clampNum(input.monthlyHoursQuota, 0, 10000000),
    dataResidency: input.dataResidency,
    privacyShieldLocked: Boolean(input.privacyShieldLocked),
    status: 'Active' as WorkgroupStatus,
    leadEmail: clampStr(input.leadEmail, 160),
    createdBy: clampStr(input.createdBy, 160) || 'admin@lyndaplus.app',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function updateWorkgroup(
  id: string,
  patch: Partial<
    Pick<
      WorkgroupRecord,
      'name' | 'plan' | 'seatLimit' | 'monthlyHoursQuota' | 'dataResidency' | 'privacyShieldLocked' | 'status' | 'leadEmail'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) {
    const cleanName = clampStr(patch.name, 120);
    if (cleanName) {
      payload.name = cleanName;
      payload.slug = slugifyWorkgroup(cleanName);
    }
  }
  if (patch.plan !== undefined) payload.plan = patch.plan;
  if (patch.seatLimit !== undefined) payload.seatLimit = Math.round(clampNum(patch.seatLimit, 1, 1000000));
  if (patch.monthlyHoursQuota !== undefined)
    payload.monthlyHoursQuota = clampNum(patch.monthlyHoursQuota, 0, 10000000);
  if (patch.dataResidency !== undefined) payload.dataResidency = patch.dataResidency;
  if (patch.privacyShieldLocked !== undefined) payload.privacyShieldLocked = Boolean(patch.privacyShieldLocked);
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.leadEmail !== undefined) payload.leadEmail = clampStr(patch.leadEmail, 160);
  await updateDoc(doc(db, 'workgroups', id), payload);
}

export async function deleteWorkgroup(id: string): Promise<void> {
  await deleteDoc(doc(db, 'workgroups', id));
}

// ---------------------------------------------------------------------------
// Billing & Sales Ledger CRUD + Formula-Safe CSV Export
// ---------------------------------------------------------------------------
export async function createBillingRecord(input: {
  customerEmail: string;
  workgroupName: string;
  packName: string;
  kind: BillingKind;
  amountGbp: number;
  hoursGranted: number;
  status: BillingStatus;
  reference: string;
  createdBy: string;
}): Promise<string> {
  const id = makeDocId('bill');
  const email = clampStr(input.customerEmail, 160);
  const packName = clampStr(input.packName, 120);
  if (email.length < 3 || !email.includes('@')) {
    throw new Error('Enter a valid customer email address.');
  }
  if (!packName) {
    throw new Error('Enter a pack, plan, or invoice description.');
  }
  await setDoc(doc(db, 'billingRecords', id), {
    customerEmail: email,
    workgroupName: clampStr(input.workgroupName, 120),
    packName,
    kind: input.kind,
    amountGbp: Number(clampNum(input.amountGbp, 0, 1000000).toFixed(2)),
    hoursGranted: Number(clampNum(input.hoursGranted, 0, 10000000).toFixed(1)),
    status: input.status,
    reference: clampStr(input.reference, 120),
    createdBy: clampStr(input.createdBy, 160) || 'admin@lyndaplus.app',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function updateBillingRecordStatus(id: string, status: BillingStatus): Promise<void> {
  await updateDoc(doc(db, 'billingRecords', id), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteBillingRecord(id: string): Promise<void> {
  await deleteDoc(doc(db, 'billingRecords', id));
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBillingCsv(records: BillingRecord[]): void {
  const headers = [
    'Record ID',
    'Date (ISO)',
    'Customer Email',
    'Workgroup',
    'Item / Pack',
    'Type',
    'Amount (GBP)',
    'Hours Granted',
    'Status',
    'Reference',
    'Recorded By',
  ];
  const rows = records.map((r) =>
    [
      r.id,
      r.createdAt || '',
      r.customerEmail,
      r.workgroupName,
      r.packName,
      r.kind,
      r.amountGbp.toFixed(2),
      r.hoursGranted.toFixed(1),
      r.status,
      r.reference,
      r.createdBy,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = `\uFEFF${headers.map(escapeCsvCell).join(',')}\r\n${rows.join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `lyndaplus-billing-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Vouchers & Promo Codes CRUD + Redemption
// ---------------------------------------------------------------------------
export async function createVoucher(input: {
  code: string;
  description: string;
  rewardType: VoucherRewardType;
  rewardValue: number;
  maxRedemptions: number;
  expiresAt: string;
  createdBy: string;
}): Promise<string> {
  const code = normalizeVoucherCode(input.code);
  if (code.length < 3) {
    throw new Error('Voucher code must be at least 3 characters (letters, numbers, hyphen, underscore).');
  }
  const ref = doc(db, 'vouchers', code);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`Voucher code "${code}" already exists.`);
  }
  await setDoc(ref, {
    code,
    description: clampStr(input.description, 240),
    rewardType: input.rewardType,
    rewardValue: clampNum(input.rewardValue, 1, 1000000),
    maxRedemptions: Math.round(clampNum(input.maxRedemptions, 1, 100000)),
    redemptionsUsed: 0,
    expiresAt: clampStr(input.expiresAt, 32),
    active: true,
    createdBy: clampStr(input.createdBy, 160) || 'admin@lyndaplus.app',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return code;
}

export async function createVoucherBatch(input: {
  prefix?: string;
  count: number;
  description: string;
  rewardType: VoucherRewardType;
  rewardValue: number;
  maxRedemptions: number;
  expiresAt: string;
  createdBy: string;
  existingCodes?: string[];
}): Promise<string[]> {
  const safeCount = Math.round(clampNum(input.count, 1, 50));
  const usedSet = new Set((input.existingCodes || []).map((c) => normalizeVoucherCode(c)));
  const generatedCodes: string[] = [];

  let attempts = 0;
  while (generatedCodes.length < safeCount && attempts < safeCount * 10) {
    attempts += 1;
    const candidate = generateRandomVoucherCode(input.prefix || 'LP');
    if (candidate.length >= 3 && !usedSet.has(candidate)) {
      usedSet.add(candidate);
      generatedCodes.push(candidate);
    }
  }

  if (generatedCodes.length === 0) {
    throw new Error('Unable to generate unique voucher codes. Try a different prefix.');
  }

  const batch = writeBatch(db);
  const safeDesc = clampStr(input.description, 240);
  const safeRewardValue = clampNum(input.rewardValue, 1, 1000000);
  const safeMaxRedemptions = Math.round(clampNum(input.maxRedemptions, 1, 100000));
  const safeExpiresAt = clampStr(input.expiresAt, 32);
  const safeCreatedBy = clampStr(input.createdBy, 160) || 'admin@lyndaplus.app';

  for (const code of generatedCodes) {
    const ref = doc(db, 'vouchers', code);
    batch.set(ref, {
      code,
      description: safeDesc,
      rewardType: input.rewardType,
      rewardValue: safeRewardValue,
      maxRedemptions: safeMaxRedemptions,
      redemptionsUsed: 0,
      expiresAt: safeExpiresAt,
      active: true,
      createdBy: safeCreatedBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return generatedCodes;
}

export function exportVouchersCsv(vouchers: VoucherRecord[]): void {
  const headers = [
    'Code',
    'Reward Type',
    'Reward Value',
    'Status',
    'Redemptions Used',
    'Max Redemptions',
    'Expires At',
    'Description',
    'Created By',
  ];
  const rows = vouchers.map((v) =>
    [
      v.code,
      v.rewardType,
      String(v.rewardValue),
      v.active ? 'Active' : 'Paused',
      String(v.redemptionsUsed),
      String(v.maxRedemptions),
      v.expiresAt || 'No expiry',
      v.description || '',
      v.createdBy || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = `\uFEFF${headers.map(escapeCsvCell).join(',')}\r\n${rows.join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `lyndaplus-vouchers-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function toggleVoucherActive(code: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, 'vouchers', code), {
    active,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteVoucher(code: string): Promise<void> {
  await deleteDoc(doc(db, 'vouchers', code));
}

export async function redeemVoucherCode(rawCode: string): Promise<{
  code: string;
  rewardType: VoucherRewardType;
  rewardValue: number;
  description: string;
  serverCredited?: boolean;
}> {
  const code = normalizeVoucherCode(rawCode);
  if (code.length < 3) {
    throw new Error('Enter a valid voucher code.');
  }

  try {
    const serverRes = await redeemVoucherWithServer(code);
    if (serverRes.serverHandled && serverRes.code) {
      return {
        code: serverRes.code,
        rewardType: (serverRes.rewardType as VoucherRewardType) || 'Hours',
        rewardValue: Number(serverRes.rewardValue ?? 0),
        description: String(serverRes.description || ''),
        serverCredited: Boolean(serverRes.serverCredited),
      };
    }
  } catch (err) {
    // Re-throw explicit voucher validation errors (not found, expired, paused, exhausted, unverified)
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const ref = doc(db, 'vouchers', code);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('Voucher code not found. Check the spelling and try again.');
  }
  const data = snap.data();
  if (!data.active) {
    throw new Error('This voucher code is currently paused or inactive.');
  }
  const expiresAt = String(data.expiresAt || '').trim();
  if (expiresAt) {
    const expiryDate = new Date(`${expiresAt}T23:59:59Z`);
    if (!Number.isNaN(expiryDate.getTime()) && expiryDate.getTime() < Date.now()) {
      throw new Error('This voucher code has expired.');
    }
  }
  const used = Number(data.redemptionsUsed ?? 0);
  const max = Number(data.maxRedemptions ?? 0);
  if (used >= max) {
    throw new Error('This voucher code has reached its redemption limit.');
  }

  await updateDoc(ref, {
    redemptionsUsed: used + 1,
    updatedAt: serverTimestamp(),
  });

  return {
    code,
    rewardType: (data.rewardType as VoucherRewardType) || 'Hours',
    rewardValue: Number(data.rewardValue ?? 0),
    description: String(data.description || ''),
    serverCredited: false,
  };
}

// ---------------------------------------------------------------------------
// API Keys CRUD (Prefix + SHA-256 Hash Only — Zero Plaintext Storage)
// ---------------------------------------------------------------------------
export async function generateWorkspaceApiKey(input: {
  label: string;
  scopes: string[];
  createdBy: string;
}): Promise<{ id: string; rawKey: string; keyPrefix: string }> {
  const label = clampStr(input.label, 120);
  if (!label) throw new Error('Provide a descriptive label for this API key.');
  const cleanScopes = Array.from(new Set(input.scopes.map((s) => s.trim()).filter(Boolean))).slice(0, 8);
  if (cleanScopes.length === 0) throw new Error('Select at least one API scope.');

  const randomBytes = new Uint8Array(32);
  window.crypto.getRandomValues(randomBytes);
  const hexSecret = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const rawKey = `lp_live_${hexSecret}`;
  const keyPrefix = rawKey.slice(0, 16);
  const keyHash = await sha256Hex(rawKey);
  const id = makeDocId('key');

  await setDoc(doc(db, 'apiKeys', id), {
    label,
    keyPrefix,
    keyHash,
    scopes: cleanScopes,
    status: 'Active' as ApiKeyStatus,
    createdBy: clampStr(input.createdBy, 160) || 'admin@lyndaplus.app',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { id, rawKey, keyPrefix };
}

export async function revokeApiKey(id: string): Promise<void> {
  await updateDoc(doc(db, 'apiKeys', id), {
    status: 'Revoked' as ApiKeyStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteApiKey(id: string): Promise<void> {
  await deleteDoc(doc(db, 'apiKeys', id));
}

// ---------------------------------------------------------------------------
// MCP Server Registry CRUD
// ---------------------------------------------------------------------------
export async function createMcpServer(input: {
  name: string;
  endpointUrl: string;
  transport: McpTransport;
  authMode: McpAuthMode;
  capabilities: string[];
  notes: string;
  createdBy: string;
}): Promise<string> {
  const name = clampStr(input.name, 120);
  const endpointUrl = clampStr(input.endpointUrl, 512);
  if (!name) throw new Error('MCP server name is required.');
  if (!isSafePublicHttpsUrl(endpointUrl)) {
    throw new Error('MCP endpoint must be a valid public HTTPS URL (localhost and private IPs are blocked).');
  }
  const cleanCaps = Array.from(new Set(input.capabilities.map((c) => c.trim()).filter(Boolean))).slice(0, 6);
  if (cleanCaps.length === 0) {
    throw new Error('Select at least one MCP capability.');
  }

  const id = makeDocId('mcp');
  await setDoc(doc(db, 'mcpServers', id), {
    name,
    endpointUrl,
    transport: input.transport,
    authMode: input.authMode,
    capabilities: cleanCaps,
    status: 'Active' as McpServerStatus,
    notes: clampStr(input.notes, 400),
    createdBy: clampStr(input.createdBy, 160) || 'admin@lyndaplus.app',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function toggleMcpServerStatus(id: string, status: McpServerStatus): Promise<void> {
  await updateDoc(doc(db, 'mcpServers', id), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMcpServer(id: string): Promise<void> {
  await deleteDoc(doc(db, 'mcpServers', id));
}

// ---------------------------------------------------------------------------
// Server Platform Integration Health Check (Booleans Only)
// ---------------------------------------------------------------------------
export async function fetchSystemIntegrationStatus(): Promise<SystemIntegrationStatus> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch('/api/admin/system-status', {
    method: 'GET',
    headers,
  });
  if (!res.ok) {
    throw new Error(`Unable to check platform status (${res.status}).`);
  }
  return (await res.json()) as SystemIntegrationStatus;
}
