import { auth } from '../firebase';
import type { SessionChapter, StudyMethod, ThemeMetric } from '../data/mockData';
import { scrubPii } from '../utils/piiScrubber';

export interface GeminiBiasFinding {
  question: string;
  score: number;
  status: 'neutral' | 'warning' | 'biased';
  category: string;
  explanation: string;
  rewrite: string;
}

export interface GeminiFollowUpSuggestion {
  suggestion: string;
  rationale: string;
  score: number;
}

export interface GeminiSynthesizedSession {
  summary: string;
  transcript: string;
  chapters: SessionChapter[];
  themes: ThemeMetric[];
  insights: Array<{
    title: string;
    description: string;
    severity: 'Critical' | 'Opportunity' | 'Positive';
    clipTime: string;
    mentions: number;
  }>;
  redactionCount?: number;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Request failed (${res.status}).`);
  }
  return payload;
}

export async function auditQuestionsWithGemini(
  questions: string[],
  method?: StudyMethod
): Promise<GeminiBiasFinding[]> {
  const cleaned = questions
    .map((q) => scrubPii(q.trim()).scrubbed)
    .filter((q) => q.length > 0)
    .slice(0, 50);

  if (cleaned.length === 0) {
    throw new Error('Enter at least one research question to audit.');
  }

  const data = await postJson<{ findings?: GeminiBiasFinding[] }>('/api/bias-audit', {
    questions: cleaned,
    method,
  });

  return Array.isArray(data.findings) ? data.findings : [];
}

export async function suggestNeutralFollowUp(input: {
  studyName: string;
  studyObjective?: string;
  transcript: string;
  questions?: string[];
}): Promise<GeminiFollowUpSuggestion> {
  const cleanTranscript = scrubPii(input.transcript).scrubbed;
  const cleanObjective = input.studyObjective ? scrubPii(input.studyObjective).scrubbed : '';
  const cleanQuestions = Array.isArray(input.questions)
    ? input.questions
        .map((q) => scrubPii(q.trim()).scrubbed)
        .filter((q) => q.length > 0)
        .slice(0, 50)
    : undefined;

  return postJson<GeminiFollowUpSuggestion>('/api/sessions/suggest-followup', {
    studyName: input.studyName,
    studyObjective: cleanObjective,
    transcript: cleanTranscript,
    questions: cleanQuestions,
  });
}

export async function synthesizeTranscript(input: {
  projectId: string;
  studyName: string;
  participantName: string;
  transcript: string;
}): Promise<GeminiSynthesizedSession> {
  const cleanTranscript = scrubPii(input.transcript).scrubbed;
  if (!cleanTranscript.trim()) {
    throw new Error('Record or log at least one transcript line before synthesising.');
  }

  return postJson<GeminiSynthesizedSession>('/api/synthesize', {
    projectId: input.projectId,
    studyName: input.studyName,
    participantName: input.participantName,
    transcript: cleanTranscript,
  });
}
