import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  clearCachedDriveAccessToken,
  db,
  deleteCurrentFirebaseUser,
  reauthenticateCurrentUser,
} from '../firebase';
import { clearIntegrationConfig } from './integrationService';

const OWNER_SCOPED_COLLECTIONS = [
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

const SESSION_AND_LOCAL_KEYS = [
  'lynda_plus_demo_user',
  'lyndaplus_workspace_state_v3',
  'lyndaplus_demo_session_v1',
  'lyndaplus_demo_synthetic_v1',
  'lyndaplus_pre_demo_theme',
  'lynda_credited_stripe_sessions',
  'lynda_demo_requests',
] as const;

async function purgeOwnedCollection(collectionName: string, uid: string): Promise<number> {
  let deleted = 0;
  while (true) {
    const q = query(
      collection(db, collectionName),
      where('ownerId', '==', uid),
      limit(400)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      break;
    }
    const batch = writeBatch(db);
    for (const docSnap of snap.docs) {
      batch.delete(docSnap.ref);
    }
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) {
      break;
    }
  }
  return deleted;
}

function purgeBrowserAccountCaches(): void {
  clearCachedDriveAccessToken();
  clearIntegrationConfig();
  if (typeof window === 'undefined') return;
  for (const key of SESSION_AND_LOCAL_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage access failures
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage access failures
    }
  }
}

export async function deleteAccountCompletely(
  currentPassword?: string
): Promise<{ deletedDocsCount: number }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No authenticated account found.');
  }

  // 1. Re-authenticate first so invalid credentials abort before any data is deleted
  await reauthenticateCurrentUser(currentPassword);

  const uid = user.uid;
  let deletedDocsCount = 0;

  // 2. Purge every owner-scoped collection in Firestore
  for (const collectionName of OWNER_SCOPED_COLLECTIONS) {
    deletedDocsCount += await purgeOwnedCollection(collectionName, uid);
  }

  // 3. Delete account profile and delegated admin record if present
  try {
    const userAccountRef = doc(db, 'userAccounts', uid);
    const userAccountSnap = await getDoc(userAccountRef);
    if (userAccountSnap.exists()) {
      await deleteDoc(userAccountRef);
      deletedDocsCount += 1;
    }
  } catch {
    // Ignore if absent
  }

  try {
    const adminRef = doc(db, 'admins', uid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await deleteDoc(adminRef);
      deletedDocsCount += 1;
    }
  } catch {
    // Ignore if absent or not an admin
  }

  // 4. Purge browser caches and in-memory tokens
  purgeBrowserAccountCaches();

  // 5. Permanently delete the Firebase Authentication user record
  await deleteCurrentFirebaseUser();

  return { deletedDocsCount };
}
