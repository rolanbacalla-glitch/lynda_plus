import type { StudyMethod } from './mockData';

export interface MethodPlaybookEntry {
  method: StudyMethod;
  shortDesc: string;
  bestFor: string;
  participantFlowSummary: string;
  composerGuidance: string;
  recommendedMinQuestions: number;
  recommendedMaxQuestions: number;
  fatigueWarningThreshold: number;
  fatigueWarningText: string;
  primaryQuestionLabel: string;
  primaryQuestionPlaceholder: string;
  followUpPlaceholderPrefix: string;
  ratingLabel: string;
  ratingLowLabel: string;
  ratingHighLabel: string;
  quickTemplates: Array<{ label: string; prompt: string }>;
  starterScript: string[];
  moderatorProbes: string[];
}

export const METHOD_PLAYBOOK: Record<StudyMethod, MethodPlaybookEntry> = {
  'Usability Study': {
    method: 'Usability Study',
    shortDesc: 'Multi-task walkthrough combining prototype inspection, open reflection, and task ease.',
    bestFor: 'Validating end-to-end flows, mental models, and comprehension on screens or Figma prototypes.',
    participantFlowSummary:
      'Participants view your prototype openly while answering sequenced task and reflection questions, followed by a Single Ease Question (SEQ).',
    composerGuidance:
      'Follow a funnel: start with a realistic goal scenario, then probe expectations and friction one topic at a time. Avoid double-barrelled prompts.',
    recommendedMinQuestions: 2,
    recommendedMaxQuestions: 8,
    fatigueWarningThreshold: 10,
    fatigueWarningText:
      'Unmoderated usability tests above 10 questions typically see higher drop-off (NN/g recommends 5–10 min max). Consider grouping or trimming optional prompts.',
    primaryQuestionLabel: 'Task Scenario (Q1)',
    primaryQuestionPlaceholder:
      'e.g. Walk me through how you would review your plan seats and prepare to upgrade.',
    followUpPlaceholderPrefix: 'Follow-up reflection or task question',
    ratingLabel: 'Overall, how easy or difficult was this task? (SEQ)',
    ratingLowLabel: 'Very difficult',
    ratingHighLabel: 'Very easy',
    quickTemplates: [
      {
        label: 'Expectation probe',
        prompt: 'Walk me through what you expected to happen at this step.',
      },
      {
        label: 'Friction check',
        prompt: 'Which part of this screen caused you to pause or hesitate, if any?',
      },
      {
        label: 'Comprehension check',
        prompt: 'How would you explain what this screen lets you do in one sentence?',
      },
    ],
    starterScript: [
      'Walk me through how you would review your current billing details and upgrade your workspace plan.',
      'What did you expect to happen after selecting your preferred option?',
      'Which part of this flow felt unclear, missing, or unexpected?',
    ],
    moderatorProbes: [
      'What are you looking at right now?',
      'What would you expect to happen if you clicked that?',
      'Tell me more about what made you pause there.',
    ],
  },
  'First-Click Test': {
    method: 'First-Click Test',
    shortDesc: 'Measure navigation accuracy, click coordinates, and time-to-first-click on a screen.',
    bestFor: 'Validating information architecture, CTA discoverability, and navigation labels before building.',
    participantFlowSummary:
      'Participants read your goal scenario (Q1), place one first click on the screen (with time-to-click measured), then answer follow-up rationale questions.',
    composerGuidance:
      'Write Question 1 as a user goal—never name the exact button or menu label. Use Q2+ to ask why they chose that spot and what they expected next.',
    recommendedMinQuestions: 1,
    recommendedMaxQuestions: 4,
    fatigueWarningThreshold: 6,
    fatigueWarningText:
      'First-click tests work best with 1 goal scenario plus 1–3 brief follow-up questions so participants stay focused on their initial click rationale.',
    primaryQuestionLabel: 'First-Click Goal Scenario (Q1)',
    primaryQuestionPlaceholder:
      'e.g. Where would you click first to check your monthly total before confirming payment?',
    followUpPlaceholderPrefix: 'Post-click follow-up question',
    ratingLabel: 'How confident were you in your first click?',
    ratingLowLabel: 'Not confident',
    ratingHighLabel: 'Very confident',
    quickTemplates: [
      {
        label: 'Click rationale',
        prompt: 'What led you to click in that specific area first?',
      },
      {
        label: 'Next-step expectation',
        prompt: 'What did you expect to appear immediately after clicking there?',
      },
      {
        label: 'Alternative path',
        prompt: 'Was there another place on the screen you considered clicking instead?',
      },
    ],
    starterScript: [
      'Where would you click first to verify your monthly total before confirming payment?',
      'What led you to choose that spot, and what did you expect to see next?',
    ],
    moderatorProbes: [
      'Before you click, where do your eyes go first?',
      'What did you expect that area to open?',
      'Were there any competing labels that caught your eye?',
    ],
  },
  'Five-Second Test': {
    method: 'Five-Second Test',
    shortDesc: 'Timed visual exposure followed by unaided first-impression and recall questions.',
    bestFor: 'Testing hero messaging, visual hierarchy, brand perception, and value-proposition clarity.',
    participantFlowSummary:
      'Participants click Reveal to view the screen for the exact timer duration; the image then hides completely (no peeking) while they answer recall questions.',
    composerGuidance:
      'Ask immediate memory and perception questions ("What is this page for?", "What stood out first?"). Keep to 2–4 questions to avoid memory decay.',
    recommendedMinQuestions: 2,
    recommendedMaxQuestions: 4,
    fatigueWarningThreshold: 5,
    fatigueWarningText:
      'Short-term visual memory decays quickly after a 5-second flash. Keeping to 2–4 concise recall questions protects data quality (Lyssna / NN/g guideline).',
    primaryQuestionLabel: 'Primary Recall Question (Q1)',
    primaryQuestionPlaceholder:
      'e.g. Based on what you just saw, what is the main purpose of this page?',
    followUpPlaceholderPrefix: 'Recall & perception question',
    ratingLabel: 'How clear was the main message of the screen you just saw?',
    ratingLowLabel: 'Very unclear',
    ratingHighLabel: 'Very clear',
    quickTemplates: [
      {
        label: 'Main purpose',
        prompt: 'Based on what you saw, what is the main purpose of this page?',
      },
      {
        label: 'Visual salience',
        prompt: 'What element, headline, or detail stood out to you first?',
      },
      {
        label: 'Audience & trust',
        prompt: 'Who do you think this product is aimed at, and what impression did it give you?',
      },
    ],
    starterScript: [
      'Based on what you just saw, what do you think is the main purpose of this screen?',
      'Which element, headline, or visual detail stood out to you most?',
      'What impression of the product or brand did you get in those few seconds?',
    ],
    moderatorProbes: [
      'What words or images are still fresh in your mind?',
      'Without seeing it again, who does this feel built for?',
      'Was there anything that felt cluttered or hard to take in quickly?',
    ],
  },
  'Moderated Interview': {
    method: 'Moderated Interview',
    shortDesc: 'Structured live discussion guide with live note scrubbing, real-time bias alerts, and AI follow-ups.',
    bestFor: 'Deep qualitative discovery, uncovering "why" behind habits, and probing edge cases live.',
    participantFlowSummary:
      'Questions load directly into your Live Session Room as a clickable Discussion Guide checklist—and can also be shared via /s/ as a pre-session async intake.',
    composerGuidance:
      'Anchor questions in recent past behaviour ("Tell me about the last time...") rather than hypotheticals ("Would you use..."). Order from warm-up to deep probes.',
    recommendedMinQuestions: 4,
    recommendedMaxQuestions: 12,
    fatigueWarningThreshold: 15,
    fatigueWarningText:
      'Live interviews with more than 15 scripted questions leave little room for organic follow-up probing. Prioritise 6–10 core themes.',
    primaryQuestionLabel: 'Opening / Context Question (Q1)',
    primaryQuestionPlaceholder:
      'e.g. Tell me about the last time you had to coordinate a team billing or permissions change.',
    followUpPlaceholderPrefix: 'Discussion guide question',
    ratingLabel: 'How clearly did these questions cover your real workflow?',
    ratingLowLabel: 'Not well',
    ratingHighLabel: 'Very well',
    quickTemplates: [
      {
        label: 'Past behaviour',
        prompt: 'Tell me about the last time you encountered this situation at work. What happened?',
      },
      {
        label: 'Workaround probe',
        prompt: 'What tools, spreadsheets, or workarounds do you currently rely on for this?',
      },
      {
        label: 'Decision criteria',
        prompt: 'What information do you need to see before feeling ready to sign off on this?',
      },
    ],
    starterScript: [
      'Tell me about the last time you handled this workflow in your current role.',
      'Walk me through the steps you took and where things slowed down.',
      'What tools or workarounds did you rely on to get to an outcome?',
      'If you were explaining the biggest gap in your current process to a teammate, what would you highlight?',
    ],
    moderatorProbes: [
      'Can you walk me through a specific recent example of that?',
      'What happened right before you ran into that issue?',
      'When you say that was tricky, what specifically made it harder than expected?',
    ],
  },
};

export const ORDERED_METHODS: StudyMethod[] = [
  'Usability Study',
  'First-Click Test',
  'Five-Second Test',
  'Moderated Interview',
];
