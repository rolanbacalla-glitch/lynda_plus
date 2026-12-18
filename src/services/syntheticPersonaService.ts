import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

export type PersonaTechComfort = 'Low' | 'Moderate' | 'High';
export type PersonaSkepticism = 'Low' | 'Medium' | 'High';
export type PredictedOutcome =
  | 'Completed Smoothly'
  | 'Completed with Friction'
  | 'Likely Drop-Off';
export type SyntheticSeverity = 'Critical' | 'Opportunity' | 'Positive';

export interface SyntheticPersona {
  id: string;
  ownerId?: string;
  basePresetId: string;
  name: string;
  role: string;
  age: number;
  techComfort: PersonaTechComfort;
  skepticism: PersonaSkepticism;
  domainContext: string;
  goals: string;
  painPoints: string;
  accessibilityNeeds: string;
  customInstructions: string;
  isPreset: boolean;
  isCustomized?: boolean;
  updatedAtLabel?: string;
}

export interface SyntheticPersonaReaction {
  personaId: string;
  personaName: string;
  personaRole: string;
  predictedOutcome: PredictedOutcome;
  confidenceScore: number;
  simulatedResponse: string;
  hesitationTrigger: string;
  accessibilityOrTrustNote: string;
}

export interface SyntheticFriction {
  title: string;
  description: string;
  severity: SyntheticSeverity;
  affectedPersonas: string[];
}

export interface SyntheticDryRunRecord {
  id: string;
  ownerId?: string;
  projectId: string;
  studyName: string;
  method: string;
  provider: string;
  isSynthetic: true;
  hoursMetered: number;
  overallReadinessScore: number;
  executiveSummary: string;
  scriptWarnings: string[];
  personaReactions: SyntheticPersonaReaction[];
  predictedFrictions: SyntheticFriction[];
  personaNames: string[];
  createdAtLabel: string;
}

export interface RunSyntheticDryRunInput {
  studyName: string;
  method: string;
  objective: string;
  primaryQuestion: string;
  questions?: string[];
  privacyShieldEnabled: boolean;
  stimulusImageDataUrl?: string;
  personas: SyntheticPersona[];
}

export interface RunSyntheticDryRunResponse {
  provider: string;
  isSynthetic: true;
  hoursMetered: number;
  overallReadinessScore: number;
  executiveSummary: string;
  scriptWarnings: string[];
  personaReactions: SyntheticPersonaReaction[];
  predictedFrictions: SyntheticFriction[];
}

