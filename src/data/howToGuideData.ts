export type GuideCategory =
  | 'all'
  | 'getting-started'
  | 'research'
  | 'privacy'
  | 'billing'
  | 'admin'
  | 'troubleshooting';

export interface GuideStep {
  title: string;
  detail: string;
}

export interface GuideActionLink {
  label: string;
  dashboardTo: string;
  publicTo: string;
  adminOnly?: boolean;
}

export interface GuideChapter {
  id: string;
  number: string;
  title: string;
  category: Exclude<GuideCategory, 'all' | 'troubleshooting'>;
  categoryLabel: string;
  audience: 'All Users' | 'Researchers' | 'Administrators';
  readTime: string;
  summary: string;
  steps: GuideStep[];
  callout?: {
    label: string;
    text: string;
  };
  actions: GuideActionLink[];
}

export interface QuickStartItem {
  id: string;
  label: string;
  detail: string;
  dashboardTo: string;
  publicTo: string;
}

export interface PlanQuotaRow {
  plan: string;
  defaultHours: string;
  whoFor: string;
  keyHighlights: string;
}

export interface TroubleshootingItem {
  id: string;
  question: string;
  answer: string;
  category: 'Accounts & Sign-In' | 'Privacy & Recording' | 'Billing & Vouchers' | 'Google Drive';
}

