import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../hooks/useAuth';
import { clearIntegrationConfig } from '../services/integrationService';
import { isSafeFigmaUrl } from '../services/figmaService';
import {
  isSafeStimulusImageUrl,
  sanitizeStimulusImageUrlForCloud,
} from '../services/stimulusImageService';
import { syncCurrentUserAccount } from '../services/adminService';
import {
  mockProjects,
  mockInsights,
  mockParticipants,
  mockTeamMembers,
  mockSessions,
  mockTasks,
  mockInboxMessages,
  mockCampaigns,
  mockStudyResponses,
  ASSETS,
  resolveAvatarUrl,
  type Project,
  type InsightItem,
  type Participant,
  type TeamMember,
  type ResearchSession,
  type ResearchTask,
  type InboxMessage,
  type RecruitingCampaign,
  type StudyResponse,
  type SessionAnalysis,
  type SessionChapter,
  type ThemeMetric,
  type ClickTargetZone,
  type FiveSecondConfig,
  type UsabilityTaskItem,
  type InterviewSection,
} from '../data/mockData';
import {
  sanitizeClickTargetZone,
  sanitizeFiveSecondConfig,
  sanitizeUsabilityTasks,
  sanitizeInterviewSections,
  sanitizeTaskResults,
  sanitizeImpressionWords,
} from '../utils/methodConfigUtils';

export interface DriveAuditRecord {
  id: string;
  ownerId?: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  action: 'export_brief' | 'import_script' | 'attach_artifact';
  studyName: string;
  webViewLink: string;
  createdAtLabel: string;
}

export type DataResidencyRegion = 'EU-West (London)' | 'EU-Central (Frankfurt)' | 'UK-South';

export interface WorkspaceSettings {
  samlSsoEnforced: boolean;
  privacyShieldDefault: boolean;
  dataResidency: DataResidencyRegion;
  britishSpellingDefault: boolean;
  autoCorrectEnabledDefault: boolean;
  synthesisHoursPool: number;
  updatedBy: string;
  updatedAtLabel: string;
}

export interface AdminAccount {
  uid: string;
  email: string;
  displayName: string;
  role: 'Admin';
  grantedBy: string;
  createdAtLabel: string;
}

export interface SaveSessionAnalysisInput {
  projectId: string;
  studyName: string;
  participantName: string;
  fileName: string;
  durationLabel: string;
  summary: string;
  transcript: string;
  chapters: SessionChapter[];
  themes: ThemeMetric[];
  insights: Array<{
    title: string;
    description: string;
    severity: InsightItem['severity'];
    clipTime: string;
    mentions: number;
  }>;
  mediaObjectUrl?: string;
}

interface ResearchContextValue {
  projects: Project[];
  insights: InsightItem[];
  participants: Participant[];
  teamMembers: TeamMember[];
  sessions: ResearchSession[];
  tasks: ResearchTask[];
  inbox: InboxMessage[];
  campaigns: RecruitingCampaign[];
  driveExports: DriveAuditRecord[];
  studyResponses: StudyResponse[];
  sessionAnalyses: SessionAnalysis[];
  mediaObjectUrls: Record<string, string>;
  workspaceSettings: WorkspaceSettings;
  adminAccounts: AdminAccount[];
  credits: number;
  isCloudSynced: boolean;
  cloudError: string | null;
  currentUserStatus: 'Active' | 'Suspended' | 'Pending';
  currentUserPlan: 'Free' | 'Starter' | 'Growth' | 'Enterprise';
  addCredits: (hours: number) => void;
  setSynthesisHoursPool: (hours: number) => Promise<void>;
  addProject: (project: Omit<Project, 'id' | 'lastUpdated'>) => Promise<Project>;
  updateProjectStatus: (projectId: string, status: Project['status']) => void;
  updateProjectStimulus: (
    projectId: string,
    patch: { stimulusImageUrl?: string; figmaUrl?: string; exposureSeconds?: number }
  ) => Promise<void>;
  updateProjectMethodConfig: (
    projectId: string,
    patch: {
      firstClickTarget?: ClickTargetZone | null;
      fiveSecondConfig?: FiveSecondConfig | null;
      usabilityTasks?: UsabilityTaskItem[];
      interviewSections?: InterviewSection[];
      allowAsyncIntake?: boolean;
    }
  ) => Promise<void>;
  updateProjectQuestions: (projectId: string, questions: string[]) => Promise<void>;
  deleteProject: (projectId: string) => void;
  syncPublicStudy: (project: Project) => Promise<void>;
  recordLocalStudyResponse: (response: StudyResponse) => void;
  saveSessionAnalysis: (input: SaveSessionAnalysisInput) => Promise<SessionAnalysis>;
  addInsight: (insight: Omit<InsightItem, 'id' | 'timestamp'>) => void;
  deleteInsight: (insightId: string) => void;
  promoteInsightToTask: (insightId: string) => void;
  toggleParticipantShortlist: (participantId: string) => void;
  addParticipant: (
    p: Omit<Participant, 'id' | 'joined' | 'avatar' | 'sessionsCompleted' | 'shortlisted'>
  ) => void;
  deleteParticipant: (participantId: string) => void;
  addSession: (s: Omit<ResearchSession, 'id' | 'participantAvatar' | 'highlightsCount'>) => void;
  updateSessionStatus: (sessionId: string, status: ResearchSession['status']) => void;
  deleteSession: (sessionId: string) => void;
  addTask: (t: Omit<ResearchTask, 'id' | 'completed'>) => void;
  toggleTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  markThreadRead: (threadId: string) => void;
  replyToThread: (threadId: string, body: string) => void;
  addInboxThread: (recipient: string, subject: string, studyName: string, body: string) => void;
  inviteTeamMember: (email: string, role: TeamMember['role']) => void;
  updateTeamRole: (memberId: string, role: TeamMember['role']) => void;
  removeTeamMember: (memberId: string) => void;
  addCampaign: (
    campaign: Omit<RecruitingCampaign, 'id' | 'code' | 'invited' | 'screened' | 'confirmed'>
  ) => void;
  logDriveExport: (record: Omit<DriveAuditRecord, 'id' | 'createdAtLabel'>) => void;
  deleteDriveExport: (exportId: string) => void;
  updateWorkspaceSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'updatedBy' | 'updatedAtLabel'>>
  ) => Promise<void>;
  grantAdminAccess: (uid: string, email: string, displayName: string) => Promise<void>;
  revokeAdminAccess: (uid: string) => Promise<void>;
  resetDemoWorkspace: () => void;
}

const LEGACY_STORAGE_KEY = 'lyndaplus_workspace_state_v3';
const DEMO_STORAGE_KEY = 'lyndaplus_demo_session_v1';

const DEMO_LIMITS = {
  credits: 24,
  projects: 12,
  insights: 30,
  participants: 25,
  sessions: 25,
  tasks: 30,
  inbox: 25,
  campaigns: 15,
  responses: 30,
  driveExports: 20,
} as const;

const ResearchContext = createContext<ResearchContextValue | undefined>(undefined);

interface StoredState {
  projects: Project[];
  insights: InsightItem[];
  participants: Participant[];
  teamMembers: TeamMember[];
  sessions: ResearchSession[];
  tasks: ResearchTask[];
  inbox: InboxMessage[];
  campaigns: RecruitingCampaign[];
  driveExports: DriveAuditRecord[];
  studyResponses: StudyResponse[];
  sessionAnalyses: SessionAnalysis[];
  workspaceSettings: WorkspaceSettings;
  adminAccounts: AdminAccount[];
  credits: number;
}

const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  samlSsoEnforced: true,
  privacyShieldDefault: true,
  dataResidency: 'EU-West (London)',
  britishSpellingDefault: true,
  autoCorrectEnabledDefault: true,
  synthesisHoursPool: 12.4,
  updatedBy: 'Workspace Governance',
  updatedAtLabel: 'Default policy',
};

const DEFAULT_STATE: StoredState = {
  projects: mockProjects,
  insights: mockInsights,
  participants: mockParticipants,
  teamMembers: mockTeamMembers,
  sessions: mockSessions,
  tasks: mockTasks,
  inbox: mockInboxMessages,
  campaigns: mockCampaigns,
  driveExports: [],
  studyResponses: mockStudyResponses,
  sessionAnalyses: [],
  workspaceSettings: DEFAULT_WORKSPACE_SETTINGS,
  adminAccounts: [],
  credits: 12.4,
};

function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/gi, '').slice(0, 6);
  return `${prefix}_${Date.now()}_${rand}`;
}