export const DEFAULT_SYNTHETIC_PERSONAS: SyntheticPersona[] = [
  {
    id: 'preset_hannah_patel',
    basePresetId: 'preset_hannah_patel',
    name: 'Hannah Patel',
    role: 'First-Time Retail Customer',
    age: 34,
    techComfort: 'Moderate',
    skepticism: 'Low',
    domainContext:
      'UK retail banking & everyday SaaS user completing tasks on mobile between commute and family commitments.',
    goals:
      'Complete onboarding or checkout in under 3 minutes with clear pricing and instant confirmation.',
    painPoints:
      'Skips dense fine print, gets frustrated by jargon or unclear next steps, abandons flows that ask for unexpected documents.',
    accessibilityNeeds: 'Mobile one-handed thumb navigation and concise plain-English microcopy.',
    customInstructions:
      'Flag any step where wording feels bureaucratic, ambiguous, or forces re-reading.',
    isPreset: true,
    isCustomized: false,
    updatedAtLabel: 'Built-in preset',
  },
  {
    id: 'preset_david_thornton',
    basePresetId: 'preset_david_thornton',
    name: 'David Thornton',
    role: 'Head of Risk & Procurement',
    age: 48,
    techComfort: 'Moderate',
    skepticism: 'High',
    domainContext:
      'Evaluates enterprise fintech and health-tech tools under FCA, UK GDPR, and ISO 27001 procurement rules.',
    goals:
      'Verify data residency, billing predictability, role-based access controls, and audit trail completeness before signing off.',
    painPoints:
      'Distrusts hidden fees, vague consent language, missing SAML/SSO clarity, or unsubstantiated compliance claims.',
    accessibilityNeeds: 'Prefers scannable tables, explicit status badges, and printable audit briefs.',
    customInstructions:
      'Challenge every privacy, billing, or governance assumption. Call out missing compliance disclosures immediately.',
    isPreset: true,
    isCustomized: false,
    updatedAtLabel: 'Built-in preset',
  },
  {
    id: 'preset_amina_osei',
    basePresetId: 'preset_amina_osei',
    name: 'Amina Osei',
    role: 'Keyboard & Screen-Reader Operations Analyst',
    age: 41,
    techComfort: 'High',
    skepticism: 'Medium',
    domainContext:
      'Enterprise operations specialist using keyboard navigation, 150% browser zoom, and screen-reader announcements daily.',
    goals:
      'Navigate every task deterministically with clear focus order, explicit form labels, and non-colour status cues.',
    painPoints:
      'Icon-only buttons without labels, colour-only error states, modal focus traps, and timed steps that expire without warning.',
    accessibilityNeeds:
      'WCAG 2.2 AA compliance, keyboard-only operability, descriptive ARIA labels, and generous timeouts.',
    customInstructions:
      'Inspect prompts and flows through an accessibility and assistive-technology lens. Highlight vague visual-only instructions.',
    isPreset: true,
    isCustomized: false,
    updatedAtLabel: 'Built-in preset',
  },
  {
    id: 'preset_liam_gallagher',
    basePresetId: 'preset_liam_gallagher',
    name: 'Liam Gallagher',
    role: 'Time-Poor Power User / Treasury PM',
    age: 31,
    techComfort: 'High',
    skepticism: 'Medium',
    domainContext:
      'High-frequency B2B product manager juggling multiple tabs, keyboard shortcuts, and urgent quarterly reviews.',
    goals:
      'Reach the core outcome in minimum clicks, compare options quickly, and override defaults without friction.',
    painPoints:
      'Forced onboarding carousels, redundant confirmation modals, slow multi-step wizards, and leading survey questions.',
    accessibilityNeeds: 'Fast keyboard traversal and high-density information hierarchy.',
    customInstructions:
      'Act impatient and pragmatic. Point out unnecessary steps, repetitive questions, or marketing fluff.',
    isPreset: true,
    isCustomized: false,
    updatedAtLabel: 'Built-in preset',
  },
  {
    id: 'preset_margaret_davies',
    basePresetId: 'preset_margaret_davies',
    name: 'Margaret Davies',
    role: 'Cautious Older Adult / Low-Confidence Digital User',
    age: 69,
    techComfort: 'Low',
    skepticism: 'High',
    domainContext:
      'Retired NHS administrator managing personal accounts on an iPad and desktop, wary of scams and accidental charges.',
    goals:
      'Understand exactly what will happen before clicking any button and know how to undo or get human support.',
    painPoints:
      'Fear of making an irreversible payment or privacy mistake, small click targets, technical acronyms, and sudden popups.',
    accessibilityNeeds:
      'Clear British English, high visual contrast, explicit Back/Cancel buttons, and reassurance around personal data.',
    customInstructions:
      'Hesitate whenever a prompt assumes technical familiarity or fails to reassure what happens next.',
    isPreset: true,
    isCustomized: false,
    updatedAtLabel: 'Built-in preset',
  },
];

function clampStr(value: string | undefined, maxLen: number, fallback = ''): string {
  const s = (value ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function formatFirestoreTs(ts: unknown, fallback: string): string {
  const millis =
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis?: unknown }).toMillis === 'function'
      ? (ts as { toMillis: () => number }).toMillis()
      : 0;
  if (!millis) return fallback;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(millis));
}

export function sanitizePersonaId(prefix = 'sp'): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/gi, '').slice(0, 6);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function getPresetOverrideDocId(uid: string, basePresetId: string): string {
  const uidPrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  const safePreset = basePresetId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `${uidPrefix}_${safePreset}`;
}

