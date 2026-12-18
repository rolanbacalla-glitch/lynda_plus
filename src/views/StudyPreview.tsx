import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  ExternalLink,
  MessageSquare,
  RotateCcw,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { ASSETS, type Project, type UsabilityTaskItem } from '../data/mockData';
import { METHOD_PLAYBOOK } from '../data/methodPlaybook';
import { useResearch } from '../contexts/ResearchContext';
import { buildFigmaEmbedUrl, isSafeFigmaUrl } from '../services/figmaService';
import { isClickInsideTargetZone } from '../utils/methodConfigUtils';
import { SyntheticDryRunStudio } from '../components/SyntheticDryRunStudio';

interface StudySection {
  id: string;
  type:
    | 'five-second-exposure'
    | 'five-second-structured'
    | 'first-click'
    | 'usability-task'
    | 'interview-guide'
    | 'survey';
  title: string;
  duration?: number;
  prompt: string;
  helperText?: string;
  expectedOutcome?: string;
  phaseLabel?: string;
  durationMinutes?: number;
  image?: string;
  questionIndex?: number;
  totalQuestions?: number;
}

const formatTimer = (secs: number): string => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const StudyPreview: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { projects } = useResearch();

  const studyId = searchParams.get('study');
  const activeStudy = useMemo(
    () => (studyId ? projects.find((p) => p.id === studyId) || null : null),
    [projects, studyId]
  );

  const previewStudy = useMemo<Project>(
    () =>
      activeStudy ??
      projects[0] ?? {
        id: 'preview_default',
        name: 'Checkout Impression & First-Click Preview',
        method: 'Usability Study',
        status: 'Draft',
        participants: 0,
        targetParticipants: 25,
        timeToInsight: '—',
        neutralityScore: 94,
        completionRate: 0,
        lastUpdated: 'Preview',
        objective: 'Evaluate initial checkout comprehension and payment CTA discoverability.',
        primaryQuestion: 'What stood out most about the checkout screen you just viewed?',
      },
    [activeStudy, projects]
  );

  const sections = useMemo<StudySection[]>(() => {
    const stimulusImg = previewStudy.stimulusImageUrl || ASSETS.checkoutUi;
    const exposureDuration = previewStudy.exposureSeconds || 5;
    const studyQuestions =
      previewStudy.questions && previewStudy.questions.length > 0
        ? previewStudy.questions.map((q) => q.trim()).filter(Boolean)
        : previewStudy.primaryQuestion
          ? [previewStudy.primaryQuestion]
          : ['Walk us through anything that felt unclear or unexpected during this test.'];

    const method = previewStudy.method;

    // 1. Five-Second Test: Timed exposure -> 3-word impression & optional MCQ -> recall questions
    if (method === 'Five-Second Test') {
      const cfg = previewStudy.fiveSecondConfig;
      const hasStructuredStep =
        cfg?.collectImpressionWords !== false ||
        Boolean(cfg?.recognitionQuestion && (cfg.recognitionOptions?.length ?? 0) >= 2);
      const list: StudySection[] = [
        {
          id: 'exposure',
          type: 'five-second-exposure',
          title: `${previewStudy.name} · Timed Exposure (${exposureDuration}s)`,
          duration: exposureDuration,
          prompt: `Observe the interface carefully. It will automatically disappear after ${exposureDuration} seconds.`,
          image: stimulusImg,
        },
      ];
      if (hasStructuredStep) {
        list.push({
          id: 'five-sec-structured',
          type: 'five-second-structured',
          title: 'First-Impression Words & Recognition Check',
          prompt: 'Capture immediate 3-word associations and recognition while memory is fresh.',
          helperText: 'Screen hidden to preserve unaided first-impression memory.',
        });
      }
      studyQuestions.forEach((qText, idx) => {
        list.push({
          id: `recall-${idx + 1}`,
          type: 'survey',
          title: `Recall Question ${idx + 1} of ${studyQuestions.length}`,
          prompt: qText,
          helperText: 'Screen hidden to preserve unaided first-impression memory.',
          questionIndex: idx + 1,
          totalQuestions: studyQuestions.length,
        });
      });
      return list;
    }

    // 2. First-Click Test: Goal scenario (Q1) + click canvas -> follow-up rationale questions
    if (method === 'First-Click Test') {
      const followUps =
        studyQuestions.length > 1
          ? studyQuestions.slice(1)
          : ['What led you to click there, and what did you expect to see next?'];

      return [
        {
          id: 'first-click-task',
          type: 'first-click',
          title: `${previewStudy.name} · First-Click Task`,
          prompt:
            studyQuestions[0] || previewStudy.objective || 'Click where you would start this task.',
          helperText:
            'Click directly on the screen to record coordinates, target hit accuracy, and time-to-first-click.',
          image: stimulusImg,
        },
        ...followUps.map((qText, idx): StudySection => ({
          id: `fc-q-${idx + 1}`,
          type: 'survey',
          title: `Follow-Up Question ${idx + 1} of ${followUps.length}`,
          prompt: qText,
          helperText: 'Explore the participant’s mental model immediately after their first click.',
          questionIndex: idx + 1,
          totalQuestions: followUps.length,
        })),
      ];
    }

    // 3. Moderated Interview: Sectioned Timeboxed Discussion Guide
    if (method === 'Moderated Interview') {
      if (previewStudy.interviewSections && previewStudy.interviewSections.length > 0) {
        const items: StudySection[] = [];
        const total = previewStudy.interviewSections.reduce(
          (sum, s) => sum + s.prompts.length,
          0
        );
        let runningIdx = 0;
        previewStudy.interviewSections.forEach((sec) => {
          sec.prompts.forEach((p) => {
            runningIdx += 1;
            items.push({
              id: `${sec.id}-${runningIdx}`,
              type: 'interview-guide',
              title: `${sec.phase} · ${sec.title}`,
              phaseLabel: sec.phase,
              durationMinutes: sec.durationMinutes,
              prompt: p,
              helperText:
                sec.phase === 'Warm-up'
                  ? 'Build rapport and anchor the conversation in a real recent workflow.'
                  : 'Keep follow-up probes neutral ("Tell me more about that", "What did you expect?").',
              image: previewStudy.stimulusImageUrl ? stimulusImg : undefined,
              questionIndex: runningIdx,
              totalQuestions: total,
            });
          });
        });
        if (items.length > 0) return items;
      }

      return studyQuestions.map((qText, idx): StudySection => ({
        id: `guide-${idx + 1}`,
        type: 'interview-guide',
        title: `Discussion Guide · Prompt ${idx + 1} of ${studyQuestions.length}`,
        prompt: qText,
        helperText:
          idx === 0
            ? 'Warm-up / opening prompt. Encourage the participant to recount a real recent example.'
            : 'Keep follow-up probes neutral ("Tell me more about that", "What did you expect?").',
        image: previewStudy.stimulusImageUrl ? stimulusImg : undefined,
        questionIndex: idx + 1,
        totalQuestions: studyQuestions.length,
      }));
    }

    // 4. Usability Study: Interactive Task Mode with Completed/Give-Up + 1-7 SEQ per task
    const tasks: UsabilityTaskItem[] =
      previewStudy.usabilityTasks && previewStudy.usabilityTasks.length > 0
        ? previewStudy.usabilityTasks
        : studyQuestions.map((scenario, idx) => ({
            id: `task-${idx + 1}`,
            scenario,
          }));

    return tasks.map((task, idx): StudySection => ({
      id: task.id,
      type: 'usability-task',
      title: `${previewStudy.name} · Task ${idx + 1} of ${tasks.length}`,
      prompt: task.scenario,
      expectedOutcome: task.expectedOutcome,
      helperText:
        previewStudy.objective ||
        'Interact with the prototype, mark whether you completed the task, and rate task ease (1–7 SEQ).',
      image: stimulusImg,
      questionIndex: idx + 1,
      totalQuestions: tasks.length,
    }));
  }, [previewStudy]);

  const figmaUrl = isSafeFigmaUrl(previewStudy.figmaUrl) ? previewStudy.figmaUrl : undefined;

  return (
    <StudyPreviewRunner
      key={`${previewStudy.id}-${previewStudy.method}-${sections.length}`}
      studyId={studyId}
      study={previewStudy}
      figmaUrl={figmaUrl}
      sections={sections}
    />
  );
};

