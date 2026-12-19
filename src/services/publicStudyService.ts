import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  PublicStudyDoc,
  StudyMethod,
  StudyResponse,
  UsabilityTaskResult,
} from '../data/mockData';
import { scrubPii } from '../utils/piiScrubber';
import { isSafeStimulusImageUrl } from './stimulusImageService';
import {
  sanitizeClickTargetZone,
  sanitizeFiveSecondConfig,
  sanitizeImpressionWords,
  sanitizeInterviewSections,
  sanitizeTaskResults,
  sanitizeUsabilityTasks,
} from '../utils/methodConfigUtils';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function clamp(str: string, maxLen: number, fallback = ''): string {
  const clean = (str || fallback).trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

export async function fetchPublicStudy(studyId: string): Promise<PublicStudyDoc | null> {
  if (!VALID_ID_REGEX.test(studyId)) return null;
  try {
    const snap = await getDoc(doc(db, 'publicStudies', studyId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ownerId: String(data.ownerId || ''),
      studyId: String(data.studyId || snap.id),
      name: String(data.name || 'Research Study'),
      method: (data.method as StudyMethod) || 'Usability Study',
      status: data.status === 'Closed' ? 'Closed' : 'Live',
      objective: String(data.objective || ''),
      primaryQuestion: String(data.primaryQuestion || ''),
      questions: Array.isArray(data.questions)
        ? data.questions
            .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
            .slice(0, 50)
        : undefined,
      privacyShieldEnabled: Boolean(data.privacyShieldEnabled),
      exposureSeconds: Number(data.exposureSeconds || 5),
      stimulusImageUrl:
        typeof data.stimulusImageUrl === 'string' && isSafeStimulusImageUrl(data.stimulusImageUrl)
          ? data.stimulusImageUrl
          : undefined,
      figmaUrl:
        typeof data.figmaUrl === 'string' && data.figmaUrl.startsWith('https://')
          ? data.figmaUrl
          : undefined,
      firstClickTarget: sanitizeClickTargetZone(data.firstClickTarget),
      fiveSecondConfig: sanitizeFiveSecondConfig(data.fiveSecondConfig),
      usabilityTasks: sanitizeUsabilityTasks(data.usabilityTasks),
      interviewSections: sanitizeInterviewSections(data.interviewSections),
      allowAsyncIntake:
        typeof data.allowAsyncIntake === 'boolean' ? data.allowAsyncIntake : undefined,
    };
  } catch (err) {
    // Non-existent or closed public studies reject unauthenticated reads cleanly via rules
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      return null;
    }
    throw err;
  }
}

export interface SubmitPublicResponseInput {
  studyId: string;
  ownerId?: string;
  studyName: string;
  method: StudyMethod;
  source: string;
  responseText: string;
  confidence: number;
  clickX?: number | null;
  clickY?: number | null;
  completionCode: string;
  firstClickMs?: number | null;
  hitTargetZone?: boolean;
  impressionWords?: string[];
  recognitionChoiceIndex?: number;
  recognitionCorrect?: boolean;
  taskResults?: UsabilityTaskResult[];
}

export async function submitPublicStudyResponse(
  input: SubmitPublicResponseInput
): Promise<{ response: StudyResponse; persistedToCloud: boolean }> {
  const responseScrub = scrubPii(input.responseText);
  const scrubbed = responseScrub.scrubbed;
  let totalRedactions = responseScrub.redactionCount;
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/gi, '').slice(0, 6);
  const id = `resp_${Date.now()}_${rand}`;

  const clickX =
    typeof input.clickX === 'number' && Number.isFinite(input.clickX)
      ? Math.min(100, Math.max(0, Math.round(input.clickX)))
      : -1;
  const clickY =
    typeof input.clickY === 'number' && Number.isFinite(input.clickY)
      ? Math.min(100, Math.max(0, Math.round(input.clickY)))
      : -1;

  const cleanOwnerId = (input.ownerId || '').trim();
  const cleanStudyId = input.studyId.trim();
  const safeResponseText = clamp(scrubbed || input.responseText, 20000, 'Response submitted');
  const maxRating = input.method === 'Usability Study' ? 7 : 5;
  const safeConfidence = Math.min(maxRating, Math.max(1, Math.round(input.confidence || 4)));

  const safeFirstClickMs =
    typeof input.firstClickMs === 'number' && Number.isFinite(input.firstClickMs) && input.firstClickMs >= 0
      ? Math.min(600000, Math.round(input.firstClickMs))
      : undefined;
  const scrubbedImpressionInput = Array.isArray(input.impressionWords)
    ? input.impressionWords.map((word) => {
        const res = scrubPii(String(word || ''));
        totalRedactions += res.redactionCount;
        return res.scrubbed;
      })
    : undefined;
  const safeImpressionWords = sanitizeImpressionWords(scrubbedImpressionInput);
  const safeTaskResults = sanitizeTaskResults(input.taskResults)?.map((tr) => {
    if (!tr.note) return { ...tr, note: '' };
    const noteScrub = scrubPii(tr.note);
    totalRedactions += noteScrub.redactionCount;
    return {
      ...tr,
      note: noteScrub.scrubbed.slice(0, 800),
    };
  });
  const safeRecognitionIndex =
    typeof input.recognitionChoiceIndex === 'number' &&
    Number.isFinite(input.recognitionChoiceIndex) &&
    input.recognitionChoiceIndex >= 0 &&
    input.recognitionChoiceIndex <= 4
      ? Math.round(input.recognitionChoiceIndex)
      : undefined;

  const record: StudyResponse = {
    id,
    studyId: cleanStudyId,
    ownerId: cleanOwnerId || 'demo-user-123',
    studyName: clamp(input.studyName, 160, 'Research Study'),
    method: input.method,
    source: clamp(input.source, 64, 'direct'),
    consentGiven: true,
    responseText: safeResponseText,
    confidence: safeConfidence,
    clickX,
    clickY,
    completionCode: clamp(input.completionCode, 40, 'LP-DEMO-2026'),
    piiRedactedCount: Math.min(1000, Math.max(0, totalRedactions)),
    createdAtLabel: 'Just now',
    ...(safeFirstClickMs !== undefined ? { firstClickMs: safeFirstClickMs } : {}),
    ...(typeof input.hitTargetZone === 'boolean' ? { hitTargetZone: input.hitTargetZone } : {}),
    ...(safeImpressionWords ? { impressionWords: safeImpressionWords } : {}),
    ...(safeRecognitionIndex !== undefined ? { recognitionChoiceIndex: safeRecognitionIndex } : {}),
    ...(typeof input.recognitionCorrect === 'boolean'
      ? { recognitionCorrect: input.recognitionCorrect }
      : {}),
    ...(safeTaskResults ? { taskResults: safeTaskResults } : {}),
  };

  if (VALID_ID_REGEX.test(cleanOwnerId) && cleanOwnerId !== 'demo-user-123' && VALID_ID_REGEX.test(cleanStudyId)) {
    const path = `studyResponses/${id}`;
    try {
      const firestorePayload: Record<string, unknown> = {
        studyId: cleanStudyId,
        ownerId: cleanOwnerId,
        studyName: record.studyName,
        method: record.method,
        source: record.source,
        consentGiven: true,
        responseText: record.responseText,
        confidence: record.confidence,
        clickX: record.clickX,
        clickY: record.clickY,
        completionCode: record.completionCode,
        piiRedactedCount: record.piiRedactedCount,
        createdAt: serverTimestamp(),
      };
      if (safeFirstClickMs !== undefined) firestorePayload.firstClickMs = safeFirstClickMs;
      if (typeof input.hitTargetZone === 'boolean') firestorePayload.hitTargetZone = input.hitTargetZone;
      if (safeImpressionWords) firestorePayload.impressionWords = safeImpressionWords;
      if (safeRecognitionIndex !== undefined) {
        firestorePayload.recognitionChoiceIndex = safeRecognitionIndex;
      }
      if (typeof input.recognitionCorrect === 'boolean') {
        firestorePayload.recognitionCorrect = input.recognitionCorrect;
      }
      if (safeTaskResults) firestorePayload.taskResults = safeTaskResults;

      await setDoc(doc(db, 'studyResponses', id), firestorePayload);
      return { response: { ...record, createdAtLabel: 'Saved to Firestore' }, persistedToCloud: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  return { response: record, persistedToCloud: false };
}