export function mergeWithDefaultPersonas(savedPersonas: SyntheticPersona[]): SyntheticPersona[] {
  const presetOverrideMap = new Map<string, SyntheticPersona>();
  const customPersonas: SyntheticPersona[] = [];

  for (const item of savedPersonas) {
    if (item.basePresetId) {
      presetOverrideMap.set(item.basePresetId, {
        ...item,
        isPreset: true,
        isCustomized: true,
      });
    } else {
      customPersonas.push({
        ...item,
        isPreset: false,
        isCustomized: false,
      });
    }
  }

  const mergedPresets = DEFAULT_SYNTHETIC_PERSONAS.map((preset) => {
    const override = presetOverrideMap.get(preset.id);
    return override ?? preset;
  });

  return [...customPersonas, ...mergedPresets];
}

export async function runSyntheticDryRunApi(
  input: RunSyntheticDryRunInput
): Promise<RunSyntheticDryRunResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch('/api/ai/synthetic-dry-run', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      studyName: input.studyName,
      method: input.method,
      objective: input.objective,
      primaryQuestion: input.primaryQuestion,
      questions: input.questions && input.questions.length > 0 ? input.questions.slice(0, 50) : undefined,
      privacyShieldEnabled: input.privacyShieldEnabled,
      stimulusImageDataUrl: input.stimulusImageDataUrl || undefined,
      personas: input.personas.slice(0, 4).map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        age: p.age,
        techComfort: p.techComfort,
        skepticism: p.skepticism,
        domainContext: p.domainContext,
        goals: p.goals,
        painPoints: p.painPoints,
        accessibilityNeeds: p.accessibilityNeeds,
        customInstructions: p.customInstructions,
      })),
    }),
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? ((await response.json().catch(() => ({}))) as Partial<RunSyntheticDryRunResponse> & {
        error?: string;
      })
    : {};

  if (!response.ok) {
    if (!payload.error && (response.status === 502 || response.status === 504)) {
      throw new Error(
        `The server gateway timed out or dropped the connection (HTTP ${response.status}). Try running with 1–2 personas or redeploying the latest server build.`
      );
    }
    throw new Error(
      payload.error || `Synthetic dry-run failed with HTTP ${response.status}.`
    );
  }

  return {
    provider: payload.provider || 'gemini-4-hydrogen',
    isSynthetic: true,
    hoursMetered: typeof payload.hoursMetered === 'number' ? payload.hoursMetered : 0.5,
    overallReadinessScore:
      typeof payload.overallReadinessScore === 'number' ? payload.overallReadinessScore : 75,
    executiveSummary: payload.executiveSummary || 'Synthetic pre-test completed.',
    scriptWarnings: Array.isArray(payload.scriptWarnings) ? payload.scriptWarnings : [],
    personaReactions: Array.isArray(payload.personaReactions) ? payload.personaReactions : [],
    predictedFrictions: Array.isArray(payload.predictedFrictions) ? payload.predictedFrictions : [],
  };
}

export function subscribeSyntheticPersonas(
  uid: string,
  isAdmin: boolean,
  onData: (personas: SyntheticPersona[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = isAdmin
    ? query(collection(db, 'syntheticPersonas'), limit(50))
    : query(collection(db, 'syntheticPersonas'), where('ownerId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const items: SyntheticPersona[] = snap.docs.map((d) => {
        const data = d.data();
        const basePresetId = typeof data.basePresetId === 'string' ? data.basePresetId : '';
        return {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
          basePresetId,
          name: String(data.name || 'Custom AI Persona'),
          role: String(data.role || 'Research Participant'),
          age: Math.min(100, Math.max(18, Number(data.age || 35))),
          techComfort:
            data.techComfort === 'Low' || data.techComfort === 'High'
              ? data.techComfort
              : 'Moderate',
          skepticism:
            data.skepticism === 'Low' || data.skepticism === 'High' ? data.skepticism : 'Medium',
          domainContext: String(data.domainContext || ''),
          goals: String(data.goals || ''),
          painPoints: String(data.painPoints || ''),
          accessibilityNeeds: String(data.accessibilityNeeds || ''),
          customInstructions: String(data.customInstructions || ''),
          isPreset: Boolean(basePresetId),
          isCustomized: Boolean(basePresetId),
          updatedAtLabel: formatFirestoreTs(data.updatedAt, 'Synced to Firestore'),
        };
      });
      onData(items);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, 'syntheticPersonas');
    }
  );
}