export const GUIDE_CATEGORIES: Array<{ id: GuideCategory; label: string }> = [
  { id: 'all', label: 'All Topics' },
  { id: 'getting-started', label: 'Getting Started' },
  { id: 'research', label: 'Research Workflow' },
  { id: 'privacy', label: 'Privacy & Vault' },
  { id: 'billing', label: 'Hours & Account' },
  { id: 'admin', label: 'Administrators' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
];

export const QUICK_START_CHECKLIST: QuickStartItem[] = [
  {
    id: 'test-text-redaction',
    label: 'Inspect automatic text PII redaction',
    detail: 'Open the Sample Gallery Redacted Transcript tab to see checksum-validated scrubbing on demo text.',
    dashboardTo: '/#samples',
    publicTo: '/#samples',
  },
  {
    id: 'sign-in-or-demo',
    label: 'Enter your workspace (Google, Email, or Demo)',
    detail: 'Sign in with Google or a verified email account for UK/EU Firestore sync, or launch the ephemeral Demo Workspace.',
    dashboardTo: '/dashboard',
    publicTo: '/login',
  },
  {
    id: 'compose-study',
    label: 'Create and bias-audit your first study',
    detail: 'Pick a methodology, write discussion prompts, attach a Figma or image stimulus, and run the Observer Bias Audit.',
    dashboardTo: '/dashboard/create',
    publicTo: '/login',
  },
  {
    id: 'dry-run-personas',
    label: 'Pre-test your script with AI Personas',
    detail: 'Run a segregated synthetic dry-run to catch confusing questions and drop-off risks before inviting real participants.',
    dashboardTo: '/dashboard/synthetic-lab',
    publicTo: '/login',
  },
  {
    id: 'record-and-synthesise',
    label: 'Capture or upload a session recording',
    detail: 'Record via camera or screen share, or upload a clip, then synthesise into Study Insights with scrubbed transcripts.',
    dashboardTo: '/dashboard/sessions',
    publicTo: '/login',
  },
  {
    id: 'check-hours-or-voucher',
    label: 'Check your Synthesis Hours or redeem a voucher',
    detail: 'Open the Synthesis Hours panel in the sidebar to check your balance, buy a pack, or redeem a promo code.',
    dashboardTo: '/dashboard/settings/team',
    publicTo: '/login',
  },
];

export const PLAN_QUOTA_REFERENCE: PlanQuotaRow[] = [
  {
    plan: 'Free',
    defaultHours: '15.0h',
    whoFor: 'Individual researchers getting started',
    keyHighlights: 'Personal quota, Observer Bias Audits, text PII scrubbing, voucher redemption',
  },
  {
    plan: 'Starter',
    defaultHours: '30.0h',
    whoFor: 'Small product & design squads',
    keyHighlights: 'Expanded personal quota, multi-study synthesis, BYO panel management',
  },
  {
    plan: 'Growth',
    defaultHours: '75.0h',
    whoFor: 'Continuous discovery teams',
    keyHighlights: 'High-volume sessions, Linear/Jira/Slack handoffs, Drive Vault exports',
  },
  {
    plan: 'Enterprise',
    defaultHours: '250.0h',
    whoFor: 'Regulated orgs & multi-squad UXR ops',
    keyHighlights: 'Workgroup redaction locks, delegated admins, governance controls',
  },
];

export const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'getting-started',
    number: '01',
    title: 'Accounts, Email Verification & Demo Preview',
    category: 'getting-started',
    categoryLabel: 'Getting Started',
    audience: 'All Users',
    readTime: '2 min read',
    summary:
      'Choose between cloud-synced Google Sign-In, verified Email & Password accounts, or the no-commitment Demo Workspace sandbox.',
    steps: [
      {
        title: 'Sign in with Google for Cloud Sync & Drive',
        detail:
          'Select Sign in with Google on /login to authenticate via Firebase Authentication. Your studies, sessions, insights, and panellists sync to UK/EU Firestore. Google Drive tokens stay strictly in browser memory and are never written to local storage.',
      },
      {
        title: 'Or register with Email & Password',
        detail:
          'Switch to Create Account, provide your name, work email, and an 8+ character password. LyndaPlus sends a verification link to your inbox—open the email, click the link, and press "I’ve Verified — Continue" to unlock your workspace.',
      },
      {
        title: 'Explore safely with Preview Demo Workspace',
        detail:
          'Click Preview Demo Workspace to test the full interface with sample studies and a 12.4h sandbox pool. Demo edits stay in temporary session memory and reset automatically when you exit.',
      },
    ],
    callout: {
      label: 'Verification gate',
      text: 'Unverified email accounts remain in a Pending state until confirmed via email. If you created an account by mistake, you can delete it directly from the verification screen.',
    },
    actions: [
      {
        label: 'Open Workspace Overview',
        dashboardTo: '/dashboard',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'text-redaction',
    number: '02',
    title: 'Automatic Text PII Redaction',
    category: 'privacy',
    categoryLabel: 'Privacy & Vault',
    audience: 'All Users',
    readTime: '2 min read',
    summary:
      'LyndaPlus automatically scrubs common personal identifiers from written participant responses, notes, and generated transcripts using shared deterministic rules.',
    steps: [
      {
        title: 'What gets scrubbed automatically',
        detail:
          'Email addresses, ISO 7064 mod-97 validated IBANs, Luhn-validated payment card numbers, UK National Insurance numbers, contextual UK sort codes and account numbers, UK/EU/international phone numbers, and UK postcodes.',
      },
      {
        title: 'Where text redaction runs',
        detail:
          'Scrubbing runs in the browser before study responses or live notes leave the device, and again on the server using the same shared module after transcription and before synthesis.',
      },
      {
        title: 'Compare raw vs. scrubbed demo text',
        detail:
          'Visit the Sample Gallery on the homepage and open the Redacted Transcript tab to inspect how identifiers are replaced with tokens such as [REDACTED_EMAIL] or [REDACTED_IBAN].',
      },
    ],
    callout: {
      label: 'Important limitation',
      text: 'Automatic redaction currently applies to text only (not video frames, audio voices, or free-text person names). Always ask participants to use dummy details when sharing screens or recording.',
    },
    actions: [
      {
        label: 'View Sample Gallery',
        dashboardTo: '/#samples',
        publicTo: '/#samples',
      },
      {
        label: 'Open Sessions',
        dashboardTo: '/dashboard/sessions',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'study-composer',
    number: '03',
    title: 'Composing Unbiased Studies & Stimulus Setup',
    category: 'research',
    categoryLabel: 'Research Workflow',
    audience: 'Researchers',
    readTime: '4 min read',
    summary:
      'Draft discussion guides, audit every prompt for observer bias, enforce British English spelling checks, and attach Figma prototypes or images.',
    steps: [
      {
        title: 'Pick your research methodology',
        detail:
          'Open Study Composer and select Moderated Interview, Usability Study, First-Click Test, or Five-Second Test (which includes a configurable 1–60 second exposure timer).',
      },
      {
        title: 'Build your multi-question script',
        detail:
          'Define the Study Name, Objective, and add up to 50 ordered questionnaire prompts. Use the inline en-GB spell-checker and optional auto-correct to keep scripts crisp and consistent.',
      },
      {
        title: 'Run the Observer Bias Audit',
        detail:
          'Audit your questions before launching. LyndaPlus scores script neutrality from 0 to 100, flags leading or double-barrelled phrasing, and suggests neutral rewrites you can apply in one click.',
      },
      {
        title: 'Attach a visual stimulus or Figma prototype',
        detail:
          'Upload a PNG, JPEG, or WebP screenshot or paste an HTTPS Figma design/prototype URL so participants react to the exact interface under test.',
      },
      {
        title: 'Save as Draft or publish Live',
        detail:
          'Save as Draft while iterating internally, then switch status to Live when you are ready to collect responses via your shareable participant link.',
      },
    ],
    actions: [
      {
        label: 'Open Study Composer',
        dashboardTo: '/dashboard/create',
        publicTo: '/login',
      },
      {
        label: 'Open Participant Preview',
        dashboardTo: '/dashboard/preview',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'synthetic-personas',
    number: '04',
    title: 'Pre-Testing Scripts with AI Personas (Dry-Run)',
    category: 'research',
    categoryLabel: 'Research Workflow',
    audience: 'Researchers',
    readTime: '3 min read',
    summary:
      'Simulate how different customer archetypes react to your questionnaire before spending budget or time on live human recruitment.',
    steps: [
      {
        title: 'Choose a study and select up to 4 personas',
        detail:
          'Open AI Personas (Dry-Run) from the sidebar, pick any saved study, and select built-in presets or create custom personas with specific age, tech comfort, skepticism, goals, pain points, and accessibility needs.',
      },
      {
        title: 'Execute a synthetic dry-run',
        detail:
          'Run the dry-run to receive an Overall Readiness Score (0–100), executive summary, script warnings, predicted friction points, and individual persona outcomes (Completed Smoothly, Completed with Friction, or Likely Drop-Off).',
      },
      {
        title: 'Refine your script before human recruitment',
        detail:
          'Fix any hesitation triggers or accessibility gaps identified in the simulation, then update your study prompts in Study Composer.',
      },
    ],
    callout: {
      label: 'Strict evidence segregation',
      text: 'AI Persona runs are stored in isolated collections and never blended with real human participant responses, session recordings, or validated insights.',
    },
    actions: [
      {
        label: 'Open AI Personas Lab',
        dashboardTo: '/dashboard/synthetic-lab',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'recruiting-and-sessions',
    number: '05',
    title: 'Recruiting Participants & Running Live Sessions',
    category: 'research',
    categoryLabel: 'Research Workflow',
    audience: 'Researchers',
    readTime: '3 min read',
    summary:
      'Share authentication-free participant links, manage your BYO customer panel, route Prolific or Respondent panels, and moderate live sessions.',
    steps: [
      {
        title: 'Preview and share your public study link (/s/:studyId)',
        detail:
          'Once a study is set to Live, open Study Preview to verify the participant flow, then copy the /s/<studyId> URL. Participants complete the study without needing a LyndaPlus account, and common identifiers in written responses are scrubbed automatically.',
      },
      {
        title: 'Manage your BYO Participant Panel',
        detail:
          'Use Participant Panel to maintain your own customer roster with roles, tags, reliability scores, shortlisting, and notes—strictly scoped to your account.',
      },
      {
        title: 'Launch external recruiting campaigns with zero markup',
        detail:
          'Open Recruiting to set up Prolific, Respondent, or User Interviews redirect campaigns straight to your live study link, and follow up with participants in Messages.',
      },
      {
        title: 'Schedule and run moderated sessions',
        detail:
          'In Sessions, schedule interviews, export .ics calendar invites, and launch the live session view to capture notes and highlights in real time.',
      },
    ],
    actions: [
      {
        label: 'Open Participant Panel',
        dashboardTo: '/dashboard/panel',
        publicTo: '/login',
      },
      {
        label: 'Open Recruiting',
        dashboardTo: '/dashboard/recruitment',
        publicTo: '/login',
      },
      {
        label: 'Open Sessions',
        dashboardTo: '/dashboard/sessions',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'recording-and-insights',
    number: '06',
    title: 'Recording Booth, AI Synthesis & Action Handoff',
    category: 'research',
    categoryLabel: 'Research Workflow',
    audience: 'Researchers',
    readTime: '4 min read',
    summary:
      'Record camera or screen sessions, transcribe and synthesise clips into severity-ranked insights with scrubbed transcripts, and hand off tasks to engineering.',
    steps: [
      {
        title: 'Capture or upload media in Recording Booth',
        detail:
          'From any study card or Sessions list, open the Recording Booth. Choose Camera, Screen Share, or Simulated Feed to record a .webm clip locally, or upload an existing audio/video file.',
      },
      {
        title: 'Run AI transcription & thematic synthesis',
        detail:
          'Click Analyse Recording to generate a redacted transcript and structured insights categorised as Critical, Opportunity, or Positive—saved straight into Study Insights.',
      },
      {
        title: 'Promote insights into tracked Action Items',
        detail:
          'Inside Study Insights, review evidence quotes, mention counts, and clip timestamps. Click Promote to Task to push findings into Action Items with priority, assignee, and due date.',
      },
      {
        title: 'Push findings to Linear, Jira, or Slack',
        detail:
          'Configure your team’s API keys or webhook URLs under Integrations to test connections and hand off research findings directly into product backlogs.',
      },
    ],
    actions: [
      {
        label: 'Open Action Items',
        dashboardTo: '/dashboard/tasks',
        publicTo: '/login',
      },
      {
        label: 'Open Integrations',
        dashboardTo: '/dashboard/integrations',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'google-drive-vault',
    number: '07',
    title: 'Google Drive Vault & Zero-Storage OAuth',
    category: 'privacy',
    categoryLabel: 'Privacy & Vault',
    audience: 'Researchers',
    readTime: '2 min read',
    summary:
      'Audit discussion guides directly from Google Docs and export compliance-ready synthesis briefs straight to your own Google Drive.',
    steps: [
      {
        title: 'Connect with least-privilege drive.file scope',
        detail:
          'Open Google Drive Vault and click Sign in with Google. LyndaPlus only requests access to files it creates or that you explicitly select—never broad read access to your whole Drive.',
      },
      {
        title: 'Import scripts or run Free Local Mode',
        detail:
          'Browse your Google Docs to run instant Observer Bias Audits, or upload a local .txt/.md script in Free Local Mode without signing in to Drive at all.',
      },
      {
        title: 'Export redacted study briefs to Google Docs',
        detail:
          'Select any study and export a formatted synthesis brief into your Drive storage. Every export is logged in your Drive audit trail with a direct link.',
      },
    ],
    callout: {
      label: 'In-memory token security',
      text: 'Google Drive OAuth tokens live strictly in browser memory for your current tab session. If you refresh the page, simply reconnect inside Google Drive Vault.',
    },
    actions: [
      {
        label: 'Open Google Drive Vault',
        dashboardTo: '/dashboard/drive',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'hours-vouchers-account',
    number: '08',
    title: 'Synthesis Hours, Vouchers & Account Removal',
    category: 'billing',
    categoryLabel: 'Hours & Account',
    audience: 'All Users',
    readTime: '3 min read',
    summary:
      'Track your personal Synthesis Hours quota, top up with credit packs or promo vouchers, switch themes, or permanently remove your account.',
    steps: [
      {
        title: 'Check your balance and top up hours',
        detail:
          'Click the Synthesis Hours card at the bottom of the left sidebar to see your plan balance. When Stripe Checkout is enabled for your workspace, select a +5h, +20h, or +100h pack to credit your account immediately after verified payment.',
      },
      {
        title: 'Redeem a Voucher Code',
        detail:
          'In the Add Synthesis Hours modal, enter any active promo code (for example LP-XXXX-XXXX) under Voucher Code and click Redeem to apply bonus synthesis hours, percentage discounts, or plan upgrades.',
      },
      {
        title: 'Manage appearance & workspace settings',
        detail:
          'Visit Team & Governance to toggle Light/Dark mode, review role permissions (Admin, Editor, Viewer), and inspect active compliance defaults.',
      },
      {
        title: 'Permanently remove your account (self-service)',
        detail:
          'At the bottom of Team & Governance, click Remove My Account. After re-authenticating with your password or Google popup, LyndaPlus permanently deletes your owned studies, insights, sessions, panellists, tasks, exports, profile record, and login.',
      },
    ],
    actions: [
      {
        label: 'Open Team & Governance',
        dashboardTo: '/dashboard/settings/team',
        publicTo: '/login',
      },
    ],
  },
  {
    id: 'admin-console',
    number: '09',
    title: 'Admin Console: Users, Quota Resets & Voucher Generator',
    category: 'admin',
    categoryLabel: 'Administrators',
    audience: 'Administrators',
    readTime: '4 min read',
    summary:
      'Control workspace-wide compliance policies, approve or deny pending sign-ups, reset user hour quotas, generate voucher batches, and issue API keys.',
    steps: [
      {
        title: 'Enforce global governance policies',
        detail:
          'In Admin Console → Governance, configure Automatic Text PII Redaction defaults, UK/EU Data Residency (London, Frankfurt, or UK-South), en-GB spelling defaults, and the global synthesis pool.',
      },
      {
        title: 'Manage Active, Suspended & Pending users',
        detail:
          'Open Users & Workgroups to review everyone in Firebase Auth and Firestore—including unverified Pending sign-ups. Approve, suspend, change subscription plans, or permanently Deny / Delete any user.',
      },
      {
        title: 'Reset single or bulk user hour quotas',
        detail:
          'Edit a user’s hours inline, click Reset on any row to restore their Plan Default, 0h, or a custom balance, or use Reset Quotas in the header to bulk-reset all active users to their plan defaults.',
      },
      {
        title: 'Create single vouchers or batch-generate up to 50 codes',
        detail:
          'Under Billing, Sales & Vouchers, use Single Code with the random Generate button or switch to Batch Generator to mint 1–50 unique codes with a custom prefix, copy all codes, filter by status (Active, Paused, Ended), or export CSV. Admins can also create and copy vouchers directly inside the Add Synthesis Hours modal.',
      },
      {
        title: 'Monitor integrations, API keys & MCP servers',
        detail:
          'Open Integrations, API & MCP to verify live service health (Gemini, Stripe, Figma, Verification Mailer), issue SHA-256 hashed API keys, and register HTTPS MCP endpoints.',
      },
    ],
    callout: {
      label: 'Administrator permissions',
      text: 'Only verified administrators can open /dashboard/admin. Delegated admins can be granted or revoked from the Users & Workgroups tab.',
    },
    actions: [
      {
        label: 'Open Admin Console',
        dashboardTo: '/dashboard/admin',
        publicTo: '/login',
        adminOnly: true,
      },
      {
        label: 'Open Voucher Generator',
        dashboardTo: '/dashboard/admin?tab=billing',
        publicTo: '/login',
        adminOnly: true,
      },
      {
        label: 'Open Users & Quotas',
        dashboardTo: '/dashboard/admin?tab=users',
        publicTo: '/login',
        adminOnly: true,
      },
    ],
  },
];

export const TROUBLESHOOTING_ITEMS: TroubleshootingItem[] = [
  {
    id: 'verification-email-missing',
    category: 'Accounts & Sign-In',
    question: 'I signed up with email and password, but my verification link has not arrived.',
    answer:
      'Check your Spam or Junk folder for the LyndaPlus verification email. On the /login verification screen, wait for the 60-second cooldown and click Resend Verification Link. After clicking the link in your email, return and select "I’ve Verified — Continue".',
  },
  {
    id: 'google-popup-blocked',
    category: 'Accounts & Sign-In',
    question: 'Google Sign-In says popup blocked or unauthorised domain.',
    answer:
      'Allow popups for this site in your browser address bar and try again. If you see an unauthorised domain message on a newly deployed URL, an administrator must add the hostname under Firebase Console → Authentication → Settings → Authorised domains.',
  },
  {
    id: 'card-checkout-unavailable',
    category: 'Billing & Vouchers',
    question: 'Why are credit packs disabled with "Card Checkout Not Ready Yet"?',
    answer:
      'Live Stripe checkout requires a valid Stripe secret key (starting with sk_test_ or sk_live_) in your environment secrets. Until an administrator configures Stripe, you can still add hours immediately by redeeming a Voucher Code or asking an administrator to adjust your quota.',
  },
  {
    id: 'voucher-not-working',
    category: 'Billing & Vouchers',
    question: 'My voucher code says paused, expired, or reached its redemption limit.',
    answer:
      'Voucher codes are case-insensitive and trimmed automatically, but administrators can pause campaigns, set expiry dates, or cap total redemptions. Ask your workspace admin to check the voucher status under Admin Console → Billing, Sales & Vouchers.',
  },
  {
    id: 'camera-mic-unavailable',
    category: 'Privacy & Recording',
    question: 'My camera or screen share will not start in Recording Booth or Local Webcam Test.',
    answer:
      'Browsers only enable camera and screen capture over HTTPS (or http://localhost). Verify site camera/microphone permissions in your browser address bar and ensure no other call app has locked your webcam. In Recording Booth, you can also switch to Simulated Feed or upload an existing recording file.',
  },
  {
    id: 'drive-reconnect',
    category: 'Google Drive',
    question: 'Why does Google Drive Vault ask me to reconnect after refreshing the page?',
    answer:
      'By design, LyndaPlus holds your Google Workspace OAuth access token strictly in browser memory and never writes it to localStorage. Refreshing the page clears the in-memory token—click Sign in with Google inside Google Drive Vault to reconnect in one step.',
  },
  {
    id: 'account-removal-reauth',
    category: 'Accounts & Sign-In',
    question: 'Why do I have to confirm my password or Google sign-in before deleting my account?',
    answer:
      'Permanent account removal erases both your workspace data and your Firebase Authentication login. For your protection, Firebase requires fresh re-authentication right before executing deletion so an unattended browser session cannot delete your account.',
  },
];
