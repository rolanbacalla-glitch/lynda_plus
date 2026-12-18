import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { auditResearchQuestion } from '../data/biasAnalyzer';
import {
  auditQuestionsWithGemini,
  type GeminiBiasFinding,
} from '../services/biasAuditService';
import { useResearch } from '../contexts/ResearchContext';
import { useAuth } from '../hooks/useAuth';
import {
  ASSETS,
  type ClickTargetZone,
  type FiveSecondConfig,
  type InterviewSection,
  type StudyMethod,
  type UsabilityTaskItem,
} from '../data/mockData';
import {
  buildFigmaEmbedUrl,
  importFigmaFrames,
  isSafeFigmaUrl,
  isSafeHttpsUrl,
  type FigmaImportedFrame,
} from '../services/figmaService';
import {
  compressImageFileToStimulusDataUrl,
  isSafeStimulusImageUrl,
} from '../services/stimulusImageService';
import SpellCheckField from '../components/SpellCheckField';
import { METHOD_PLAYBOOK, ORDERED_METHODS } from '../data/methodPlaybook';
import {
  DEFAULT_FIVE_SECOND_CONFIG,
  DEFAULT_INTERVIEW_SECTIONS,
} from '../utils/methodConfigUtils';
import { TargetZoneEditor } from '../components/TargetZoneEditor';

interface DraftQuestion {
  id: string;
  text: string;
  expectedOutcome?: string;
}

const MAX_QUESTIONS = 50;

