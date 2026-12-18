import React, { useCallback, useEffect, useState } from 'react';
import type { IdTokenResult, User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  clearCachedDriveAccessToken,
  db,
  getCachedDriveAccessToken,
  reloadCurrentUser,
  resendCurrentUserVerification,
  sendPasswordResetForEmail,
  signInWithEmailAccount,
  signInWithGoogleAndDrive,
  signOutFirebase,
  signUpWithEmailAccount,
} from '../firebase';
import {
  AuthContext,
  ROOT_ADMIN_EMAIL,
  type WorkspaceRole,
} from './AuthContextInstance';
import { deleteAccountCompletely } from '../services/accountService';
import { syncCurrentUserAccount } from '../services/adminService';

const DEMO_USER_KEY = 'lynda_plus_demo_user';
const LEGACY_DEMO_WORKSPACE_KEY = 'lyndaplus_workspace_state_v3';
const DEMO_SESSION_STORAGE_KEY = 'lyndaplus_demo_session_v1';

function purgeDemoSessionArtifacts(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(DEMO_USER_KEY);
  window.localStorage.removeItem(LEGACY_DEMO_WORKSPACE_KEY);
  window.sessionStorage.removeItem(DEMO_USER_KEY);
  window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
}

function readPersistedDemoUser(): User | null {
  if (typeof window === 'undefined') return null;
  // Purge any legacy persistent demo user left in localStorage
  window.localStorage.removeItem(DEMO_USER_KEY);
  const raw = window.sessionStorage.getItem(DEMO_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    window.sessionStorage.removeItem(DEMO_USER_KEY);
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => readPersistedDemoUser());
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => Boolean(readPersistedDemoUser()));
  const [loading, setLoading] = useState<boolean>(() => !readPersistedDemoUser());
  const [delegatedAdminUid, setDelegatedAdminUid] = useState<string | null>(null);
  const [, setAuthRefreshTick] = useState(0);
  // Strictly in-memory OAuth access token (never persisted in localStorage/sessionStorage)
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() =>
    getCachedDriveAccessToken()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        purgeDemoSessionArtifacts();
        setCurrentUser(user);
        setIsDemoMode(false);
        setDriveAccessToken(getCachedDriveAccessToken());
        setLoading(false);
        if (!user.emailVerified) {
          void syncCurrentUserAccount(user, false);
        }
      } else if (!window.sessionStorage.getItem(DEMO_USER_KEY)) {
        clearCachedDriveAccessToken();
        setDriveAccessToken(null);
        setDelegatedAdminUid(null);
        setCurrentUser(null);
        setIsDemoMode(false);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const isRootAdmin = Boolean(
    currentUser &&
      !isDemoMode &&
      currentUser.emailVerified &&
      currentUser.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL
  );

  // Check Firestore /admins/{uid} for delegated admin accounts (verified real users only)
  useEffect(() => {
    if (!currentUser || isDemoMode || !currentUser.emailVerified || isRootAdmin) {
      return;
    }

    let cancelled = false;
    const uid = currentUser.uid;

    const verifyDelegatedAdmin = async () => {
      try {
        const snap = await getDoc(doc(db, 'admins', uid));
        if (!cancelled) {
          setDelegatedAdminUid(snap.exists() && snap.data()?.role === 'Admin' ? uid : null);
        }
      } catch {
        if (!cancelled) {
          setDelegatedAdminUid(null);
        }
      }
    };

    void verifyDelegatedAdmin();
    return () => {
      cancelled = true;
    };
  }, [currentUser, isDemoMode, isRootAdmin]);

  const isDelegatedAdmin = Boolean(
    currentUser &&
      !isDemoMode &&
      currentUser.emailVerified &&
      delegatedAdminUid === currentUser.uid
  );

  const isAdmin = isRootAdmin || isDelegatedAdmin;
  const userRole: WorkspaceRole = isAdmin ? 'Admin' : 'Editor';

  const signInWithGoogle = async () => {
    purgeDemoSessionArtifacts();
    const result = await signInWithGoogleAndDrive();
    setCurrentUser(result.user);
    setIsDemoMode(false);
    setDriveAccessToken(result.accessToken);
    setLoading(false);
    return result;
  };

  const signInWithEmail = async (email: string, password: string) => {
    purgeDemoSessionArtifacts();
    clearCachedDriveAccessToken();
    const user = await signInWithEmailAccount(email, password);
    setCurrentUser(user);
    setIsDemoMode(false);
    setDriveAccessToken(null);
    setLoading(false);
    return user;
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    purgeDemoSessionArtifacts();
    clearCachedDriveAccessToken();
    const user = await signUpWithEmailAccount(email, password, displayName);
    setCurrentUser(user);
    setIsDemoMode(false);
    setDriveAccessToken(null);
    setLoading(false);
    return user;
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetForEmail(email);
  };

  const resendVerificationEmail = async () => {
    await resendCurrentUserVerification();
  };

  const refreshAuthUser = async (): Promise<boolean> => {
    const refreshed = await reloadCurrentUser();
    if (refreshed) {
      setCurrentUser(refreshed);
      setAuthRefreshTick((tick) => tick + 1);
      return Boolean(refreshed.emailVerified);
    }
    return false;
  };

  const connectGoogleDrive = async (): Promise<string | null> => {
    const result = await signInWithGoogle();
    return result.accessToken;
  };

  const clearDriveToken = () => {
    clearCachedDriveAccessToken();
    setDriveAccessToken(null);
  };

  const logout = useCallback(async () => {
    purgeDemoSessionArtifacts();
    clearCachedDriveAccessToken();
    setDriveAccessToken(null);
    setDelegatedAdminUid(null);
    try {
      await signOutFirebase();
    } catch {
      // Ignore Firebase signOut error in demo mode
    }
    setCurrentUser(null);
    setIsDemoMode(false);
  }, []);

  const deleteAccount = async (
    currentPassword?: string
  ): Promise<{ deletedDocsCount: number }> => {
    if (isDemoMode || !currentUser) {
      throw new Error('Demo preview accounts are ephemeral and have no persisted account to remove.');
    }
    const result = await deleteAccountCompletely(currentPassword);
    purgeDemoSessionArtifacts();
    clearCachedDriveAccessToken();
    setDriveAccessToken(null);
    setDelegatedAdminUid(null);
    setCurrentUser(null);
    setIsDemoMode(false);
    return result;
  };

  const simulateDemoLogin = () => {
    // Always start demo preview from a clean factory slate
    purgeDemoSessionArtifacts();

    const demoUser = {
      email: 'elena@lyndaplus.co',
      displayName: 'Elena Rodriguez',
      uid: 'demo-user-123',
      emailVerified: true,
      isAnonymous: false,
      metadata: {},
      providerData: [],
      refreshToken: '',
      tenantId: null,
      phoneNumber: null,
      photoURL: null,
      providerId: 'demo',
      delete: () => Promise.resolve(),
      getIdToken: () => Promise.resolve(''),
      getIdTokenResult: () => Promise.resolve({} as IdTokenResult),
      reload: () => Promise.resolve(),
      toJSON: () => ({}),
    } as unknown as User;

    window.sessionStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoUser));
    clearCachedDriveAccessToken();
    setDriveAccessToken(null);
    setDelegatedAdminUid(null);
    setCurrentUser(demoUser);
    setIsDemoMode(true);
    setLoading(false);
    return Promise.resolve();
  };

  const value = {
    currentUser,
    loading,
    isDemoMode,
    isAdmin,
    isRootAdmin,
    userRole,
    driveAccessToken,
    logout,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    requestPasswordReset,
    resendVerificationEmail,
    refreshAuthUser,
    connectGoogleDrive,
    clearDriveToken,
    loginAsDemo: simulateDemoLogin,
    deleteAccount,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
