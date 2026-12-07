import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Least-privilege Drive scope required for Google OAuth verification
export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
] as const;

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const firebaseProjectId = firebaseConfig.projectId;
export const firebaseAuthDomain = firebaseConfig.authDomain;
export const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

// Validate connection to Firestore on startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// Structured Firestore Error Handling
export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Configure GoogleAuthProvider with requested Google Drive Workspace scopes
const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory cache ONLY for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isSigningIn) {
    cachedDriveAccessToken = null;
  }
});

export async function signInWithGoogleAndDrive(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken ?? null;
    cachedDriveAccessToken = accessToken;
    return { user: result.user, accessToken };
  } finally {
    isSigningIn = false;
  }
}

function getEmailVerificationSettings() {
  if (typeof window === 'undefined') return undefined;
  return {
    url: `${window.location.origin}/login?verified=1`,
    handleCodeInApp: false,
  };
}

async function sendVerificationEmailSafely(user: User): Promise<void> {
  try {
    const idToken = await user.getIdToken(true);
    const res = await fetch('/api/auth/send-verification-email', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    const data = (await res.json().catch(() => ({}))) as {
      sent?: boolean;
      alreadyVerified?: boolean;
      fallbackRequired?: boolean;
      error?: string;
    };

    if (res.ok && (data.sent || data.alreadyVerified)) {
      return;
    }

    if (!res.ok && !data.fallbackRequired) {
      throw new Error(data.error || 'Unable to send verification email.');
    }
  } catch (err) {
    // Only surface explicit rate-limit or mail-config errors; otherwise fall back safely
    if (
      err instanceof Error &&
      (err.message.includes('Please wait') || err.message.includes('SMTP/Resend'))
    ) {
      throw err;
    }
  }

  const actionSettings = getEmailVerificationSettings();
  try {
    await sendEmailVerification(user, actionSettings);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('auth/unauthorized-continue-uri') ||
      msg.includes('auth/invalid-continue-uri') ||
      msg.includes('auth/missing-continue-uri')
    ) {
      // Fallback to default Firebase Auth handler so verification email still sends on custom/preview domains
      await sendEmailVerification(user);
      return;
    }
    throw err;
  }
}

export async function signUpWithEmailAccount(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  isSigningIn = true;
  try {
    const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const trimmedName = displayName?.trim().slice(0, 80);
    if (trimmedName) {
      await updateProfile(result.user, { displayName: trimmedName });
    }
    await sendVerificationEmailSafely(result.user);
    return result.user;
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithEmailAccount(email: string, password: string): Promise<User> {
  isSigningIn = true;
  try {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    return result.user;
  } finally {
    isSigningIn = false;
  }
}

export async function sendPasswordResetForEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendCurrentUserVerification(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No authenticated account found.');
  }
  await sendVerificationEmailSafely(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearCachedDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export type AccountAuthProviderKind = 'password' | 'google' | 'unknown';

export function getAccountAuthProviderKind(user: User | null): AccountAuthProviderKind {
  if (!user) return 'unknown';
  const providers = (user.providerData || []).map((p) => p.providerId);
  if (providers.includes('password')) return 'password';
  if (providers.includes('google.com')) return 'google';
  return 'unknown';
}

export async function reauthenticateCurrentUser(currentPassword?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No authenticated account found.');
  }
  const providerKind = getAccountAuthProviderKind(user);
  if (providerKind === 'password') {
    if (!user.email) {
      throw new Error('Account email is unavailable for password verification.');
    }
    if (!currentPassword) {
      throw new Error('Enter your current password to confirm account removal.');
    }
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  if (providerKind === 'google') {
    isSigningIn = true;
    try {
      await reauthenticateWithPopup(user, googleProvider);
    } finally {
      isSigningIn = false;
    }
    return;
  }

  if (currentPassword && user.email) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  isSigningIn = true;
  try {
    await reauthenticateWithPopup(user, googleProvider);
  } finally {
    isSigningIn = false;
  }
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No authenticated account found.');
  }
  cachedDriveAccessToken = null;
  await deleteUser(user);
}

export async function signOutFirebase(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

// Legacy safe export for any auxiliary service references
export const getGeminiModel = (
  _modelName?: string
): { generateContent: (prompt: string) => Promise<{ response: { text: () => string } }> } | null => {
  void _modelName;
  return null;
};

export default app;
