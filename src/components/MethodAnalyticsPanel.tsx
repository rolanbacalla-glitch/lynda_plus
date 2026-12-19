import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  Flame,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  ListChecks,
  Video,
  Pencil,
  Check,
  ExternalLink,
  Layers,
} from 'lucide-react';
import {
  ASSETS,
  type ClickTargetZone,
  type FiveSecondConfig,
  type InterviewSection,
  type Project,
  type StudyResponse,
  type UsabilityTaskItem,
} from '../data/mockData';
import {
  computeMedian,
  computeRecallWordFrequency,
  extractFirstClickSeconds,
  isClickInsideTargetZone,
} from '../utils/methodConfigUtils';
import { buildFigmaEmbedUrl, isSafeFigmaUrl } from '../services/figmaService';
import { isSafeStimulusImageUrl } from '../services/stimulusImageService';
import { TargetZoneEditor } from './TargetZoneEditor';

interface MethodAnalyticsPanelProps {
  project: Project;
  responses: StudyResponse[];
  onUpdateMethodConfig?: (patch: {
    firstClickTarget?: ClickTargetZone | null;
    fiveSecondConfig?: FiveSecondConfig | null;
    usabilityTasks?: UsabilityTaskItem[];
    interviewSections?: InterviewSection[];
    allowAsyncIntake?: boolean;
  }) => Promise<void>;
  onOpenLiveSession?: () => void;
}

