import heroStudioImg from '../assets/images/hero_research_studio_1795415834003.webp';
import checkoutUiImg from '../assets/images/study_checkout_ui_1795415836203.webp';
import avatarSarahImg from '../assets/images/avatar_sarah_chen_1795415838235.webp';
import avatarMarcusImg from '../assets/images/avatar_marcus_miller_1795415839488.webp';
import avatarElenaImg from '../assets/images/avatar_elena_rodriguez_1795415907409.webp';

export const ASSETS = {
  heroStudio: heroStudioImg,
  checkoutUi: checkoutUiImg,
  avatarSarah: avatarSarahImg,
  avatarMarcus: avatarMarcusImg,
  avatarElena: avatarElenaImg,
} as const;

export function resolveAvatarUrl(rawUrl: string | undefined, personName?: string): string {
  const hay = `${rawUrl || ''} ${personName || ''}`.toLowerCase();
  if (hay.includes('marcus')) return ASSETS.avatarMarcus;
  if (hay.includes('elena')) return ASSETS.avatarElena;
  if (hay.includes('sarah')) return ASSETS.avatarSarah;
  if (
    rawUrl &&
    (rawUrl === ASSETS.avatarSarah ||
      rawUrl === ASSETS.avatarMarcus ||
      rawUrl === ASSETS.avatarElena ||
      rawUrl.startsWith('data:') ||
      rawUrl.startsWith('blob:'))
  ) {
    return rawUrl;
  }
  return ASSETS.avatarSarah;
}


export type StudyStatus = 'Draft' | 'Live' | 'Completed';
export type StudyMethod = 'Moderated Interview' | 'First-Click Test' | 'Five-Second Test' | 'Usability Study';