interface StudyPreviewRunnerProps {
  studyId: string | null;
  study: Project;
  figmaUrl?: string;
  sections: StudySection[];
}

const StudyPreviewRunner: React.FC<StudyPreviewRunnerProps> = ({
  studyId,
  study,
  figmaUrl,
  sections,
}) => {
  const [sectionIdx, setSectionIdx] = useState(0);
  const [showSyntheticDryRun, setShowSyntheticDryRun] = useState(false);
  const [exposureStarted, setExposureStarted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(() =>
    sections[0]?.type === 'five-second-exposure' ? sections[0].duration || 5 : 0
  );
  const [surveyAnswersById, setSurveyAnswersById] = useState<Record<string, string>>({});
  const [clickCoords, setClickCoords] = useState<{ xPct: number; yPct: number } | null>(null);
  const [firstClickSeconds, setFirstClickSeconds] = useState<number | null>(null);
  const [showTargetOverlay, setShowTargetOverlay] = useState(false);

  // Five-Second structured preview state
  const [impressionWords, setImpressionWords] = useState<[string, string, string]>(['', '', '']);
  const [recognitionChoice, setRecognitionChoice] = useState<number | null>(null);

  // Usability per-task preview state
  const [taskStatusById, setTaskStatusById] = useState<Record<string, 'completed' | 'gave_up'>>({});
  const [taskSeqById, setTaskSeqById] = useState<Record<string, number>>({});
  const [taskElapsedSec, setTaskElapsedSec] = useState(0);

  const [rating, setRating] = useState<number>(4);
  const [isFinished, setIsFinished] = useState(false);
  const clickStartRef = useRef<number>(0);

  const navigate = useNavigate();
  const playbook = METHOD_PLAYBOOK[study.method];
  const figmaEmbedUrl = useMemo(() => buildFigmaEmbedUrl(figmaUrl), [figmaUrl]);

  const current = sections[sectionIdx] || sections[0];
  const isExposureRunning =
    current.type === 'five-second-exposure' && exposureStarted && timeLeft > 0;

  useEffect(() => {
    if (current.type === 'first-click') {
      clickStartRef.current = Date.now();
    }
  }, [current.type, sectionIdx]);

  useEffect(() => {
    if (current.type !== 'usability-task' || isFinished) return;
    const interval = window.setInterval(() => {
      setTaskElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [current.type, sectionIdx, isFinished]);

  const handleNext = useCallback(() => {
    if (sectionIdx < sections.length - 1) {
      const nextIdx = sectionIdx + 1;
      const nextSection = sections[nextIdx];
      setSectionIdx(nextIdx);
      setExposureStarted(false);
      setTaskElapsedSec(0);
      setTimeLeft(nextSection.type === 'five-second-exposure' ? nextSection.duration || 5 : 0);
    } else {
      setIsFinished(true);
    }
  }, [sectionIdx, sections]);

  useEffect(() => {
    if (!isExposureRunning) return;
    const timer = window.setTimeout(() => {
      const next = Math.max(0, timeLeft - 1);
      setTimeLeft(next);
      if (next === 0) {
        handleNext();
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isExposureRunning, timeLeft, handleNext]);

  const handleFirstClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.min(100, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.min(100, Math.max(0, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setClickCoords({ xPct, yPct });
    setFirstClickSeconds(
      Math.max(0.1, Math.round(((Date.now() - clickStartRef.current) / 1000) * 10) / 10)
    );
  };

  const clickHitResult =
    clickCoords && study.firstClickTarget
      ? isClickInsideTargetZone(clickCoords.xPct, clickCoords.yPct, study.firstClickTarget)
      : null;

  if (isFinished) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-8 text-center space-y-5">
          <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: 'var(--sys-success-fg)' }} />
          <h1 className="text-2xl font-bold text-[var(--sys-on-surface)]">Study Preview Complete</h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
            Simulated <span className="font-semibold text-[var(--sys-on-surface)]">{study.method}</span>{' '}
            walkthrough verified
            {clickCoords
              ? ` (First-Click at ${clickCoords.xPct}%, ${clickCoords.yPct}%${
                  firstClickSeconds !== null ? ` in ${firstClickSeconds}s` : ''
                }${
                  clickHitResult === true
                    ? ' · Inside target zone'
                    : clickHitResult === false
                      ? ' · Outside target zone'
                      : ''
                })`
              : ''}
            .
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setSectionIdx(0);
                setExposureStarted(false);
                setTimeLeft(
                  sections[0]?.type === 'five-second-exposure' ? sections[0].duration || 5 : 0
                );
                setSurveyAnswersById({});
                setClickCoords(null);
                setFirstClickSeconds(null);
                setImpressionWords(['', '', '']);
                setRecognitionChoice(null);
                setTaskStatusById({});
                setTaskSeqById({});
                setTaskElapsedSec(0);
                setRating(4);
                setIsFinished(false);
              }}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Run Again</span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigate(studyId ? `/dashboard/projects/${study.id}/insights` : '/dashboard')
              }
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>{studyId ? 'Return to Study Insights' : 'Return to Overview'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isLastStep = sectionIdx === sections.length - 1;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Runner Progress Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--sys-outline-variant)]">
        <div className="space-y-1">
          <p className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
            {study.method} · Step {sectionIdx + 1} of {sections.length} · Participant Preview
          </p>
          <h1 className="text-lg font-bold text-[var(--sys-on-surface)]">{current.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSyntheticDryRun((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs cursor-pointer ${
              showSyntheticDryRun ? 'sys-btn-primary' : 'sys-btn-secondary'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{showSyntheticDryRun ? 'Back to Preview' : 'AI Dry-Run'}</span>
          </button>
          {study.method === 'Moderated Interview' && study.id !== 'preview_default' && (
            <button
              type="button"
              onClick={() => navigate(`/dashboard/projects/${study.id}/session`)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs sys-btn-primary cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Open Live Session Room</span>
            </button>
          )}
          {figmaUrl && study.method !== 'Five-Second Test' && (
            <a
              href={figmaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs sys-btn-secondary no-underline"
            >
              <span>Open in Figma</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() =>
              navigate(studyId ? `/dashboard/projects/${study.id}/insights` : '/dashboard/create')
            }
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs sys-btn-secondary cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Preview</span>
          </button>
        </div>
      </div>

      {showSyntheticDryRun && (
        <div className="rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-canvas)] p-5">
          <SyntheticDryRunStudio study={study} compact />
        </div>
      )}

      {/* Five-Second Exposure Gate & Countdown */}
      {current.type === 'five-second-exposure' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          {!exposureStarted ? (
            <div className="max-w-lg mx-auto py-8 text-center space-y-5">
              <div className="w-12 h-12 mx-auto rounded-full bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] flex items-center justify-center">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">
                  Ready for the {current.duration || 5}-second view?
                </h2>
                <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                  You will see an interface for exactly{' '}
                  <strong className="text-[var(--sys-on-surface)]">
                    {current.duration || 5} seconds
                  </strong>
                  . After the timer ends, the image will hide completely so we can capture your
                  unaided first impression.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTimeLeft(current.duration || 5);
                  setExposureStarted(true);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 text-sm sys-btn-primary cursor-pointer"
              >
                <span>Reveal Screen ({current.duration || 5}s)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--sys-on-surface-secondary)] font-medium">
                  Observe the interface carefully — questions appear once hidden
                </span>
                <span className="font-mono font-bold text-[var(--sys-primary)] tabular-nums">
                  {timeLeft}s remaining
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--sys-surface-low)] overflow-hidden">
                <div
                  className="h-full bg-[var(--sys-primary)] transition-all duration-1000 ease-linear"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (timeLeft / (current.duration || 5)) * 100)
                    )}%`,
                  }}
                />
              </div>
              <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-video bg-[var(--sys-surface-low)]">
                <img
                  src={current.image}
                  alt="Five-second visual stimulus"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Five-Second Structured 3-Word & MCQ Step */}
      {current.type === 'five-second-structured' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--sys-primary)]">
              Unaided Recall Phase · Screen Hidden
            </p>
            <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.title}</h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">{current.helperText}</p>
          </div>

          {study.fiveSecondConfig?.collectImpressionWords !== false && (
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
                    placeholder={`Word ${idx + 1}`}
                    className="h-10 px-3 text-sm sys-input"
                  />
                ))}
              </div>
            </div>
          )}

          {study.fiveSecondConfig?.recognitionQuestion &&
            (study.fiveSecondConfig.recognitionOptions?.length ?? 0) >= 2 && (
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[var(--sys-on-surface)]">
                  {study.fiveSecondConfig.recognitionQuestion}
                </p>
                <div className="space-y-2">
                  {study.fiveSecondConfig.recognitionOptions?.map((opt, idx) => {
                    const selected = recognitionChoice === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setRecognitionChoice(idx)}
                        className={`w-full text-left rounded-[var(--sys-radius-sm)] border px-4 py-3 text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          selected
                            ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] font-semibold'
                            : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)]'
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

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setSectionIdx(0);
                setExposureStarted(false);
                setTimeLeft(sections[0]?.duration || 5);
              }}
              className="text-xs font-semibold text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
            >
              Preview-only: Replay {sections[0]?.duration || 5}s stimulus
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>Continue to Recall Questions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* First-Click Block */}
      {current.type === 'first-click' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--sys-primary)]">Goal Scenario</p>
              <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">{current.helperText}</p>
            </div>
            {study.firstClickTarget && (
              <button
                type="button"
                onClick={() => setShowTargetOverlay((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showTargetOverlay ? 'Hide Target Zone' : 'Preview Target Zone'}</span>
              </button>
            )}
          </div>

          <div
            onClick={handleFirstClick}
            className="relative rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline)] aspect-video cursor-crosshair bg-[var(--sys-surface-low)]"
          >
            <img
              src={current.image}
              alt="First-click task target"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain select-none pointer-events-none"
            />
            {showTargetOverlay && study.firstClickTarget && (
              <div
                style={{
                  left: `${study.firstClickTarget.x}%`,
                  top: `${study.firstClickTarget.y}%`,
                  width: `${study.firstClickTarget.width}%`,
                  height: `${study.firstClickTarget.height}%`,
                }}
                className="absolute border-2 border-dashed border-[var(--sys-success-fg)] bg-[var(--sys-success-bg)]/35 pointer-events-none"
              >
                <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[var(--sys-success-fg)] text-white text-[10px] font-semibold">
                  {study.firstClickTarget.label || 'Target Zone'}
                </span>
              </div>
            )}
            {clickCoords && (
              <div
                style={{ left: `${clickCoords.xPct}%`, top: `${clickCoords.yPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-white bg-[var(--sys-primary)] shadow-md"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
              {clickCoords
                ? `Click recorded at X: ${clickCoords.xPct}%, Y: ${clickCoords.yPct}%${
                    firstClickSeconds !== null ? ` · ${firstClickSeconds}s` : ''
                  }${
                    clickHitResult === true
                      ? ' · Inside target zone'
                      : clickHitResult === false
                        ? ' · Outside target zone'
                        : ''
                  }`
                : 'Awaiting first click on screen...'}
            </span>
            <button
              type="button"
              disabled={!clickCoords}
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-40"
            >
              <span>Continue to Follow-Up</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Usability Study Interactive Task Block */}
      {current.type === 'usability-task' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--sys-primary)]">
                Usability Task {current.questionIndex} of {current.totalQuestions}
              </p>
              <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
              {current.expectedOutcome && (
                <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                  Researcher success criteria (hidden from participants): {current.expectedOutcome}
                </p>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--sys-on-surface-secondary)] tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
              {formatTimer(taskElapsedSec)}
            </span>
          </div>

          {figmaEmbedUrl ? (
            <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)]">
              <iframe
                title={`${study.name} Interactive Figma Prototype`}
                src={figmaEmbedUrl}
                className="w-full h-[360px] border-0"
                allowFullScreen
              />
            </div>
          ) : (
            current.image && (
              <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/9] max-h-80 bg-[var(--sys-surface-low)]">
                <img
                  src={current.image}
                  alt="Usability study prototype stimulus"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            )
          )}

          {/* Completed vs. Give Up */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                setTaskStatusById((prev) => ({ ...prev, [current.id]: 'completed' }))
              }
              className={`flex items-center justify-center gap-2 min-h-[42px] rounded-[var(--sys-radius-sm)] border px-4 py-2 text-xs font-semibold cursor-pointer ${
                taskStatusById[current.id] === 'completed'
                  ? 'border-[var(--sys-success-fg)] bg-[var(--sys-success-bg)] text-[var(--sys-success-fg)]'
                  : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Completed Task</span>
            </button>
            <button
              type="button"
              onClick={() => setTaskStatusById((prev) => ({ ...prev, [current.id]: 'gave_up' }))}
              className={`flex items-center justify-center gap-2 min-h-[42px] rounded-[var(--sys-radius-sm)] border px-4 py-2 text-xs font-semibold cursor-pointer ${
                taskStatusById[current.id] === 'gave_up'
                  ? 'border-[var(--sys-danger-fg)] bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)]'
                  : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)]'
              }`}
            >
              <XCircle className="w-4 h-4" />
              <span>Couldn&apos;t Complete (Give Up)</span>
            </button>
          </div>

          {/* 1-7 Single Ease Question */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--sys-on-surface)]">
                Single Ease Question (SEQ) — How easy was this task?
              </span>
              <span className="font-mono text-[var(--sys-primary)] font-semibold tabular-nums">
                {taskSeqById[current.id] ?? 5} / 7
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((v) => {
                const active = (taskSeqById[current.id] ?? 5) === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTaskSeqById((prev) => ({ ...prev, [current.id]: v }))}
                    className={`h-9 w-9 rounded-[var(--sys-radius-xs)] border text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] border-[var(--sys-primary)]'
                        : 'bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)] border-[var(--sys-outline-variant)]'
                    }`}
                  >
                    {v}
                  </button>
                );
              })}
              <span className="text-[11px] text-[var(--sys-on-surface-tertiary)] ml-2">
                1 = Very Difficult · 7 = Very Easy
              </span>
            </div>
          </div>

          <textarea
            rows={3}
            value={surveyAnswersById[current.id] || ''}
            onChange={(e) =>
              setSurveyAnswersById((prev) => ({ ...prev, [current.id]: e.target.value }))
            }
            placeholder="Optional task reflection note..."
            className="w-full p-3.5 text-sm sys-input resize-none"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>{isLastStep ? 'Finish Study Preview' : 'Next Task'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Moderated Interview Discussion Guide Preview */}
      {current.type === 'interview-guide' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          {current.image && (
            <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/9] max-h-72 bg-[var(--sys-surface-low)]">
              <img
                src={current.image}
                alt="Interview discussion stimulus"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--sys-primary)]">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>
                  {current.phaseLabel ? `${current.phaseLabel} · ` : ''}Moderator Script · Prompt{' '}
                  {current.questionIndex} of {current.totalQuestions}
                </span>
              </p>
              {current.durationMinutes && (
                <span className="inline-flex items-center gap-1 font-mono text-[var(--sys-on-surface-tertiary)]">
                  <Clock className="w-3 h-3" />
                  {current.durationMinutes} min timebox
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
            {current.helperText && (
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">{current.helperText}</p>
            )}
          </div>

          <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2">
            <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
              Neutral Think-Aloud Probes (NN/g Aligned)
            </p>
            <ul className="space-y-1 text-xs text-[var(--sys-on-surface-secondary)] list-disc pl-4">
              {playbook.moderatorProbes.map((probe, idx) => (
                <li key={idx}>“{probe}”</li>
              ))}
            </ul>
          </div>

          <textarea
            rows={3}
            value={surveyAnswersById[current.id] || ''}
            onChange={(e) =>
              setSurveyAnswersById((prev) => ({ ...prev, [current.id]: e.target.value }))
            }
            placeholder="Practice notes or expected participant themes..."
            className="w-full p-4 text-sm sys-input resize-none"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>{isLastStep ? 'Complete Guide Preview' : 'Next Guide Question'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Open Survey / Recall Block (Five-Second Recall & First-Click Follow-Up) */}
      {current.type === 'survey' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <div className="space-y-1">
            {study.method === 'Five-Second Test' && (
              <p className="text-xs font-semibold text-[var(--sys-primary)]">
                Unaided Recall Phase · Screen Hidden
              </p>
            )}
            <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
            {current.helperText && (
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">{current.helperText}</p>
            )}
          </div>

          <textarea
            rows={4}
            value={surveyAnswersById[current.id] || ''}
            onChange={(e) =>
              setSurveyAnswersById((prev) => ({ ...prev, [current.id]: e.target.value }))
            }
            placeholder={
              study.method === 'Five-Second Test'
                ? 'Write what you remember from the brief view...'
                : 'Share your feedback...'
            }
            className="w-full p-4 text-sm sys-input resize-none"
          />

          {isLastStep && (
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--sys-on-surface)]">
                  {playbook.ratingLabel}
                </span>
                <span className="font-mono text-[var(--sys-primary)] font-semibold tabular-nums">
                  {rating}/5
                </span>
              </div>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setRating(v)}
                    className={`h-9 w-9 rounded-[var(--sys-radius-xs)] border text-xs font-semibold cursor-pointer ${
                      rating === v
                        ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] border-[var(--sys-primary)]'
                        : 'bg-[var(--sys-surface-low)] text-[var(--sys-on-surface)] border-[var(--sys-outline-variant)]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
                <span className="text-[11px] text-[var(--sys-on-surface-tertiary)] ml-2">
                  1 = {playbook.ratingLowLabel} · 5 = {playbook.ratingHighLabel}
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            {study.method === 'Five-Second Test' ? (
              <button
                type="button"
                onClick={() => {
                  setSectionIdx(0);
                  setExposureStarted(false);
                  setTimeLeft(sections[0]?.duration || 5);
                }}
                className="text-xs font-semibold text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
              >
                Preview-only: Replay {sections[0]?.duration || 5}s stimulus
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>{isLastStep ? 'Submit Study Preview' : 'Next Question'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudyPreview;
