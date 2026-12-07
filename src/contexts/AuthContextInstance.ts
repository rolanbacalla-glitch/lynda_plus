import { createContext } from 'react';
import type { User } from 'firebase/auth';

export const ROOT_ADMIN_EMAIL = 'rolan.bacalla@gmail.com';

export type WorkspaceRole = 'Admin' | 'Editor' | 'Viewer';

export interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  isDemoMode: boolean;
  isAdmin: boolean;
  isRootAdmin: boolean;
  userRole: WorkspaceRole;
  driveAccessToken: string | null;
  logout: () => Promise<void>;
  signInWithGoogle: () => Promise<{ user: User; accessToken: string | null }>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<User>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  connectGoogleDrive: () => Promise<string | null>;
  clearDriveToken: () => void;
  loginAsDemo: () => Promise<void>;
  deleteAccount: (currentPassword?: string) => Promise<{ deletedDocsCount: number }>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