export async function saveSyntheticPersonaDoc(
  uid: string,
  persona: SyntheticPersona
): Promise<SyntheticPersona> {
  const docId = persona.basePresetId
    ? getPresetOverrideDocId(uid, persona.basePresetId)
    : persona.id || sanitizePersonaId('sp');

  const sanitized: SyntheticPersona = {
    id: docId,
    ownerId: uid,
    basePresetId: clampStr(persona.basePresetId, 64),
    name: clampStr(persona.name, 80, 'Custom AI Persona'),
    role: clampStr(persona.role, 120, 'Research Participant'),
    age: Math.min(100, Math.max(18, Math.round(Number(persona.age) || 35))),
    techComfort:
      persona.techComfort === 'Low' || persona.techComfort === 'High'
        ? persona.techComfort
        : 'Moderate',
    skepticism:
      persona.skepticism === 'Low' || persona.skepticism === 'High'
        ? persona.skepticism
        : 'Medium',
    domainContext: clampStr(persona.domainContext, 240),
    goals: clampStr(persona.goals, 320),
    painPoints: clampStr(persona.painPoints, 320),
    accessibilityNeeds: clampStr(persona.accessibilityNeeds, 240),
    customInstructions: clampStr(persona.customInstructions, 400),
    isPreset: Boolean(persona.basePresetId),
    isCustomized: Boolean(persona.basePresetId),
    updatedAtLabel: 'Just now',
  };

  try {
    await setDoc(doc(db, 'syntheticPersonas', docId), {
      ownerId: uid,
      basePresetId: sanitized.basePresetId,
      name: sanitized.name,
      role: sanitized.role,
      age: sanitized.age,
      techComfort: sanitized.techComfort,
      skepticism: sanitized.skepticism,
      domainContext: sanitized.domainContext,
      goals: sanitized.goals,
      painPoints: sanitized.painPoints,
      accessibilityNeeds: sanitized.accessibilityNeeds,
      customInstructions: sanitized.customInstructions,
      isPreset: sanitized.isPreset,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `syntheticPersonas/${docId}`);
  }
}

export async function deleteSyntheticPersonaDoc(personaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'syntheticPersonas', personaId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `syntheticPersonas/${personaId}`);
  }
}

export function subscribeSyntheticRuns(
  uid: string,
  isAdmin: boolean,
  onData: (runs: SyntheticDryRunRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = isAdmin
    ? query(collection(db, 'syntheticRuns'), limit(50))
    : query(collection(db, 'syntheticRuns'), where('ownerId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const withTs = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toMillis?.() ?? 0;
        const rawReactions = Array.isArray(data.personaReactions) ? data.personaReactions : [];
        const personaReactions: SyntheticPersonaReaction[] = rawReactions.map(
          (r: Record<string, unknown>, idx: number) => ({
            personaId: String(r?.personaId || `persona_${idx + 1}`),
            personaName: String(r?.personaName || `AI Persona ${idx + 1}`),
            personaRole: String(r?.personaRole || 'Research Participant'),
            predictedOutcome:
              r?.predictedOutcome === 'Completed Smoothly' ||
              r?.predictedOutcome === 'Likely Drop-Off'
                ? r.predictedOutcome
                : 'Completed with Friction',
            confidenceScore: Math.min(5, Math.max(1, Number(r?.confidenceScore || 3))),
            simulatedResponse: String(r?.simulatedResponse || ''),
            hesitationTrigger: String(r?.hesitationTrigger || ''),
            accessibilityOrTrustNote: String(r?.accessibilityOrTrustNote || ''),
          })
        );
        const rawFrictions = Array.isArray(data.predictedFrictions) ? data.predictedFrictions : [];
        const predictedFrictions: SyntheticFriction[] = rawFrictions.map(
          (f: Record<string, unknown>) => ({
            title: String(f?.title || ''),
            description: String(f?.description || ''),
            severity:
              f?.severity === 'Critical' || f?.severity === 'Positive'
                ? f.severity
                : 'Opportunity',
            affectedPersonas: Array.isArray(f?.affectedPersonas)
              ? f.affectedPersonas.map(String)
              : [],
          })
        );
        const item: SyntheticDryRunRecord = {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
          projectId: String(data.projectId || ''),
          studyName: String(data.studyName || 'Untitled Study'),
          method: String(data.method || 'Usability Study'),
          provider: String(data.provider || 'gemini-4-hydrogen'),
          isSynthetic: true,
          hoursMetered: Number(data.hoursMetered || 0.5),
          overallReadinessScore: Math.min(100, Math.max(0, Number(data.overallReadinessScore || 75))),
          executiveSummary: String(data.executiveSummary || ''),
          scriptWarnings: Array.isArray(data.scriptWarnings) ? data.scriptWarnings.map(String) : [],
          personaReactions,
          predictedFrictions,
          personaNames: Array.isArray(data.personaNames) ? data.personaNames.map(String) : [],
          createdAtLabel: formatFirestoreTs(data.createdAt, 'Synced to Firestore'),
        };
        return { item, ts };
      });
      withTs.sort((a, b) => b.ts - a.ts);
      onData(withTs.map((x) => x.item));
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, 'syntheticRuns');
    }
  );
}

