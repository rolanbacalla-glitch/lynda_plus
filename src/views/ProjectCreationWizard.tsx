import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  ImagePlus,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { auditResearchQuestion } from '../data/biasAnalyzer';
import {
  auditQuestionsWithGemini,
  type GeminiBiasFinding,
} from '../services/biasAuditService';
import { useResearch } from '../contexts/ResearchContext';
import { useAuth } from '../hooks/useAuth';
import { ASSETS, type StudyMethod } from '../data/mockData';
import {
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

const METHODS: { value: StudyMethod; desc: string }[] = [
  { value: 'Moderated Interview', desc: 'Live video session with Privacy Shield and transcript guidance.' },
  { value: 'First-Click Test', desc: 'Measure navigation accuracy and first-click coordinates on mockups.' },
  { value: 'Five-Second Test', desc: 'Timed first-impression recall to test messaging and visual hierarchy.' },
  { value: 'Usability Study', desc: 'Multi-task walkthrough combining screen behaviour and open feedback.' },
];

const ProjectCreationWizard: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('Workspace Billing Clarity Audit');
  const [objective, setObjective] = useState(
    'Validate whether returning admins understand seat proration before confirming an annual upgrade.'
  );
  const [method, setMethod] = useState<StudyMethod>('Usability Study');
  const [question, setQuestion] = useState(
    'Explain how much you enjoyed reviewing the new subscription checkout screen.'
  );
  const [exposureSeconds, setExposureSeconds] = useState(5);
  const [targetParticipants, setTargetParticipants] = useState(25);
  const [privacyShield, setPrivacyShield] = useState(true);
  const [voiceAnonymise, setVoiceAnonymise] = useState(false);
  const [autoCorrect, setAutoCorrect] = useState(true);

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

  const [geminiFinding, setGeminiFinding] = useState<GeminiBiasFinding | null>(null);
  const [auditingGemini, setAuditingGemini] = useState(false);
  const [geminiAuditError, setGeminiAuditError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const { addProject } = useResearch();
  const { isDemoMode, currentUser } = useAuth();
  const navigate = useNavigate();

  const audit = useMemo(() => auditResearchQuestion(question), [question]);

  const activeStimulusPreview =
    selectedStimulusUrl ||
    localPreviewUrl ||
    (isSafeHttpsUrl(stimulusUrlInput) ? stimulusUrlInput.trim() : '') ||
    ASSETS.checkoutUi;

  const handleImportFigma = async () => {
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

    try {
      const created = await addProject({
        name: name.trim() || 'Untitled Research Study',
        method,
        status: 'Live',
        participants: 0,
        targetParticipants,
        timeToInsight: 'Pending',
        neutralityScore:
          geminiFinding && geminiFinding.question === question.trim()
            ? Math.max(0, Math.min(100, Math.round(geminiFinding.score)))
            : audit.score,
        completionRate: 0,
        objective: objective.trim(),
        primaryQuestion: question.trim(),
        stimulusImageUrl: resolvedStimulus || undefined,
        figmaUrl: isSafeFigmaUrl(figmaUrlInput) ? figmaUrlInput.trim() : undefined,
        exposureSeconds,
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
            { num: 1 as const, label: '01. Objective & Bias Audit' },
            { num: 2 as const, label: '02. Method & Guardrails' },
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

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="primary-question"
                className="text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Primary Research Question
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={auditingGemini || question.trim().length < 8}
                  onClick={async () => {
                    if (isDemoMode) {
                      setGeminiAuditError(
                        'Demo Preview uses instant local bias rules. Sign in with Google to run server-side Gemini deep audits.'
                      );
                      return;
                    }
                    setAuditingGemini(true);
                    setGeminiAuditError(null);
                    try {
                      const findings = await auditQuestionsWithGemini([question]);
                      if (findings[0]) {
                        setGeminiFinding({ ...findings[0], question: question.trim() });
                      } else {
                        setGeminiAuditError('Gemini returned no audit findings for this prompt.');
                      }
                    } catch (err) {
                      setGeminiAuditError(
                        err instanceof Error ? err.message : 'Unable to run Gemini bias audit.'
                      );
                    } finally {
                      setAuditingGemini(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50"
                >
                  {auditingGemini ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-[var(--sys-primary)]" />
                  )}
                  <span>{auditingGemini ? 'Auditing...' : 'Deep Audit with Gemini'}</span>
                </button>
                <span
                  className="text-xs font-mono font-semibold tabular-nums"
                  style={{
                    color:
                      audit.status === 'biased'
                        ? 'var(--sys-danger-fg)'
                        : audit.status === 'warning'
                        ? 'var(--sys-warning-fg)'
                        : 'var(--sys-success-fg)',
                  }}
                >
                  Neutrality {audit.score}/100
                </span>
              </div>
            </div>
            <SpellCheckField
              id="primary-question"
              multiline
              rows={3}
              value={question}
              onChange={(next) => {
                setQuestion(next);
                setGeminiAuditError(null);
              }}
              autoCorrectEnabled={autoCorrect}
              placeholder="Write your main participant prompt..."
            />

            {/* Live Bias Audit Feedback */}
            <div
              className="p-4 rounded-[var(--sys-radius-md)] border space-y-2"
              style={{
                backgroundColor:
                  audit.status === 'biased'
                    ? 'var(--sys-danger-bg)'
                    : audit.status === 'warning'
                    ? 'var(--sys-warning-bg)'
                    : 'var(--sys-success-bg)',
                borderColor: 'var(--sys-outline-variant)',
              }}
            >
              <div className="flex items-start gap-3">
                {audit.status === 'neutral' ? (
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: 'var(--sys-success-fg)' }}
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{
                      color:
                        audit.status === 'biased' ? 'var(--sys-danger-fg)' : 'var(--sys-warning-fg)',
                    }}
                  />
                )}
                <div className="flex-1 space-y-1.5">
                  <p
                    className="text-xs font-semibold"
                    style={{
                      color:
                        audit.status === 'biased'
                          ? 'var(--sys-danger-fg)'
                          : audit.status === 'warning'
                          ? 'var(--sys-warning-fg)'
                          : 'var(--sys-success-fg)',
                    }}
                  >
                    {audit.category}
                    {audit.matchedPhrase ? ` — "${audit.matchedPhrase}"` : ''}
                  </p>
                  <p className="text-xs text-[var(--sys-on-surface)] leading-relaxed">
                    {audit.explanation}
                  </p>
                  {audit.suggestion && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                        Suggested: “{audit.suggestion}”
                      </p>
                      <button
                        type="button"
                        onClick={() => setQuestion(audit.suggestion!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        Apply Rewrite
                      </button>
                    </div>
                  )}
                </div>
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

            {geminiFinding && (
              <div className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-primary)] bg-[var(--sys-surface-low)] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sys-primary)]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Gemini Methodology Audit · {geminiFinding.category}</span>
                  </span>
                  <span className="font-mono font-bold text-[var(--sys-on-surface)] tabular-nums">
                    Score {geminiFinding.score}/100
                  </span>
                </div>
                <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                  {geminiFinding.explanation}
                </p>
                {geminiFinding.rewrite && (
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                      Gemini Rewrite: “{geminiFinding.rewrite}”
                    </p>
                    <button
                      type="button"
                      onClick={() => setQuestion(geminiFinding.rewrite)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Apply Gemini Rewrite
                    </button>
                  </div>
                )}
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
              <span>Continue to Method</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Methodology & Guardrails */}
      {step === 2 && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
              Select Primary Methodology
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {METHODS.map((item) => {
                const active = method === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setMethod(item.value)}
                    className={`text-left p-4 rounded-[var(--sys-radius-md)] border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                        : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:border-[var(--sys-outline)]'
                    }`}
                  >
                    <p className="text-sm font-semibold">{item.value}</p>
                    <p className="text-xs opacity-80 mt-1 leading-relaxed">{item.desc}</p>
                  </button>
                );
              })}
            </div>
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

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--sys-on-surface-secondary)]">
                  Active Stimulus Preview
                </span>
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
              <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/9] max-h-60 bg-[var(--sys-surface-lowest)]">
                <img
                  src={activeStimulusPreview}
                  alt="Study prototype stimulus preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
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
                {audit.score}/100 ({audit.category})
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
