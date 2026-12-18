import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { PUBLIC_SAMPLES } from '../data/publicSamples';
import {
  ASSETS,
  type PublicStudyDoc,
  type StudyMethod,
  type UsabilityTaskItem,
  type UsabilityTaskResult,
} from '../data/mockData';
import { METHOD_PLAYBOOK } from '../data/methodPlaybook';
import { fetchPublicStudy, submitPublicStudyResponse } from '../services/publicStudyService';
import { buildFigmaEmbedUrl, isSafeFigmaUrl } from '../services/figmaService';
import { isSafeStimulusImageUrl } from '../services/stimulusImageService';
import { isClickInsideTargetZone } from '../utils/methodConfigUtils';
import BrandMark from '../components/BrandMark';

const normalizeStudyMethod = (raw?: string): StudyMethod => {
  if (!raw) return 'Usability Study';
  if (
    raw === 'Moderated Interview' ||
    raw === 'First-Click Test' ||
    raw === 'Five-Second Test' ||
    raw === 'Usability Study'
  ) {
    return raw;
  }
  const lower = raw.toLowerCase();
  if (lower.includes('first-click') || lower.includes('first click')) return 'First-Click Test';
  if (lower.includes('five-second') || lower.includes('5-second') || lower.includes('five second')) {
    return 'Five-Second Test';
  }
  if (lower.includes('moderated') || lower.includes('interview')) return 'Moderated Interview';
  return 'Usability Study';
};

const maskPanelId = (raw: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[{}%]/.test(trimmed)) return null;
  const safe = trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safe) return null;
  if (safe.length <= 8) return `${safe.slice(0, 2)}••••`;
  return `${safe.slice(0, 4)}••••${safe.slice(-4)}`;
};