const ProjectCreationWizard: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('Workspace Billing Clarity Audit');
  const [objective, setObjective] = useState(
    'Validate whether returning admins understand seat proration before confirming an annual upgrade.'
  );
  const [method, setMethod] = useState<StudyMethod>('Usability Study');
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    {
      id: 'q-1',
      text: 'Explain how much you enjoyed reviewing the new subscription checkout screen.',
    },
  ]);
  const nextQuestionIdRef = useRef(2);
  const [exposureSeconds, setExposureSeconds] = useState(5);
  const [targetParticipants, setTargetParticipants] = useState(25);
  const [privacyShield, setPrivacyShield] = useState(true);
  const [voiceAnonymise, setVoiceAnonymise] = useState(false);
  const [autoCorrect, setAutoCorrect] = useState(true);

  // Method-specific configuration states
  const [firstClickTarget, setFirstClickTarget] = useState<ClickTargetZone | null>(null);
  const [fiveSecondConfig, setFiveSecondConfig] = useState<FiveSecondConfig>(() => ({
    ...DEFAULT_FIVE_SECOND_CONFIG,
    recognitionOptions: [...(DEFAULT_FIVE_SECOND_CONFIG.recognitionOptions ?? [])],
  }));
  const [interviewSections, setInterviewSections] = useState<InterviewSection[]>(() =>
    DEFAULT_INTERVIEW_SECTIONS.map((s) => ({ ...s, prompts: [...s.prompts] }))
  );
  const [allowAsyncIntake, setAllowAsyncIntake] = useState(false);
  const [showFigmaEmbedPreview, setShowFigmaEmbedPreview] = useState(false);

  const [figmaUrlInput, setFigmaUrlInput] = useState('');
  const [figmaTokenInput, setFigmaTokenInput] = useState('');
  const [figmaFrames, setFigmaFrames] = useState<FigmaImportedFrame[]>([]);
  const [figmaFileName, setFigmaFileName] = useState('');
  const [importingFigma, setImportingFigma] = useState(false);
  const [figmaError, setFigmaError] = useState<string | null>(null);

  const [stimulusUrlInput, setStimulusUrlInput] = useState('');
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [selectedStimulusUrl, setSelectedStimulusUrl] = useState<string>('');
  const [uploadingLocalImage, setUploadingLocalImage] = useState(false);
  const [uploadedImageMeta, setUploadedImageMeta] = useState<{
    fileName: string;
    approxKb: number;
  } | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const [geminiFindingsById, setGeminiFindingsById] = useState<
    Record<string, GeminiBiasFinding>
  >({});
  const [auditingGemini, setAuditingGemini] = useState(false);
  const [geminiAuditError, setGeminiAuditError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const { addProject } = useResearch();
  const { isDemoMode, currentUser } = useAuth();
  const navigate = useNavigate();

  const playbook = METHOD_PLAYBOOK[method];

  const questionAudits = useMemo(
    () =>
      questions.map((item) => ({
        item,
        audit: auditResearchQuestion(item.text, method),
      })),
    [questions, method]
  );

  const nonEmptyQuestions = useMemo(
    () => questions.map((q) => q.text.trim()).filter((t) => t.length > 0),
    [questions]
  );

  const overallNeutrality = useMemo(() => {
    const scored = questionAudits.filter(({ item }) => item.text.trim().length > 0);
    if (scored.length === 0) {
      return { score: 100, status: 'neutral' as const, category: 'Ready' };
    }
    const avg = Math.round(
      scored.reduce((sum, entry) => {
        const g = geminiFindingsById[entry.item.id];
        const s =
          g && g.question === entry.item.text.trim()
            ? Math.max(0, Math.min(100, Math.round(g.score)))
            : entry.audit.score;
        return sum + s;
      }, 0) / scored.length
    );
    const hasBiased = scored.some(({ audit }) => audit.status === 'biased');
    const hasWarning = scored.some(({ audit }) => audit.status === 'warning');
    return {
      score: avg,
      status: hasBiased ? ('biased' as const) : hasWarning ? ('warning' as const) : ('neutral' as const),
      category: hasBiased ? 'Needs Rewrite' : hasWarning ? 'Minor Friction' : 'Neutral',
    };
  }, [questionAudits, geminiFindingsById]);

  const handleAddQuestion = (initialText = '') => {
    if (questions.length >= MAX_QUESTIONS) return;
    const id = `q-${nextQuestionIdRef.current++}`;
    setQuestions((prev) => [...prev, { id, text: initialText }]);
  };

  const handleUpdateQuestion = (id: string, nextText: string) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, text: nextText } : q)));
    setGeminiAuditError(null);
  };

  const handleRemoveQuestion = (id: string) => {
    setQuestions((prev) => (prev.length <= 1 ? prev : prev.filter((q) => q.id !== id)));
    setGeminiFindingsById((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleMoveQuestion = (index: number, direction: -1 | 1) => {
    setQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleUpdateQuestionOutcome = (id: string, expectedOutcome: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, expectedOutcome } : q))
    );
  };

  const syncInterviewSectionsToQuestions = (sections: InterviewSection[]) => {
    const flattened = sections
      .flatMap((s) => s.prompts)
      .map((p) => p.trim())
      .filter((p) => p.length > 0)
      .slice(0, MAX_QUESTIONS);
    if (flattened.length > 0) {
      setQuestions(
        flattened.map((text) => ({
          id: `q-${nextQuestionIdRef.current++}`,
          text,
        }))
      );
      setGeminiFindingsById({});
    }
  };

  const handleLoadStarterScript = () => {
    const starter = playbook.starterScript.slice(0, MAX_QUESTIONS);
    const created: DraftQuestion[] = starter.map((text) => ({
      id: `q-${nextQuestionIdRef.current++}`,
      text,
    }));
    setQuestions(created);
    if (method === 'Moderated Interview') {
      const freshSections = DEFAULT_INTERVIEW_SECTIONS.map((s) => ({
        ...s,
        prompts: [...s.prompts],
      }));
      setInterviewSections(freshSections);
    }
    setGeminiFindingsById({});
    setGeminiAuditError(null);
  };

  const totalInterviewMinutes = useMemo(
    () => interviewSections.reduce((sum, s) => sum + s.durationMinutes, 0),
    [interviewSections]
  );

  const figmaEmbedPreviewUrl = useMemo(
    () => buildFigmaEmbedUrl(figmaUrlInput),
    [figmaUrlInput]
  );

  const activeStimulusPreview =
    selectedStimulusUrl ||
    localPreviewUrl ||
    (isSafeHttpsUrl(stimulusUrlInput) ? stimulusUrlInput.trim() : '') ||
    ASSETS.checkoutUi;

  const handleImportFigma = async () => {
    if (isDemoMode) {
      setFigmaError('Sign in with Google or a verified email account to import Figma frames.');
      return;
    }
    if (!isSafeFigmaUrl(figmaUrlInput)) {
      setFigmaError('Enter a valid HTTPS link from figma.com or www.figma.com.');
      return;
    }
    setImportingFigma(true);
    setFigmaError(null);
    try {
      const result = await importFigmaFrames(figmaUrlInput, figmaTokenInput);
      setFigmaFrames(result.frames);
      setFigmaFileName(result.fileName);
      if (result.frames[0]) {
        setSelectedStimulusUrl(result.frames[0].imageUrl);
        setStimulusUrlInput(result.frames[0].imageUrl);
      }
    } catch (err) {
      setFigmaError(err instanceof Error ? err.message : 'Unable to import Figma frames.');
    } finally {
      setImportingFigma(false);
    }
  };

  const handleLocalImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingLocalImage(true);
    setFigmaError(null);
    try {
      const compressed = await compressImageFileToStimulusDataUrl(file);
      setLocalPreviewUrl(compressed.dataUrl);
      setSelectedStimulusUrl(compressed.dataUrl);
      setStimulusUrlInput('');
      setUploadedImageMeta({ fileName: file.name, approxKb: compressed.approxKb });
    } catch (err) {
      setFigmaError(
        err instanceof Error
          ? err.message
          : 'Please choose a PNG, JPG, or WebP screenshot image.'
      );
    } finally {
      setUploadingLocalImage(false);
    }
  };

  const handlePublish = async (launchPreview: boolean) => {
    if (publishing) return;
    setPublishing(true);
    setPublishError(null);

    const resolvedStimulus =
      (isSafeStimulusImageUrl(selectedStimulusUrl) ? selectedStimulusUrl : '') ||
      (isSafeStimulusImageUrl(localPreviewUrl) ? localPreviewUrl || '' : '') ||
      (isSafeHttpsUrl(stimulusUrlInput) ? stimulusUrlInput.trim() : '');

    const cleanedQuestions =
      method === 'Moderated Interview' && interviewSections.length > 0
        ? interviewSections
            .flatMap((s) => s.prompts)
            .map((p) => p.trim())
            .filter((t) => t.length > 0)
            .slice(0, MAX_QUESTIONS)
        : questions
            .map((q) => q.text.trim())
            .filter((t) => t.length > 0)
            .slice(0, MAX_QUESTIONS);
    const primaryQ =
      cleanedQuestions[0] || 'Walk me through your experience completing this flow from start to finish.';

    const usabilityTasks: UsabilityTaskItem[] | undefined =
      method === 'Usability Study'
        ? questions
            .filter((q) => q.text.trim().length > 0)
            .slice(0, 10)
            .map((q, idx) => ({
              id: `task-${idx + 1}`,
              scenario: q.text.trim(),
              expectedOutcome: q.expectedOutcome?.trim() || undefined,
            }))
        : undefined;

    const cleanedFiveSecondConfig: FiveSecondConfig | undefined =
      method === 'Five-Second Test'
        ? {
            collectImpressionWords: fiveSecondConfig.collectImpressionWords,
            recognitionQuestion: fiveSecondConfig.recognitionQuestion?.trim() || undefined,
            recognitionOptions: (fiveSecondConfig.recognitionOptions ?? [])
              .map((o) => o.trim())
              .filter((o) => o.length > 0)
              .slice(0, 5),
            correctOptionIndex:
              typeof fiveSecondConfig.correctOptionIndex === 'number'
                ? fiveSecondConfig.correctOptionIndex
                : -1,
          }
        : undefined;

    const cleanedInterviewSections: InterviewSection[] | undefined =
      method === 'Moderated Interview'
        ? interviewSections
            .map((s) => ({
              ...s,
              title: s.title.trim() || s.phase,
              prompts: s.prompts.map((p) => p.trim()).filter((p) => p.length > 0).slice(0, 10),
            }))
            .filter((s) => s.prompts.length > 0)
        : undefined;

    try {
      const created = await addProject({
        name: name.trim() || 'Untitled Research Study',
        method,
        status: 'Live',
        participants: 0,
        targetParticipants,
        timeToInsight: 'Pending',
        neutralityScore: overallNeutrality.score,
        completionRate: 0,
        objective: objective.trim(),
        primaryQuestion: primaryQ,
        questions: cleanedQuestions.length > 0 ? cleanedQuestions : [primaryQ],
        stimulusImageUrl: resolvedStimulus || undefined,
        figmaUrl: isSafeFigmaUrl(figmaUrlInput) ? figmaUrlInput.trim() : undefined,
        exposureSeconds,
        firstClickTarget: method === 'First-Click Test' ? firstClickTarget ?? undefined : undefined,
        fiveSecondConfig: cleanedFiveSecondConfig,
        usabilityTasks,
        interviewSections: cleanedInterviewSections,
        allowAsyncIntake: method === 'Moderated Interview' ? allowAsyncIntake : undefined,
      });
      if (launchPreview) {
        navigate(`/dashboard/preview?study=${encodeURIComponent(created.id)}`);
      } else {
        navigate(`/dashboard/projects/${created.id}/insights`);
      }
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : 'Unable to publish study right now. Please try again.'
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      {/* Header & Stepper */}
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
            Study Composer
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
            Draft neutral research questions, configure test blocks, and launch with built-in guardrails.
          </p>
        </div>

        <ol className="grid grid-cols-3 gap-3">
          {[
            { num: 1 as const, label: '01. Method & Script' },
            { num: 2 as const, label: '02. Stimulus & Guardrails' },
            { num: 3 as const, label: '03. Target & Launch' },
          ].map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            return (
              <li key={s.num}>
                <button
                  type="button"
                  onClick={() => setStep(s.num)}
                  className={`w-full text-left p-3.5 rounded-[var(--sys-radius-md)] border transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                      : isDone
                      ? 'bg-[var(--sys-surface-lowest)] border-[var(--sys-outline)] text-[var(--sys-on-surface)]'
                      : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{s.label}</span>
                    {isDone && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Step 1: Objective & Live Bias Audit */}
      {step === 1 && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--sys-outline-variant)]">
            <span className="text-xs text-[var(--sys-on-surface-tertiary)]">
              Spellcheck (en-GB) runs locally in your browser (zero API cost).
            </span>
            <button
              type="button"
              onClick={() => setAutoCorrect((prev) => !prev)}
              className="text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
            >
              Auto-correct: {autoCorrect ? 'On' : 'Off'}
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                Research Methodology
              </span>
              <span className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                Select your method first so templates, timing, and bias checks adapt automatically.
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ORDERED_METHODS.map((m) => {
                const entry = METHOD_PLAYBOOK[m];
                const active = method === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`text-left p-3.5 rounded-[var(--sys-radius-md)] border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                        : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:border-[var(--sys-outline)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{entry.method}</p>
                      <span className="text-[10px] font-mono opacity-75 tabular-nums">
                        {entry.recommendedMinQuestions}–{entry.recommendedMaxQuestions} Qs ideal
                      </span>
                    </div>
                    <p className="text-xs opacity-80 mt-1 leading-relaxed">{entry.shortDesc}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-3.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-1.5 text-xs">
              <p className="font-semibold text-[var(--sys-on-surface)]">
                How {playbook.method} runs for participants
              </p>
              <p className="text-[var(--sys-on-surface-secondary)] leading-relaxed">
                {playbook.participantFlowSummary}
              </p>
              <p className="text-[var(--sys-on-surface-tertiary)] leading-relaxed">
                Best practice: {playbook.composerGuidance}
              </p>
            </div>

            {method === 'Five-Second Test' && (
              <div className="p-3.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                    Visual Exposure Duration
                  </p>
                  <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                    Stimulus hides automatically once the countdown finishes.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {[3, 5, 8, 10].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setExposureSeconds(sec)}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-[var(--sys-radius-xs)] border cursor-pointer ${
                        exposureSeconds === sec
                          ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] border-[var(--sys-primary)]'
                          : 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface-secondary)] border-[var(--sys-outline-variant)]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="study-name"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Study Title
            </label>
            <SpellCheckField
              id="study-name"
              value={name}
              onChange={setName}
              autoCorrectEnabled={autoCorrect}
              placeholder="e.g. Navigation Usability Audit"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="study-objective"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Research Objective
            </label>
            <SpellCheckField
              id="study-objective"
              value={objective}
              onChange={setObjective}
              autoCorrectEnabled={autoCorrect}
              placeholder="What product decision will this study inform?"
            />
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                  Questionnaire Prompts ({questions.length}) · Recommended {playbook.recommendedMinQuestions}–{playbook.recommendedMaxQuestions} for {playbook.method}
                </span>
                <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] mt-0.5">
                  Add up to {MAX_QUESTIONS} ordered questions. Every prompt is checked live for leading bias and method fit.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={auditingGemini || nonEmptyQuestions.length === 0}
                  onClick={async () => {
                    if (isDemoMode) {
                      setGeminiAuditError(
                        'Demo Preview uses instant local bias rules. Sign in with Google to run server-side Gemini deep audits.'
                      );
                      return;
                    }
                    const auditable = questions.filter((q) => q.text.trim().length >= 5);
                    if (auditable.length === 0) {
                      setGeminiAuditError('Write at least one question (5+ characters) before running a Gemini audit.');
                      return;
                    }
                    setAuditingGemini(true);
                    setGeminiAuditError(null);
                    try {
                      const findings = await auditQuestionsWithGemini(
                        auditable.map((q) => q.text.trim()),
                        method
                      );
                      if (findings.length > 0) {
                        const mapped: Record<string, GeminiBiasFinding> = {};
                        auditable.forEach((item, idx) => {
                          const hit = findings[idx];
                          if (hit) {
                            mapped[item.id] = { ...hit, question: item.text.trim() };
                          }
                        });
                        setGeminiFindingsById((prev) => ({ ...prev, ...mapped }));
                      } else {
                        setGeminiAuditError('Gemini returned no audit findings for these prompts.');
                      }
                    } catch (err) {
                      setGeminiAuditError(
                        err instanceof Error ? err.message : 'Unable to run Gemini bias audit.'
                      );
                    } finally {
                      setAuditingGemini(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50"
                >
                  {auditingGemini ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-[var(--sys-primary)]" />
                  )}
                  <span>
                    {auditingGemini
                      ? 'Auditing...'
                      : `Deep Audit ${questions.length > 1 ? `All (${nonEmptyQuestions.length})` : 'with Gemini'}`}
                  </span>
                </button>
                <span
                  className="text-xs font-mono font-semibold tabular-nums"
                  style={{
                    color:
                      overallNeutrality.status === 'biased'
                        ? 'var(--sys-danger-fg)'
                        : overallNeutrality.status === 'warning'
                        ? 'var(--sys-warning-fg)'
                        : 'var(--sys-success-fg)',
                  }}
                >
                  Avg Neutrality {overallNeutrality.score}/100
                </span>
              </div>
            </div>

            {geminiAuditError && (
              <p
                role="alert"
                className="p-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] text-xs"
                style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
              >
                {geminiAuditError}
              </p>
            )}

            {nonEmptyQuestions.length > playbook.fatigueWarningThreshold && (
              <div
                role="status"
                className="p-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2 text-xs"
                style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{playbook.fatigueWarningText}</span>
              </div>
            )}

            <div className="space-y-4">
              {questionAudits.map(({ item, audit: qAudit }, index) => {
                const gFinding = geminiFindingsById[item.id];
                const isFirst = index === 0;
                const isLast = index === questions.length - 1;
                const hasText = item.text.trim().length > 0;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`study-question-${item.id}`}
                          className="text-xs font-bold text-[var(--sys-on-surface)]"
                        >
                          {isFirst ? playbook.primaryQuestionLabel : `Question ${index + 1}`}
                        </label>
                        {isFirst && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)]">
                            Primary
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {hasText && (
                          <span
                            className="text-[11px] font-mono font-semibold tabular-nums"
                            style={{
                              color:
                                qAudit.status === 'biased'
                                  ? 'var(--sys-danger-fg)'
                                  : qAudit.status === 'warning'
                                  ? 'var(--sys-warning-fg)'
                                  : 'var(--sys-success-fg)',
                            }}
                          >
                            {qAudit.score}/100
                          </span>
                        )}
                        {questions.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isFirst}
                              onClick={() => handleMoveQuestion(index, -1)}
                              aria-label={`Move question ${index + 1} up`}
                              title="Move up"
                              className="p-1 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isLast}
                              onClick={() => handleMoveQuestion(index, 1)}
                              aria-label={`Move question ${index + 1} down`}
                              title="Move down"
                              className="p-1 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQuestion(item.id)}
                              aria-label={`Remove question ${index + 1}`}
                              title="Remove question"
                              className="p-1 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] text-[var(--sys-danger-fg)] hover:opacity-80 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <SpellCheckField
                      id={`study-question-${item.id}`}
                      multiline
                      rows={isFirst ? 3 : 2}
                      value={item.text}
                      onChange={(next) => handleUpdateQuestion(item.id, next)}
                      autoCorrectEnabled={autoCorrect}
                      placeholder={
                        isFirst
                          ? playbook.primaryQuestionPlaceholder
                          : `${playbook.followUpPlaceholderPrefix} ${index + 1}...`
                      }
                    />

                    {method === 'Usability Study' && (
                      <div className="pt-1">
                        <label
                          htmlFor={`task-outcome-${item.id}`}
                          className="block text-[11px] font-medium text-[var(--sys-on-surface-secondary)] mb-1"
                        >
                          Expected Outcome / Success Criteria (optional — shown in Task Funnel analytics)
                        </label>
                        <input
                          id={`task-outcome-${item.id}`}
                          type="text"
                          value={item.expectedOutcome ?? ''}
                          maxLength={240}
                          onChange={(e) => handleUpdateQuestionOutcome(item.id, e.target.value)}
                          placeholder="e.g. Participant locates seat proration summary without leaving Billing"
                          className="w-full h-9 px-3 text-xs sys-input"
                        />
                      </div>
                    )}

                    {/* Live Bias Audit Feedback per question */}
                    {hasText && (
                      qAudit.status === 'neutral' ? (
                        <div
                          className="px-3 py-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] flex items-center gap-2 text-xs"
                          style={{
                            backgroundColor: 'var(--sys-success-bg)',
                            color: 'var(--sys-success-fg)',
                          }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-medium">
                            {qAudit.category} — {qAudit.explanation}
                          </span>
                        </div>
                      ) : (
                        <div
                          className="p-3.5 rounded-[var(--sys-radius-sm)] border space-y-1.5"
                          style={{
                            backgroundColor:
                              qAudit.status === 'biased'
                                ? 'var(--sys-danger-bg)'
                                : 'var(--sys-warning-bg)',
                            borderColor: 'var(--sys-outline-variant)',
                          }}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle
                              className="w-4 h-4 shrink-0 mt-0.5"
                              style={{
                                color:
                                  qAudit.status === 'biased'
                                    ? 'var(--sys-danger-fg)'
                                    : 'var(--sys-warning-fg)',
                              }}
                            />
                            <div className="flex-1 space-y-1.5">
                              <p
                                className="text-xs font-semibold"
                                style={{
                                  color:
                                    qAudit.status === 'biased'
                                      ? 'var(--sys-danger-fg)'
                                      : 'var(--sys-warning-fg)',
                                }}
                              >
                                {qAudit.category}
                                {qAudit.matchedPhrase ? ` — "${qAudit.matchedPhrase}"` : ''}
                              </p>
                              <p className="text-xs text-[var(--sys-on-surface)] leading-relaxed">
                                {qAudit.explanation}
                              </p>
                              {qAudit.suggestion && (
                                <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                                    Suggested: “{qAudit.suggestion}”
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateQuestion(item.id, qAudit.suggestion!)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
                                  >
                                    <Wand2 className="w-3.5 h-3.5" />
                                    Apply Rewrite
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    )}

                    {gFinding && (
                      <div className="p-3.5 rounded-[var(--sys-radius-sm)] border border-[var(--sys-primary)] bg-[var(--sys-surface-lowest)] space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sys-primary)]">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Gemini Audit · {gFinding.category}</span>
                          </span>
                          <span className="font-mono font-bold text-[var(--sys-on-surface)] tabular-nums">
                            Score {gFinding.score}/100
                          </span>
                        </div>
                        <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                          {gFinding.explanation}
                        </p>
                        {gFinding.rewrite && (
                          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                              Gemini Rewrite: “{gFinding.rewrite}”
                            </p>
                            <button
                              type="button"
                              onClick={() => handleUpdateQuestion(item.id, gFinding.rewrite)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
                            >
                              <Wand2 className="w-3.5 h-3.5" />
                              Apply Gemini Rewrite
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Question Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={questions.length >= MAX_QUESTIONS}
                  onClick={() => handleAddQuestion()}
                  className="inline-flex items-center gap-2 min-h-[38px] px-4 py-2 text-xs font-semibold sys-btn-primary cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Question</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadStarterScript}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-semibold sys-btn-secondary cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                  <span>Load {playbook.method} Starter ({playbook.starterScript.length} Qs)</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[var(--sys-on-surface-tertiary)]">Quick add:</span>
                {playbook.quickTemplates.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    disabled={questions.length >= MAX_QUESTIONS}
                    onClick={() => handleAddQuestion(tpl.prompt)}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface-secondary)] hover:border-[var(--sys-outline)] hover:text-[var(--sys-on-surface)] cursor-pointer disabled:opacity-40"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Method-specific Step 1 configuration panels */}
            {method === 'Five-Second Test' && (
              <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[var(--sys-on-surface)]">
                      Five-Second Recall &amp; Comprehension Options
                    </p>
                    <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                      Collect structured 3-word first impressions and an optional multiple-choice recognition check after the timed reveal.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sys-on-surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fiveSecondConfig.collectImpressionWords}
                      onChange={(e) =>
                        setFiveSecondConfig((prev) => ({
                          ...prev,
                          collectImpressionWords: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[var(--sys-primary)]"
                    />
                    <span>Collect 3-word first impressions</span>
                  </label>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-[var(--sys-outline-variant)]">
                  <label className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                    Optional Recognition Check Question (Multiple Choice)
                  </label>
                  <input
                    type="text"
                    value={fiveSecondConfig.recognitionQuestion ?? ''}
                    maxLength={240}
                    onChange={(e) =>
                      setFiveSecondConfig((prev) => ({
                        ...prev,
                        recognitionQuestion: e.target.value,
                      }))
                    }
                    placeholder="e.g. Which core capability does this page primarily advertise?"
                    className="w-full h-9 px-3 text-xs sys-input"
                  />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[var(--sys-on-surface-tertiary)]">
                      <span>Answer options (mark the expected answer to score recognition accuracy)</span>
                      {(fiveSecondConfig.recognitionOptions?.length ?? 0) < 5 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFiveSecondConfig((prev) => ({
                              ...prev,
                              recognitionOptions: [...(prev.recognitionOptions ?? []), ''],
                            }))
                          }
                          className="text-[var(--sys-primary)] font-semibold hover:underline cursor-pointer"
                        >
                          + Add choice
                        </button>
                      )}
                    </div>
                    {(fiveSecondConfig.recognitionOptions ?? []).map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="five-sec-correct"
                          checked={fiveSecondConfig.correctOptionIndex === idx}
                          onChange={() =>
                            setFiveSecondConfig((prev) => ({
                              ...prev,
                              correctOptionIndex: idx,
                            }))
                          }
                          title="Mark as expected correct answer"
                          className="w-4 h-4 accent-[var(--sys-primary)] shrink-0"
                        />
                        <input
                          type="text"
                          value={opt}
                          maxLength={140}
                          onChange={(e) => {
                            const nextOpts = [...(fiveSecondConfig.recognitionOptions ?? [])];
                            nextOpts[idx] = e.target.value;
                            setFiveSecondConfig((prev) => ({
                              ...prev,
                              recognitionOptions: nextOpts,
                            }));
                          }}
                          placeholder={`Option ${idx + 1}`}
                          className="flex-1 h-8 px-2.5 text-xs sys-input"
                        />
                        {(fiveSecondConfig.recognitionOptions?.length ?? 0) > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextOpts = (fiveSecondConfig.recognitionOptions ?? []).filter(
                                (_, i) => i !== idx
                              );
                              setFiveSecondConfig((prev) => ({
                                ...prev,
                                recognitionOptions: nextOpts,
                                correctOptionIndex:
                                  prev.correctOptionIndex === idx
                                    ? -1
                                    : prev.correctOptionIndex !== undefined &&
                                        prev.correctOptionIndex > idx
                                      ? prev.correctOptionIndex - 1
                                      : prev.correctOptionIndex,
                              }));
                            }}
                            aria-label={`Remove option ${idx + 1}`}
                            className="p-1 text-[var(--sys-danger-fg)] hover:opacity-80 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {method === 'Moderated Interview' && (
              <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[var(--sys-on-surface)]">
                      Timeboxed Discussion Guide · {totalInterviewMinutes} min total
                    </p>
                    <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                      Organise live session phases and timeboxes for the Live Session Room.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => syncInterviewSectionsToQuestions(interviewSections)}
                    className="px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer"
                  >
                    Sync Guide to Bias Audit
                  </button>
                </div>

                <div className="space-y-3">
                  {interviewSections.map((sec, sIdx) => (
                    <div
                      key={sec.id}
                      className="p-3 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--sys-primary)] shrink-0">
                            {sec.phase}
                          </span>
                          <input
                            type="text"
                            value={sec.title}
                            maxLength={120}
                            onChange={(e) => {
                              const next = interviewSections.map((item, i) =>
                                i === sIdx ? { ...item, title: e.target.value } : item
                              );
                              setInterviewSections(next);
                            }}
                            className="flex-1 h-8 px-2.5 text-xs sys-input"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={sec.durationMinutes}
                            onChange={(e) => {
                              const mins = Math.min(60, Math.max(1, Number(e.target.value) || 5));
                              setInterviewSections((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, durationMinutes: mins } : item
                                )
                              );
                            }}
                            className="w-16 h-8 px-2 text-xs font-mono text-right sys-input"
                          />
                          <span className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                            min
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {sec.prompts.map((prompt, pIdx) => (
                          <div key={`${sec.id}-p-${pIdx}`} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={prompt}
                              onChange={(e) => {
                                const next = interviewSections.map((item, i) => {
                                  if (i !== sIdx) return item;
                                  const nextPrompts = [...item.prompts];
                                  nextPrompts[pIdx] = e.target.value;
                                  return { ...item, prompts: nextPrompts };
                                });
                                setInterviewSections(next);
                              }}
                              placeholder="Moderator prompt..."
                              className="flex-1 h-8 px-2.5 text-xs sys-input"
                            />
                            {sec.prompts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = interviewSections.map((item, i) =>
                                    i === sIdx
                                      ? {
                                          ...item,
                                          prompts: item.prompts.filter((_, pi) => pi !== pIdx),
                                        }
                                      : item
                                  );
                                  setInterviewSections(next);
                                }}
                                aria-label="Remove prompt"
                                className="p-1 text-[var(--sys-danger-fg)] hover:opacity-80 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                        {sec.prompts.length < 10 && (
                          <button
                            type="button"
                            onClick={() => {
                              setInterviewSections((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, prompts: [...item.prompts, ''] } : item
                                )
                              );
                            }}
                            className="text-[11px] font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                          >
                            + Add prompt to {sec.phase}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <label className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--sys-outline-variant)] cursor-pointer">
                  <div>
                    <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                      Allow async pre-session intake on participant link (/s/...)
                    </p>
                    <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                      When off (default), participants see the live interview agenda &amp; readiness check instead of a self-serve survey.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowAsyncIntake}
                    onChange={(e) => setAllowAsyncIntake(e.target.checked)}
                    className="w-4 h-4 accent-[var(--sys-primary)]"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="min-h-[40px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>Continue to Stimulus &amp; Guardrails</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Stimulus & Guardrails */}
      {step === 2 && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--sys-outline-variant)]">
            <div>
              <p className="text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                Selected Methodology: <span className="text-[var(--sys-on-surface)]">{method}</span>
              </p>
              <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] mt-0.5">
                {playbook.bestFor}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
            >
              Change method or script
            </button>
          </div>

          {method === 'Five-Second Test' && (
            <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--sys-on-surface)]">
                  Visual Exposure Duration
                </span>
                <span className="text-xs font-mono font-semibold text-[var(--sys-primary)] tabular-nums">
                  {exposureSeconds} seconds
                </span>
              </div>
              <div className="flex gap-2">
                {[3, 5, 8, 10].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setExposureSeconds(sec)}
                    className={`px-3.5 py-1.5 text-xs font-mono font-semibold rounded-[var(--sys-radius-sm)] border cursor-pointer ${
                      exposureSeconds === sec
                        ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] border-[var(--sys-primary)]'
                        : 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface-secondary)] border-[var(--sys-outline-variant)]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="p-5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sys-on-surface)]">
                <Layers className="w-4 h-4 text-[var(--sys-primary)]" />
                <span>Prototype &amp; Visual Stimulus</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={localFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLocalImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingLocalImage}
                  onClick={() => localFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50"
                >
                  {uploadingLocalImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingLocalImage ? 'Optimising…' : 'Upload Screen Image'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="url"
                value={figmaUrlInput}
                onChange={(e) => setFigmaUrlInput(e.target.value)}
                placeholder="https://www.figma.com/design/... or /proto/..."
                aria-label="Figma prototype or design URL"
                className="md:col-span-6 h-10 px-3 text-xs sys-input"
              />
              <input
                type="password"
                value={figmaTokenInput}
                onChange={(e) => setFigmaTokenInput(e.target.value)}
                placeholder="Figma PAT (optional if configured on server)"
                aria-label="Session-only Figma Personal Access Token"
                className="md:col-span-4 h-10 px-3 text-xs sys-input"
              />
              <button
                type="button"
                disabled={importingFigma || !figmaUrlInput.trim()}
                onClick={() => void handleImportFigma()}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs sys-btn-primary cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {importingFigma ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>{importingFigma ? 'Loading' : 'Import'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="stimulus-https-url"
                className="block text-[11px] font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Or paste an HTTPS prototype screenshot URL
              </label>
              <input
                id="stimulus-https-url"
                type="url"
                value={stimulusUrlInput}
                onChange={(e) => {
                  setStimulusUrlInput(e.target.value);
                  if (isSafeHttpsUrl(e.target.value)) {
                    setSelectedStimulusUrl(e.target.value.trim());
                  } else if (!e.target.value.trim()) {
                    setSelectedStimulusUrl('');
                  }
                }}
                placeholder="https://cdn.example.com/checkout-v2.png"
                className="w-full h-9 px-3 text-xs sys-input"
              />
            </div>

            {figmaError && (
              <p
                role="alert"
                className="text-xs px-3 py-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)]"
                style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
              >
                {figmaError}
              </p>
            )}

            {localPreviewUrl && uploadedImageMeta && (
              <p className="text-[11px] font-medium text-[var(--sys-success-fg)] bg-[var(--sys-success-bg)] px-3 py-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)]">
                Attached “{uploadedImageMeta.fileName}” (optimised to {uploadedImageMeta.approxKb} KB) — this image will be saved with your study and displayed across Study Insights, Preview, and the Participant Runner.
              </p>
            )}

            {figmaFrames.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                  Imported from {figmaFileName || 'Figma'} ({figmaFrames.length} frames) — select stimulus:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {figmaFrames.map((frame) => {
                    const isSelected = selectedStimulusUrl === frame.imageUrl;
                    return (
                      <button
                        key={frame.nodeId}
                        type="button"
                        onClick={() => {
                          setSelectedStimulusUrl(frame.imageUrl);
                          setStimulusUrlInput(frame.imageUrl);
                        }}
                        className={`text-left rounded-[var(--sys-radius-sm)] border overflow-hidden cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-[var(--sys-primary)] ring-2 ring-[var(--sys-primary)]/30 bg-[var(--sys-primary-container)]'
                            : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] hover:border-[var(--sys-outline)]'
                        }`}
                      >
                        <div className="aspect-[16/10] bg-black/5">
                          <img
                            src={frame.imageUrl}
                            alt={frame.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-semibold text-[var(--sys-on-surface)] truncate">
                            {frame.name}
                          </p>
                          <p className="text-[10px] text-[var(--sys-on-surface-tertiary)] truncate">
                            {frame.pageName}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              {method === 'First-Click Test' ? (
                <TargetZoneEditor
                  imageUrl={activeStimulusPreview}
                  value={firstClickTarget}
                  onChange={setFirstClickTarget}
                />
              ) : (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--sys-on-surface-secondary)]">
                      Active Stimulus Preview
                    </span>
                    <div className="flex items-center gap-3">
                      {method === 'Usability Study' && figmaEmbedPreviewUrl && (
                        <button
                          type="button"
                          onClick={() => setShowFigmaEmbedPreview((v) => !v)}
                          className="text-[11px] font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                        >
                          {showFigmaEmbedPreview
                            ? 'Show Static Screen Preview'
                            : 'Preview Interactive Figma Embed'}
                        </button>
                      )}
                      {(selectedStimulusUrl || localPreviewUrl) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStimulusUrl('');
                            setStimulusUrlInput('');
                            setLocalPreviewUrl(null);
                            setUploadedImageMeta(null);
                          }}
                          className="text-[11px] font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                        >
                          Reset to default screen
                        </button>
                      )}
                    </div>
                  </div>

                  {method === 'Usability Study' && showFigmaEmbedPreview && figmaEmbedPreviewUrl ? (
                    <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)]">
                      <iframe
                        title="Interactive Figma Prototype Preview"
                        src={figmaEmbedPreviewUrl}
                        className="w-full h-72 border-0"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/9] max-h-60 bg-[var(--sys-surface-lowest)]">
                      <img
                        src={activeStimulusPreview}
                        alt="Study prototype stimulus preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sys-on-surface)]">
              <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)]" />
              <span>Privacy & Compliance Guardrails</span>
            </div>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--sys-on-surface)]">
                  In-Buffer Privacy Shield (Face & Billing PII Masking)
                </p>
                <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                  Automatically redacts personal identifiers before video frames are written.
                </p>
              </div>
              <input
                type="checkbox"
                checked={privacyShield}
                onChange={(e) => setPrivacyShield(e.target.checked)}
                className="w-4 h-4 accent-[var(--sys-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[var(--sys-on-surface)]">
                  Audio Voice Anonymisation
                </p>
                <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                  Neutralise participant vocal timbre for external stakeholder sharing.
                </p>
              </div>
              <input
                type="checkbox"
                checked={voiceAnonymise}
                onChange={(e) => setVoiceAnonymise(e.target.checked)}
                className="w-4 h-4 accent-[var(--sys-primary)]"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>Continue to Launch</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Target Audience & Launch Summary */}
      {step === 3 && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          <div className="space-y-2">
            <label
              htmlFor="target-count"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Target Participant Quota
            </label>
            <div className="flex items-center gap-4">
              <input
                id="target-count"
                type="range"
                min={5}
                max={100}
                step={5}
                value={targetParticipants}
                onChange={(e) => setTargetParticipants(Number(e.target.value))}
                className="flex-1 accent-[var(--sys-primary)]"
              />
              <span className="font-mono text-sm font-bold text-[var(--sys-on-surface)] w-24 text-right tabular-nums">
                {targetParticipants} people
              </span>
            </div>
          </div>

          <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] divide-y divide-[var(--sys-outline-variant)] text-sm">
            <div className="p-4 flex justify-between gap-4">
              <span className="text-[var(--sys-on-surface-tertiary)]">Study Title</span>
              <span className="font-semibold text-[var(--sys-on-surface)] text-right">{name}</span>
            </div>
            <div className="p-4 flex justify-between gap-4">
              <span className="text-[var(--sys-on-surface-tertiary)]">Method</span>
              <span className="font-semibold text-[var(--sys-on-surface)]">{method}</span>
            </div>
            <div className="p-4 flex justify-between gap-4">
              <span className="text-[var(--sys-on-surface-tertiary)]">Script Neutrality</span>
              <span className="font-mono font-semibold text-[var(--sys-primary)] tabular-nums">
                {overallNeutrality.score}/100 ({overallNeutrality.category})
              </span>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--sys-on-surface-tertiary)]">Questionnaire</span>
                <span className="font-semibold text-[var(--sys-on-surface)] tabular-nums">
                  {nonEmptyQuestions.length} {nonEmptyQuestions.length === 1 ? 'question' : 'questions'}
                </span>
              </div>
              {nonEmptyQuestions.length > 0 && (
                <ol className="space-y-1 text-xs text-[var(--sys-on-surface-secondary)] list-decimal pl-4">
                  {nonEmptyQuestions.map((qText, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {qText}
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="p-4 flex justify-between gap-4">
              <span className="text-[var(--sys-on-surface-tertiary)]">Method Protocol</span>
              <span className="font-semibold text-[var(--sys-on-surface)] text-right">
                {method === 'First-Click Test'
                  ? firstClickTarget
                    ? `Target Zone "${firstClickTarget.label || 'Target'}" (${firstClickTarget.width}% × ${firstClickTarget.height}%)`
                    : 'Open click heatmap (no target box)'
                  : method === 'Five-Second Test'
                    ? `${exposureSeconds}s reveal · ${fiveSecondConfig.collectImpressionWords ? '3-word recall' : 'Open recall'}${
                        fiveSecondConfig.recognitionQuestion?.trim() ? ' + MCQ check' : ''
                      }`
                    : method === 'Usability Study'
                      ? `${nonEmptyQuestions.length} timed task${nonEmptyQuestions.length === 1 ? '' : 's'} · Completed/Give-Up + 1–7 SEQ`
                      : `${totalInterviewMinutes} min guide (${interviewSections.length} sections) · ${
                          allowAsyncIntake ? 'Async intake on' : 'Live session only'
                        }`}
              </span>
            </div>
            <div className="p-4 flex justify-between gap-4">
              <span className="text-[var(--sys-on-surface-tertiary)]">Privacy Shield</span>
              <span className="font-semibold text-[var(--sys-on-surface)]">
                {privacyShield ? 'Enabled' : 'Disabled'}
                {voiceAnonymise ? ' + Voice Masking' : ''}
              </span>
            </div>
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <span className="text-[var(--sys-on-surface-tertiary)] block">Attached Stimulus</span>
                <span className="font-semibold text-[var(--sys-on-surface)]">
                  {figmaFrames.length > 0
                    ? `Figma (${figmaFileName || 'Imported frame'})`
                    : uploadedImageMeta
                    ? `${uploadedImageMeta.fileName} (${uploadedImageMeta.approxKb} KB)`
                    : selectedStimulusUrl
                    ? 'Custom stimulus attached'
                    : 'Built-in checkout screen'}
                </span>
              </div>
              {(selectedStimulusUrl || localPreviewUrl) && (
                <img
                  src={activeStimulusPreview}
                  alt="Attached stimulus thumbnail"
                  referrerPolicy="no-referrer"
                  className="w-24 h-14 object-contain rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] shrink-0"
                />
              )}
            </div>
          </div>

          {!isDemoMode && currentUser && !currentUser.emailVerified && (
            <div
              role="alert"
              className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs"
              style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Your email address is not verified yet. Please click the verification link in your inbox (or use the banner at the top of the workspace) before publishing a study.
              </span>
            </div>
          )}

          {publishError && (
            <div
              role="alert"
              className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex items-start gap-2.5 text-xs"
              style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{publishError}</span>
            </div>
          )}

          <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={publishing}
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublish(true)}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50"
              >
                {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{publishing ? 'Publishing...' : 'Publish & Preview Runner'}</span>
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublish(false)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Publishing Study...</span>
                  </>
                ) : (
                  <>
                    <span>Publish Study</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectCreationWizard;