export const MethodAnalyticsPanel: React.FC<MethodAnalyticsPanelProps> = ({
  project,
  responses,
  onUpdateMethodConfig,
  onOpenLiveSession,
}) => {
  const [clickOverlayMode, setClickOverlayMode] = useState<'heatmap' | 'pins'>('heatmap');
  const [editingTargetZone, setEditingTargetZone] = useState(false);
  const [draftTargetZone, setDraftTargetZone] = useState<ClickTargetZone | null>(
    project.firstClickTarget ?? null
  );
  const [savingTargetZone, setSavingTargetZone] = useState(false);
  const [targetZoneError, setTargetZoneError] = useState<string | null>(null);
  const [showFigmaEmbed, setShowFigmaEmbed] = useState(false);

  const stimulusUrl =
    project.stimulusImageUrl &&
    (isSafeStimulusImageUrl(project.stimulusImageUrl) || project.stimulusImageUrl.startsWith('blob:'))
      ? project.stimulusImageUrl
      : ASSETS.checkoutUi;
  const safeFigmaUrl = isSafeFigmaUrl(project.figmaUrl) ? project.figmaUrl : undefined;
  const canEditMethodConfig = Boolean(onUpdateMethodConfig) && project.status !== 'Completed';

  // --- First-Click metrics ---
  const firstClickStats = useMemo(() => {
    const pinned = responses.filter((r) => r.clickX >= 0 && r.clickY >= 0);
    const zone = project.firstClickTarget;
    const clickPoints = pinned.map((r, idx) => {
      const hit =
        zone != null
          ? isClickInsideTargetZone(r.clickX, r.clickY, zone)
          : typeof r.hitTargetZone === 'boolean'
            ? r.hitTargetZone
            : undefined;
      const secs = extractFirstClickSeconds(r);
      return {
        id: r.id,
        index: idx + 1,
        x: r.clickX,
        y: r.clickY,
        hit,
        secs,
        source: r.source,
      };
    });
    const hits = clickPoints.filter((p) => p.hit === true).length;

    const timingSamples = clickPoints
      .map((p) => p.secs)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const medianSec = computeMedian(timingSamples);
    const hitRate =
      zone && pinned.length > 0 ? Math.round((hits / pinned.length) * 100) : null;

    return {
      totalClicks: pinned.length,
      hits,
      misses: pinned.length - hits,
      hitRate,
      medianSec,
      clickPoints,
    };
  }, [responses, project.firstClickTarget]);

  // --- Five-Second metrics ---
  const fiveSecondStats = useMemo(() => {
    const recallWords = computeRecallWordFrequency(responses);
    const avgClarity =
      responses.length > 0
        ? Number(
            (
              responses.reduce((acc, r) => acc + Math.min(5, Math.max(1, r.confidence || 0)), 0) /
              responses.length
            ).toFixed(1)
          )
        : null;

    const cfg = project.fiveSecondConfig;
    const options = cfg?.recognitionOptions ?? [];
    const answeredMcq = responses.filter(
      (r) =>
        typeof r.recognitionChoiceIndex === 'number' &&
        r.recognitionChoiceIndex >= 0 &&
        r.recognitionChoiceIndex < options.length
    );

    const optionCounts = options.map((label, idx) => {
      const count = answeredMcq.filter((r) => r.recognitionChoiceIndex === idx).length;
      return {
        index: idx,
        label,
        count,
        pct: answeredMcq.length > 0 ? Math.round((count / answeredMcq.length) * 100) : 0,
        isCorrect: cfg?.correctOptionIndex === idx,
      };
    });

    const correctCount =
      cfg?.correctOptionIndex !== undefined && cfg.correctOptionIndex >= 0
        ? answeredMcq.filter((r) => r.recognitionChoiceIndex === cfg.correctOptionIndex).length
        : null;
    const recognitionAccuracy =
      correctCount !== null && answeredMcq.length > 0
        ? Math.round((correctCount / answeredMcq.length) * 100)
        : null;

    return {
      recallWords,
      avgClarity,
      optionCounts,
      answeredMcqCount: answeredMcq.length,
      recognitionAccuracy,
    };
  }, [responses, project.fiveSecondConfig]);

  // --- Usability Study task funnel ---
  const usabilityStats = useMemo(() => {
    const definedTasks: UsabilityTaskItem[] =
      project.usabilityTasks && project.usabilityTasks.length > 0
        ? project.usabilityTasks
        : (project.questions && project.questions.length > 0
            ? project.questions
            : project.primaryQuestion
              ? [project.primaryQuestion]
              : []
          ).map((q, idx) => ({ id: `task-${idx + 1}`, scenario: q }));

    const allTaskResults = responses.flatMap((r) => r.taskResults ?? []);

    const perTask = definedTasks.map((task, idx) => {
      const matching = allTaskResults.filter(
        (tr) => tr.taskId === task.id || tr.taskId === `task-${idx + 1}`
      );
      const completed = matching.filter((tr) => tr.status === 'completed').length;
      const gaveUp = matching.filter((tr) => tr.status === 'gave_up').length;
      const attempts = matching.length;
      const completionRate = attempts > 0 ? Math.round((completed / attempts) * 100) : null;
      const avgDurationSec =
        attempts > 0
          ? Math.round(matching.reduce((s, tr) => s + tr.durationSec, 0) / attempts)
          : null;
      const avgSeq =
        attempts > 0
          ? Number((matching.reduce((s, tr) => s + tr.seq, 0) / attempts).toFixed(1))
          : null;

      return {
        task,
        index: idx + 1,
        attempts,
        completed,
        gaveUp,
        completionRate,
        avgDurationSec,
        avgSeq,
      };
    });

    const totalAttempts = allTaskResults.length;
    const totalCompleted = allTaskResults.filter((tr) => tr.status === 'completed').length;
    const overallSuccessRate =
      totalAttempts > 0 ? Math.round((totalCompleted / totalAttempts) * 100) : null;
    const overallAvgSeq =
      totalAttempts > 0
        ? Number((allTaskResults.reduce((s, tr) => s + tr.seq, 0) / totalAttempts).toFixed(1))
        : responses.length > 0
          ? Number(
              (responses.reduce((s, r) => s + (r.confidence || 0), 0) / responses.length).toFixed(1)
            )
          : null;
    const overallAvgDuration =
      totalAttempts > 0
        ? Math.round(allTaskResults.reduce((s, tr) => s + tr.durationSec, 0) / totalAttempts)
        : null;

    return {
      perTask,
      totalAttempts,
      overallSuccessRate,
      overallAvgSeq,
      overallAvgDuration,
    };
  }, [project.usabilityTasks, project.questions, project.primaryQuestion, responses]);

  // --- Moderated Interview discussion guide ---
  const interviewStats = useMemo(() => {
    const sections = project.interviewSections ?? [];
    const totalMinutes = sections.reduce((sum, s) => sum + s.durationMinutes, 0);
    const totalPrompts = sections.reduce((sum, s) => sum + s.prompts.length, 0);
    return { sections, totalMinutes, totalPrompts };
  }, [project.interviewSections]);

  const handleSaveTargetZone = async () => {
    if (!onUpdateMethodConfig || project.status === 'Completed') return;
    setSavingTargetZone(true);
    setTargetZoneError(null);
    try {
      await onUpdateMethodConfig({ firstClickTarget: draftTargetZone });
      setEditingTargetZone(false);
    } catch (err) {
      setTargetZoneError(
        err instanceof Error
          ? err.message
          : 'Unable to save target zone changes right now. Please try again.'
      );
    } finally {
      setSavingTargetZone(false);
    }
  };

  // =========================================================================
  // 1. FIRST-CLICK TEST ANALYTICS
  // =========================================================================
  if (project.method === 'First-Click Test') {
    return (
      <section className="rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-primary)]">
              <Crosshair className="w-3.5 h-3.5" />
              <span>First-Click Spatial Analysis</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--sys-on-surface)] mt-0.5">
              Click Heatmap & Target Accuracy
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!editingTargetZone && (
              <div className="inline-flex rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline)] bg-[var(--sys-surface-low)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setClickOverlayMode('heatmap')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--sys-radius-xs)] font-medium transition-colors ${
                    clickOverlayMode === 'heatmap'
                      ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                      : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  Heat Density
                </button>
                <button
                  type="button"
                  onClick={() => setClickOverlayMode('pins')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--sys-radius-xs)] font-medium transition-colors ${
                    clickOverlayMode === 'pins'
                      ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                      : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Numbered Pins
                </button>
              </div>
            )}

            {canEditMethodConfig && !editingTargetZone && (
              <button
                type="button"
                onClick={() => {
                  setTargetZoneError(null);
                  setDraftTargetZone(project.firstClickTarget ?? null);
                  setEditingTargetZone(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline)] text-xs font-medium text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                {project.firstClickTarget ? 'Edit Target Zone' : 'Set Target Zone'}
              </button>
            )}
          </div>
        </div>

        {targetZoneError && (
          <div
            role="alert"
            className="p-3 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-xs"
            style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
          >
            {targetZoneError}
          </div>
        )}

        {/* Clean 3-column KPI strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-[var(--sys-outline-variant)] py-4">
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Target Hit Accuracy</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {firstClickStats.hitRate !== null ? `${firstClickStats.hitRate}%` : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {project.firstClickTarget
                ? `${firstClickStats.hits} hit · ${firstClickStats.misses} outside "${project.firstClickTarget.label || 'Target Zone'}"`
                : 'Define a target zone to score hit accuracy'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Median Time to First Click</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {firstClickStats.medianSec !== null ? `${firstClickStats.medianSec}s` : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {firstClickStats.medianSec !== null
                ? firstClickStats.medianSec <= 5
                  ? 'Fast visual discovery (under 5s)'
                  : 'Elevated search hesitation (> 5s)'
                : 'Awaiting timed click responses'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Pinned Click Samples</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {firstClickStats.totalClicks}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {responses.length} total study responses logged
            </p>
          </div>
        </div>

        {editingTargetZone ? (
          <div className="space-y-3">
            <TargetZoneEditor
              imageUrl={stimulusUrl}
              value={draftTargetZone}
              onChange={setDraftTargetZone}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTargetZone(false)}
                className="px-3 py-1.5 rounded-[var(--sys-radius-sm)] text-xs font-medium text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-low)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingTargetZone}
                onClick={() => void handleSaveTargetZone()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-primary)] text-[var(--sys-on-primary)] text-xs font-medium hover:opacity-95 disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                {savingTargetZone ? 'Saving...' : 'Save Target Zone'}
              </button>
            </div>
          </div>
        ) : (
          <div className="relative w-full overflow-hidden rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)]">
            <img
              src={stimulusUrl}
              alt={project.name}
              className="w-full max-h-[420px] object-contain block"
            />

            {/* Target Zone Overlay */}
            {project.firstClickTarget && (
              <div
                style={{
                  left: `${project.firstClickTarget.x}%`,
                  top: `${project.firstClickTarget.y}%`,
                  width: `${project.firstClickTarget.width}%`,
                  height: `${project.firstClickTarget.height}%`,
                }}
                className="absolute border-2 border-dashed border-[var(--sys-success-fg)] bg-[var(--sys-success-bg)]/25 pointer-events-none"
              >
                <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-success-fg)] text-white text-[10px] font-semibold whitespace-nowrap">
                  {project.firstClickTarget.label || 'Target Zone'}
                </span>
              </div>
            )}

            {/* Heat Density Overlay */}
            {clickOverlayMode === 'heatmap' &&
              firstClickStats.clickPoints.map((pt) => (
                <div
                  key={pt.id}
                  style={{
                    left: `${pt.x}%`,
                    top: `${pt.y}%`,
                    width: '88px',
                    height: '88px',
                    transform: 'translate(-50%, -50%)',
                    background:
                      pt.hit === true
                        ? 'radial-gradient(circle, rgba(22,163,74,0.62) 0%, rgba(22,163,74,0.28) 38%, rgba(22,163,74,0) 72%)'
                        : 'radial-gradient(circle, rgba(220,38,38,0.68) 0%, rgba(217,119,6,0.34) 38%, rgba(217,119,6,0) 72%)',
                  }}
                  title={`Click #${pt.index} (${pt.x}%, ${pt.y}%)${pt.secs != null ? ` · ${pt.secs}s` : ''}`}
                  className="absolute rounded-full pointer-events-none mix-blend-multiply dark:mix-blend-screen"
                />
              ))}

            {/* Numbered Pins Overlay */}
            {clickOverlayMode === 'pins' &&
              firstClickStats.clickPoints.map((pt) => (
                <div
                  key={pt.id}
                  style={{
                    left: `${pt.x}%`,
                    top: `${pt.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  title={`Click #${pt.index} · (${pt.x}%, ${pt.y}%)${pt.secs != null ? ` · ${pt.secs}s` : ''}${
                    pt.hit === true ? ' · Inside target' : pt.hit === false ? ' · Outside target' : ''
                  }`}
                  className={`absolute w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shadow-md ring-2 ring-white ${
                    pt.hit === true
                      ? 'bg-[var(--sys-success-fg)]'
                      : pt.hit === false
                        ? 'bg-[var(--sys-danger-fg)]'
                        : 'bg-[var(--sys-primary)]'
                  }`}
                >
                  {pt.index}
                </div>
              ))}
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // 2. FIVE-SECOND TEST ANALYTICS
  // =========================================================================
  if (project.method === 'Five-Second Test') {
    const cfg = project.fiveSecondConfig;
    const maxCount = fiveSecondStats.recallWords[0]?.count ?? 1;

    return (
      <section className="rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-primary)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Five-Second First-Impression Recall · {project.exposureSeconds ?? 5}s exposure</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--sys-on-surface)] mt-0.5">
              Impression Word Cloud & Recognition Check
            </h2>
          </div>
        </div>

        {/* Clean 3-column KPI strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-[var(--sys-outline-variant)] py-4">
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">First-Impression Clarity</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {fiveSecondStats.avgClarity !== null ? `${fiveSecondStats.avgClarity} / 5` : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Mean comprehension score across {responses.length} participant
              {responses.length === 1 ? '' : 's'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
              {fiveSecondStats.recognitionAccuracy !== null
                ? 'Recognition Accuracy'
                : 'Distinct Recall Terms'}
            </p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {fiveSecondStats.recognitionAccuracy !== null
                ? `${fiveSecondStats.recognitionAccuracy}%`
                : fiveSecondStats.recallWords.length}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {fiveSecondStats.recognitionAccuracy !== null
                ? `Correctly identified across ${fiveSecondStats.answeredMcqCount} MCQ answers`
                : 'Unique first-impression keywords recalled'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Top Recalled Term</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 capitalize truncate">
              {fiveSecondStats.recallWords[0]?.word ?? '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {fiveSecondStats.recallWords[0]
                ? `Mentioned by ${fiveSecondStats.recallWords[0].pct}% of participants`
                : 'Awaiting participant recall responses'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Weighted Recall Word Cloud + Frequency Bars */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-[var(--sys-on-surface)]">
              Unaided Recall Frequency
            </h3>
            {fiveSecondStats.recallWords.length === 0 ? (
              <p className="text-xs text-[var(--sys-on-surface-tertiary)] py-4">
                No first-impression words captured yet. Share the study link or run Preview to collect 3-word recall impressions.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 py-2 border-b border-[var(--sys-outline-variant)]">
                  {fiveSecondStats.recallWords.slice(0, 14).map((item) => {
                    const ratio = item.count / Math.max(1, maxCount);
                    const fontSize =
                      ratio >= 0.85
                        ? 'text-xl font-bold text-[var(--sys-primary)]'
                        : ratio >= 0.55
                          ? 'text-base font-semibold text-[var(--sys-on-surface)]'
                          : 'text-xs font-medium text-[var(--sys-on-surface-secondary)]';
                    return (
                      <span key={item.word} className={`${fontSize} capitalize`}>
                        {item.word}
                        <span className="text-[10px] font-mono text-[var(--sys-on-surface-tertiary)] ml-1">
                          {item.count}
                        </span>
                      </span>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {fiveSecondStats.recallWords.slice(0, 6).map((item) => (
                    <div key={item.word} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium capitalize text-[var(--sys-on-surface)]">
                          {item.word}
                        </span>
                        <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                          {item.pct}% ({item.count})
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, item.pct)}%` }}
                          className="h-full rounded-full bg-[var(--sys-primary)]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Recognition MCQ Breakdown */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-[var(--sys-on-surface)]">
              Recognition Comprehension Check
            </h3>
            {cfg?.recognitionQuestion && fiveSecondStats.optionCounts.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs font-medium text-[var(--sys-on-surface-secondary)]">
                  {cfg.recognitionQuestion}
                </p>
                <div className="space-y-2.5">
                  {fiveSecondStats.optionCounts.map((opt) => (
                    <div key={opt.index} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 text-[var(--sys-on-surface)] font-medium">
                          {opt.isCorrect && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--sys-success-fg)] shrink-0" />
                          )}
                          <span>{opt.label}</span>
                        </span>
                        <span className="font-mono text-[var(--sys-on-surface-tertiary)] shrink-0">
                          {opt.pct}% ({opt.count})
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
                        <div
                          style={{ width: `${opt.pct}%` }}
                          className={`h-full rounded-full ${
                            opt.isCorrect
                              ? 'bg-[var(--sys-success-fg)]'
                              : 'bg-[var(--sys-on-surface-quaternary)]'
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--sys-on-surface-tertiary)] py-4">
                No multiple-choice recognition question configured for this Five-Second Test. You can add one when composing new Five-Second studies.
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // 3. USABILITY STUDY ANALYTICS
  // =========================================================================
  if (project.method === 'Usability Study') {
    const embedUrl = buildFigmaEmbedUrl(project.figmaUrl);

    return (
      <section className="rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-primary)]">
              <ListChecks className="w-3.5 h-3.5" />
              <span>Usability Task Funnel & SEQ Benchmark</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--sys-on-surface)] mt-0.5">
              Task Completion, Time-on-Task & Ease (1–7 SEQ)
            </h2>
          </div>

          {embedUrl && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFigmaEmbed((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline)] text-xs font-medium text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)]"
              >
                <Layers className="w-3.5 h-3.5" />
                {showFigmaEmbed ? 'Hide Interactive Prototype' : 'Inspect Interactive Prototype'}
              </button>
              {safeFigmaUrl && (
                <a
                  href={safeFigmaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sys-primary)] hover:underline"
                >
                  Figma
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Clean 3-column KPI strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-[var(--sys-outline-variant)] py-4">
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Task Completion Rate</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {usabilityStats.overallSuccessRate !== null
                ? `${usabilityStats.overallSuccessRate}%`
                : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {usabilityStats.totalAttempts > 0
                ? `Across ${usabilityStats.totalAttempts} recorded task attempts`
                : 'Awaiting structured task attempts'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Mean Single Ease (SEQ)</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {usabilityStats.overallAvgSeq !== null ? `${usabilityStats.overallAvgSeq} / 7` : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              {usabilityStats.overallAvgSeq !== null
                ? usabilityStats.overallAvgSeq >= 5.5
                  ? 'Above 5.5 UX ease benchmark'
                  : 'Below 5.5 benchmark — friction detected'
                : 'Industry benchmark: 5.5 / 7'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Avg Time on Task</p>
            <p className="text-2xl font-semibold text-[var(--sys-on-surface)] mt-0.5 tabular-nums">
              {usabilityStats.overallAvgDuration !== null
                ? `${usabilityStats.overallAvgDuration}s`
                : '—'}
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Mean elapsed time per task step
            </p>
          </div>
        </div>

        {showFigmaEmbed && embedUrl && (
          <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline)] bg-[var(--sys-surface-low)]">
            <iframe
              title={`${project.name} Figma Prototype`}
              src={embedUrl}
              className="w-full h-[380px] border-0"
              allowFullScreen
            />
          </div>
        )}

        {/* Per-task breakdown rows */}
        <div className="divide-y divide-[var(--sys-outline-variant)]">
          {usabilityStats.perTask.map((row) => {
            const seqColor =
              row.avgSeq === null
                ? 'text-[var(--sys-on-surface-tertiary)]'
                : row.avgSeq >= 5.5
                  ? 'text-[var(--sys-success-fg)]'
                  : row.avgSeq >= 4.0
                    ? 'text-[var(--sys-warning-fg)]'
                    : 'text-[var(--sys-danger-fg)]';
            return (
              <div
                key={row.task.id}
                className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-mono font-semibold text-[var(--sys-primary)]">
                      T{row.index}
                    </span>
                    <p className="text-sm font-medium text-[var(--sys-on-surface)]">
                      {row.task.scenario}
                    </p>
                  </div>
                  {row.task.expectedOutcome && (
                    <p className="text-xs text-[var(--sys-on-surface-tertiary)] pl-6">
                      Success criteria: {row.task.expectedOutcome}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-5 pl-6 md:pl-0 shrink-0 text-xs">
                  <div className="w-32">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[var(--sys-on-surface-secondary)]">Success</span>
                      <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                        {row.completionRate !== null ? `${row.completionRate}%` : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
                      <div
                        style={{ width: `${row.completionRate ?? 0}%` }}
                        className={`h-full rounded-full ${
                          (row.completionRate ?? 0) >= 75
                            ? 'bg-[var(--sys-success-fg)]'
                            : (row.completionRate ?? 0) >= 50
                              ? 'bg-[var(--sys-warning-fg)]'
                              : 'bg-[var(--sys-danger-fg)]'
                        }`}
                      />
                    </div>
                    {row.attempts > 0 && (
                      <div className="flex items-center gap-2 text-[10px] text-[var(--sys-on-surface-tertiary)] mt-1">
                        <span className="inline-flex items-center gap-0.5">
                          <CheckCircle2 className="w-2.5 h-2.5 text-[var(--sys-success-fg)]" />
                          {row.completed}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <XCircle className="w-2.5 h-2.5 text-[var(--sys-danger-fg)]" />
                          {row.gaveUp} gave up
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="text-right min-w-[60px]">
                    <p className="text-[10px] text-[var(--sys-on-surface-tertiary)]">Avg Time</p>
                    <p className="font-mono font-semibold text-[var(--sys-on-surface)] mt-0.5">
                      {row.avgDurationSec !== null ? `${row.avgDurationSec}s` : '—'}
                    </p>
                  </div>

                  <div className="text-right min-w-[64px]">
                    <p className="text-[10px] text-[var(--sys-on-surface-tertiary)]">Mean SEQ</p>
                    <p className={`font-mono font-semibold mt-0.5 ${seqColor}`}>
                      {row.avgSeq !== null ? `${row.avgSeq} / 7` : '—'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // =========================================================================
  // 4. MODERATED INTERVIEW DISCUSSION GUIDE & LIVE ROOM LAUNCHER
  // =========================================================================
  return (
    <section className="rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] p-5 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--sys-primary)]">
            <Video className="w-3.5 h-3.5" />
            <span>
              Moderated Interview Guide ·{' '}
              {project.allowAsyncIntake ? 'Pre-session intake enabled' : 'Live moderated protocol'}
            </span>
          </div>
          <h2 className="text-lg font-semibold text-[var(--sys-on-surface)] mt-0.5">
            Timeboxed Discussion Guide ({interviewStats.totalMinutes || 30} min planned)
          </h2>
        </div>

        {onOpenLiveSession && (
          <button
            type="button"
            onClick={onOpenLiveSession}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[var(--sys-radius-sm)] bg-[var(--sys-primary)] text-[var(--sys-on-primary)] text-xs font-semibold hover:opacity-95 transition-opacity"
          >
            <Video className="w-3.5 h-3.5" />
            Open Live Session Room
          </button>
        )}
      </div>

      {interviewStats.sections.length > 0 ? (
        <div className="divide-y divide-[var(--sys-outline-variant)] border-t border-[var(--sys-outline-variant)]">
          {interviewStats.sections.map((section) => (
            <div key={section.id} className="py-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--sys-primary)]">
                    {section.phase}
                  </span>
                  <span className="text-sm font-medium text-[var(--sys-on-surface)]">
                    · {section.title}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                  <Clock className="w-3 h-3" />
                  {section.durationMinutes} min · {section.prompts.length} prompt
                  {section.prompts.length === 1 ? '' : 's'}
                </span>
              </div>
              <ul className="space-y-1 pl-4 list-disc text-xs text-[var(--sys-on-surface-secondary)]">
                {section.prompts.map((prompt, idx) => (
                  <li key={`${section.id}-p-${idx}`}>{prompt}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[var(--sys-on-surface-tertiary)] border-t border-[var(--sys-outline-variant)] pt-4">
          This interview uses a flat question script ({project.questions?.length ?? 1} prompts). Launch the Live Session Room for live note-taking with text PII scrubbing, bias alerts, and timestamped clips.
        </p>
      )}
    </section>
  );
};