const formatTimer = (secs: number): string => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const PublicStudyRunner: React.FC = () => {
  const { studyId } = useParams<{ studyId: string }>();
  const [searchParams] = useSearchParams();
  const { projects, recordLocalStudyResponse } = useResearch();

  const source = searchParams.get('source') || 'direct';
  const isProlificSource = source.toLowerCase() === 'prolific';
  const maskedPanelId = useMemo(
    () =>
      maskPanelId(
        searchParams.get('PROLIFIC_PID') ||
          searchParams.get('prolific_pid') ||
          searchParams.get('respondent_id') ||
          searchParams.get('participant_id')
      ),
    [searchParams]
  );
  const localProject = useMemo(
    () => projects.find((p) => p.id === studyId) || null,
    [projects, studyId]
  );
  const sampleStudy = useMemo(
    () => PUBLIC_SAMPLES.find((s) => s.id === studyId) || null,
    [studyId]
  );

  const [cloudStudy, setCloudStudy] = useState<PublicStudyDoc | null>(null);
  const [loadingStudy, setLoadingStudy] = useState(Boolean(studyId));

  useEffect(() => {
    if (!studyId) return;
    let cancelled = false;

    const load = async () => {
      setLoadingStudy(true);
      try {
        const fetched = await fetchPublicStudy(studyId);
        if (!cancelled) {
          setCloudStudy(fetched);
        }
      } catch {
        if (!cancelled) {
          setCloudStudy(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingStudy(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [studyId]);

  const study = cloudStudy || localProject || sampleStudy;

  const [step, setStep] = useState<'consent' | 'task' | 'done'>('consent');
  const [consentChecked, setConsentChecked] = useState(false);
  const [responseText, setResponseText] = useState('');
  const [answersByIndex, setAnswersByIndex] = useState<Record<number, string>>({});
  const [confidence, setConfidence] = useState<number>(4);

  // First-Click state
  const [clickCoords, setClickCoords] = useState<{ x: number; y: number } | null>(null);
  const [firstClickMs, setFirstClickMs] = useState<number | null>(null);
  const firstClickStartRef = useRef<number>(0);

  // Five-Second state
  const [fiveSecPhase, setFiveSecPhase] = useState<'ready' | 'exposing' | 'recall'>('ready');
  const [exposureLeft, setExposureLeft] = useState<number>(0);
  const [impressionWords, setImpressionWords] = useState<[string, string, string]>(['', '', '']);
  const [recognitionChoiceIndex, setRecognitionChoiceIndex] = useState<number | null>(null);

  // Usability Task Stepper state
  const [activeTaskIdx, setActiveTaskIdx] = useState(0);
  const [taskElapsedSec, setTaskElapsedSec] = useState(0);
  const [taskStatus, setTaskStatus] = useState<'completed' | 'gave_up' | null>(null);
  const [taskSeq, setTaskSeq] = useState<number>(5);
  const [taskNote, setTaskNote] = useState('');
  const [completedTaskResults, setCompletedTaskResults] = useState<UsabilityTaskResult[]>([]);

  // Moderated Interview live readiness state
  const [interviewPrepNote, setInterviewPrepNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submissionMeta, setSubmissionMeta] = useState<{
    persistedToCloud: boolean;
    piiRedactedCount: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const studyMethod = normalizeStudyMethod(study?.method);
  const playbook = METHOD_PLAYBOOK[studyMethod];
  const isFiveSecondTest = studyMethod === 'Five-Second Test';
  const isFirstClickTest = studyMethod === 'First-Click Test';
  const isUsabilityStudy = studyMethod === 'Usability Study';
  const isModeratedInterview = studyMethod === 'Moderated Interview';

  const firstClickTarget = cloudStudy?.firstClickTarget ?? localProject?.firstClickTarget;
  const fiveSecondConfig =
    cloudStudy?.fiveSecondConfig ?? localProject?.fiveSecondConfig ?? sampleStudy?.fiveSecondConfig;
  const interviewSections = useMemo(
    () => cloudStudy?.interviewSections ?? localProject?.interviewSections ?? [],
    [cloudStudy, localProject]
  );
  const allowAsyncIntake = Boolean(
    cloudStudy?.allowAsyncIntake ?? localProject?.allowAsyncIntake ?? false
  );
  const isLiveInterviewOnly = isModeratedInterview && !allowAsyncIntake;

  const exposureSeconds = cloudStudy?.exposureSeconds || localProject?.exposureSeconds || 5;
  const studyStimulusUrl =
    (isSafeStimulusImageUrl(cloudStudy?.stimulusImageUrl)
      ? cloudStudy?.stimulusImageUrl
      : undefined) ||
    (localProject?.stimulusImageUrl &&
    (isSafeStimulusImageUrl(localProject.stimulusImageUrl) ||
      localProject.stimulusImageUrl.startsWith('blob:'))
      ? localProject.stimulusImageUrl
      : undefined) ||
    ASSETS.checkoutUi;
  const hasCustomStimulus = Boolean(
    isSafeStimulusImageUrl(cloudStudy?.stimulusImageUrl) ||
      isSafeStimulusImageUrl(localProject?.stimulusImageUrl) ||
      localProject?.stimulusImageUrl?.startsWith('blob:')
  );
  const studyFigmaUrl =
    (isSafeFigmaUrl(cloudStudy?.figmaUrl) ? cloudStudy?.figmaUrl : undefined) ||
    (isSafeFigmaUrl(localProject?.figmaUrl) ? localProject?.figmaUrl : undefined);
  const figmaEmbedUrl = useMemo(() => buildFigmaEmbedUrl(studyFigmaUrl), [studyFigmaUrl]);

  const isStudyClosed =
    cloudStudy?.status === 'Closed' ||
    (!cloudStudy && localProject?.status === 'Completed' && source !== 'sample-gallery');

  // Five-Second countdown timer
  useEffect(() => {
    if (step !== 'task' || !isFiveSecondTest || fiveSecPhase !== 'exposing' || exposureLeft <= 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      const next = Math.max(0, exposureLeft - 1);
      setExposureLeft(next);
      if (next === 0) {
        setFiveSecPhase('recall');
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [step, isFiveSecondTest, fiveSecPhase, exposureLeft]);

  // Usability Study active task timer
  useEffect(() => {
    if (step !== 'task' || !isUsabilityStudy) return;
    const interval = window.setInterval(() => {
      setTaskElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [step, isUsabilityStudy, activeTaskIdx]);

  const completionCode = useMemo(() => {
    const base = (studyId || 'STUDY').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    return `LP-${base || 'DEMO'}-2026`;
  }, [studyId]);

  const studyTitle = study?.name || `Research Study (${studyId || 'unknown'})`;
  const studyPrompt =
    study?.primaryQuestion ||
    study?.objective ||
    'Please share your honest, unedited impressions of the workflow or concept described by the researcher.';

  const studyQuestions = useMemo(() => {
    const raw =
      (cloudStudy?.questions && cloudStudy.questions.length > 0 ? cloudStudy.questions : null) ||
      (localProject?.questions && localProject.questions.length > 0 ? localProject.questions : null) ||
      (sampleStudy?.scriptQuestions && sampleStudy.scriptQuestions.length > 0
        ? sampleStudy.scriptQuestions
        : null);
    if (raw && raw.length > 0) {
      return raw.map((q) => q.trim()).filter((q) => q.length > 0);
    }
    return [studyPrompt];
  }, [cloudStudy, localProject, sampleStudy, studyPrompt]);

  const usabilityTasks = useMemo<UsabilityTaskItem[]>(() => {
    const configured =
      (cloudStudy?.usabilityTasks && cloudStudy.usabilityTasks.length > 0
        ? cloudStudy.usabilityTasks
        : null) ||
      (localProject?.usabilityTasks && localProject.usabilityTasks.length > 0
        ? localProject.usabilityTasks
        : null) ||
      (sampleStudy?.usabilityTasks && sampleStudy.usabilityTasks.length > 0
        ? sampleStudy.usabilityTasks
        : null);
    if (configured && configured.length > 0) return configured;
    return studyQuestions.slice(0, 10).map((scenario, idx) => ({
      id: `task-${idx + 1}`,
      scenario,
    }));
  }, [cloudStudy, localProject, sampleStudy, studyQuestions]);

  const activeUsabilityTask = usabilityTasks[activeTaskIdx] || usabilityTasks[0];
  const isFinalUsabilityTask = activeTaskIdx >= usabilityTasks.length - 1;

  // For First-Click tests, Q1 is the click goal scenario shown above the image; Q2..Qn are post-click rationale prompts.
  const activeWrittenQuestions = useMemo(() => {
    if (isFirstClickTest) {
      return studyQuestions.length > 1
        ? studyQuestions.slice(1)
        : ['What led you to click there, and what did you expect to see next?'];
    }
    return studyQuestions;
  }, [isFirstClickTest, studyQuestions]);

  const answeredCount = useMemo(
    () =>
      activeWrittenQuestions.reduce(
        (count, _q, idx) => count + ((answersByIndex[idx] || '').trim().length >= 2 ? 1 : 0),
        0
      ),
    [activeWrittenQuestions, answersByIndex]
  );

  const hasValidResponses =
    activeWrittenQuestions.length > 1
      ? answeredCount === activeWrittenQuestions.length
      : responseText.trim().length >= 5;

  const hasRecognitionMcq = Boolean(
    isFiveSecondTest &&
      fiveSecondConfig?.recognitionQuestion &&
      (fiveSecondConfig.recognitionOptions?.length ?? 0) >= 2
  );
  const collectThreeWords = isFiveSecondTest && fiveSecondConfig?.collectImpressionWords !== false;

  const canSubmit = useMemo(() => {
    if (submitting) return false;
    if (isLiveInterviewOnly) return true;
    if (isUsabilityStudy) return taskStatus !== null;
    if (isFiveSecondTest) {
      if (fiveSecPhase !== 'recall') return false;
      if (hasRecognitionMcq && recognitionChoiceIndex === null) return false;
      return hasValidResponses;
    }
    if (isFirstClickTest) {
      return clickCoords !== null && hasValidResponses;
    }
    return hasValidResponses;
  }, [
    submitting,
    isLiveInterviewOnly,
    isUsabilityStudy,
    taskStatus,
    isFiveSecondTest,
    fiveSecPhase,
    hasRecognitionMcq,
    recognitionChoiceIndex,
    isFirstClickTest,
    clickCoords,
    hasValidResponses,
  ]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(completionCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleBeginStudy = () => {
    setSubmitError(null);
    if (isFiveSecondTest) {
      setFiveSecPhase('ready');
      setExposureLeft(exposureSeconds);
      setImpressionWords(['', '', '']);
      setRecognitionChoiceIndex(null);
    }
    if (isFirstClickTest) {
      firstClickStartRef.current = Date.now();
      setClickCoords(null);
      setFirstClickMs(null);
    }
    if (isUsabilityStudy) {
      setActiveTaskIdx(0);
      setTaskElapsedSec(0);
      setTaskStatus(null);
      setTaskSeq(5);
      setTaskNote('');
      setCompletedTaskResults([]);
    }
    setStep('task');
  };

  const handleStimulusClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setClickCoords({ x, y });
    if (firstClickStartRef.current > 0) {
      const elapsedMs = Math.max(100, Date.now() - firstClickStartRef.current);
      setFirstClickMs(elapsedMs);
    }
  };

  const firstClickSeconds =
    firstClickMs !== null ? Math.round((firstClickMs / 1000) * 10) / 10 : null;

  const handleAdvanceOrSubmitUsability = async () => {
    if (!activeUsabilityTask || !taskStatus) return;
    const currentResult: UsabilityTaskResult = {
      taskId: activeUsabilityTask.id,
      status: taskStatus,
      durationSec: Math.max(1, taskElapsedSec),
      seq: taskSeq,
      ...(taskNote.trim() ? { note: taskNote.trim().slice(0, 800) } : {}),
    };
    const nextResults = [...completedTaskResults, currentResult];

    if (!isFinalUsabilityTask) {
      setCompletedTaskResults(nextResults);
      setActiveTaskIdx((i) => i + 1);
      setTaskElapsedSec(0);
      setTaskStatus(null);
      setTaskSeq(5);
      setTaskNote('');
      return;
    }

    await executeSubmission({ usabilityTaskResults: nextResults });
  };

  const executeSubmission = async (opts?: { usabilityTaskResults?: UsabilityTaskResult[] }) => {
    if (!studyId) return;
    setSubmitting(true);
    setSubmitError(null);

    let compiledResponse = '';
    let finalConfidence = confidence;
    let cleanedImpressionWords: string[] | undefined;
    let finalRecognitionIdx: number | null = null;
    let finalRecognitionCorrect: boolean | undefined;
    let hitZone: boolean | undefined;

    if (isLiveInterviewOnly) {
      compiledResponse = interviewPrepNote.trim()
        ? `[Live Interview Confirmed] Participant note: ${interviewPrepNote.trim()}`
        : '[Live Interview Confirmed] Participant reviewed session agenda and confirmed readiness.';
      finalConfidence = 5;
    } else if (isUsabilityStudy && opts?.usabilityTaskResults) {
      const results = opts.usabilityTaskResults;
      const meanSeq =
        results.length > 0
          ? Math.round(results.reduce((s, r) => s + r.seq, 0) / results.length)
          : 5;
      finalConfidence = Math.min(7, Math.max(1, meanSeq));
      compiledResponse = results
        .map((r, idx) => {
          const taskLabel = usabilityTasks[idx]?.scenario || r.taskId;
          const statusStr = r.status === 'completed' ? 'Completed' : 'Gave up';
          return `T${idx + 1} (${statusStr} · ${r.durationSec}s · SEQ ${r.seq}/7): ${taskLabel}${
            r.note ? `\nNote: ${r.note}` : ''
          }`;
        })
        .join('\n\n');
    } else {
      const writtenBody =
        activeWrittenQuestions.length > 1
          ? activeWrittenQuestions
              .map((qText, idx) => {
                const ans = (answersByIndex[idx] || '').trim();
                return `Q${isFirstClickTest ? idx + 2 : idx + 1}: ${qText}\n${ans || '(No response provided)'}`;
              })
              .join('\n\n')
          : responseText.trim();

      if (isFirstClickTest && clickCoords) {
        hitZone = firstClickTarget
          ? isClickInsideTargetZone(clickCoords.x, clickCoords.y, firstClickTarget)
          : undefined;
        const firstClickMetaPrefix = `[First-Click: ${
          firstClickSeconds !== null ? `${firstClickSeconds}s · ` : ''
        }${clickCoords.x}%, ${clickCoords.y}%]\n`;
        compiledResponse = `${firstClickMetaPrefix}${writtenBody}`;
      } else if (isFiveSecondTest) {
        cleanedImpressionWords = collectThreeWords
          ? impressionWords.map((w) => w.trim()).filter((w) => w.length > 0)
          : undefined;
        if (hasRecognitionMcq && recognitionChoiceIndex !== null) {
          finalRecognitionIdx = recognitionChoiceIndex;
          if (
            typeof fiveSecondConfig?.correctOptionIndex === 'number' &&
            fiveSecondConfig.correctOptionIndex >= 0
          ) {
            finalRecognitionCorrect = recognitionChoiceIndex === fiveSecondConfig.correctOptionIndex;
          }
        }
        const wordPrefix =
          cleanedImpressionWords && cleanedImpressionWords.length > 0
            ? `[First impressions: ${cleanedImpressionWords.join(', ')}]\n`
            : '';
        compiledResponse = `${wordPrefix}${writtenBody}`;
      } else {
        compiledResponse = writtenBody;
      }
    }

    try {
      const result = await submitPublicStudyResponse({
        studyId,
        ownerId: cloudStudy?.ownerId || localProject?.ownerId,
        studyName: studyTitle,
        method: studyMethod,
        source,
        responseText: compiledResponse,
        confidence: finalConfidence,
        clickX: clickCoords?.x ?? null,
        clickY: clickCoords?.y ?? null,
        firstClickMs: isFirstClickTest ? (firstClickMs ?? undefined) : undefined,
        hitTargetZone: isFirstClickTest ? hitZone : undefined,
        impressionWords: isFiveSecondTest ? cleanedImpressionWords : undefined,
        recognitionChoiceIndex: isFiveSecondTest ? (finalRecognitionIdx ?? undefined) : undefined,
        recognitionCorrect: isFiveSecondTest ? finalRecognitionCorrect : undefined,
        taskResults: isUsabilityStudy ? opts?.usabilityTaskResults : undefined,
        completionCode,
      });

      if (!result.persistedToCloud) {
        recordLocalStudyResponse(result.response);
      }

      setSubmissionMeta({
        persistedToCloud: result.persistedToCloud,
        piiRedactedCount: result.response.piiRedactedCount,
      });
      setStep('done');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to record your submission. Please verify the study is Live and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!studyId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--sys-surface-canvas)] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)] p-8 text-center">
          <h1 className="text-xl font-semibold text-[var(--sys-on-surface)]">Invalid study link</h1>
          <p className="mt-2 text-sm text-[var(--sys-on-surface-secondary)]">
            This participant link does not include a study identifier. Please check the URL shared by your researcher.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-sm font-medium text-white no-underline"
          >
            Return to LyndaPlus
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] flex flex-col">
      <header className="border-b border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)] px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              aria-label="Return to LyndaPlus home"
              className="inline-flex items-center hover:opacity-90 transition-opacity no-underline"
            >
              <BrandMark size="sm" showWordmark={false} />
            </Link>
            <div>
              <p className="text-sm font-semibold leading-tight">{studyTitle}</p>
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                {studyMethod} · Participant Runner · Source: {source}
                {maskedPanelId ? ` · ID: ${maskedPanelId}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sys-on-surface-secondary)]">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--sys-success-fg)]" />
              No account required
            </span>
            <Link
              to={source === 'sample-gallery' ? '/#samples' : '/'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-3 py-1.5 text-xs font-medium text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors no-underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div
          className={`${
            isUsabilityStudy && step === 'task' ? 'max-w-3xl' : 'max-w-2xl'
          } w-full rounded-2xl border border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)] p-6 sm:p-8 shadow-sm`}
        >
          {loadingStudy ? (
            <div className="py-10 text-center text-sm text-[var(--sys-on-surface-secondary)]">
              Loading research study...
            </div>
          ) : !study ? (
            <div className="py-8 text-center space-y-4">
              <h1 className="text-xl font-semibold text-[var(--sys-on-surface)]">
                Study Not Found or Closed
              </h1>
              <p className="text-sm text-[var(--sys-on-surface-secondary)] max-w-md mx-auto">
                We couldn&apos;t find an active study for this link. Double-check the URL shared by
                your researcher or confirm the study is currently Live.
              </p>
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-sm font-medium text-white no-underline"
              >
                Return to LyndaPlus
              </Link>
            </div>
          ) : isStudyClosed ? (
            <div className="py-8 text-center space-y-4">
              <h1 className="text-xl font-semibold text-[var(--sys-on-surface)]">
                Study Currently Closed
              </h1>
              <p className="text-sm text-[var(--sys-on-surface-secondary)] max-w-md mx-auto">
                {studyTitle} is not accepting new participant responses at the moment. Contact the researcher who shared this link if you believe this is a mistake.
              </p>
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-sm font-medium text-white no-underline"
              >
                Return to LyndaPlus
              </Link>
            </div>
          ) : (
            <>
              {step === 'consent' && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                      Step 1 of 2 · Consent
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold">Welcome to {studyTitle}</h1>
                    <p className="mt-2 text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                      {isLiveInterviewOnly
                        ? 'You have been invited to a live moderated research interview. Review the consent notice below to view your session agenda and confirm readiness.'
                        : 'You have been invited to take part in a short research study. Your responses are scrubbed for personal identifiers before storage and are never used to train third-party AI models.'}
                    </p>
                  </div>

                  <label className="flex items-start gap-3 rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-[var(--sys-outline)] accent-[var(--sys-primary)]"
                    />
                    <span className="text-sm text-[var(--sys-on-surface)]">
                      I consent to share my responses for this research study and understand I may stop at any time.
                    </span>
                  </label>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!consentChecked}
                      onClick={handleBeginStudy}
                      className="inline-flex items-center gap-2 min-h-[42px] rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span>{isLiveInterviewOnly ? 'View Session Agenda' : 'Begin Study'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {step === 'task' && (
                <div className="space-y-6">
                  {/* ==========================================================
                      CASE A: MODERATED INTERVIEW (LIVE PREPARATION & AGENDA)
                     ========================================================== */}
                  {isLiveInterviewOnly && (
                    <div className="space-y-5">
                      <div className="flex items-start gap-3">
                        <div className="h-10 w-10 rounded-full bg-[var(--sys-primary-container)] text-[var(--sys-primary)] flex items-center justify-center shrink-0">
                          <Video className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                            Live Moderated Interview · Session Briefing
                          </p>
                          <h2 className="mt-0.5 text-xl font-semibold">
                            What to expect in your live session
                          </h2>
                          <p className="mt-1 text-sm text-[var(--sys-on-surface-secondary)]">
                            {study?.objective ||
                              'Your researcher will guide you through this conversation live. No preparation or homework is required.'}
                          </p>
                        </div>
                      </div>

                      {interviewSections.length > 0 && (
                        <div className="rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] divide-y divide-[var(--sys-outline-variant)]">
                          <div className="px-4 py-3 flex items-center justify-between text-xs font-semibold">
                            <span>Session Agenda</span>
                            <span className="font-mono text-[var(--sys-primary)]">
                              {interviewSections.reduce((s, sec) => s + sec.durationMinutes, 0)} min total
                            </span>
                          </div>
                          {interviewSections.map((sec) => (
                            <div
                              key={sec.id}
                              className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-[var(--sys-primary)] uppercase tracking-wide mr-2">
                                  {sec.phase}
                                </span>
                                <span className="text-[var(--sys-on-surface)] font-medium">
                                  {sec.title}
                                </span>
                              </div>
                              <span className="font-mono text-[var(--sys-on-surface-tertiary)] shrink-0">
                                {sec.durationMinutes} min
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2">
                        <label
                          htmlFor="interview-prep-note"
                          className="block text-sm font-medium text-[var(--sys-on-surface)]"
                        >
                          Optional note for your moderator before joining live
                        </label>
                        <textarea
                          id="interview-prep-note"
                          rows={3}
                          value={interviewPrepNote}
                          onChange={(e) => setInterviewPrepNote(e.target.value)}
                          placeholder="e.g. Accessibility preferences, audio setup, or recent context you'd like to share..."
                          className="w-full rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-3 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                        />
                      </div>
                    </div>
                  )}

                  {/* ==========================================================
                      CASE B: USABILITY STUDY (INTERACTIVE TASK MODE + 1-7 SEQ)
                     ========================================================== */}
                  {isUsabilityStudy && activeUsabilityTask && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                            Usability Task {activeTaskIdx + 1} of {usabilityTasks.length}
                          </p>
                          <h2 className="mt-1 text-xl font-semibold leading-snug">
                            {activeUsabilityTask.scenario}
                          </h2>
                        </div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--sys-on-surface-secondary)] tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                          <span>{formatTimer(taskElapsedSec)}</span>
                        </div>
                      </div>

                      {/* Interactive Figma Prototype Embed OR Attached Screen */}
                      {figmaEmbedUrl ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--sys-on-surface-secondary)]">
                              Interactive Prototype — click and explore directly below
                            </span>
                            {studyFigmaUrl && (
                              <a
                                href={studyFigmaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline"
                              >
                                <span>Open full screen</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <div className="rounded-xl overflow-hidden border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)]">
                            <iframe
                              title={`${studyTitle} Interactive Prototype`}
                              src={figmaEmbedUrl}
                              className="w-full h-[360px] sm:h-[420px] border-0"
                              allowFullScreen
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl overflow-hidden border border-[var(--sys-outline)] aspect-[16/10] bg-[var(--sys-surface-canvas)]">
                          <img
                            src={studyStimulusUrl}
                            alt="Usability prototype screen"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}

                      {/* Explicit Completed vs. Give Up Outcome */}
                      <div className="space-y-2">
                        <span className="block text-sm font-medium text-[var(--sys-on-surface)]">
                          Were you able to complete this task?
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => setTaskStatus('completed')}
                            className={`flex items-center justify-center gap-2 min-h-[44px] rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                              taskStatus === 'completed'
                                ? 'border-[var(--sys-success-fg)] bg-[var(--sys-success-bg)] text-[var(--sys-success-fg)]'
                                : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] hover:border-[var(--sys-success-fg)]/60'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Completed Task</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTaskStatus('gave_up')}
                            className={`flex items-center justify-center gap-2 min-h-[44px] rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                              taskStatus === 'gave_up'
                                ? 'border-[var(--sys-danger-fg)] bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)]'
                                : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] hover:border-[var(--sys-danger-fg)]/60'
                            }`}
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Couldn&apos;t Complete (Give Up)</span>
                          </button>
                        </div>
                      </div>

                      {/* 1-7 Single Ease Question (SEQ) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-[var(--sys-on-surface)]">
                            Overall, how difficult or easy was this task? (SEQ)
                          </span>
                          <span className="font-mono text-xs font-semibold text-[var(--sys-primary)] tabular-nums">
                            {taskSeq} / 7
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {[1, 2, 3, 4, 5, 6, 7].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setTaskSeq(val)}
                              className={`h-10 w-10 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                                taskSeq === val
                                  ? 'border-[var(--sys-primary)] bg-[var(--sys-primary)] text-white'
                                  : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]'
                              }`}
                            >
                              {val}
                            </button>
                          ))}
                          <span className="text-xs text-[var(--sys-on-surface-secondary)] ml-1">
                            1 = Very Difficult · 7 = Very Easy
                          </span>
                        </div>
                      </div>

                      {/* Optional Reflection Note */}
                      <div>
                        <label
                          htmlFor="usability-task-note"
                          className="block text-sm font-medium mb-1.5 text-[var(--sys-on-surface)]"
                        >
                          What worked well or felt confusing on this step? (optional)
                        </label>
                        <textarea
                          id="usability-task-note"
                          rows={3}
                          value={taskNote}
                          onChange={(e) => setTaskNote(e.target.value)}
                          placeholder="Share any hesitation, unexpected labels, or helpful cues..."
                          className="w-full rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-3 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                        />
                      </div>
                    </div>
                  )}

                  {/* ==========================================================
                      CASE C: FIVE-SECOND TEST, FIRST-CLICK TEST, ASYNC INTAKE
                     ========================================================== */}
                  {!isLiveInterviewOnly && !isUsabilityStudy && (
                    <>
                      {/* Hide task header details while Five-Second Test is actively flashing */}
                      {!(isFiveSecondTest && fiveSecPhase === 'exposing') && (
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                            Step 2 of 2 · {studyMethod}
                            {activeWrittenQuestions.length > 1
                              ? ` · ${activeWrittenQuestions.length} Questions`
                              : ''}
                          </p>
                          <h2 className="mt-1 text-xl font-semibold">
                            {isFiveSecondTest
                              ? fiveSecPhase === 'ready'
                                ? `${exposureSeconds}-Second First-Impression Test`
                                : 'Unaided Recall & First Impressions'
                              : isFirstClickTest
                                ? 'First-Click Navigation Task'
                                : 'Pre-Session Interview Intake'}
                          </h2>
                          <p className="mt-2 text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                            {isFiveSecondTest
                              ? fiveSecPhase === 'ready'
                                ? `You will see a screen for ${exposureSeconds} seconds. Once hidden, you will share your first impressions from memory.`
                                : 'The screen is now hidden to preserve your first impression. Answer based on what you remember.'
                              : isFirstClickTest
                                ? studyQuestions[0] || study?.objective || studyPrompt
                                : study?.objective || 'Please answer each question below in your own words.'}
                          </p>
                        </div>
                      )}

                      {/* Five-Second Test: Step A (Ready Gate) */}
                      {isFiveSecondTest && fiveSecPhase === 'ready' && (
                        <div className="rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-6 text-center space-y-4">
                          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--sys-primary-container)] text-[var(--sys-primary)]">
                            <Clock className="w-5 h-5" />
                          </div>
                          <p className="text-sm text-[var(--sys-on-surface)] max-w-md mx-auto">
                            When you are ready, click below to reveal the screen for{' '}
                            <strong>{exposureSeconds} seconds</strong>. You will only view it once.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setExposureLeft(exposureSeconds);
                              setFiveSecPhase('exposing');
                            }}
                            className="inline-flex items-center gap-2 min-h-[42px] rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white cursor-pointer"
                          >
                            <span>Reveal Screen ({exposureSeconds}s)</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Five-Second Test: Step B (Active Timed Exposure) */}
                      {isFiveSecondTest && fiveSecPhase === 'exposing' && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                            <span className="inline-flex items-center gap-1.5 text-[var(--sys-primary)]">
                              <Clock className="w-4 h-4" />
                              Observe the screen carefully
                            </span>
                            <span className="font-mono px-2.5 py-1 rounded bg-[var(--sys-primary)] text-white">
                              {exposureLeft}s remaining
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--sys-surface-canvas)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--sys-primary)] transition-all duration-1000 ease-linear"
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, (exposureLeft / exposureSeconds) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="rounded-xl overflow-hidden border border-[var(--sys-outline)] aspect-[16/10] bg-[var(--sys-surface-canvas)]">
                            <img
                              src={studyStimulusUrl}
                              alt="Five-second test stimulus"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        </div>
                      )}

                      {/* First-Click Test Interactive Target */}
                      {isFirstClickTest && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--sys-on-surface)] inline-flex items-center gap-1.5">
                              <Crosshair className="w-4 h-4 text-[var(--sys-primary)]" />
                              Click directly on the screen where you would start this task
                            </span>
                            {clickCoords && (
                              <span className="font-mono text-[var(--sys-primary)] font-semibold tabular-nums">
                                Pin recorded ({clickCoords.x}%, {clickCoords.y}%
                                {firstClickSeconds !== null ? ` · ${firstClickSeconds}s` : ''})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handleStimulusClick}
                            className="relative w-full rounded-xl overflow-hidden border border-[var(--sys-outline)] aspect-[16/10] bg-[var(--sys-surface-canvas)] cursor-crosshair block p-0 focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                          >
                            <img
                              src={studyStimulusUrl}
                              alt="First-click test stimulus"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain pointer-events-none select-none"
                            />
                            {clickCoords && (
                              <span
                                style={{ left: `${clickCoords.x}%`, top: `${clickCoords.y}%` }}
                                className="absolute -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-[var(--sys-primary)] border-2 border-white shadow-lg flex items-center justify-center pointer-events-none"
                              >
                                <span className="h-2 w-2 rounded-full bg-white" />
                              </span>
                            )}
                          </button>
                        </div>
                      )}

                      {/* Async Intake reference screen if attached */}
                      {isModeratedInterview && allowAsyncIntake && hasCustomStimulus && (
                        <div className="rounded-xl overflow-hidden border border-[var(--sys-outline)] aspect-[16/10] bg-[var(--sys-surface-canvas)]">
                          <img
                            src={studyStimulusUrl}
                            alt="Study stimulus reference"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}

                      {/* Post-exposure / Post-click Questions */}
                      {(!isFiveSecondTest || fiveSecPhase === 'recall') &&
                        (!isFirstClickTest || clickCoords !== null) && (
                          <div className="space-y-5">
                            {/* Five-Second 3-Word First Impressions */}
                            {collectThreeWords && (
                              <div className="space-y-2">
                                <label className="block text-sm font-medium text-[var(--sys-on-surface)]">
                                  What 3 words best describe your first impression?
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                  {([0, 1, 2] as const).map((idx) => (
                                    <input
                                      key={idx}
                                      type="text"
                                      maxLength={40}
                                      value={impressionWords[idx]}
                                      onChange={(e) => {
                                        const next: [string, string, string] = [...impressionWords];
                                        next[idx] = e.target.value;
                                        setImpressionWords(next);
                                      }}
                                      placeholder={`Word ${idx + 1} (e.g. ${
                                        idx === 0 ? 'trustworthy' : idx === 1 ? 'clear' : 'modern'
                                      })`}
                                      className="h-10 rounded-lg border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] px-3 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                                    />
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Five-Second Recognition Check MCQ */}
                            {hasRecognitionMcq && fiveSecondConfig?.recognitionOptions && (
                              <div className="space-y-2.5">
                                <span className="block text-sm font-medium text-[var(--sys-on-surface)]">
                                  {fiveSecondConfig.recognitionQuestion}
                                </span>
                                <div className="space-y-2">
                                  {fiveSecondConfig.recognitionOptions.map((opt, idx) => {
                                    const selected = recognitionChoiceIndex === idx;
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setRecognitionChoiceIndex(idx)}
                                        className={`w-full text-left rounded-xl border px-4 py-3 text-sm transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                                          selected
                                            ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] font-semibold'
                                            : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] hover:border-[var(--sys-primary)]/50'
                                        }`}
                                      >
                                        <span>{opt}</span>
                                        {selected && <Check className="w-4 h-4 shrink-0" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Open Written Questions */}
                            {activeWrittenQuestions.length > 1 ? (
                              <div className="space-y-4">
                                <div className="flex items-center justify-between text-xs text-[var(--sys-on-surface-secondary)] tabular-nums">
                                  <span>Answer all {activeWrittenQuestions.length} questions to submit</span>
                                  <span className="font-mono font-semibold text-[var(--sys-primary)]">
                                    {answeredCount}/{activeWrittenQuestions.length} answered
                                  </span>
                                </div>
                                {activeWrittenQuestions.map((qText, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-4 space-y-2"
                                  >
                                    <label
                                      htmlFor={`participant-question-${idx}`}
                                      className="block text-sm font-medium text-[var(--sys-on-surface)] leading-snug"
                                    >
                                      <span className="font-mono text-xs font-semibold text-[var(--sys-primary)] mr-2">
                                        Q{isFirstClickTest ? idx + 2 : idx + 1}.
                                      </span>
                                      {qText}
                                    </label>
                                    <textarea
                                      id={`participant-question-${idx}`}
                                      rows={3}
                                      value={answersByIndex[idx] || ''}
                                      onChange={(e) =>
                                        setAnswersByIndex((prev) => ({
                                          ...prev,
                                          [idx]: e.target.value,
                                        }))
                                      }
                                      placeholder="Write your response..."
                                      className="w-full rounded-lg border border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)] p-3 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                                    />
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div>
                                <label
                                  htmlFor="participant-response"
                                  className="block text-sm font-medium mb-2"
                                >
                                  {activeWrittenQuestions[0] || 'Your response'}
                                </label>
                                <textarea
                                  id="participant-response"
                                  rows={4}
                                  value={responseText}
                                  onChange={(e) => setResponseText(e.target.value)}
                                  placeholder={
                                    isFiveSecondTest
                                      ? 'Write what you remember from the brief view...'
                                      : 'Share what was clear, confusing, or unexpected...'
                                  }
                                  className="w-full rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-3.5 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                                />
                              </div>
                            )}

                            {/* 1-5 Method Rating */}
                            <div>
                              <span className="block text-sm font-medium mb-2 tabular-nums">
                                {playbook.ratingLabel} ({confidence}/5)
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {[1, 2, 3, 4, 5].map((value) => (
                                  <button
                                    key={value}
                                    type="button"
                                    onClick={() => setConfidence(value)}
                                    className={`h-10 w-10 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                                      confidence === value
                                        ? 'border-[var(--sys-primary)] bg-[var(--sys-primary)] text-white'
                                        : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]'
                                    }`}
                                  >
                                    {value}
                                  </button>
                                ))}
                                <span className="text-xs text-[var(--sys-on-surface-secondary)] ml-1">
                                  1 = {playbook.ratingLowLabel} · 5 = {playbook.ratingHighLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                      {isFirstClickTest && !clickCoords && (
                        <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                          Place your first click on the screen above to unlock the follow-up question
                          {activeWrittenQuestions.length > 1 ? 's' : ''}.
                        </p>
                      )}
                    </>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-[var(--sys-outline-variant)] p-3.5 text-xs"
                      style={{
                        backgroundColor: 'var(--sys-danger-bg)',
                        color: 'var(--sys-danger-fg)',
                      }}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {/* Footer Controls */}
                  {!(isFiveSecondTest && fiveSecPhase === 'exposing') && (
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          if (isUsabilityStudy && activeTaskIdx > 0) {
                            const prevTask = completedTaskResults[activeTaskIdx - 1];
                            setCompletedTaskResults((prev) => prev.slice(0, -1));
                            setActiveTaskIdx((i) => i - 1);
                            setTaskElapsedSec(prevTask?.durationSec ?? 0);
                            setTaskStatus(prevTask?.status ?? null);
                            setTaskSeq(prevTask?.seq ?? 5);
                            setTaskNote(prevTask?.note ?? '');
                          } else {
                            setExposureLeft(0);
                            setStep('consent');
                          }
                        }}
                        className="text-sm text-[var(--sys-on-surface-secondary)] hover:underline cursor-pointer"
                      >
                        {isUsabilityStudy && activeTaskIdx > 0 ? 'Previous Task' : 'Back'}
                      </button>

                      {isUsabilityStudy ? (
                        <button
                          type="button"
                          disabled={!canSubmit}
                          onClick={() => void handleAdvanceOrSubmitUsability()}
                          className="inline-flex items-center gap-2 min-h-[42px] rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <span>
                            {submitting
                              ? 'Submitting...'
                              : isFinalUsabilityTask
                                ? 'Submit Usability Session'
                                : `Next Task (${activeTaskIdx + 2}/${usabilityTasks.length})`}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canSubmit}
                          onClick={() => void executeSubmission()}
                          className="inline-flex items-center gap-2 min-h-[42px] rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <span>
                            {submitting
                              ? 'Submitting...'
                              : isLiveInterviewOnly
                                ? 'Confirm Interview Readiness'
                                : 'Submit Response'}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {step === 'done' && (
                <div className="text-center space-y-5 py-4">
                  <div
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--sys-success-bg)',
                      color: 'var(--sys-success-fg)',
                    }}
                  >
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-semibold">
                      {isLiveInterviewOnly ? 'You are ready for your live session' : 'Thank you for taking part'}
                    </h2>
                    <p className="mt-2 text-sm text-[var(--sys-on-surface-secondary)]">
                      Your response for <span className="font-medium text-[var(--sys-on-surface)]">{studyTitle}</span> has
                      been recorded{submissionMeta?.persistedToCloud ? ' to the study vault' : ''}.
                    </p>
                    {submissionMeta && submissionMeta.piiRedactedCount > 0 && (
                      <p
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium"
                        style={{ color: 'var(--sys-success-fg)' }}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>
                          Privacy Shield scrubbed {submissionMeta.piiRedactedCount} personal identifier
                          {submissionMeta.piiRedactedCount === 1 ? '' : 's'} before storage
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="mx-auto max-w-sm rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-4 space-y-3">
                    <p className="text-xs uppercase tracking-wider text-[var(--sys-on-surface-secondary)]">
                      Panel Completion Code ({source})
                    </p>
                    <div className="flex items-center justify-center gap-2">
                      <code className="text-base font-mono font-semibold">{completionCode}</code>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--sys-outline)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--sys-surface-lowest)] cursor-pointer"
                      >
                        {copiedCode ? (
                          <Check className="w-3.5 h-3.5 text-[var(--sys-success-fg)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    {maskedPanelId && (
                      <p className="text-[11px] font-mono text-[var(--sys-on-surface-secondary)]">
                        Tracked Panel ID (masked): {maskedPanelId}
                      </p>
                    )}
                    {isProlificSource && (
                      <a
                        href={`https://app.prolific.com/submissions/complete?cc=${encodeURIComponent(completionCode)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity no-underline"
                      >
                        <span>Return to Prolific</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <p className="text-xs text-[var(--sys-on-surface-secondary)] max-w-md mx-auto leading-relaxed">
                    {source === 'sample-gallery'
                      ? 'This was an interactive sample preview. In a live study, participants paste the code above into Prolific, Respondent, or User Interviews to confirm completion.'
                      : isProlificSource
                        ? 'Click "Return to Prolific" above to confirm your submission automatically, or paste the completion code into Prolific manually.'
                        : 'Copy the completion code above and paste it into your recruiting panel to confirm your submission. You may now close this tab or exit below.'}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <Link
                      to={source === 'sample-gallery' ? '/#samples' : '/'}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-4 py-2 text-xs font-semibold text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors no-underline"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{source === 'sample-gallery' ? 'Back to Samples' : 'Return to Home'}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('consent');
                        setConsentChecked(false);
                        setResponseText('');
                        setAnswersByIndex({});
                        setConfidence(4);
                        setClickCoords(null);
                        setFirstClickMs(null);
                        setFiveSecPhase('ready');
                        setExposureLeft(0);
                        setImpressionWords(['', '', '']);
                        setRecognitionChoiceIndex(null);
                        setActiveTaskIdx(0);
                        setTaskElapsedSec(0);
                        setTaskStatus(null);
                        setTaskSeq(5);
                        setTaskNote('');
                        setCompletedTaskResults([]);
                        setInterviewPrepNote('');
                        setSubmitError(null);
                        setSubmissionMeta(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-4 py-2 text-xs font-semibold text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Run Again</span>
                    </button>
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity no-underline"
                    >
                      <span>Open Free Workspace</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default PublicStudyRunner;