function clampStr(value: string | undefined, maxLen: number, fallback = ''): string {
  const s = (value ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function cloneDefaultState(): StoredState {
  return {
    projects: mockProjects.map((p) => ({ ...p })),
    insights: mockInsights.map((i) => ({ ...i })),
    participants: mockParticipants.map((p) => ({ ...p, tags: [...p.tags] })),
    teamMembers: mockTeamMembers.map((m) => ({ ...m })),
    sessions: mockSessions.map((s) => ({ ...s })),
    tasks: mockTasks.map((t) => ({ ...t })),
    inbox: mockInboxMessages.map((m) => ({ ...m, messages: m.messages.map((item) => ({ ...item })) })),
    campaigns: mockCampaigns.map((c) => ({ ...c })),
    driveExports: [],
    studyResponses: mockStudyResponses.map((r) => ({
      ...r,
      impressionWords: r.impressionWords ? [...r.impressionWords] : undefined,
      taskResults: r.taskResults ? r.taskResults.map((t) => ({ ...t })) : undefined,
    })),
    sessionAnalyses: [],
    workspaceSettings: { ...DEFAULT_WORKSPACE_SETTINGS },
    adminAccounts: [],
    credits: DEFAULT_STATE.credits,
  };
}

function loadLocalState(): StoredState {
  if (typeof window === 'undefined') return cloneDefaultState();
  try {
    // Always purge legacy persistent localStorage demo state
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = window.sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return cloneDefaultState();
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const defaults = cloneDefaultState();
    const participants = (
      parsed.participants?.length ? parsed.participants : defaults.participants
    ).map((p) => ({ ...p, avatar: resolveAvatarUrl(p.avatar, p.name) }));
    const teamMembers = (
      parsed.teamMembers?.length ? parsed.teamMembers : defaults.teamMembers
    ).map((m) => ({ ...m, avatar: resolveAvatarUrl(m.avatar, m.name) }));
    const sessions = (parsed.sessions?.length ? parsed.sessions : defaults.sessions).map(
      (s) => ({ ...s, participantAvatar: resolveAvatarUrl(s.participantAvatar, s.participantName) })
    );
    const inbox = (parsed.inbox?.length ? parsed.inbox : defaults.inbox).map((msg) => ({
      ...msg,
      senderAvatar: resolveAvatarUrl(msg.senderAvatar, msg.senderName),
    }));

    return {
      projects: parsed.projects?.length ? parsed.projects : defaults.projects,
      insights: parsed.insights?.length ? parsed.insights : defaults.insights,
      participants,
      teamMembers,
      sessions,
      tasks: parsed.tasks?.length ? parsed.tasks : defaults.tasks,
      inbox,
      campaigns: parsed.campaigns?.length ? parsed.campaigns : defaults.campaigns,
      driveExports: Array.isArray(parsed.driveExports) ? parsed.driveExports : [],
      studyResponses:
        Array.isArray(parsed.studyResponses) && parsed.studyResponses.length > 0
          ? parsed.studyResponses
          : defaults.studyResponses,
      sessionAnalyses: Array.isArray(parsed.sessionAnalyses) ? parsed.sessionAnalyses : [],
      workspaceSettings: parsed.workspaceSettings
        ? { ...DEFAULT_WORKSPACE_SETTINGS, ...parsed.workspaceSettings }
        : { ...DEFAULT_WORKSPACE_SETTINGS },
      adminAccounts: Array.isArray(parsed.adminAccounts) ? parsed.adminAccounts : [],
      credits:
        typeof parsed.credits === 'number'
          ? Math.min(DEMO_LIMITS.credits, Math.max(0, parsed.credits))
          : DEFAULT_STATE.credits,
    };
  } catch {
    return cloneDefaultState();
  }
}

export const ResearchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, isDemoMode, isAdmin } = useAuth();
  const [state, setState] = useState<StoredState>(loadLocalState);
  const [mediaObjectUrls, setMediaObjectUrls] = useState<Record<string, string>>({});
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [currentUserStatus, setCurrentUserStatus] = useState<'Active' | 'Suspended' | 'Pending'>('Active');
  const [userHoursQuota, setUserHoursQuota] = useState<number | null>(null);
  const [userPlanTier, setUserPlanTier] = useState<'Free' | 'Starter' | 'Growth' | 'Enterprise'>('Free');
  const seededUidRef = useRef<string | null>(null);
  const syncedUserDirRef = useRef<string | null>(null);
  const wasDemoModeRef = useRef<boolean>(isDemoMode);
  const mediaObjectUrlsRef = useRef<Record<string, string>>(mediaObjectUrls);

  useEffect(() => {
    mediaObjectUrlsRef.current = mediaObjectUrls;
  }, [mediaObjectUrls]);

  const isRealFirebaseUser = Boolean(
    currentUser &&
      !isDemoMode &&
      currentUser.emailVerified &&
      currentUser.uid &&
      currentUser.uid !== 'demo-user-123'
  );
  const activeUid = isRealFirebaseUser && currentUser ? currentUser.uid : null;

  const resetDemoWorkspace = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
    }
    clearIntegrationConfig();
    Object.values(mediaObjectUrlsRef.current).forEach((url) => {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    });
    setMediaObjectUrls({});
    setCloudError(null);
    setState(cloneDefaultState());
  }, []);

  // Automatically restore defaults whenever entering a fresh Demo Preview or exiting Demo Mode
  useEffect(() => {
    const enteringDemo = !wasDemoModeRef.current && isDemoMode && !isRealFirebaseUser;
    const exitingDemo = wasDemoModeRef.current && !isDemoMode && !isRealFirebaseUser;
    if (exitingDemo || (enteringDemo && !window.sessionStorage.getItem(DEMO_STORAGE_KEY))) {
      resetDemoWorkspace();
    }
    wasDemoModeRef.current = isDemoMode;
  }, [isDemoMode, isRealFirebaseUser, resetDemoWorkspace]);

  // Persist demo workspace strictly inside ephemeral sessionStorage while active (never localStorage)
  useEffect(() => {
    if (isRealFirebaseUser || !isDemoMode) return;
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, isRealFirebaseUser, isDemoMode]);

  // Attach real-time Firestore listeners & seed starter workspace when signed in with Google
  useEffect(() => {
    if (!activeUid) return;

    let cancelled = false;
    const uidPrefix = activeUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);

    const seedIfEmpty = async () => {
      if (seededUidRef.current === activeUid) return;
      seededUidRef.current = activeUid;

      try {
        const existingProjects = await getDocs(
          query(collection(db, 'projects'), where('ownerId', '==', activeUid))
        );
        if (cancelled || !existingProjects.empty) return;

        // 1. Seed projects first so relational ownsProject(projectId) passes for insights & sessions
        const projectIdMap = new Map<string, string>();
        await Promise.all(
          mockProjects.map(async (proj) => {
            const docId = `${uidPrefix}_proj_${proj.id}`;
            projectIdMap.set(proj.id, docId);
            await setDoc(doc(db, 'projects', docId), {
              ownerId: activeUid,
              name: clampStr(proj.name, 160),
              method: proj.method,
              status: proj.status,
              participants: proj.participants,
              targetParticipants: Math.max(1, proj.targetParticipants),
              timeToInsight: clampStr(proj.timeToInsight, 40, '—'),
              neutralityScore: Math.min(100, Math.max(0, proj.neutralityScore)),
              completionRate: Math.min(100, Math.max(0, proj.completionRate)),
              lastUpdated: clampStr(proj.lastUpdated, 64, 'Just now'),
              objective: clampStr(proj.objective, 1000),
              primaryQuestion: clampStr(proj.primaryQuestion, 1000),
              privacyShieldEnabled: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          })
        );

        if (cancelled) return;

        // 2. Seed insights, sessions, participants, tasks in parallel
        await Promise.all([
          ...mockInsights.map((ins) => {
            const mappedProjectId =
              projectIdMap.get(ins.projectId) || `${uidPrefix}_proj_1`;
            return setDoc(doc(db, 'insights', `${uidPrefix}_${ins.id}`), {
              ownerId: activeUid,
              projectId: mappedProjectId,
              title: clampStr(ins.title, 200),
              description: clampStr(ins.description, 1500),
              severity: ins.severity,
              timestamp: clampStr(ins.timestamp, 64, 'Today'),
              clipTime: clampStr(ins.clipTime, 20, '00:00'),
              participantName: clampStr(ins.participantName, 120, 'Participant'),
              mentions: Math.max(1, ins.mentions),
              promotedToTask: Boolean(ins.promotedToTask),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }),
          ...mockSessions.map((sess) => {
            const mappedProjectId =
              projectIdMap.get(sess.projectId) || `${uidPrefix}_proj_1`;
            return setDoc(doc(db, 'sessions', `${uidPrefix}_${sess.id}`), {
              ownerId: activeUid,
              projectId: mappedProjectId,
              studyName: clampStr(sess.studyName, 160),
              participantName: clampStr(sess.participantName, 120),
              participantRole: clampStr(sess.participantRole, 120),
              scheduledAt: clampStr(sess.scheduledAt, 80),
              duration: clampStr(sess.duration, 40),
              status: sess.status,
              privacyShield: Boolean(sess.privacyShield),
              highlightsCount: Math.max(0, sess.highlightsCount),
              summary: clampStr(sess.summary, 1000),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }),
          ...mockParticipants.map((part) =>
            setDoc(doc(db, 'participants', `${uidPrefix}_${part.id}`), {
              ownerId: activeUid,
              name: clampStr(part.name, 120),
              age: Math.min(120, Math.max(18, part.age)),
              role: clampStr(part.role, 120),
              company: clampStr(part.company, 120),
              experience: clampStr(part.experience, 60),
              joined: clampStr(part.joined, 64),
              location: clampStr(part.location, 120),
              status: part.status,
              reliability: Math.min(100, Math.max(0, part.reliability)),
              sessionsCompleted: Math.max(0, part.sessionsCompleted),
              shortlisted: Boolean(part.shortlisted),
              tags: part.tags.slice(0, 10).map((t) => clampStr(t, 48)),
              recentNote: clampStr(part.recentNote, 600),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          ),
          ...mockTasks.map((tk) =>
            setDoc(doc(db, 'tasks', `${uidPrefix}_${tk.id}`), {
              ownerId: activeUid,
              title: clampStr(tk.title, 240),
              studyName: clampStr(tk.studyName, 160),
              assignee: clampStr(tk.assignee, 120),
              dueDate: clampStr(tk.dueDate, 40),
              priority: tk.priority,
              completed: Boolean(tk.completed),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          ),
        ]);
      } catch (err) {
        if (!cancelled) {
          setCloudError(err instanceof Error ? err.message : String(err));
          handleFirestoreError(err, OperationType.WRITE, 'projects');
        }
      }
    };

    // Do not auto-seed mock data into real Google-authenticated Firestore workspaces.
    void seedIfEmpty;

    // Register or refresh the verified user's directory profile once per session
    if (currentUser && syncedUserDirRef.current !== activeUid) {
      syncedUserDirRef.current = activeUid;
      void syncCurrentUserAccount(currentUser, isAdmin);
    }

    const unsubs: (() => void)[] = [];

    // Verified Administrators (Root Admin & delegated admins) see all workspace records; standard users stay owner-scoped
    const projectsQuery = isAdmin
      ? query(collection(db, 'projects'))
      : query(collection(db, 'projects'), where('ownerId', '==', activeUid));
    const insightsQuery = isAdmin
      ? query(collection(db, 'insights'))
      : query(collection(db, 'insights'), where('ownerId', '==', activeUid));
    const sessionsQuery = isAdmin
      ? query(collection(db, 'sessions'))
      : query(collection(db, 'sessions'), where('ownerId', '==', activeUid));
    const participantsQuery = isAdmin
      ? query(collection(db, 'participants'))
      : query(collection(db, 'participants'), where('ownerId', '==', activeUid));
    const tasksQuery = isAdmin
      ? query(collection(db, 'tasks'))
      : query(collection(db, 'tasks'), where('ownerId', '==', activeUid));
    const driveExportsQuery = isAdmin
      ? query(collection(db, 'driveExports'))
      : query(collection(db, 'driveExports'), where('ownerId', '==', activeUid));
    const studyResponsesQuery = isAdmin
      ? query(collection(db, 'studyResponses'), limit(100))
      : query(collection(db, 'studyResponses'), where('ownerId', '==', activeUid), limit(100));
    const sessionAnalysesQuery = isAdmin
      ? query(collection(db, 'sessionAnalyses'), limit(50))
      : query(collection(db, 'sessionAnalyses'), where('ownerId', '==', activeUid), limit(50));

    unsubs.push(
      onSnapshot(
        projectsQuery,
        (snap) => {
          const items: Project[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              name: String(data.name || 'Untitled Study'),
              method: (data.method as Project['method']) || 'Usability Study',
              status: (data.status as Project['status']) || 'Draft',
              participants: Number(data.participants || 0),
              targetParticipants: Number(data.targetParticipants || 10),
              timeToInsight: String(data.timeToInsight || '—'),
              neutralityScore: Number(data.neutralityScore || 90),
              completionRate: Number(data.completionRate || 0),
              lastUpdated: String(data.lastUpdated || 'Just now'),
              objective: String(data.objective || ''),
              primaryQuestion: String(data.primaryQuestion || ''),
              questions: Array.isArray(data.questions)
                ? data.questions
                    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
                    .slice(0, 50)
                : undefined,
              stimulusImageUrl:
                typeof data.stimulusImageUrl === 'string' && isSafeStimulusImageUrl(data.stimulusImageUrl)
                  ? data.stimulusImageUrl
                  : undefined,
              figmaUrl:
                typeof data.figmaUrl === 'string' && isSafeFigmaUrl(data.figmaUrl)
                  ? data.figmaUrl
                  : undefined,
              exposureSeconds:
                typeof data.exposureSeconds === 'number'
                  ? Math.min(60, Math.max(1, Math.round(data.exposureSeconds)))
                  : undefined,
              firstClickTarget: sanitizeClickTargetZone(data.firstClickTarget),
              fiveSecondConfig: sanitizeFiveSecondConfig(data.fiveSecondConfig),
              usabilityTasks: sanitizeUsabilityTasks(data.usabilityTasks),
              interviewSections: sanitizeInterviewSections(data.interviewSections),
              allowAsyncIntake:
                typeof data.allowAsyncIntake === 'boolean' ? data.allowAsyncIntake : undefined,
            };
          });
          setCloudError(null);
          setState((prev) => ({ ...prev, projects: items }));
        },
        (error) => {
          setCloudError(error.message);
          handleFirestoreError(error, OperationType.LIST, 'projects');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        insightsQuery,
        (snap) => {
          const items: InsightItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              projectId: String(data.projectId || ''),
              title: String(data.title || ''),
              description: String(data.description || ''),
              severity: (data.severity as InsightItem['severity']) || 'Opportunity',
              timestamp: String(data.timestamp || 'Today'),
              clipTime: String(data.clipTime || '00:00'),
              participantName: String(data.participantName || 'Participant'),
              mentions: Number(data.mentions || 1),
              promotedToTask: Boolean(data.promotedToTask),
            };
          });
          setState((prev) => ({ ...prev, insights: items }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'insights');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        sessionsQuery,
        (snap) => {
          const items: ResearchSession[] = snap.docs.map((d) => {
            const data = d.data();
            const pName = String(data.participantName || 'Participant');
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              projectId: String(data.projectId || ''),
              studyName: String(data.studyName || ''),
              participantName: pName,
              participantRole: String(data.participantRole || 'Verified Panellist'),
              participantAvatar: resolveAvatarUrl(undefined, pName),
              scheduledAt: String(data.scheduledAt || 'Upcoming'),
              duration: String(data.duration || '45 min'),
              status: (data.status as ResearchSession['status']) || 'Scheduled',
              privacyShield: Boolean(data.privacyShield),
              highlightsCount: Number(data.highlightsCount || 0),
              summary: String(data.summary || ''),
            };
          });
          setState((prev) => ({ ...prev, sessions: items }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'sessions');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        participantsQuery,
        (snap) => {
          const items: Participant[] = snap.docs.map((d) => {
            const data = d.data();
            const pName = String(data.name || 'Panellist');
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              name: pName,
              age: Number(data.age || 30),
              role: String(data.role || ''),
              company: String(data.company || ''),
              experience: String(data.experience || ''),
              joined: String(data.joined || 'Today'),
              location: String(data.location || ''),
              avatar: resolveAvatarUrl(undefined, pName),
              status: (data.status as Participant['status']) || 'Active',
              reliability: Number(data.reliability || 95),
              sessionsCompleted: Number(data.sessionsCompleted || 0),
              shortlisted: Boolean(data.shortlisted),
              tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
              recentNote: String(data.recentNote || ''),
            };
          });
          setState((prev) => ({ ...prev, participants: items }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'participants');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        tasksQuery,
        (snap) => {
          const items: ResearchTask[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              title: String(data.title || ''),
              studyName: String(data.studyName || ''),
              assignee: String(data.assignee || 'Elena Rodriguez'),
              dueDate: String(data.dueDate || 'Next Week'),
              priority: (data.priority as ResearchTask['priority']) || 'Medium',
              completed: Boolean(data.completed),
            };
          });
          setState((prev) => ({ ...prev, tasks: items }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'tasks');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        driveExportsQuery,
        (snap) => {
          const items: DriveAuditRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              driveFileId: String(data.driveFileId || ''),
              fileName: String(data.fileName || ''),
              mimeType: String(data.mimeType || ''),
              action: (data.action as DriveAuditRecord['action']) || 'export_brief',
              studyName: String(data.studyName || ''),
              webViewLink: String(data.webViewLink || ''),
              createdAtLabel: 'Synced to Firestore',
            };
          });
          setState((prev) => ({ ...prev, driveExports: items }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'driveExports');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        studyResponsesQuery,
        (snap) => {
          const withTs = snap.docs.map((d) => {
            const data = d.data();
            const ts = data.createdAt?.toMillis?.() ?? 0;
            const label =
              ts > 0
                ? new Intl.DateTimeFormat('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date(ts))
                : 'Synced to Firestore';
            const item: StudyResponse = {
              id: d.id,
              studyId: String(data.studyId || ''),
              ownerId: String(data.ownerId || ''),
              studyName: String(data.studyName || 'Research Study'),
              method: (data.method as StudyResponse['method']) || 'Usability Study',
              source: String(data.source || 'direct'),
              consentGiven: Boolean(data.consentGiven),
              responseText: String(data.responseText || ''),
              confidence: Number(data.confidence || 4),
              clickX: typeof data.clickX === 'number' ? data.clickX : -1,
              clickY: typeof data.clickY === 'number' ? data.clickY : -1,
              firstClickMs:
                typeof data.firstClickMs === 'number' && Number.isFinite(data.firstClickMs)
                  ? Math.max(0, Math.round(data.firstClickMs))
                  : undefined,
              hitTargetZone:
                typeof data.hitTargetZone === 'boolean' ? data.hitTargetZone : undefined,
              impressionWords: sanitizeImpressionWords(data.impressionWords),
              recognitionChoiceIndex:
                typeof data.recognitionChoiceIndex === 'number' &&
                Number.isFinite(data.recognitionChoiceIndex)
                  ? Math.round(data.recognitionChoiceIndex)
                  : undefined,
              recognitionCorrect:
                typeof data.recognitionCorrect === 'boolean' ? data.recognitionCorrect : undefined,
              taskResults: sanitizeTaskResults(data.taskResults),
              completionCode: String(data.completionCode || ''),
              piiRedactedCount: Number(data.piiRedactedCount || 0),
              createdAtLabel: label,
            };
            return { item, ts };
          });
          withTs.sort((a, b) => b.ts - a.ts);
          setState((prev) => ({ ...prev, studyResponses: withTs.map((x) => x.item) }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'studyResponses');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        sessionAnalysesQuery,
        (snap) => {
          const withTs = snap.docs.map((d) => {
            const data = d.data();
            const ts = data.createdAt?.toMillis?.() ?? 0;
            const label =
              ts > 0
                ? new Intl.DateTimeFormat('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date(ts))
                : 'Synced to Firestore';
            const rawChapters = Array.isArray(data.chapters) ? data.chapters : [];
            const chapters: SessionChapter[] = rawChapters.map((ch: Record<string, unknown>, idx: number) => ({
              id: String(ch?.id || `ch-${idx + 1}`),
              time: String(ch?.time || '00:00'),
              startSeconds: Number(ch?.startSeconds || 0),
              label: String(ch?.label || 'Moment'),
              speaker: String(ch?.speaker || 'Participant'),
              quote: String(ch?.quote || ''),
            }));
            const rawThemes = Array.isArray(data.themes) ? data.themes : [];
            const themes: ThemeMetric[] = rawThemes.map((th: Record<string, unknown>) => ({
              name: String(th?.name || 'Theme'),
              count: Number(th?.count || 1),
              sentiment:
                th?.sentiment === 'Positive' || th?.sentiment === 'Negative'
                  ? th.sentiment
                  : 'Neutral',
            }));
            const item: SessionAnalysis = {
              id: d.id,
              ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
              projectId: String(data.projectId || ''),
              sessionId: String(data.sessionId || ''),
              fileName: String(data.fileName || 'recording'),
              durationLabel: String(data.durationLabel || 'Uploaded Clip'),
              summary: String(data.summary || ''),
              transcript: String(data.transcript || ''),
              chapters,
              themes,
              createdAtLabel: label,
            };
            return { item, ts };
          });
          withTs.sort((a, b) => b.ts - a.ts);
          setState((prev) => ({ ...prev, sessionAnalyses: withTs.map((x) => x.item) }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'sessionAnalyses');
        }
      )
    );

    // Subscribe to global workspace governance settings (readable by all signed-in users)
    unsubs.push(
      onSnapshot(
        doc(db, 'workspaceSettings', 'global'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const pool =
            typeof data.synthesisHoursPool === 'number'
              ? data.synthesisHoursPool
              : DEFAULT_WORKSPACE_SETTINGS.synthesisHoursPool;
          const nextSettings: WorkspaceSettings = {
            samlSsoEnforced: Boolean(data.samlSsoEnforced),
            privacyShieldDefault: Boolean(data.privacyShieldDefault),
            dataResidency:
              data.dataResidency === 'EU-Central (Frankfurt)' ||
              data.dataResidency === 'UK-South'
                ? data.dataResidency
                : 'EU-West (London)',
            britishSpellingDefault: Boolean(data.britishSpellingDefault),
            autoCorrectEnabledDefault: Boolean(data.autoCorrectEnabledDefault),
            synthesisHoursPool: pool,
            updatedBy: String(data.updatedBy || 'Administrator'),
            updatedAtLabel: 'Synced to Firestore',
          };
          setState((prev) => ({
            ...prev,
            workspaceSettings: nextSettings,
            credits: pool,
          }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, 'workspaceSettings/global');
        }
      )
    );

    // Subscribe to the signed-in user's own account status & quota so admin resets/plan quotas sync live
    unsubs.push(
      onSnapshot(
        doc(db, 'userAccounts', activeUid),
        (snap) => {
          if (!snap.exists()) {
            setCurrentUserStatus('Active');
            setUserHoursQuota(isAdmin ? null : 15);
            setUserPlanTier(isAdmin ? 'Enterprise' : 'Free');
            return;
          }
          const data = snap.data();
          const rawStatus = data.status;
          const nextStatus =
            rawStatus === 'Suspended' || rawStatus === 'Pending' ? rawStatus : 'Active';
          setCurrentUserStatus(nextStatus);
          const rawQuota = Number(data.hoursQuota);
          setUserHoursQuota(
            Number.isFinite(rawQuota)
              ? Math.max(0, Math.min(1000000, rawQuota))
              : nextStatus === 'Pending'
                ? 0
                : 15
          );
          const rawPlan = data.plan;
          setUserPlanTier(
            rawPlan === 'Starter' || rawPlan === 'Growth' || rawPlan === 'Enterprise'
              ? rawPlan
              : 'Free'
          );
        },
        () => {
          // Non-blocking fallback
        }
      )
    );

    // Subscribe to delegated admin accounts for all authorised admins
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'admins'),
          (snap) => {
            const admins: AdminAccount[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                uid: d.id,
                email: String(data.email || ''),
                displayName: String(data.displayName || 'Delegated Admin'),
                role: 'Admin',
                grantedBy: String(data.grantedBy || 'rolan.bacalla@gmail.com'),
                createdAtLabel: 'Active in Firestore',
              };
            });
            setState((prev) => ({ ...prev, adminAccounts: admins }));
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'admins');
          }
        )
      );
    }

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [activeUid, currentUser, isAdmin]);

  const updateWorkspaceSettings = async (
    patch: Partial<Omit<WorkspaceSettings, 'updatedBy' | 'updatedAtLabel'>>
  ): Promise<void> => {
    const updatedBy = clampStr(
      currentUser?.email || currentUser?.displayName || 'Administrator',
      120,
      'Administrator'
    );
    const merged: WorkspaceSettings = {
      ...state.workspaceSettings,
      ...patch,
      synthesisHoursPool: Math.min(
        1000000,
        Math.max(
          0,
          Number(
            (patch.synthesisHoursPool ?? state.workspaceSettings.synthesisHoursPool).toFixed(1)
          )
        )
      ),
      updatedBy,
      updatedAtLabel: 'Just now',
    };

    if (activeUid && isAdmin) {
      try {
        await setDoc(doc(db, 'workspaceSettings', 'global'), {
          samlSsoEnforced: Boolean(merged.samlSsoEnforced),
          privacyShieldDefault: Boolean(merged.privacyShieldDefault),
          dataResidency: merged.dataResidency,
          britishSpellingDefault: Boolean(merged.britishSpellingDefault),
          autoCorrectEnabledDefault: Boolean(merged.autoCorrectEnabledDefault),
          synthesisHoursPool: merged.synthesisHoursPool,
          updatedBy: merged.updatedBy,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'workspaceSettings/global');
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        workspaceSettings: merged,
        credits: merged.synthesisHoursPool,
      }));
    }
  };

  const setSynthesisHoursPool = async (hours: number): Promise<void> => {
    const cap = activeUid ? 1000000 : DEMO_LIMITS.credits;
    const safeHours = Math.min(cap, Math.max(0, Number(hours.toFixed(1))));
    if (activeUid && isAdmin) {
      await updateWorkspaceSettings({ synthesisHoursPool: safeHours });
    } else if (!activeUid && !isDemoMode) {
      return;
    } else if (activeUid) {
      return;
    } else {
      setState((prev) => ({
        ...prev,
        credits: safeHours,
        workspaceSettings: {
          ...prev.workspaceSettings,
          synthesisHoursPool: safeHours,
        },
      }));
    }
  };

  const addCredits = (hours: number) => {
    if (!activeUid) {
      // Billing top-ups are disabled in unauthenticated demo previews to prevent credit inflation
      return;
    }
    const baseHours = isAdmin ? state.credits : (userHoursQuota ?? 0);
    const nextTotal = Math.min(1000000, Math.max(0, Number((baseHours + hours).toFixed(1))));
    if (isAdmin) {
      void updateWorkspaceSettings({ synthesisHoursPool: nextTotal }).catch(() => {
        // Error handled inside updateWorkspaceSettings
      });
    } else {
      setUserHoursQuota(nextTotal);
    }
  };

  const sanitizeQuestionsList = (raw?: string[], fallbackPrimary?: string): string[] => {
    const cleaned = Array.isArray(raw)
      ? raw
          .filter((q): q is string => typeof q === 'string')
          .map((q) => clampStr(q, 1000))
          .filter((q) => q.length > 0)
          .slice(0, 50)
      : [];
    if (cleaned.length > 0) return cleaned;
    const primary = clampStr(fallbackPrimary || '', 1000);
    return primary ? [primary] : [];
  };

  const syncPublicStudy = async (project: Project): Promise<void> => {
    if (!activeUid) return;
    const ownerId = project.ownerId || activeUid;
    const publicPath = `publicStudies/${project.id}`;
    const safeStimulus = sanitizeStimulusImageUrlForCloud(project.stimulusImageUrl);
    const safeFigma = isSafeFigmaUrl(project.figmaUrl) ? clampStr(project.figmaUrl, 1024) : '';
    const safeExposure = Math.min(
      60,
      Math.max(1, Math.round(Number(project.exposureSeconds || 5)))
    );
    const safeQuestions = sanitizeQuestionsList(project.questions, project.primaryQuestion);
    const safePrimary = safeQuestions[0] || clampStr(project.primaryQuestion, 1000);
    const rawFiveSecondConfig = sanitizeFiveSecondConfig(project.fiveSecondConfig);
    // Strip researcher answer keys (firstClickTarget coordinates and MCQ correctOptionIndex)
    // from public participant documents so expected answers stay private inside projects/{id}.
    const publicFiveSecondConfig = rawFiveSecondConfig
      ? { ...rawFiveSecondConfig, correctOptionIndex: -1 }
      : null;
    const safeUsabilityTasks = sanitizeUsabilityTasks(project.usabilityTasks) ?? [];
    const safeInterviewSections = sanitizeInterviewSections(project.interviewSections) ?? [];
    const safeAllowAsyncIntake = Boolean(project.allowAsyncIntake);
    try {
      await setDoc(doc(db, 'publicStudies', project.id), {
        ownerId,
        studyId: project.id,
        name: clampStr(project.name, 160, 'Untitled Study'),
        method: project.method,
        status: project.status === 'Live' ? 'Live' : 'Closed',
        objective: clampStr(project.objective, 1000),
        primaryQuestion: safePrimary,
        questions: safeQuestions,
        privacyShieldEnabled: Boolean(state.workspaceSettings.privacyShieldDefault),
        exposureSeconds: safeExposure,
        stimulusImageUrl: safeStimulus,
        figmaUrl: safeFigma,
        firstClickTarget: null,
        fiveSecondConfig: publicFiveSecondConfig,
        usabilityTasks: safeUsabilityTasks,
        interviewSections: safeInterviewSections,
        allowAsyncIntake: safeAllowAsyncIntake,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, publicPath);
    }
  };

  const addProject = async (
    project: Omit<Project, 'id' | 'lastUpdated'>
  ): Promise<Project> => {
    const id = sanitizeId('proj');
    const safeExposure = Math.min(
      60,
      Math.max(1, Math.round(Number(project.exposureSeconds || 5)))
    );
    const cloudStimulus = sanitizeStimulusImageUrlForCloud(project.stimulusImageUrl);
    const cloudFigma = isSafeFigmaUrl(project.figmaUrl)
      ? clampStr(project.figmaUrl, 1024)
      : '';
    const safeQuestions = sanitizeQuestionsList(project.questions, project.primaryQuestion);
    const safePrimary = safeQuestions[0] || clampStr(project.primaryQuestion, 1000);
    const safeFirstClickTarget = sanitizeClickTargetZone(project.firstClickTarget);
    const safeFiveSecondConfig = sanitizeFiveSecondConfig(project.fiveSecondConfig);
    const safeUsabilityTasks = sanitizeUsabilityTasks(project.usabilityTasks);
    const safeInterviewSections = sanitizeInterviewSections(project.interviewSections);
    const safeAllowAsyncIntake =
      typeof project.allowAsyncIntake === 'boolean' ? project.allowAsyncIntake : false;

    const created: Project = {
      ...project,
      id,
      ownerId: activeUid ?? undefined,
      primaryQuestion: safePrimary,
      questions: safeQuestions.length > 0 ? safeQuestions : undefined,
      stimulusImageUrl: activeUid
        ? cloudStimulus || undefined
        : project.stimulusImageUrl || undefined,
      figmaUrl: cloudFigma || undefined,
      exposureSeconds: safeExposure,
      firstClickTarget: safeFirstClickTarget,
      fiveSecondConfig: safeFiveSecondConfig,
      usabilityTasks: safeUsabilityTasks,
      interviewSections: safeInterviewSections,
      allowAsyncIntake: safeAllowAsyncIntake,
      lastUpdated: 'Just now',
    };

    if (activeUid) {
      const path = `projects/${id}`;
      try {
        await setDoc(doc(db, 'projects', id), {
          ownerId: activeUid,
          name: clampStr(project.name, 160, 'Untitled Study'),
          method: project.method,
          status: project.status,
          participants: Math.max(0, project.participants),
          targetParticipants: Math.max(1, project.targetParticipants),
          timeToInsight: clampStr(project.timeToInsight, 40, '—'),
          neutralityScore: Math.min(100, Math.max(0, project.neutralityScore)),
          completionRate: Math.min(100, Math.max(0, project.completionRate)),
          lastUpdated: 'Just now',
          objective: clampStr(project.objective, 1000),
          primaryQuestion: safePrimary,
          questions: safeQuestions,
          privacyShieldEnabled: state.workspaceSettings.privacyShieldDefault,
          stimulusImageUrl: cloudStimulus,
          figmaUrl: cloudFigma,
          exposureSeconds: safeExposure,
          firstClickTarget: safeFirstClickTarget ?? null,
          fiveSecondConfig: safeFiveSecondConfig ?? null,
          usabilityTasks: safeUsabilityTasks ?? [],
          interviewSections: safeInterviewSections ?? [],
          allowAsyncIntake: safeAllowAsyncIntake,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setCloudError(null);
        // Immediately reflect the saved study in local state so navigation to Insights never flashes empty
        setState((prev) => ({
          ...prev,
          projects: [created, ...prev.projects.filter((p) => p.id !== created.id)],
        }));

        // Sync public study metadata without failing the already-saved study if public sync hits an issue
        try {
          await syncPublicStudy({
            ...created,
            stimulusImageUrl: cloudStimulus || undefined,
            figmaUrl: cloudFigma || undefined,
          });
        } catch (syncErr) {
          console.warn('Public study runner sync warning:', syncErr);
        }
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        const friendlyMessage =
          rawMessage.toLowerCase().includes('permission') && !currentUser?.emailVerified
            ? 'Please verify your email address before creating studies. Check your inbox for the verification link, then click Refresh.'
            : rawMessage.toLowerCase().includes('permission')
              ? 'Firestore rejected saving this study (permission denied). Please refresh and try again.'
              : rawMessage || 'Unable to save study to Firestore.';
        setCloudError(friendlyMessage);
        console.error('Failed to create study:', path, err);
        throw new Error(friendlyMessage);
      }
    } else {
      setState((prev) => ({
        ...prev,
        projects: [created, ...prev.projects].slice(0, DEMO_LIMITS.projects),
      }));
    }

    return created;
  };

  const updateProjectStatus = (projectId: string, status: Project['status']) => {
    const target = state.projects.find((p) => p.id === projectId);
    if (activeUid) {
      void (async () => {
        try {
          await updateDoc(doc(db, 'projects', projectId), {
            status,
            lastUpdated: 'Just now',
            updatedAt: serverTimestamp(),
          });
          if (target) {
            await syncPublicStudy({ ...target, status });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
        }
      })();
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, status, lastUpdated: 'Just now' } : p
        ),
      }));
    }
  };

  const updateProjectStimulus = async (
    projectId: string,
    patch: { stimulusImageUrl?: string; figmaUrl?: string; exposureSeconds?: number }
  ): Promise<void> => {
    const target = state.projects.find((p) => p.id === projectId);
    const nextExposure =
      patch.exposureSeconds !== undefined
        ? Math.min(60, Math.max(1, Math.round(Number(patch.exposureSeconds) || 5)))
        : target?.exposureSeconds ?? 5;
    const nextStimulus =
      patch.stimulusImageUrl !== undefined ? patch.stimulusImageUrl : target?.stimulusImageUrl;
    const nextFigma = patch.figmaUrl !== undefined ? patch.figmaUrl : target?.figmaUrl;

    if (activeUid) {
      const cloudStimulus = sanitizeStimulusImageUrlForCloud(nextStimulus);
      const cloudFigma = isSafeFigmaUrl(nextFigma) ? clampStr(nextFigma, 1024) : '';
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          stimulusImageUrl: cloudStimulus,
          figmaUrl: cloudFigma,
          exposureSeconds: nextExposure,
          lastUpdated: 'Just now',
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await syncPublicStudy({
            ...target,
            stimulusImageUrl: cloudStimulus || undefined,
            figmaUrl: cloudFigma || undefined,
            exposureSeconds: nextExposure,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                stimulusImageUrl: nextStimulus || undefined,
                figmaUrl: nextFigma || undefined,
                exposureSeconds: nextExposure,
                lastUpdated: 'Just now',
              }
            : p
        ),
      }));
    }
  };

  const updateProjectMethodConfig = async (
    projectId: string,
    patch: {
      firstClickTarget?: ClickTargetZone | null;
      fiveSecondConfig?: FiveSecondConfig | null;
      usabilityTasks?: UsabilityTaskItem[];
      interviewSections?: InterviewSection[];
      allowAsyncIntake?: boolean;
    }
  ): Promise<void> => {
    const target = state.projects.find((p) => p.id === projectId);
    const nextFirstClickTarget =
      patch.firstClickTarget !== undefined
        ? sanitizeClickTargetZone(patch.firstClickTarget) ?? null
        : target?.firstClickTarget ?? null;
    const nextFiveSecondConfig =
      patch.fiveSecondConfig !== undefined
        ? sanitizeFiveSecondConfig(patch.fiveSecondConfig) ?? null
        : target?.fiveSecondConfig ?? null;
    const nextUsabilityTasks =
      patch.usabilityTasks !== undefined
        ? sanitizeUsabilityTasks(patch.usabilityTasks) ?? []
        : target?.usabilityTasks ?? [];
    const nextInterviewSections =
      patch.interviewSections !== undefined
        ? sanitizeInterviewSections(patch.interviewSections) ?? []
        : target?.interviewSections ?? [];
    const nextAllowAsyncIntake =
      patch.allowAsyncIntake !== undefined
        ? Boolean(patch.allowAsyncIntake)
        : Boolean(target?.allowAsyncIntake);

    if (activeUid) {
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          firstClickTarget: nextFirstClickTarget,
          fiveSecondConfig: nextFiveSecondConfig,
          usabilityTasks: nextUsabilityTasks,
          interviewSections: nextInterviewSections,
          allowAsyncIntake: nextAllowAsyncIntake,
          lastUpdated: 'Just now',
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await syncPublicStudy({
            ...target,
            firstClickTarget: nextFirstClickTarget ?? undefined,
            fiveSecondConfig: nextFiveSecondConfig ?? undefined,
            usabilityTasks: nextUsabilityTasks.length > 0 ? nextUsabilityTasks : undefined,
            interviewSections:
              nextInterviewSections.length > 0 ? nextInterviewSections : undefined,
            allowAsyncIntake: nextAllowAsyncIntake,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                firstClickTarget: nextFirstClickTarget ?? undefined,
                fiveSecondConfig: nextFiveSecondConfig ?? undefined,
                usabilityTasks: nextUsabilityTasks.length > 0 ? nextUsabilityTasks : undefined,
                interviewSections:
                  nextInterviewSections.length > 0 ? nextInterviewSections : undefined,
                allowAsyncIntake: nextAllowAsyncIntake,
                lastUpdated: 'Just now',
              }
            : p
        ),
      }));
    }
  };

  const updateProjectQuestions = async (
    projectId: string,
    rawQuestions: string[]
  ): Promise<void> => {
    const target = state.projects.find((p) => p.id === projectId);
    const safeQuestions = sanitizeQuestionsList(rawQuestions, target?.primaryQuestion);
    const safePrimary = safeQuestions[0] || target?.primaryQuestion || '';

    if (activeUid) {
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          primaryQuestion: safePrimary,
          questions: safeQuestions,
          lastUpdated: 'Just now',
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await syncPublicStudy({
            ...target,
            primaryQuestion: safePrimary,
            questions: safeQuestions,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                primaryQuestion: safePrimary,
                questions: safeQuestions,
                lastUpdated: 'Just now',
              }
            : p
        ),
      }));
    }
  };

  const deleteProject = (projectId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'projects', projectId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`)
      );
      void deleteDoc(doc(db, 'publicStudies', projectId)).catch(() => undefined);
    } else {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== projectId),
      }));
    }
  };

  const recordLocalStudyResponse = (response: StudyResponse) => {
    setState((prev) => ({
      ...prev,
      studyResponses: [response, ...prev.studyResponses].slice(0, DEMO_LIMITS.responses),
      projects: prev.projects.map((p) => {
        if (p.id !== response.studyId) return p;
        const nextParticipants = p.participants + 1;
        const nextCompletion = Math.min(
          100,
          Math.round((nextParticipants / Math.max(1, p.targetParticipants)) * 100)
        );
        return {
          ...p,
          participants: nextParticipants,
          completionRate: Math.max(p.completionRate, nextCompletion),
          lastUpdated: 'Just now',
        };
      }),
    }));
  };

  const saveSessionAnalysis = async (
    input: SaveSessionAnalysisInput
  ): Promise<SessionAnalysis> => {
    const sessionId = sanitizeId('sess');
    const analysisId = sanitizeId('ana');
    const cleanParticipant = clampStr(input.participantName, 120, 'Participant');
    const cleanStudyName = clampStr(input.studyName, 160, 'UX Research Study');
    const cleanDuration = clampStr(input.durationLabel, 40, 'Uploaded Clip');
    const cleanFileName = clampStr(input.fileName, 200, 'recording.mp4');
    const cleanSummary = clampStr(
      input.summary,
      2000,
      'Session recording transcribed and synthesised.'
    );
    const cleanTranscript = clampStr(
      input.transcript,
      20000,
      'No spoken audio detected.'
    );

    const chapters: SessionChapter[] = input.chapters.slice(0, 12).map((ch, idx) => ({
      id: clampStr(ch.id || `ch-${idx + 1}`, 40, `ch-${idx + 1}`),
      time: clampStr(ch.time || '00:00', 20, '00:00'),
      startSeconds: Math.max(0, Math.round(Number(ch.startSeconds) || 0)),
      label: clampStr(ch.label || `Chapter ${idx + 1}`, 160, `Chapter ${idx + 1}`),
      speaker: clampStr(ch.speaker || cleanParticipant, 120, cleanParticipant),
      quote: clampStr(ch.quote || 'Observation captured in clip.', 1000, 'Observation captured.'),
    }));

    const themes: ThemeMetric[] = input.themes.slice(0, 10).map((th) => ({
      name: clampStr(th.name || 'Usability Theme', 120, 'Usability Theme'),
      count: Math.max(1, Math.min(999, Math.round(Number(th.count) || 1))),
      sentiment:
        th.sentiment === 'Positive' || th.sentiment === 'Negative' ? th.sentiment : 'Neutral',
    }));

    const analysisRecord: SessionAnalysis = {
      id: analysisId,
      ownerId: activeUid ?? undefined,
      projectId: input.projectId,
      sessionId,
      fileName: cleanFileName,
      durationLabel: cleanDuration,
      summary: cleanSummary,
      transcript: cleanTranscript,
      chapters,
      themes,
      createdAtLabel: 'Just now',
    };

    if (input.mediaObjectUrl) {
      setMediaObjectUrls((prev) => ({
        ...prev,
        [analysisId]: input.mediaObjectUrl as string,
      }));
    }

    if (activeUid) {
      try {
        await setDoc(doc(db, 'sessions', sessionId), {
          ownerId: activeUid,
          projectId: clampStr(input.projectId, 128),
          studyName: cleanStudyName,
          participantName: cleanParticipant,
          participantRole: 'Uploaded Recording',
          scheduledAt: 'Uploaded now',
          duration: cleanDuration,
          status: 'Completed',
          privacyShield: Boolean(state.workspaceSettings.privacyShieldDefault),
          highlightsCount: Math.min(1000, chapters.length),
          summary: clampStr(cleanSummary, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'sessionAnalyses', analysisId), {
          ownerId: activeUid,
          projectId: clampStr(input.projectId, 128),
          sessionId,
          fileName: cleanFileName,
          durationLabel: cleanDuration,
          summary: cleanSummary,
          transcript: cleanTranscript,
          chapters,
          themes,
          createdAt: serverTimestamp(),
        });

        await Promise.all(
          input.insights.slice(0, 6).map((ins) => {
            const insId = sanitizeId('ins');
            return setDoc(doc(db, 'insights', insId), {
              ownerId: activeUid,
              projectId: clampStr(input.projectId, 128),
              title: clampStr(ins.title, 200, 'Synthesised Finding'),
              description: clampStr(ins.description, 1500, 'Extracted from uploaded recording.'),
              severity:
                ins.severity === 'Critical' || ins.severity === 'Positive'
                  ? ins.severity
                  : 'Opportunity',
              timestamp: 'Today',
              clipTime: clampStr(ins.clipTime, 20, '00:00'),
              participantName: cleanParticipant,
              mentions: Math.max(1, Math.min(10000, Math.round(Number(ins.mentions) || 1))),
              promotedToTask: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sessionAnalyses/${analysisId}`);
        throw err;
      }
    } else {
      const matched = state.participants.find((p) => p.name === cleanParticipant);
      const newSession: ResearchSession = {
        id: sessionId,
        projectId: input.projectId,
        studyName: cleanStudyName,
        participantName: cleanParticipant,
        participantRole: matched?.role || 'Uploaded Recording',
        participantAvatar: matched?.avatar || resolveAvatarUrl(undefined, cleanParticipant),
        scheduledAt: 'Uploaded now',
        duration: cleanDuration,
        status: 'Completed',
        privacyShield: Boolean(state.workspaceSettings.privacyShieldDefault),
        highlightsCount: chapters.length,
        summary: clampStr(cleanSummary, 1000),
      };

      const newInsights: InsightItem[] = input.insights.slice(0, 6).map((ins) => ({
        id: sanitizeId('ins'),
        projectId: input.projectId,
        title: clampStr(ins.title, 200, 'Synthesised Finding'),
        description: clampStr(ins.description, 1500, 'Extracted from uploaded recording.'),
        severity:
          ins.severity === 'Critical' || ins.severity === 'Positive'
            ? ins.severity
            : 'Opportunity',
        timestamp: 'Today',
        clipTime: clampStr(ins.clipTime, 20, '00:00'),
        participantName: cleanParticipant,
        mentions: Math.max(1, Math.round(Number(ins.mentions) || 1)),
        promotedToTask: false,
      }));

      setState((prev) => ({
        ...prev,
        sessions: [newSession, ...prev.sessions],
        sessionAnalyses: [analysisRecord, ...prev.sessionAnalyses],
        insights: [...newInsights, ...prev.insights],
      }));
    }

    return analysisRecord;
  };

  const addInsight = (insight: Omit<InsightItem, 'id' | 'timestamp'>) => {
    const id = sanitizeId('ins');
    const created: InsightItem = {
      ...insight,
      id,
      ownerId: activeUid ?? undefined,
      timestamp: 'Today',
    };

    if (activeUid) {
      const path = `insights/${id}`;
      void setDoc(doc(db, 'insights', id), {
        ownerId: activeUid,
        projectId: clampStr(insight.projectId, 128),
        title: clampStr(insight.title, 200, 'Finding'),
        description: clampStr(insight.description, 1500, 'Observed behaviour'),
        severity: insight.severity,
        timestamp: 'Today',
        clipTime: clampStr(insight.clipTime, 20, '00:00'),
        participantName: clampStr(insight.participantName, 120, 'Researcher Note'),
        mentions: Math.max(1, insight.mentions),
        promotedToTask: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));
    } else {
      setState((prev) => ({
        ...prev,
        insights: [created, ...prev.insights].slice(0, DEMO_LIMITS.insights),
      }));
    }
  };

  const deleteInsight = (insightId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'insights', insightId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `insights/${insightId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        insights: prev.insights.filter((i) => i.id !== insightId),
      }));
    }
  };

  const promoteInsightToTask = (insightId: string) => {
    const target = state.insights.find((item) => item.id === insightId);
    if (!target || target.promotedToTask) return;
    const study = state.projects.find((p) => p.id === target.projectId);
    const taskId = sanitizeId('task');
    const newTask: ResearchTask = {
      id: taskId,
      ownerId: activeUid ?? undefined,
      title: clampStr(`Follow up: ${target.title}`, 240),
      studyName: clampStr(study?.name || 'Active Study', 160),
      assignee: currentUser?.displayName || 'Elena Rodriguez',
      dueDate: 'Next Week',
      priority: target.severity === 'Critical' ? 'High' : 'Medium',
      completed: false,
    };

    if (activeUid) {
      void updateDoc(doc(db, 'insights', insightId), {
        promotedToTask: true,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `insights/${insightId}`));

      void setDoc(doc(db, 'tasks', taskId), {
        ownerId: activeUid,
        title: newTask.title,
        studyName: newTask.studyName,
        assignee: clampStr(newTask.assignee, 120),
        dueDate: newTask.dueDate,
        priority: newTask.priority,
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `tasks/${taskId}`));
    } else {
      setState((prev) => ({
        ...prev,
        insights: prev.insights.map((item) =>
          item.id === insightId ? { ...item, promotedToTask: true } : item
        ),
        tasks: [newTask, ...prev.tasks].slice(0, DEMO_LIMITS.tasks),
      }));
    }
  };

  const toggleParticipantShortlist = (participantId: string) => {
    const target = state.participants.find((p) => p.id === participantId);
    if (!target) return;

    if (activeUid) {
      void updateDoc(doc(db, 'participants', participantId), {
        shortlisted: !target.shortlisted,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `participants/${participantId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        participants: prev.participants.map((p) =>
          p.id === participantId ? { ...p, shortlisted: !p.shortlisted } : p
        ),
      }));
    }
  };

  const addParticipant = (
    p: Omit<Participant, 'id' | 'joined' | 'avatar' | 'sessionsCompleted' | 'shortlisted'>
  ) => {
    const id = sanitizeId('part');
    const avatars = [ASSETS.avatarSarah, ASSETS.avatarMarcus, ASSETS.avatarElena];
    const created: Participant = {
      ...p,
      id,
      ownerId: activeUid ?? undefined,
      joined: 'Today',
      avatar: avatars[state.participants.length % avatars.length],
      sessionsCompleted: 0,
      shortlisted: true,
    };

    if (activeUid) {
      void setDoc(doc(db, 'participants', id), {
        ownerId: activeUid,
        name: clampStr(p.name, 120, 'Participant'),
        age: Math.min(120, Math.max(18, p.age || 30)),
        role: clampStr(p.role, 120, 'Product Role'),
        company: clampStr(p.company, 120, 'Customer Account'),
        experience: clampStr(p.experience, 60, '5 years'),
        joined: 'Today',
        location: clampStr(p.location, 120, 'London, UK'),
        status: p.status,
        reliability: Math.min(100, Math.max(0, p.reliability || 95)),
        sessionsCompleted: 0,
        shortlisted: true,
        tags: (p.tags || []).slice(0, 10).map((t) => clampStr(t, 48)),
        recentNote: clampStr(p.recentNote, 600),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `participants/${id}`));
    } else {
      setState((prev) => ({
        ...prev,
        participants: [created, ...prev.participants].slice(0, DEMO_LIMITS.participants),
      }));
    }
  };

  const deleteParticipant = (participantId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'participants', participantId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `participants/${participantId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        participants: prev.participants.filter((p) => p.id !== participantId),
      }));
    }
  };

  const addSession = (
    s: Omit<ResearchSession, 'id' | 'participantAvatar' | 'highlightsCount'>
  ) => {
    const id = sanitizeId('sess');
    const matched = state.participants.find((p) => p.name === s.participantName);
    const created: ResearchSession = {
      ...s,
      id,
      ownerId: activeUid ?? undefined,
      participantAvatar: matched?.avatar || resolveAvatarUrl(undefined, s.participantName),
      highlightsCount: 0,
    };

    if (activeUid) {
      void setDoc(doc(db, 'sessions', id), {
        ownerId: activeUid,
        projectId: clampStr(s.projectId, 128),
        studyName: clampStr(s.studyName, 160, 'Study'),
        participantName: clampStr(s.participantName, 120, 'Participant'),
        participantRole: clampStr(s.participantRole, 120, 'Verified Panellist'),
        scheduledAt: clampStr(s.scheduledAt, 80, 'Upcoming'),
        duration: clampStr(s.duration, 40, '45 min'),
        status: s.status,
        privacyShield: Boolean(s.privacyShield),
        highlightsCount: 0,
        summary: clampStr(s.summary, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `sessions/${id}`));
    } else {
      setState((prev) => ({
        ...prev,
        sessions: [created, ...prev.sessions].slice(0, DEMO_LIMITS.sessions),
      }));
    }
  };

  const updateSessionStatus = (sessionId: string, status: ResearchSession['status']) => {
    if (activeUid) {
      void updateDoc(doc(db, 'sessions', sessionId), {
        status,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}`));
    } else {
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) => (s.id === sessionId ? { ...s, status } : s)),
      }));
    }
  };

  const deleteSession = (sessionId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'sessions', sessionId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `sessions/${sessionId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.filter((s) => s.id !== sessionId),
      }));
    }
  };

  const addTask = (t: Omit<ResearchTask, 'id' | 'completed'>) => {
    const id = sanitizeId('task');
    const created: ResearchTask = {
      ...t,
      id,
      ownerId: activeUid ?? undefined,
      completed: false,
    };

    if (activeUid) {
      void setDoc(doc(db, 'tasks', id), {
        ownerId: activeUid,
        title: clampStr(t.title, 240, 'Action Item'),
        studyName: clampStr(t.studyName, 160, 'Active Study'),
        assignee: clampStr(t.assignee, 120, 'Team'),
        dueDate: clampStr(t.dueDate, 40, 'This Week'),
        priority: t.priority,
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`));
    } else {
      setState((prev) => ({
        ...prev,
        tasks: [created, ...prev.tasks].slice(0, DEMO_LIMITS.tasks),
      }));
    }
  };

  const toggleTask = (taskId: string) => {
    const target = state.tasks.find((t) => t.id === taskId);
    if (!target) return;

    if (activeUid) {
      void updateDoc(doc(db, 'tasks', taskId), {
        completed: !target.completed,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`));
    } else {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, completed: !t.completed } : t
        ),
      }));
    }
  };

  const deleteTask = (taskId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'tasks', taskId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      }));
    }
  };

  const markThreadRead = (threadId: string) => {
    setState((prev) => ({
      ...prev,
      inbox: prev.inbox.map((m) => (m.id === threadId ? { ...m, unread: false } : m)),
    }));
  };

  const replyToThread = (threadId: string, body: string) => {
    const cleanBody = clampStr(body, 1500);
    if (!cleanBody) return;
    setState((prev) => ({
      ...prev,
      inbox: prev.inbox.map((m) =>
        m.id === threadId
          ? {
              ...m,
              unread: false,
              timestamp: 'Just now',
              preview: cleanBody,
              messages: [
                ...m.messages.slice(-30),
                {
                  id: `msg-${Date.now()}`,
                  author: 'You',
                  time: 'Just now',
                  body: cleanBody,
                  isSelf: true,
                },
              ],
            }
          : m
      ),
    }));
  };

  const addInboxThread = (recipient: string, subject: string, studyName: string, body: string) => {
    const cleanRecipient = clampStr(recipient, 120, 'Participant');
    const cleanSubject = clampStr(subject, 180, 'Study Follow-up');
    const cleanStudy = clampStr(studyName, 160, 'Active Study');
    const cleanBody = clampStr(body, 1500);
    if (!cleanBody) return;
    const created: InboxMessage = {
      id: `m-${Date.now()}`,
      senderName: cleanRecipient,
      senderRole: `Participant · ${cleanStudy}`,
      senderAvatar: ASSETS.avatarElena,
      subject: cleanSubject,
      studyName: cleanStudy,
      preview: cleanBody,
      timestamp: 'Just now',
      unread: false,
      messages: [
        {
          id: `msg-${Date.now()}`,
          author: 'You',
          time: 'Just now',
          body: cleanBody,
          isSelf: true,
        },
      ],
    };
    setState((prev) => ({
      ...prev,
      inbox: [created, ...prev.inbox].slice(0, DEMO_LIMITS.inbox),
    }));
  };

  const inviteTeamMember = (email: string, role: TeamMember['role']) => {
    if (!isAdmin) return;
    const namePart = email.split('@')[0].replace(/[._-]/g, ' ');
    const formattedName = namePart
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const avatars = [ASSETS.avatarSarah, ASSETS.avatarMarcus, ASSETS.avatarElena];
    const created: TeamMember = {
      id: `t-${Date.now()}`,
      name: formattedName || 'New Researcher',
      role,
      title:
        role === 'Admin'
          ? 'Research Lead'
          : role === 'Editor'
          ? 'UX Researcher'
          : 'Product Stakeholder',
      email,
      status: 'Invited',
      lastActive: 'Invite sent',
      avatar: avatars[state.teamMembers.length % avatars.length],
    };
    setState((prev) => ({ ...prev, teamMembers: [...prev.teamMembers, created] }));
  };

  const updateTeamRole = (memberId: string, role: TeamMember['role']) => {
    if (!isAdmin) return;
    setState((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m) => (m.id === memberId ? { ...m, role } : m)),
    }));
  };

  const removeTeamMember = (memberId: string) => {
    if (!isAdmin) return;
    setState((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.filter((m) => m.id !== memberId),
    }));
  };

  const addCampaign = (
    campaign: Omit<RecruitingCampaign, 'id' | 'code' | 'invited' | 'screened' | 'confirmed'>
  ) => {
    const code = `CMP-${Math.floor(140 + Math.random() * 800)}`;
    const created: RecruitingCampaign = {
      ...campaign,
      id: `c-${Date.now()}`,
      code,
      invited: 180,
      screened: 12,
      confirmed: 4,
    };
    setState((prev) => ({
      ...prev,
      campaigns: [created, ...prev.campaigns].slice(0, DEMO_LIMITS.campaigns),
    }));
  };

  const logDriveExport = (record: Omit<DriveAuditRecord, 'id' | 'createdAtLabel'>) => {
    const id = sanitizeId('drv');
    const created: DriveAuditRecord = {
      ...record,
      id,
      ownerId: activeUid ?? undefined,
      createdAtLabel: 'Just now',
    };

    if (activeUid) {
      void setDoc(doc(db, 'driveExports', id), {
        ownerId: activeUid,
        driveFileId: clampStr(record.driveFileId, 200, 'drive_file'),
        fileName: clampStr(record.fileName, 240, 'Research Brief'),
        mimeType: clampStr(record.mimeType, 160, 'application/vnd.google-apps.document'),
        action: record.action,
        studyName: clampStr(record.studyName, 160, 'Workspace'),
        webViewLink: clampStr(record.webViewLink, 500),
        createdAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `driveExports/${id}`));
    } else {
      setState((prev) => ({
        ...prev,
        driveExports: [created, ...prev.driveExports].slice(0, DEMO_LIMITS.driveExports),
      }));
    }
  };

  const deleteDriveExport = (exportId: string) => {
    if (activeUid) {
      void deleteDoc(doc(db, 'driveExports', exportId)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `driveExports/${exportId}`)
      );
    } else {
      setState((prev) => ({
        ...prev,
        driveExports: prev.driveExports.filter((e) => e.id !== exportId),
      }));
    }
  };

  const grantAdminAccess = async (
    uid: string,
    email: string,
    displayName: string
  ): Promise<void> => {
    if (!isAdmin) return;
    const cleanUid = uid.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
      throw new Error('Firebase UID must contain only letters, numbers, underscores, or hyphens.');
    }
    const cleanEmail = clampStr(email.toLowerCase(), 160);
    const cleanName = clampStr(displayName, 120, 'Delegated Admin');
    const grantedBy = clampStr(
      currentUser?.email || 'rolan.bacalla@gmail.com',
      160,
      'rolan.bacalla@gmail.com'
    );

    if (activeUid) {
      try {
        await setDoc(doc(db, 'admins', cleanUid), {
          uid: cleanUid,
          email: cleanEmail,
          displayName: cleanName,
          role: 'Admin',
          grantedBy,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        adminAccounts: [
          ...prev.adminAccounts.filter((a) => a.uid !== cleanUid),
          {
            uid: cleanUid,
            email: cleanEmail,
            displayName: cleanName,
            role: 'Admin',
            grantedBy,
            createdAtLabel: 'Just now',
          },
        ],
      }));
    }
  };

  const revokeAdminAccess = async (uid: string): Promise<void> => {
    if (!isAdmin) return;
    const cleanUid = uid.trim();
    if (activeUid) {
      try {
        await deleteDoc(doc(db, 'admins', cleanUid));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${cleanUid}`);
        throw err;
      }
    } else {
      setState((prev) => ({
        ...prev,
        adminAccounts: prev.adminAccounts.filter((a) => a.uid !== cleanUid),
      }));
    }
  };

  const effectiveCredits =
    isDemoMode || !activeUid
      ? state.credits
      : isAdmin
        ? state.credits
        : (userHoursQuota ?? 0);

  return (
    <ResearchContext.Provider
      value={{
        ...state,
        credits: effectiveCredits,
        mediaObjectUrls,
        isCloudSynced: isRealFirebaseUser,
        cloudError,
        currentUserStatus: isRealFirebaseUser ? currentUserStatus : 'Active',
        currentUserPlan: isRealFirebaseUser ? (isAdmin ? 'Enterprise' : userPlanTier) : 'Free',
        addCredits,
        setSynthesisHoursPool,
        addProject,
        updateProjectStatus,
        updateProjectStimulus,
        updateProjectMethodConfig,
        updateProjectQuestions,
        deleteProject,
        syncPublicStudy,
        recordLocalStudyResponse,
        saveSessionAnalysis,
        addInsight,
        deleteInsight,
        promoteInsightToTask,
        toggleParticipantShortlist,
        addParticipant,
        deleteParticipant,
        addSession,
        updateSessionStatus,
        deleteSession,
        addTask,
        toggleTask,
        deleteTask,
        markThreadRead,
        replyToThread,
        addInboxThread,
        inviteTeamMember,
        updateTeamRole,
        removeTeamMember,
        addCampaign,
        logDriveExport,
        deleteDriveExport,
        updateWorkspaceSettings,
        grantAdminAccess,
        revokeAdminAccess,
        resetDemoWorkspace,
      }}
    >
      {children}
    </ResearchContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useResearch = (): ResearchContextValue => {
  const ctx = useContext(ResearchContext);
  if (!ctx) {
    throw new Error('useResearch must be used within a ResearchProvider');
  }
  return ctx;
};
