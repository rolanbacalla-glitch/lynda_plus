import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import { ASSETS, type Project } from '../data/mockData';
import { METHOD_PLAYBOOK } from '../data/methodPlaybook';
import { useResearch } from '../contexts/ResearchContext';
import { isSafeFigmaUrl } from '../services/figmaService';
import { SyntheticDryRunStudio } from '../components/SyntheticDryRunStudio';

interface StudySection {
  id: string;
  type: 'five-second-exposure' | 'first-click' | 'usability-survey' | 'interview-guide' | 'survey';
  title: string;
  duration?: number;
  prompt: string;
  helperText?: string;
  image?: string;
  questionIndex?: number;
  totalQuestions?: number;
}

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

    // 1. Five-Second Test: Timed exposure -> image hidden -> recall questions
    if (method === 'Five-Second Test') {
      return [
        {
          id: 'exposure',
          type: 'five-second-exposure',
          title: `${previewStudy.name} · Timed Exposure (${exposureDuration}s)`,
          duration: exposureDuration,
          prompt: `Observe the interface carefully. It will automatically disappear after ${exposureDuration} seconds.`,
          image: stimulusImg,
        },
        ...studyQuestions.map((qText, idx): StudySection => ({
          id: `recall-${idx + 1}`,
          type: 'survey',
          title: `Recall Question ${idx + 1} of ${studyQuestions.length}`,
          prompt: qText,
          helperText: 'Screen hidden to preserve unaided first-impression memory.',
          questionIndex: idx + 1,
          totalQuestions: studyQuestions.length,
        })),
      ];
    }

    // 2. First-Click Test: Goal scenario (Q1) + click canvas -> follow-up rationale questions (Q2..Qn)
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
          prompt: studyQuestions[0] || previewStudy.objective || 'Click where you would start this task.',
          helperText: 'Click directly on the screen to record coordinates and time-to-first-click.',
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

    // 3. Moderated Interview: Structured Discussion Guide walkthrough (no forced 5s or click gate)
    if (method === 'Moderated Interview') {
      return studyQuestions.map((qText, idx): StudySection => ({
        id: `guide-${idx + 1}`,
        type: 'interview-guide',
        title: `Discussion Guide · Question ${idx + 1} of ${studyQuestions.length}`,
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

    // 4. Usability Study: Open stimulus visible alongside sequenced task & reflection questions + SEQ
    return studyQuestions.map((qText, idx): StudySection => ({
      id: `usability-${idx + 1}`,
      type: 'usability-survey',
      title: `${previewStudy.name} · Task Prompt ${idx + 1} of ${studyQuestions.length}`,
      prompt: qText,
      helperText:
        previewStudy.objective ||
        'Review the screen openly and share your honest thoughts step by step.',
      image: stimulusImg,
      questionIndex: idx + 1,
      totalQuestions: studyQuestions.length,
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
  const [rating, setRating] = useState<number>(4);
  const [isFinished, setIsFinished] = useState(false);
  const clickStartRef = useRef<number>(0);

  const navigate = useNavigate();
  const playbook = METHOD_PLAYBOOK[study.method];

  const current = sections[sectionIdx] || sections[0];
  const isExposureRunning = current.type === 'five-second-exposure' && exposureStarted && timeLeft > 0;

  useEffect(() => {
    if (current.type === 'first-click') {
      clickStartRef.current = Date.now();
    }
  }, [current.type, sectionIdx]);

  const handleNext = useCallback(() => {
    if (sectionIdx < sections.length - 1) {
      const nextIdx = sectionIdx + 1;
      const nextSection = sections[nextIdx];
      setSectionIdx(nextIdx);
      setExposureStarted(false);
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
            Simulated <span className="font-semibold text-[var(--sys-on-surface)]">{study.method}</span>{' '}
            walkthrough verified
            {clickCoords
              ? ` (First-Click at ${clickCoords.xPct}%, ${clickCoords.yPct}%${
                  firstClickSeconds !== null ? ` in ${firstClickSeconds}s` : ''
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
            onClick={() => navigate(studyId ? `/dashboard/projects/${study.id}/insights` : '/dashboard/create')}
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

      {/* First-Click Block */}
      {current.type === 'first-click' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--sys-primary)]">Goal Scenario</p>
            <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{current.prompt}</h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">{current.helperText}</p>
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
                    firstClickSeconds !== null ? ` · Time to click: ${firstClickSeconds}s` : ''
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

      {/* Usability Study Block (Open Stimulus + Sequenced Prompt + Optional SEQ on Last Step) */}
      {current.type === 'usability-survey' && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-5">
          {current.image && (
            <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/9] max-h-80 bg-[var(--sys-surface-low)]">
              <img
                src={current.image}
                alt="Usability study prototype stimulus"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
          )}
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--sys-primary)]">
              Question {current.questionIndex} of {current.totalQuestions}
            </p>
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
            placeholder="Describe what you noticed, tried, or expected..."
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
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
            >
              <span>{isLastStep ? 'Finish Study Preview' : 'Next Question'}</span>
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
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-primary)]">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                Moderator Script · Prompt {current.questionIndex} of {current.totalQuestions}
              </span>
            </p>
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
