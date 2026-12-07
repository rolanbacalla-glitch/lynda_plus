import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bot, CheckCircle2, ExternalLink, RotateCcw, X } from 'lucide-react';
import { ASSETS, type Project } from '../data/mockData';
import { useResearch } from '../contexts/ResearchContext';
import { isSafeFigmaUrl } from '../services/figmaService';
import { SyntheticDryRunStudio } from '../components/SyntheticDryRunStudio';

interface StudySection {
  id: string;
  type: 'five-second' | 'first-click' | 'survey';
  title: string;
  duration?: number;
  prompt: string;
  image?: string;
}

const PREVIEW_SECTIONS: StudySection[] = [
  {
    id: '1',
    type: 'five-second',
    title: 'Initial Impression (Five-Second Test)',
    duration: 5,
    prompt: 'What stood out most about the checkout screen you just viewed?',
    image: ASSETS.checkoutUi,
  },
  {
    id: '2',
    type: 'first-click',
    title: 'Navigation Task (First-Click Test)',
    prompt: 'Click where you would confirm your subscription total and complete payment.',
    image: ASSETS.checkoutUi,
  },
  {
    id: '3',
    type: 'survey',
    title: 'Open Reflection',
    prompt: 'Walk us through anything that felt unclear or unexpected during this test.',
  },
];

