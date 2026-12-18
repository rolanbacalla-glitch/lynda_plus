import type { FiveSecondConfig, UsabilityTaskItem } from './mockData';

export interface PublicSampleFinding {
  severity: 'Critical' | 'High' | 'Medium';
  title: string;
  mentions: number;
  clipTime: string;
  quote: string;
}

export interface PublicSampleStudy {
  id: string;
  name: string;
  sector: string;
  method: string;
  duration: string;
  participants: number;
  neutralityScore: number;
  objective: string;
  primaryQuestion: string;
  scriptQuestions: string[];
  usabilityTasks?: UsabilityTaskItem[];
  fiveSecondConfig?: FiveSecondConfig;
  rawTranscriptSample: string;
  findings: PublicSampleFinding[];
}

export const PUBLIC_SAMPLES: PublicSampleStudy[] = [
  {
    id: 'sample-fintech-kyc',
    name: 'Instant Account Verification & KYC Flow',
    sector: 'Fintech',
    method: 'Unmoderated Live Flow',
    duration: '8 mins',
    participants: 18,
    neutralityScore: 96,
    objective:
      'Identify drop-off triggers during identity document capture and bank-account linking for new current account applicants.',
    primaryQuestion:
      'Walk through verifying your identity and linking an external bank account. Tell us where you feel uncertain, hesitant, or unclear about what happens next.',
    scriptQuestions: [
      'Before starting, what documents or details would you expect to need to open this account?',
      'Complete the document upload step and describe anything that felt unexpected or unclear.',
      'When asked to confirm your funding account, how confident did you feel about why those details were requested?',
      'What, if anything, would make you pause or abandon this flow in real life?',
    ],
    usabilityTasks: [
      {
        id: 'kyc-task-1',
        scenario: 'Complete the identity document upload step and note anything unexpected.',
        expectedOutcome: 'Participant locates acceptable ID guidance and finishes capture without retry loops.',
      },
      {
        id: 'kyc-task-2',
        scenario: 'Link an external funding account and verify whether any monthly fees apply.',
        expectedOutcome: 'Participant finds fee transparency before entering bank account details.',
      },
    ],
    rawTranscriptSample:
      'Participant P04 (02:14): "I typed my email claire.henderson@example.co.uk and thought I was done, then it asked for my IBAN GB29 NWBK 6016 1331 9268 19 before showing me the fee schedule. If anything goes wrong I would expect a callback on 07700 900412, not just a generic pending screen."',
    findings: [
      {
        severity: 'Critical',
        title: 'IBAN request appears before fee transparency',
        mentions: 13,
        clipTime: '02:14',
        quote: 'It asked for my funding account details before showing me whether there was a monthly fee.',
      },
      {
        severity: 'High',
        title: 'Passport glare error lacks corrective guidance',
        mentions: 9,
        clipTime: '04:08',
        quote: 'It just said "Image unreadable" twice without telling me to tilt the page away from the overhead light.',
      },
      {
        severity: 'Medium',
        title: 'Pending review screen omits estimated wait time',
        mentions: 7,
        clipTime: '06:31',
        quote: 'I could not tell if verification takes two minutes or two working days.',
      },
    ],
  },
  {
    id: 'sample-health-triage',
    name: 'Digital Triage & Appointment Booking',
    sector: 'Digital Health',
    method: 'First-Click & Reflection',
    duration: '6 mins',
    participants: 24,
    neutralityScore: 94,
    objective:
      'Evaluate whether patients can accurately categorise symptom urgency and book an appropriate GP or nurse consultation without calling reception.',
    primaryQuestion:
      'Imagine you have had a persistent earache for three days and want to arrange a consultation. Show us where you would click first and explain your reasoning.',
    scriptQuestions: [
      'Looking at the home screen, where would you click first to report a non-urgent symptom?',
      'How clear is the difference between "Same-day urgent advice" and "Routine clinical review"?',
      'Review the appointment confirmation summary—what information is most important to you here?',
    ],
    rawTranscriptSample:
      'Participant P11 (01:47): "I was not sure whether to pick urgent or routine, so I left my mobile +44 7700 900834 and my email david.patel@clinic-demo.org.uk in the free-text box in case the nurse needed to clarify my symptoms."',
    findings: [
      {
        severity: 'Critical',
        title: 'Urgent vs routine triage labels create hesitation',
        mentions: 16,
        clipTime: '01:47',
        quote: 'Three days of pain feels urgent to me, but I did not want to misuse an emergency slot.',
      },
      {
        severity: 'High',
        title: 'Callback window is buried below the fold',
        mentions: 11,
        clipTime: '03:22',
        quote: 'I missed the note saying the clinician calls from a withheld number between 2pm and 5pm.',
      },
      {
        severity: 'Medium',
        title: 'Patients look for pharmacy alternatives too late',
        mentions: 6,
        clipTime: '04:55',
        quote: 'If I had seen the local pharmacy option earlier, I would have tried that first.',
      },
    ],
  },
  {
    id: 'sample-b2b-billing',
    name: 'Self-Serve Seat & Invoice Upgrade',
    sector: 'B2B SaaS',
    method: 'Five-Second & Task Flow',
    duration: '7 mins',
    participants: 15,
    neutralityScore: 98,
    objective:
      'Measure comprehension of pro-rata seat pricing and VAT invoice downloads when workspace admins upgrade from Starter to Team.',
    primaryQuestion:
      'Add three editor seats to your workspace and locate the pro-rata cost breakdown for finance approval. Share anything that feels unclear or slows you down.',
    scriptQuestions: [
      'After viewing the pricing modal for five seconds, what do you recall about how extra seats are billed?',
      'Where would you expect to add a purchase order number or download a VAT invoice?',
    ],
    fiveSecondConfig: {
      collectImpressionWords: true,
      recognitionQuestion: 'Which pricing detail was most clearly communicated in the screen you saw?',
      recognitionOptions: [
        'Pro-rata cost billed today for remaining months',
        'Flat annual fee charged immediately',
        'Free extra seats until the next renewal date',
        'Not sure from the brief preview',
      ],
      correctOptionIndex: -1,
    },
    rawTranscriptSample:
      'Participant P07 (03:05): "I wanted to send the quote to finance@northstar-ops.co.uk before putting it on our corporate card 4532 0151 1283 0366, because our controller always asks for a PO reference first."',
    findings: [
      {
        severity: 'Critical',
        title: 'Pro-rata calculation hidden behind tooltip',
        mentions: 12,
        clipTime: '03:05',
        quote: 'I could see the annual total, but not what hits the card today for the remaining four months.',
      },
      {
        severity: 'High',
        title: 'No way to export a draft quote for finance sign-off',
        mentions: 10,
        clipTime: '04:19',
        quote: 'I had to take a screenshot of the checkout modal to get approval from our finance lead.',
      },
      {
        severity: 'Medium',
        title: 'PO number field only appears after payment succeeds',
        mentions: 8,
        clipTime: '05:40',
        quote: 'Adding a PO number retroactively means chasing an updated PDF invoice.',
      },
    ],
  },
];