export interface ClickTargetZone {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FiveSecondConfig {
  collectImpressionWords: boolean;
  recognitionQuestion?: string;
  recognitionOptions?: string[];
  correctOptionIndex?: number;
}

export interface UsabilityTaskItem {
  id: string;
  scenario: string;
  expectedOutcome?: string;
}

export interface InterviewSection {
  id: string;
  phase: 'Warm-up' | 'Core Discovery' | 'Prototype Review' | 'Wrap-up';
  title: string;
  durationMinutes: number;
  prompts: string[];
}

export interface UsabilityTaskResult {
  taskId: string;
  status: 'completed' | 'gave_up';
  durationSec: number;
  seq: number;
  note?: string;
}

export interface Project {
  id: string;
  ownerId?: string;
  name: string;
  method: StudyMethod;
  status: StudyStatus;
  participants: number;
  targetParticipants: number;
  timeToInsight: string;
  neutralityScore: number;
  completionRate: number;
  lastUpdated: string;
  objective: string;
  primaryQuestion: string;
  questions?: string[];
  stimulusImageUrl?: string;
  figmaUrl?: string;
  exposureSeconds?: number;
  firstClickTarget?: ClickTargetZone;
  fiveSecondConfig?: FiveSecondConfig;
  usabilityTasks?: UsabilityTaskItem[];
  interviewSections?: InterviewSection[];
  allowAsyncIntake?: boolean;
}

export interface InsightItem {
  id: string;
  ownerId?: string;
  projectId: string;
  title: string;
  description: string;
  severity: 'Critical' | 'Opportunity' | 'Positive';
  timestamp: string;
  clipTime: string;
  participantName: string;
  mentions: number;
  promotedToTask?: boolean;
}

export interface ThemeMetric {
  name: string;
  count: number;
  sentiment: 'Positive' | 'Neutral' | 'Negative';
}

export interface Participant {
  id: string;
  ownerId?: string;
  name: string;
  age: number;
  role: string;
  company: string;
  experience: string;
  joined: string;
  location: string;
  avatar: string;
  status: 'Active' | 'Inactive';
  reliability: number;
  sessionsCompleted: number;
  shortlisted: boolean;
  tags: string[];
  recentNote: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: 'Admin' | 'Editor' | 'Viewer';
  title: string;
  avatar: string;
  email: string;
  status: 'Active' | 'Invited';
  lastActive: string;
}

export interface ResearchSession {
  id: string;
  ownerId?: string;
  projectId: string;
  studyName: string;
  participantName: string;
  participantRole: string;
  participantAvatar: string;
  scheduledAt: string;
  duration: string;
  status: 'Scheduled' | 'Live' | 'Completed';
  privacyShield: boolean;
  highlightsCount: number;
  summary: string;
}

export interface ResearchTask {
  id: string;
  ownerId?: string;
  title: string;
  studyName: string;
  assignee: string;
  dueDate: string;
  priority: 'High' | 'Medium' | 'Low';
  completed: boolean;
}

export interface InboxMessage {
  id: string;
  senderName: string;
  senderRole: string;
  senderAvatar: string;
  subject: string;
  studyName: string;
  preview: string;
  timestamp: string;
  unread: boolean;
  messages: {
    id: string;
    author: string;
    time: string;
    body: string;
    isSelf?: boolean;
  }[];
}

export interface RecruitingCampaign {
  id: string;
  code: string;
  name: string;
  targetRole: string;
  skills: string;
  region: string;
  status: 'Sourcing' | 'Paused' | 'Filled';
  invited: number;
  screened: number;
  confirmed: number;
  goal: number;
}

export interface PublicStudyDoc {
  ownerId: string;
  studyId: string;
  name: string;
  method: StudyMethod;
  status: 'Live' | 'Closed';
  objective: string;
  primaryQuestion: string;
  questions?: string[];
  privacyShieldEnabled: boolean;
  exposureSeconds: number;
  stimulusImageUrl?: string;
  figmaUrl?: string;
  firstClickTarget?: ClickTargetZone;
  fiveSecondConfig?: FiveSecondConfig;
  usabilityTasks?: UsabilityTaskItem[];
  interviewSections?: InterviewSection[];
  allowAsyncIntake?: boolean;
}

export interface StudyResponse {
  id: string;
  studyId: string;
  ownerId: string;
  studyName: string;
  method: StudyMethod;
  source: string;
  consentGiven: boolean;
  responseText: string;
  confidence: number;
  clickX: number;
  clickY: number;
  completionCode: string;
  piiRedactedCount: number;
  createdAtLabel: string;
  firstClickMs?: number;
  hitTargetZone?: boolean;
  impressionWords?: string[];
  recognitionChoiceIndex?: number;
  recognitionCorrect?: boolean;
  taskResults?: UsabilityTaskResult[];
}

export interface SessionChapter {
  id: string;
  time: string;
  startSeconds: number;
  label: string;
  speaker: string;
  quote: string;
}

export interface SessionAnalysis {
  id: string;
  ownerId?: string;
  projectId: string;
  sessionId: string;
  fileName: string;
  durationLabel: string;
  summary: string;
  transcript: string;
  chapters: SessionChapter[];
  themes: ThemeMetric[];
  createdAtLabel: string;
}

export const mockProjects: Project[] = [
  {
    id: '1',
    name: 'Mobile Onboarding Flow',
    method: 'Usability Study',
    status: 'Live',
    participants: 36,
    targetParticipants: 48,
    timeToInsight: '1.8 hrs',
    neutralityScore: 94,
    completionRate: 75,
    lastUpdated: '2 hours ago',
    objective: 'Identify drop-off points during workspace setup and team invite steps on iOS and Android.',
    primaryQuestion: 'Walk me through your first two minutes setting up a new workspace.',
    usabilityTasks: [
      {
        id: 'task_1',
        scenario: 'Create a new workspace and review the included team seat allowance.',
        expectedOutcome: 'Participant locates the plan seat summary before inviting teammates.',
      },
      {
        id: 'task_2',
        scenario: 'Invite two colleagues with Editor permissions and confirm how their access is explained.',
        expectedOutcome: 'Participant distinguishes Editor vs. Viewer permissions without hesitation.',
      },
      {
        id: 'task_3',
        scenario: 'Review your billing summary and locate where VAT or invoice details can be added.',
        expectedOutcome: 'Participant finds invoice settings without backing out of checkout.',
      },
    ],
  },
  {
    id: '2',
    name: 'Checkout & Billing Redesign V2',
    method: 'First-Click Test',
    status: 'Completed',
    participants: 120,
    targetParticipants: 120,
    timeToInsight: '3.4 hrs',
    neutralityScore: 97,
    completionRate: 100,
    lastUpdated: 'Yesterday',
    objective: 'Validate address lookup clarity and monthly vs. annual billing summary comprehension.',
    primaryQuestion: 'Where would you click first to verify your monthly total before confirming payment?',
    firstClickTarget: {
      label: 'Monthly Total & Pay CTA',
      x: 56,
      y: 62,
      width: 34,
      height: 22,
    },
  },
  {
    id: '3',
    name: 'Enterprise Permissions Audit',
    method: 'Moderated Interview',
    status: 'Live',
    participants: 14,
    targetParticipants: 20,
    timeToInsight: '2.1 hrs',
    neutralityScore: 91,
    completionRate: 70,
    lastUpdated: '5 hours ago',
    objective: 'Understand how research ops leads delegate editor vs. viewer seats across regions.',
    primaryQuestion: 'Tell me about the last time you onboarded a cross-functional stakeholder to a live study.',
    allowAsyncIntake: false,
    interviewSections: [
      {
        id: 'sec_1',
        phase: 'Warm-up',
        title: 'Team Structure & Research Cadence',
        durationMinutes: 5,
        prompts: [
          'Tell me about the last time you onboarded a cross-functional stakeholder to a live study.',
        ],
      },
      {
        id: 'sec_2',
        phase: 'Core Discovery',
        title: 'Access Controls & Governance Friction',
        durationMinutes: 20,
        prompts: [
          'How do you decide who gets edit rights versus view-only access on sensitive participant recordings?',
          'What workarounds or spreadsheets do you rely on today to track workspace seats?',
        ],
      },
      {
        id: 'sec_3',
        phase: 'Wrap-up',
        title: 'Compliance Sign-Off Criteria',
        durationMinutes: 5,
        prompts: [
          'What single change would make quarterly access audits faster for your security team?',
        ],
      },
    ],
  },
  {
    id: '4',
    name: 'Pricing Page First-Impression Test',
    method: 'Five-Second Test',
    status: 'Live',
    participants: 18,
    targetParticipants: 50,
    timeToInsight: '42 mins',
    neutralityScore: 93,
    completionRate: 88,
    lastUpdated: '3 hours ago',
    objective: 'Measure immediate tier comprehension and seat-limit clarity after 5 seconds of exposure.',
    primaryQuestion: 'Based on what you just saw, what is the main purpose of this screen?',
    exposureSeconds: 5,
    fiveSecondConfig: {
      collectImpressionWords: true,
      recognitionQuestion: 'Which billing frequency stood out as the primary option?',
      recognitionOptions: ['Monthly pay-as-you-go', 'Annual workspace plan', 'Per-participant credits', 'Not sure'],
      correctOptionIndex: 0,
    },
  },
];

export const mockStudyResponses: StudyResponse[] = [
  {
    id: 'demo_resp_usab_1',
    studyId: '1',
    ownerId: 'demo-user-123',
    studyName: 'Mobile Onboarding Flow',
    method: 'Usability Study',
    source: 'prolific',
    consentGiven: true,
    responseText: 'Task 1 smooth; paused on Task 2 role permissions tooltip; completed Task 3.',
    confidence: 5,
    clickX: -1,
    clickY: -1,
    completionCode: 'LP-1-2026',
    piiRedactedCount: 0,
    createdAtLabel: '2 hours ago',
    taskResults: [
      { taskId: 'task_1', status: 'completed', durationSec: 28, seq: 6, note: 'Seat summary was easy to spot.' },
      { taskId: 'task_2', status: 'completed', durationSec: 64, seq: 4, note: 'Editor vs Viewer differences felt hidden.' },
      { taskId: 'task_3', status: 'completed', durationSec: 41, seq: 5, note: 'Found VAT option under billing footer.' },
    ],
  },
  {
    id: 'demo_resp_usab_2',
    studyId: '1',
    ownerId: 'demo-user-123',
    studyName: 'Mobile Onboarding Flow',
    method: 'Usability Study',
    source: 'direct',
    consentGiven: true,
    responseText: 'Completed Task 1, gave up finding role limits on mobile width in Task 2.',
    confidence: 4,
    clickX: -1,
    clickY: -1,
    completionCode: 'LP-1-2026',
    piiRedactedCount: 0,
    createdAtLabel: '5 hours ago',
    taskResults: [
      { taskId: 'task_1', status: 'completed', durationSec: 34, seq: 6, note: 'Clear welcome flow.' },
      { taskId: 'task_2', status: 'gave_up', durationSec: 92, seq: 2, note: 'Could not tell if viewers count toward paid seats.' },
      { taskId: 'task_3', status: 'completed', durationSec: 48, seq: 5, note: 'Invoice total was transparent.' },
    ],
  },
  {
    id: 'demo_resp_fc_1',
    studyId: '2',
    ownerId: 'demo-user-123',
    studyName: 'Checkout & Billing Redesign V2',
    method: 'First-Click Test',
    source: 'prolific',
    consentGiven: true,
    responseText: '[First-Click: 2.1s · 72%, 74%]\nClicked straight on the primary monthly total CTA.',
    confidence: 5,
    clickX: 72,
    clickY: 74,
    firstClickMs: 2100,
    hitTargetZone: true,
    completionCode: 'LP-2-2026',
    piiRedactedCount: 0,
    createdAtLabel: 'Yesterday',
  },
  {
    id: 'demo_resp_fc_2',
    studyId: '2',
    ownerId: 'demo-user-123',
    studyName: 'Checkout & Billing Redesign V2',
    method: 'First-Click Test',
    source: 'prolific',
    consentGiven: true,
    responseText: '[First-Click: 2.6s · 68%, 70%]\nThe highlighted price card immediately drew my attention.',
    confidence: 5,
    clickX: 68,
    clickY: 70,
    firstClickMs: 2600,
    hitTargetZone: true,
    completionCode: 'LP-2-2026',
    piiRedactedCount: 0,
    createdAtLabel: 'Yesterday',
  },
  {
    id: 'demo_resp_fc_3',
    studyId: '2',
    ownerId: 'demo-user-123',
    studyName: 'Checkout & Billing Redesign V2',
    method: 'First-Click Test',
    source: 'respondent',
    consentGiven: true,
    responseText: '[First-Click: 4.4s · 36%, 44%]\nExpected the postal address lookup to show tax updates first.',
    confidence: 3,
    clickX: 36,
    clickY: 44,
    firstClickMs: 4400,
    hitTargetZone: false,
    completionCode: 'LP-2-2026',
    piiRedactedCount: 0,
    createdAtLabel: 'Yesterday',
  },
  {
    id: 'demo_resp_fc_4',
    studyId: '2',
    ownerId: 'demo-user-123',
    studyName: 'Checkout & Billing Redesign V2',
    method: 'First-Click Test',
    source: 'direct',
    consentGiven: true,
    responseText: '[First-Click: 1.9s · 74%, 71%]\nClear summary next to the confirm button.',
    confidence: 5,
    clickX: 74,
    clickY: 71,
    firstClickMs: 1900,
    hitTargetZone: true,
    completionCode: 'LP-2-2026',
    piiRedactedCount: 0,
    createdAtLabel: '2 days ago',
  },
  {
    id: 'demo_resp_5s_1',
    studyId: '4',
    ownerId: 'demo-user-123',
    studyName: 'Pricing Page First-Impression Test',
    method: 'Five-Second Test',
    source: 'prolific',
    consentGiven: true,
    responseText: 'Looked like a transparent research checkout with clear monthly pricing and privacy assurances.',
    confidence: 5,
    clickX: -1,
    clickY: -1,
    impressionWords: ['Clean', 'Transparent', 'Trustworthy'],
    recognitionChoiceIndex: 0,
    recognitionCorrect: true,
    completionCode: 'LP-4-2026',
    piiRedactedCount: 0,
    createdAtLabel: '2 hours ago',
  },
  {
    id: 'demo_resp_5s_2',
    studyId: '4',
    ownerId: 'demo-user-123',
    studyName: 'Pricing Page First-Impression Test',
    method: 'Five-Second Test',
    source: 'prolific',
    consentGiven: true,
    responseText: 'Saw monthly billing tiers and a security badge, though seat limits took a moment to spot.',
    confidence: 4,
    clickX: -1,
    clickY: -1,
    impressionWords: ['Transparent', 'Modern', 'Dense'],
    recognitionChoiceIndex: 0,
    recognitionCorrect: true,
    completionCode: 'LP-4-2026',
    piiRedactedCount: 0,
    createdAtLabel: '3 hours ago',
  },
  {
    id: 'demo_resp_5s_3',
    studyId: '4',
    ownerId: 'demo-user-123',
    studyName: 'Pricing Page First-Impression Test',
    method: 'Five-Second Test',
    source: 'direct',
    consentGiven: true,
    responseText: 'Clean layout for SaaS pricing; noticed the CTA button first and annual vs monthly toggle.',
    confidence: 4,
    clickX: -1,
    clickY: -1,
    impressionWords: ['Clean', 'Professional', 'Trustworthy'],
    recognitionChoiceIndex: 1,
    recognitionCorrect: false,
    completionCode: 'LP-4-2026',
    piiRedactedCount: 0,
    createdAtLabel: '4 hours ago',
  },
];

export const mockInsights: InsightItem[] = [
  {
    id: 'i1',
    projectId: '1',
    title: 'Address autocomplete collides with manual billing entry',
    description:
      'Participants repeatedly clicked the postal lookup field expecting manual street entry, causing a 15% drop-off before payment confirmation.',
    severity: 'Critical',
    timestamp: 'Mar 20, 2026',
    clipTime: '04:12',
    participantName: 'Sarah Chen',
    mentions: 14,
  },
  {
    id: 'i2',
    projectId: '1',
    title: 'Clear hierarchy on order summary accelerates trust',
    description:
      'Line-item tax transparency next to the primary action button reduced verification pauses by 38% compared to the legacy checkout.',
    severity: 'Positive',
    timestamp: 'Mar 21, 2026',
    clipTime: '09:40',
    participantName: 'Marcus Miller',
    mentions: 19,
  },
  {
    id: 'i3',
    projectId: '1',
    title: 'Seat-invite step skips role explanation on narrow viewports',
    description:
      'Team leads hesitated when inviting designers because Editor vs. Viewer permissions were tucked behind an unlabelled tooltip.',
    severity: 'Opportunity',
    timestamp: 'Mar 21, 2026',
    clipTime: '14:05',
    participantName: 'Elena Rodriguez',
    mentions: 8,
  },
  {
    id: 'i4',
    projectId: '2',
    title: 'Annual toggle savings copy missed by first-time buyers',
    description:
      '62% of first-click participants overlooked the billing cadence toggle until after inspecting the subtotal card.',
    severity: 'Opportunity',
    timestamp: 'Mar 19, 2026',
    clipTime: '02:55',
    participantName: 'Sarah Chen',
    mentions: 11,
  },
];

export const mockThemes: ThemeMetric[] = [
  { name: 'Checkout & Billing Clarity', count: 15, sentiment: 'Negative' },
  { name: 'Navigation & Wayfinding', count: 12, sentiment: 'Neutral' },
  { name: 'Visual Hierarchy & Trust', count: 11, sentiment: 'Positive' },
  { name: 'Workspace Onboarding', count: 8, sentiment: 'Positive' },
];

export const mockParticipants: Participant[] = [
  {
    id: 'p1',
    name: 'Sarah Chen',
    age: 29,
    role: 'Senior Product Designer',
    company: 'Northstar Systems',
    experience: '6 years',
    joined: 'Oct 12, 2025',
    location: 'London, UK',
    status: 'Active',
    reliability: 98,
    sessionsCompleted: 14,
    shortlisted: true,
    tags: ['Design Systems', 'B2B SaaS', 'Mobile'],
    avatar: ASSETS.avatarSarah,
    recentNote: 'Articulate on information architecture trade-offs; strong think-aloud cadence.',
  },
  {
    id: 'p2',
    name: 'Marcus Miller',
    age: 34,
    role: 'Staff Frontend Engineer',
    company: 'Fieldwork Cloud',
    experience: '9 years',
    joined: 'Nov 05, 2025',
    location: 'Toronto, CA',
    status: 'Active',
    reliability: 94,
    sessionsCompleted: 9,
    shortlisted: true,
    tags: ['React', 'Developer Tools', 'Enterprise'],
    avatar: ASSETS.avatarMarcus,
    recentNote: 'Spotted keyboard focus-order regression during Checkout V2 checkout test.',
  },
  {
    id: 'p3',
    name: 'Elena Rodriguez',
    age: 38,
    role: 'Director of Growth Marketing',
    company: 'Cinder Analytics',
    experience: '12 years',
    joined: 'Aug 20, 2025',
    location: 'Madrid, ES',
    status: 'Active',
    reliability: 91,
    sessionsCompleted: 11,
    shortlisted: false,
    tags: ['Pricing Strategy', 'PLG', 'B2B'],
    avatar: ASSETS.avatarElena,
    recentNote: 'Detailed feedback on self-serve upgrade flows and billing transparency.',
  },
];

export const mockTeamMembers: TeamMember[] = [
  {
    id: 't1',
    name: 'Elena Rodriguez',
    role: 'Admin',
    title: 'Principal UX Researcher',
    email: 'elena@lyndaplus.co',
    status: 'Active',
    lastActive: 'Active now',
    avatar: ASSETS.avatarElena,
  },
  {
    id: 't2',
    name: 'Marcus Miller',
    role: 'Editor',
    title: 'Design Systems Architect',
    email: 'marcus@lyndaplus.co',
    status: 'Active',
    lastActive: '18m ago',
    avatar: ASSETS.avatarMarcus,
  },
  {
    id: 't3',
    name: 'Sarah Chen',
    role: 'Editor',
    title: 'Lead Product Designer',
    email: 'sarah@lyndaplus.co',
    status: 'Active',
    lastActive: '2h ago',
    avatar: ASSETS.avatarSarah,
  },
];

export const mockSessions: ResearchSession[] = [
  {
    id: 's1',
    projectId: '1',
    studyName: 'Mobile Onboarding Flow',
    participantName: 'Sarah Chen',
    participantRole: 'Senior Product Designer',
    participantAvatar: ASSETS.avatarSarah,
    scheduledAt: 'Today, 2:30 PM GMT',
    duration: '45 min',
    status: 'Live',
    privacyShield: true,
    highlightsCount: 6,
    summary: 'Live moderated walkthrough focused on initial workspace creation and invite flow.',
  },
  {
    id: 's2',
    projectId: '3',
    studyName: 'Enterprise Permissions Audit',
    participantName: 'Marcus Miller',
    participantRole: 'Staff Frontend Engineer',
    participantAvatar: ASSETS.avatarMarcus,
    scheduledAt: 'Tomorrow, 10:00 AM GMT',
    duration: '30 min',
    status: 'Scheduled',
    privacyShield: true,
    highlightsCount: 0,
    summary: 'Deep dive into role-based workspace controls and audit log expectations.',
  },
  {
    id: 's3',
    projectId: '2',
    studyName: 'Checkout & Billing Redesign V2',
    participantName: 'Elena Rodriguez',
    participantRole: 'Director of Growth Marketing',
    participantAvatar: ASSETS.avatarElena,
    scheduledAt: 'Mar 20, 4:00 PM GMT',
    duration: '38 min',
    status: 'Completed',
    privacyShield: true,
    highlightsCount: 9,
    summary: 'Completed usability benchmark with 96% task success and 3 billing clarity moments flagged.',
  },
];

export const mockTasks: ResearchTask[] = [
  {
    id: 'tk1',
    title: 'Separate manual address entry link from postal autocomplete',
    studyName: 'Checkout & Billing Redesign V2',
    assignee: 'Sarah Chen',
    dueDate: 'Mar 25',
    priority: 'High',
    completed: false,
  },
  {
    id: 'tk2',
    title: 'Audit onboarding script for closed yes/no prompts before Wave 2',
    studyName: 'Mobile Onboarding Flow',
    assignee: 'Elena Rodriguez',
    dueDate: 'Mar 24',
    priority: 'High',
    completed: false,
  },
  {
    id: 'tk3',
    title: 'Export Privacy-Shield redacted highlight reel for Engineering review',
    studyName: 'Mobile Onboarding Flow',
    assignee: 'Marcus Miller',
    dueDate: 'Mar 27',
    priority: 'Medium',
    completed: true,
  },
  {
    id: 'tk4',
    title: 'Finalise 50-participant screener for Pricing Five-Second Test',
    studyName: 'Pricing Page First-Impression Test',
    assignee: 'Elena Rodriguez',
    dueDate: 'Mar 29',
    priority: 'Low',
    completed: false,
  },
];

export const mockInboxMessages: InboxMessage[] = [
  {
    id: 'm1',
    senderName: 'Sarah Chen',
    senderRole: 'Participant · Mobile Onboarding Flow',
    senderAvatar: ASSETS.avatarSarah,
    subject: 'Confirmed for 2:30 PM usability session',
    studyName: 'Mobile Onboarding Flow',
    preview: 'Audio and screen sharing tested cleanly. Ready to join 5 minutes early.',
    timestamp: '14m ago',
    unread: true,
    messages: [
      {
        id: 'm1-1',
        author: 'Sarah Chen',
        time: '2:11 PM',
        body: 'Hi team — I ran the browser audio check and confirmed Privacy Shield masking on my secondary monitor. I will join the session link 5 minutes early.',
      },
      {
        id: 'm1-2',
        author: 'You',
        time: '2:16 PM',
        body: 'Thanks Sarah! Everything is set on our end. We will keep the walkthrough to 45 minutes and handle the incentive payout right after.',
        isSelf: true,
      },
    ],
  },
  {
    id: 'm2',
    senderName: 'Marcus Miller',
    senderRole: 'Design Systems Architect · Internal',
    senderAvatar: ASSETS.avatarMarcus,
    subject: 'Question on Checkout V2 address validation highlight',
    studyName: 'Checkout & Billing Redesign V2',
    preview: 'Can we clip the 04:12 timestamp into the Q2 sprint brief before Thursday?',
    timestamp: '2h ago',
    unread: true,
    messages: [
      {
        id: 'm2-1',
        author: 'Marcus Miller',
        time: '12:20 PM',
        body: 'Just watched the Checkout V2 synthesis. The 04:12 clip where participants mistook the postal lookup for a full address input makes the fix obvious. Can you promote that to a High Priority task?',
      },
    ],
  },
  {
    id: 'm3',
    senderName: 'Elena Rodriguez',
    senderRole: 'Principal UX Researcher · Internal',
    senderAvatar: ASSETS.avatarElena,
    subject: 'Enterprise Permissions screener criteria approved',
    studyName: 'Enterprise Permissions Audit',
    preview: 'Updated minimum company size to 250+ seats and launched Wave 1 invitations.',
    timestamp: 'Yesterday',
    unread: false,
    messages: [
      {
        id: 'm3-1',
        author: 'Elena Rodriguez',
        time: 'Yesterday, 5:42 PM',
        body: 'Screener criteria are locked and Wave 1 invitations are out to 140 verified design ops leads. Expected fill time is under 18 hours.',
      },
    ],
  },
];

export const mockCampaigns: RecruitingCampaign[] = [
  {
    id: 'c1',
    code: 'CMP-129',
    name: 'Checkout V2 Buyer Validation',
    targetRole: 'Senior Product Designer & PM',
    skills: 'SaaS, Billing Flows, Figma',
    region: 'Europe & North America',
    status: 'Sourcing',
    invited: 1248,
    screened: 84,
    confirmed: 32,
    goal: 50,
  },
  {
    id: 'c2',
    code: 'CMP-134',
    name: 'Enterprise Permissions Leads',
    targetRole: 'Research Ops & Eng Managers',
    skills: 'RBAC, Enterprise Governance, SSO',
    region: 'Remote Global',
    status: 'Sourcing',
    invited: 420,
    screened: 38,
    confirmed: 14,
    goal: 20,
  },
];
