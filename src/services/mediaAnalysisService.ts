import { auth } from '../firebase';
import type { InsightItem, SessionChapter, ThemeMetric } from '../data/mockData';

export interface AnalyzedMediaResult {
  provider: string;
  fileName: string;
  mimeType: string;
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
  piiRedactedCount: number;
}

export interface AnalyzeMediaInput {
  file: File;
  studyName: string;
  studyObjective?: string;
  participantName: string;
}

export const MAX_MEDIA_BYTES = 40 * 1024 * 1024;

export async function analyzeSessionMedia(
  input: AnalyzeMediaInput
): Promise<AnalyzedMediaResult> {
  if (input.file.size <= 0) {
    throw new Error('The selected recording file is empty.');
  }
  if (input.file.size > MAX_MEDIA_BYTES) {
    throw new Error('Recording exceeds the 40 MB limit. Trim or compress the clip and try again.');
  }

  const formData = new FormData();
  formData.append('media', input.file);
  formData.append('studyName', input.studyName.trim() || 'UX Research Study');
  if (input.studyObjective?.trim()) {
    formData.append('studyObjective', input.studyObjective.trim());
  }
  formData.append('participantName', input.participantName.trim() || 'Participant');

  const headers: Record<string, string> = {};
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch('/api/sessions/analyze-media', {
    method: 'POST',
    headers,
    body: formData,
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON error response
  }

  if (!response.ok) {
    const message =
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error
        : `Media analysis failed (HTTP ${response.status}).`;
    throw new Error(message);
  }

  return {
    provider: String(payload.provider || 'gemini'),
    fileName: String(payload.fileName || input.file.name),
    mimeType: String(payload.mimeType || input.file.type || 'video/mp4'),
    durationLabel: String(payload.durationLabel || 'Uploaded Clip'),
    summary: String(payload.summary || ''),
    transcript: String(payload.transcript || ''),
    chapters: Array.isArray(payload.chapters) ? (payload.chapters as SessionChapter[]) : [],
    themes: Array.isArray(payload.themes) ? (payload.themes as ThemeMetric[]) : [],
    insights: Array.isArray(payload.insights)
      ? (payload.insights as AnalyzedMediaResult['insights'])
      : [],
    piiRedactedCount: Number(payload.piiRedactedCount || 0),
  };
}