export async function saveSyntheticRunDoc(
  uid: string,
  run: Omit<SyntheticDryRunRecord, 'id' | 'ownerId' | 'createdAtLabel'>
): Promise<SyntheticDryRunRecord> {
  const id = sanitizePersonaId('synrun');
  const clampedReactions = run.personaReactions.slice(0, 4).map((r) => ({
    personaId: clampStr(r.personaId, 64, 'persona'),
    personaName: clampStr(r.personaName, 80, 'AI Persona'),
    personaRole: clampStr(r.personaRole, 120, 'Research Participant'),
    predictedOutcome: r.predictedOutcome,
    confidenceScore: Math.min(5, Math.max(1, Math.round(Number(r.confidenceScore) || 3))),
    simulatedResponse: clampStr(r.simulatedResponse, 1000),
    hesitationTrigger: clampStr(r.hesitationTrigger, 320),
    accessibilityOrTrustNote: clampStr(r.accessibilityOrTrustNote, 320),
  }));

  const clampedFrictions = run.predictedFrictions.slice(0, 6).map((f) => ({
    title: clampStr(f.title, 180),
    description: clampStr(f.description, 600),
    severity: f.severity,
    affectedPersonas: f.affectedPersonas.slice(0, 4).map((n) => clampStr(n, 80)),
  }));

  const clampedWarnings = run.scriptWarnings.slice(0, 6).map((w) => clampStr(w, 280));
  const clampedNames = run.personaNames.slice(0, 4).map((n) => clampStr(n, 80));

  const record: SyntheticDryRunRecord = {
    id,
    ownerId: uid,
    projectId: clampStr(run.projectId, 128),
    studyName: clampStr(run.studyName, 160, 'Untitled Study'),
    method: clampStr(run.method, 60, 'Usability Study'),
    provider: clampStr(run.provider, 60, 'gemini-4-hydrogen'),
    isSynthetic: true,
    hoursMetered: Math.max(0, Math.min(5, Number(run.hoursMetered || 0.5))),
    overallReadinessScore: Math.min(
      100,
      Math.max(0, Math.round(Number(run.overallReadinessScore) || 75))
    ),
    executiveSummary: clampStr(run.executiveSummary, 1200),
    scriptWarnings: clampedWarnings,
    personaReactions: clampedReactions,
    predictedFrictions: clampedFrictions,
    personaNames: clampedNames,
    createdAtLabel: 'Just now',
  };

  try {
    await setDoc(doc(db, 'syntheticRuns', id), {
      ownerId: uid,
      projectId: record.projectId,
      studyName: record.studyName,
      method: record.method,
      provider: record.provider,
      isSynthetic: true,
      hoursMetered: record.hoursMetered,
      overallReadinessScore: record.overallReadinessScore,
      executiveSummary: record.executiveSummary,
      scriptWarnings: record.scriptWarnings,
      personaReactions: record.personaReactions,
      predictedFrictions: record.predictedFrictions,
      personaNames: record.personaNames,
      createdAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `syntheticRuns/${id}`);
  }
}

export async function deleteSyntheticRunDoc(runId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'syntheticRuns', runId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `syntheticRuns/${runId}`);
  }
}