const StudyPreview: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { projects } = useResearch();

  const studyId = searchParams.get('study');
  const activeStudy = useMemo(
    () => (studyId ? projects.find((p) => p.id === studyId) || null : null),
    [projects, studyId]
  );

  const sections = useMemo<StudySection[]>(() => {
    if (!activeStudy) return PREVIEW_SECTIONS;
    const stimulusImg = activeStudy.stimulusImageUrl || ASSETS.checkoutUi;
    const exposureDuration = activeStudy.exposureSeconds || 5;
    const isFirstClickOnly = activeStudy.method === 'First-Click Test';
    const studyQuestions =
      activeStudy.questions && activeStudy.questions.length > 0
        ? activeStudy.questions
        : activeStudy.primaryQuestion
        ? [activeStudy.primaryQuestion]
        : ['Walk us through anything that felt unclear or unexpected during this test.'];

    const questionSections: StudySection[] = studyQuestions.map((qText, idx) => ({
      id: `q-${idx + 1}`,
      type: 'survey',
      title:
        studyQuestions.length > 1
          ? `Question ${idx + 1} of ${studyQuestions.length}`
          : 'Open Reflection',
      prompt: qText,
    }));

    if (isFirstClickOnly) {
      return [
        {
          id: '1',
          type: 'first-click',
          title: `${activeStudy.name} (${activeStudy.method})`,
          prompt:
            activeStudy.objective ||
            studyQuestions[0] ||
            'Click where you would proceed next in this workflow.',
          image: stimulusImg,
        },
        ...questionSections,
      ];
    }
    return [
      {
        id: '1',
        type: 'five-second',
        title: `${activeStudy.name} (${activeStudy.method})`,
        duration: exposureDuration,
        prompt:
          studyQuestions[0] ||
          'What stood out most about the screen or concept you just viewed?',
        image: stimulusImg,
      },
      {
        id: '2',
        type: 'first-click',
        title: `Task Flow — ${activeStudy.name}`,
        prompt:
          activeStudy.objective ||
          'Click where you would proceed next in this workflow.',
        image: stimulusImg,
      },
      ...(studyQuestions.length > 1 ? questionSections.slice(1) : questionSections),
    ];
  }, [activeStudy]);

  const figmaUrl = isSafeFigmaUrl(activeStudy?.figmaUrl) ? activeStudy?.figmaUrl : undefined;

  const previewStudy = useMemo<Project>(
    () =>
      activeStudy ??
      projects[0] ?? {
        id: 'preview_default',
        name: 'Checkout Impression & First-Click Preview',
        method: 'Five-Second Test',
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

  return (
    <StudyPreviewRunner
      key={studyId || 'default'}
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
  const [timeLeft, setTimeLeft] = useState(() =>
    sections[0]?.type === 'five-second' ? sections[0].duration || 5 : 0
  );
  const [recallText, setRecallText] = useState('');
  const [surveyAnswersById, setSurveyAnswersById] = useState<Record<string, string>>({});
  const [clickCoords, setClickCoords] = useState<{ xPct: number; yPct: number } | null>(null);
  const [isFinished, setIsFinished] = useState(false);

  const navigate = useNavigate();

  const current = sections[sectionIdx] || sections[0];
  const showStimulus = current.type === 'five-second' && timeLeft > 0;

  useEffect(() => {
    if (!showStimulus) return;
    const timer = window.setTimeout(() => {
      setTimeLeft((t) => Math.max(0, t - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [showStimulus, timeLeft]);

  const handleNext = useCallback(() => {
    if (sectionIdx < sections.length - 1) {
      const nextIdx = sectionIdx + 1;
      const nextSection = sections[nextIdx];
      setSectionIdx(nextIdx);
      setTimeLeft(nextSection.type === 'five-second' ? nextSection.duration || 5 : 0);
    } else {
      setIsFinished(true);
    }
  }, [sectionIdx, sections]);

  const handleFirstClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setClickCoords({ xPct, yPct });
  };

  if (isFinished) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-8 text-center space-y-5">
          <CheckCircle2
            className="w-10 h-10 mx-auto"
            style={{ color: 'var(--sys-success-fg)' }}
          />
          <h1 className="text-2xl font-bold text-[var(--sys-on-surface)]">Study Preview Complete</h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
            Your simulated participant responses
            {clickCoords ? ` (including First-Click at ${clickCoords.xPct}%, ${clickCoords.yPct}%)` : ''} have been verified.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setSectionIdx(0);
                setTimeLeft(sections[0]?.type === 'five-second' ? sections[0].duration || 5 : 0);
                setRecallText('');
                setSurveyAnswersById({});
                setClickCoords(null);
                setIsFinished(false);
              }}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Run Again</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>Return to Overview</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Runner Progress Header */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--sys-outline-variant)]">
        <div className="space-y-1">
          <p className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
            Step {sectionIdx + 1} of {sections.length} · Participant Preview Mode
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
          {figmaUrl && (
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
            onClick={() => navigate(studyId ? '/dashboard' : '/dashboard/create')}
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

      {/* Five-Second Block */}
      {current.type === 'five-second' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
          {showStimulus ? (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--sys-on-surface-secondary)]">
                  Observe the interface carefully
                </span>
                <span className="font-mono font-bold text-[var(--sys-primary)] tabular-nums">
                  {timeLeft}s remaining
                </span>
              </div>
              <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-video bg-[var(--sys-surface-low)]">
                <img
                  src={current.image}
                  alt="Five-second visual stimulus"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          ) : (
            <div className="max-w-xl mx-auto space-y-5 py-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--sys-primary)]">Recall Phase</p>
                <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
              </div>
              <textarea
                rows={4}
                value={recallText}
                onChange={(e) => setRecallText(e.target.value)}
                placeholder="Write what you remember..."
                className="w-full p-4 text-sm sys-input resize-none"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setTimeLeft(current.duration || 5)}
                  className="text-xs font-semibold text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                >
                  Replay {current.duration || 5}s stimulus
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
                >
                  <span>Next Task</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* First-Click Block */}
      {current.type === 'first-click' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              Click directly on the prototype below to record your first-click coordinate.
            </p>
          </div>

          <div
            onClick={handleFirstClick}
            className="relative rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline)] aspect-video cursor-crosshair bg-[var(--sys-surface-low)]"
          >
            <img
              src={current.image}
              alt="First-click task target"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none pointer-events-none"
            />
            {clickCoords && (
              <div
                style={{ left: `${clickCoords.xPct}%`, top: `${clickCoords.yPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-white bg-[var(--sys-primary)] shadow-md"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
              {clickCoords
                ? `Recorded click at X: ${clickCoords.xPct}%, Y: ${clickCoords.yPct}%`
                : 'Awaiting click on image...'}
            </span>
            <button
              type="button"
              disabled={!clickCoords}
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-40"
            >
              <span>Continue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Open Survey Block */}
      {current.type === 'survey' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
          <textarea
            rows={4}
            value={surveyAnswersById[current.id] || ''}
            onChange={(e) =>
              setSurveyAnswersById((prev) => ({ ...prev, [current.id]: e.target.value }))
            }
            placeholder="Share your feedback..."
            className="w-full p-4 text-sm sys-input resize-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>
                {sectionIdx < sections.length - 1 ? 'Next Question' : 'Submit Study Preview'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudyPreview;
