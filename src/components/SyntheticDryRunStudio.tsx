import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Edit3,
  FlaskConical,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { useSyntheticLab } from '../hooks/useSyntheticLab';
import { isSafeStimulusImageUrl } from '../services/stimulusImageService';
import type { Project } from '../data/mockData';
import type {
  PersonaSkepticism,
  PersonaTechComfort,
  PredictedOutcome,
  SyntheticDryRunRecord,
  SyntheticPersona,
  SyntheticSeverity,
} from '../services/syntheticPersonaService';

interface SyntheticDryRunStudioProps {
  study?: Project;
  compact?: boolean;
  onRunCompleted?: (run: SyntheticDryRunRecord) => void;
}

interface PersonaDraft {
  id: string;
  basePresetId: string;
  isPreset: boolean;
  name: string;
  role: string;
  age: number;
  techComfort: PersonaTechComfort;
  skepticism: PersonaSkepticism;
  domainContext: string;
  goals: string;
  painPoints: string;
  accessibilityNeeds: string;
  customInstructions: string;
}

const EMPTY_DRAFT: PersonaDraft = {
  id: '',
  basePresetId: '',
  isPreset: false,
  name: '',
  role: '',
  age: 36,
  techComfort: 'Moderate',
  skepticism: 'Medium',
  domainContext: '',
  goals: '',
  painPoints: '',
  accessibilityNeeds: '',
  customInstructions: '',
};

function outcomeTone(outcome: PredictedOutcome): string {
  if (outcome === 'Completed Smoothly') {
    return 'bg-[var(--sys-success-bg)] text-[var(--sys-success-fg)] border border-[var(--sys-outline-variant)]';
  }
  if (outcome === 'Likely Drop-Off') {
    return 'bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)] border border-[var(--sys-outline-variant)]';
  }
  return 'bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)] border border-[var(--sys-outline-variant)]';
}

function severityTone(severity: SyntheticSeverity): string {
  if (severity === 'Critical') {
    return 'bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)]';
  }
  if (severity === 'Positive') {
    return 'bg-[var(--sys-success-bg)] text-[var(--sys-success-fg)]';
  }
  return 'bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)]';
}

export const SyntheticDryRunStudio: React.FC<SyntheticDryRunStudioProps> = ({
  study,
  compact = false,
  onRunCompleted,
}) => {
  const { projects, workspaceSettings } = useResearch();
  const {
    personas,
    runs,
    isRunning,
    error,
    setError,
    isCloudSynced,
    hasCustomizedPresets,
    savePersona,
    deletePersona,
    resetAllPresets,
    runDryRun,
    deleteRun,
  } = useSyntheticLab();

  const [selectedStudyId, setSelectedStudyId] = useState<string>('');
  const [selectedPersonaIds, setSelectedPersonaIds] = useState<string[] | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Persona editor modal state
  const [editingDraft, setEditingDraft] = useState<PersonaDraft | null>(null);
  const [isSavingPersona, setIsSavingPersona] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Inline confirmations (never window.confirm)
  const [confirmDeletePersonaId, setConfirmDeletePersonaId] = useState<string | null>(null);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const activeStudy = useMemo<Project | undefined>(() => {
    if (study) return study;
    if (selectedStudyId) {
      const found = projects.find((p) => p.id === selectedStudyId);
      if (found) return found;
    }
    return projects[0];
  }, [study, selectedStudyId, projects]);

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(personas.map((p) => p.id));
    if (selectedPersonaIds !== null) {
      const filtered = selectedPersonaIds.filter((id) => validIds.has(id));
      if (filtered.length > 0) return filtered.slice(0, 4);
    }
    return personas.slice(0, 3).map((p) => p.id);
  }, [personas, selectedPersonaIds]);

  const selectedPersonas = useMemo(
    () => personas.filter((p) => effectiveSelectedIds.includes(p.id)),
    [personas, effectiveSelectedIds]
  );

  const studyRuns = useMemo(() => {
    if (!activeStudy) return [];
    return runs.filter((r) => r.projectId === activeStudy.id);
  }, [runs, activeStudy]);

  const activeRun = useMemo<SyntheticDryRunRecord | undefined>(() => {
    if (studyRuns.length === 0) return undefined;
    if (selectedRunId) {
      const found = studyRuns.find((r) => r.id === selectedRunId);
      if (found) return found;
    }
    return studyRuns[0];
  }, [studyRuns, selectedRunId]);

  const togglePersonaSelection = (personaId: string) => {
    setError(null);
    const current = effectiveSelectedIds;
    if (current.includes(personaId)) {
      if (current.length <= 1) {
        setStatusNotice('Keep at least 1 AI persona selected for a synthetic dry-run.');
        return;
      }
      setSelectedPersonaIds(current.filter((id) => id !== personaId));
      setStatusNotice(null);
      return;
    }
    if (current.length >= 4) {
      setStatusNotice('You can run up to 4 AI personas per synthetic dry-run.');
      return;
    }
    setSelectedPersonaIds([...current, personaId]);
    setStatusNotice(null);
  };

  const openEditModal = (persona: SyntheticPersona) => {
    setEditorError(null);
    setEditingDraft({
      id: persona.id,
      basePresetId: persona.basePresetId,
      isPreset: persona.isPreset,
      name: persona.name,
      role: persona.role,
      age: persona.age,
      techComfort: persona.techComfort,
      skepticism: persona.skepticism,
      domainContext: persona.domainContext,
      goals: persona.goals,
      painPoints: persona.painPoints,
      accessibilityNeeds: persona.accessibilityNeeds,
      customInstructions: persona.customInstructions,
    });
  };

  const openNewPersonaModal = () => {
    setEditorError(null);
    setEditingDraft({ ...EMPTY_DRAFT });
  };

  const handleSavePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    if (!editingDraft.name.trim() || !editingDraft.role.trim()) {
      setEditorError('Provide both a persona name and role/archetype.');
      return;
    }
    setIsSavingPersona(true);
    setEditorError(null);
    try {
      const saved = await savePersona({
        id: editingDraft.id,
        basePresetId: editingDraft.basePresetId,
        isPreset: editingDraft.isPreset,
        name: editingDraft.name.trim(),
        role: editingDraft.role.trim(),
        age: Math.min(100, Math.max(18, Math.round(Number(editingDraft.age) || 35))),
        techComfort: editingDraft.techComfort,
        skepticism: editingDraft.skepticism,
        domainContext: editingDraft.domainContext.trim(),
        goals: editingDraft.goals.trim(),
        painPoints: editingDraft.painPoints.trim(),
        accessibilityNeeds: editingDraft.accessibilityNeeds.trim(),
        customInstructions: editingDraft.customInstructions.trim(),
      });
      if (!editingDraft.id && effectiveSelectedIds.length < 4) {
        setSelectedPersonaIds([...effectiveSelectedIds, saved.id]);
      } else if (editingDraft.id && editingDraft.id !== saved.id) {
        setSelectedPersonaIds(
          effectiveSelectedIds.map((id) => (id === editingDraft.id ? saved.id : id))
        );
      }
      setEditingDraft(null);
      setStatusNotice(`Saved AI persona "${saved.name}".`);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Unable to save persona.');
    } finally {
      setIsSavingPersona(false);
    }
  };

  const handleDeletePersona = async (persona: SyntheticPersona) => {
    try {
      await deletePersona(persona);
      setConfirmDeletePersonaId(null);
      if (effectiveSelectedIds.includes(persona.id)) {
        const remaining = effectiveSelectedIds.filter((id) => id !== persona.id);
        setSelectedPersonaIds(remaining.length > 0 ? remaining : null);
      }
      setStatusNotice(
        persona.isPreset
          ? `Reset "${persona.name}" back to built-in default.`
          : `Deleted custom persona "${persona.name}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update persona.');
    }
  };

  const handleResetAllDefaults = async () => {
    try {
      await resetAllPresets();
      setConfirmResetAll(false);
      setSelectedPersonaIds(null);
      setStatusNotice('Restored all built-in AI personas to their curated defaults.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset built-in presets.');
    }
  };

  const handleRunDryRun = async () => {
    if (!activeStudy) return;
    setStatusNotice(null);
    try {
      const completed = await runDryRun(
        activeStudy,
        selectedPersonas,
        workspaceSettings.privacyShieldDefault
      );
      setSelectedRunId(completed.id);
      setStatusNotice(
        `Synthetic dry-run complete (${completed.personaReactions.length} AI personas · 0.5h metered). Strictly separated from human evidence.`
      );
      onRunCompleted?.(completed);
    } catch {
      // Error surfaced via hook state
    }
  };

  const handleDeleteRun = async (runId: string) => {
    try {
      await deleteRun(runId);
      setConfirmDeleteRunId(null);
      if (selectedRunId === runId) {
        setSelectedRunId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete synthetic run.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Hard Segregation Governance Banner */}
      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-[var(--sys-radius-sm)] bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)] flex items-center justify-center shrink-0">
            <FlaskConical className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)]">
                AI Dry-Run (Synthetic)
              </span>
              <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                Pre-Launch QA Only · 0.5h / run
              </span>
              <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                · {isCloudSynced ? 'Segregated Firestore Vault' : 'Demo Session'}
              </span>
            </div>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1 leading-relaxed">
              Synthetic personas stress-test your script, wording, and UX flow before recruiting real people.
              Outputs stay strictly isolated from human participant counts, completion rates, and compliance evidence.
            </p>
          </div>
        </div>
      </div>

      {/* Study Target Selector (Standalone mode) or Locked Context Bar */}
      {!study ? (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] p-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="synthetic-study-select"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)] mb-1.5"
              >
                Target Study to Pre-Test
              </label>
              {projects.length === 0 ? (
                <p className="text-sm text-[var(--sys-on-surface-secondary)]">
                  Create a research study in Study Composer first to run a synthetic pre-test.
                </p>
              ) : (
                <select
                  id="synthetic-study-select"
                  value={activeStudy?.id ?? ''}
                  onChange={(e) => {
                    setSelectedStudyId(e.target.value);
                    setSelectedRunId(null);
                  }}
                  className="w-full max-w-xl px-3.5 py-2.5 text-sm sys-input"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.method} ({p.status})
                    </option>
                  ))}
                </select>
              )}
            </div>
            {activeStudy && (
              <button
                type="button"
                onClick={() => void handleRunDryRun()}
                disabled={isRunning || selectedPersonas.length === 0}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-primary disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running AI Dry-Run…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      Run Synthetic Dry-Run ({selectedPersonas.length}{' '}
                      {selectedPersonas.length === 1 ? 'Persona' : 'Personas'})
                    </span>
                  </>
                )}
              </button>
            )}
          </div>

          {activeStudy && (
            <div className="mt-4 pt-4 border-t border-[var(--sys-outline-variant)] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="font-semibold text-[var(--sys-on-surface-tertiary)] uppercase tracking-wider">
                  Objective
                </span>
                <p className="mt-1 text-[var(--sys-on-surface)] leading-relaxed">
                  {activeStudy.objective || 'No objective recorded yet.'}
                </p>
              </div>
              <div>
                <span className="font-semibold text-[var(--sys-on-surface-tertiary)] uppercase tracking-wider">
                  Primary Research Question
                </span>
                <p className="mt-1 text-[var(--sys-on-surface)] leading-relaxed">
                  {activeStudy.primaryQuestion || 'No primary question recorded yet.'}
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] px-4 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {study.stimulusImageUrl && isSafeStimulusImageUrl(study.stimulusImageUrl) && (
              <img
                src={study.stimulusImageUrl}
                alt={`${study.name} stimulus`}
                referrerPolicy="no-referrer"
                className="w-16 h-11 object-contain rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                Stress-testing:{' '}
                <span className="text-[var(--sys-on-surface)] font-semibold">{study.name}</span> (
                {study.method})
              </div>
              <p className="text-xs text-[var(--sys-on-surface-secondary)] truncate mt-0.5">
                {study.primaryQuestion || study.objective || 'Ready for synthetic dry-run'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRunDryRun()}
            disabled={isRunning || selectedPersonas.length === 0}
            className="inline-flex items-center justify-center gap-2 min-h-[38px] px-4 py-2 text-xs sys-btn-primary disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Simulating…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run AI Dry-Run ({selectedPersonas.length})</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Alerts / Status Notices */}
      {error && (
        <div
          role="alert"
          className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)] px-4 py-3 text-xs flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {statusNotice && !error && (
        <div className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] sys-surface-lowest px-4 py-2.5 text-xs text-[var(--sys-on-surface)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editable AI Persona Roster */}
      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[var(--sys-primary)]" />
              <span>AI Persona Panel ({effectiveSelectedIds.length}/4 selected)</span>
            </h3>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Select 1–4 personas to stress-test your study. Click Edit on any preset or create custom personas tailored to your product.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasCustomizedPresets && !confirmResetAll && (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            )}
            {confirmResetAll && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)] text-xs">
                <span>Restore built-ins?</span>
                <button
                  type="button"
                  onClick={() => void handleResetAllDefaults()}
                  className="font-semibold underline cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="opacity-75 hover:opacity-100 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={openNewPersonaModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Custom Persona</span>
            </button>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 ${
            compact ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
          } gap-3.5`}
        >
          {personas.map((persona) => {
            const isSelected = effectiveSelectedIds.includes(persona.id);
            const isConfirmingDelete = confirmDeletePersonaId === persona.id;
            return (
              <div
                key={persona.id}
                className={`rounded-[var(--sys-radius-md)] border p-4 transition-colors flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-[var(--sys-primary)] bg-[var(--sys-surface-low)]'
                    : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] hover:border-[var(--sys-outline)]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => togglePersonaSelection(persona.id)}
                      className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? 'bg-[var(--sys-primary)] border-[var(--sys-primary)] text-[var(--sys-on-primary)]'
                            : 'border-[var(--sys-outline)] bg-[var(--sys-surface-lowest)]'
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--sys-on-surface)] truncate">
                          {persona.name}
                        </div>
                        <div className="text-xs text-[var(--sys-on-surface-secondary)] truncate">
                          {persona.role} · Age {persona.age}
                        </div>
                      </div>
                    </button>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)] shrink-0">
                      {!persona.isPreset
                        ? 'Custom'
                        : persona.isCustomized
                          ? 'Edited Preset'
                          : 'Preset'}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)]">
                      Tech: {persona.techComfort}
                    </span>
                    <span className="px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)]">
                      Scepticism: {persona.skepticism}
                    </span>
                  </div>

                  {persona.goals && (
                    <p className="mt-2.5 text-xs text-[var(--sys-on-surface)] line-clamp-2 leading-relaxed">
                      <span className="text-[var(--sys-on-surface-tertiary)] font-medium">
                        Goal:{' '}
                      </span>
                      {persona.goals}
                    </p>
                  )}
                  {persona.painPoints && (
                    <p className="mt-1 text-xs text-[var(--sys-on-surface-secondary)] line-clamp-2 leading-relaxed">
                      <span className="font-medium">Friction lens: </span>
                      {persona.painPoints}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-[var(--sys-outline-variant)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(persona)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit / Customise</span>
                  </button>

                  {(!persona.isPreset || persona.isCustomized) && !isConfirmingDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePersonaId(persona.id)}
                      className="inline-flex items-center gap-1 text-xs text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-danger-fg)] cursor-pointer"
                    >
                      {persona.isPreset ? (
                        <>
                          <RotateCcw className="w-3 h-3" />
                          <span>Revert</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </>
                      )}
                    </button>
                  )}

                  {isConfirmingDelete && (
                    <div className="inline-flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => void handleDeletePersona(persona)}
                        className="font-semibold text-[var(--sys-danger-fg)] hover:underline cursor-pointer"
                      >
                        {persona.isPreset ? 'Confirm Revert' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePersonaId(null)}
                        className="text-[var(--sys-on-surface-tertiary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Synthetic Dry-Run Output & History */}
      {activeStudy && studyRuns.length > 0 && activeRun && (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest border border-[var(--sys-outline-variant)] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--sys-outline-variant)]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-warning-bg)] text-[var(--sys-warning-fg)]">
                  Synthetic Pre-Test Report
                </span>
                <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                  {activeRun.createdAtLabel} · {activeRun.hoursMetered}h metered
                </span>
              </div>
              <h3 className="text-lg font-bold text-[var(--sys-on-surface)] mt-1">
                {activeRun.studyName}
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <div className="px-3.5 py-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-right">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--sys-on-surface-tertiary)]">
                  Script Readiness
                </div>
                <div className="text-xl font-bold font-mono text-[var(--sys-on-surface)] tabular-nums">
                  {activeRun.overallReadinessScore}
                  <span className="text-xs font-normal text-[var(--sys-on-surface-tertiary)]">
                    /100
                  </span>
                </div>
              </div>

              {confirmDeleteRunId === activeRun.id ? (
                <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)] text-xs">
                  <button
                    type="button"
                    onClick={() => void handleDeleteRun(activeRun.id)}
                    className="font-semibold underline cursor-pointer"
                  >
                    Delete Run
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRunId(null)}
                    className="opacity-75 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRunId(activeRun.id)}
                  className="p-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-danger-fg)] transition-colors cursor-pointer"
                  title="Delete synthetic run"
                  aria-label="Delete synthetic run"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Past Runs Switcher */}
          {studyRuns.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--sys-on-surface-tertiary)]">
                Dry-Run History:
              </span>
              {studyRuns.map((run, index) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => setSelectedRunId(run.id)}
                  className={`px-2.5 py-1 rounded-[var(--sys-radius-xs)] text-xs font-mono border transition-colors cursor-pointer ${
                    run.id === activeRun.id
                      ? 'border-[var(--sys-primary)] bg-[var(--sys-primary)] text-[var(--sys-on-primary)]'
                      : 'border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                  }`}
                >
                  Run #{studyRuns.length - index} ({run.overallReadinessScore}/100)
                </button>
              ))}
            </div>
          )}

          {/* Executive Summary */}
          <div className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)] mb-1">
              Pre-Launch Summary (AI Prediction — Validate with Real Participants)
            </div>
            <p className="text-sm text-[var(--sys-on-surface)] leading-relaxed">
              {activeRun.executiveSummary}
            </p>
          </div>

          {/* Pre-Launch Script Warnings */}
          {activeRun.scriptWarnings.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)] mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--sys-warning-fg)]" />
                <span>Script &amp; Prompt Warnings Before Recruiting Humans</span>
              </h4>
              <ul className="space-y-1.5">
                {activeRun.scriptWarnings.map((warning, i) => (
                  <li
                    key={`${activeRun.id}_warn_${i}`}
                    className="text-xs text-[var(--sys-on-surface)] bg-[var(--sys-warning-bg)] border border-[var(--sys-outline-variant)] rounded-[var(--sys-radius-sm)] px-3 py-2"
                  >
                    {warning}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Per-Persona Simulated Reactions */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)] mb-3 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
              <span>Simulated AI Persona Reactions ({activeRun.personaReactions.length})</span>
            </h4>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {activeRun.personaReactions.map((reaction) => (
                <div
                  key={`${activeRun.id}_${reaction.personaId}`}
                  className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[var(--sys-on-surface)]">
                        {reaction.personaName}
                      </div>
                      <div className="text-xs text-[var(--sys-on-surface-secondary)]">
                        {reaction.personaRole}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-[var(--sys-radius-xs)] ${outcomeTone(
                          reaction.predictedOutcome
                        )}`}
                      >
                        {reaction.predictedOutcome}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)]">
                        Confidence: {reaction.confidenceScore}/5
                      </span>
                    </div>
                  </div>

                  <blockquote className="text-xs text-[var(--sys-on-surface)] border-l-2 border-[var(--sys-primary)] pl-3 italic leading-relaxed">
                    “{reaction.simulatedResponse}”
                  </blockquote>

                  <div className="grid grid-cols-1 gap-1.5 pt-1 text-xs">
                    <div>
                      <span className="font-semibold text-[var(--sys-on-surface-tertiary)]">
                        Hesitation Trigger:{' '}
                      </span>
                      <span className="text-[var(--sys-on-surface)]">
                        {reaction.hesitationTrigger}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-[var(--sys-on-surface-tertiary)]">
                        Accessibility / Trust Note:{' '}
                      </span>
                      <span className="text-[var(--sys-on-surface)]">
                        {reaction.accessibilityOrTrustNote}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Predicted Friction Hypotheses */}
          {activeRun.predictedFrictions.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-on-surface-tertiary)] mb-3 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                <span>Predicted UX &amp; Script Hypotheses (Not Human Evidence)</span>
              </h4>
              <div className="space-y-2.5">
                {activeRun.predictedFrictions.map((friction, idx) => (
                  <div
                    key={`${activeRun.id}_fric_${idx}`}
                    className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-[var(--sys-radius-xs)] ${severityTone(
                            friction.severity
                          )}`}
                        >
                          {friction.severity}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)]">
                          AI Hypothesis — Validate with Humans
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[var(--sys-on-surface)]">
                        {friction.title}
                      </div>
                      <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                        {friction.description}
                      </p>
                    </div>
                    {friction.affectedPersonas.length > 0 && (
                      <div className="flex flex-wrap gap-1 shrink-0">
                        {friction.affectedPersonas.map((name) => (
                          <span
                            key={name}
                            className="text-[11px] font-mono px-2 py-0.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface-tertiary)]"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empty state for runs */}
      {activeStudy && studyRuns.length === 0 && (
        <div className="rounded-[var(--sys-radius-lg)] border border-dashed border-[var(--sys-outline)] sys-surface-lowest p-6 text-center">
          <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
            No synthetic dry-runs recorded for “{activeStudy.name}” yet.
          </p>
          <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1 max-w-xl mx-auto">
            Select 1–4 AI personas above and run a dry-run to catch ambiguous questions, accessibility gaps, and drop-off triggers before recruiting real participants.
          </p>
        </div>
      )}

      {/* Persona Edit / Create Modal */}
      {editingDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="persona-editor-title"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[var(--sys-radius-xl)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-lowest)] shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--sys-outline-variant)] sticky top-0 bg-[var(--sys-surface-lowest)]">
              <div>
                <h3
                  id="persona-editor-title"
                  className="text-base font-bold text-[var(--sys-on-surface)]"
                >
                  {editingDraft.id
                    ? editingDraft.isPreset
                      ? `Customise Built-in Persona — ${editingDraft.name}`
                      : `Edit Custom Persona — ${editingDraft.name}`
                    : 'Create Custom AI Persona'}
                </h3>
                <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
                  Changes apply strictly to Synthetic Dry-Runs and never touch your real human panel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="p-1.5 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                aria-label="Close persona editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePersona(e)} className="p-6 space-y-4">
              {editorError && (
                <div className="rounded-[var(--sys-radius-sm)] bg-[var(--sys-danger-bg)] text-[var(--sys-danger-fg)] px-3.5 py-2.5 text-xs">
                  {editorError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Persona Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={editingDraft.name}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, name: e.target.value })
                    }
                    placeholder="e.g. Priya Sharma"
                    className="w-full px-3 py-2 text-sm sys-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Role / Archetype *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editingDraft.role}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, role: e.target.value })
                    }
                    placeholder="e.g. Clinical Compliance Lead"
                    className="w-full px-3 py-2 text-sm sys-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Age (18–100)
                  </label>
                  <input
                    type="number"
                    min={18}
                    max={100}
                    value={editingDraft.age}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        age: Number(e.target.value) || 35,
                      })
                    }
                    className="w-full px-3 py-2 text-sm sys-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Technical Comfort
                  </label>
                  <select
                    value={editingDraft.techComfort}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        techComfort: e.target.value as PersonaTechComfort,
                      })
                    }
                    className="w-full px-3 py-2 text-sm sys-input"
                  >
                    <option value="Low">Low (needs plain language &amp; reassurance)</option>
                    <option value="Moderate">Moderate (everyday web &amp; mobile apps)</option>
                    <option value="High">High (power user / technical workflow)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Scepticism / Risk Sensitivity
                  </label>
                  <select
                    value={editingDraft.skepticism}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        skepticism: e.target.value as PersonaSkepticism,
                      })
                    }
                    className="w-full px-3 py-2 text-sm sys-input"
                  >
                    <option value="Low">Low (trusting, moves fast)</option>
                    <option value="Medium">Medium (questions vague steps)</option>
                    <option value="High">High (scrutinises billing, privacy &amp; compliance)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                  Domain Context
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={editingDraft.domainContext}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, domainContext: e.target.value })
                  }
                  placeholder="Industry, typical device, environment, or regulatory backdrop…"
                  className="w-full px-3 py-2 text-sm sys-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Primary Goals
                  </label>
                  <textarea
                    rows={3}
                    maxLength={320}
                    value={editingDraft.goals}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, goals: e.target.value })
                    }
                    placeholder="What is this persona trying to accomplish quickly?"
                    className="w-full px-3 py-2 text-sm sys-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                    Known Frustrations / Pain Points
                  </label>
                  <textarea
                    rows={3}
                    maxLength={320}
                    value={editingDraft.painPoints}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, painPoints: e.target.value })
                    }
                    placeholder="What makes this persona hesitate, lose trust, or abandon?"
                    className="w-full px-3 py-2 text-sm sys-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                  Accessibility &amp; Assistive Needs
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={editingDraft.accessibilityNeeds}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, accessibilityNeeds: e.target.value })
                  }
                  placeholder="e.g. Keyboard-only navigation, 150% zoom, screen reader, high contrast…"
                  className="w-full px-3 py-2 text-sm sys-input"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                  Custom Simulation Instructions
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={editingDraft.customInstructions}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, customInstructions: e.target.value })
                  }
                  placeholder="Specific behavioural guidance for this persona during a dry-run…"
                  className="w-full px-3 py-2 text-sm sys-input"
                />
              </div>

              <div className="pt-3 border-t border-[var(--sys-outline-variant)] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingDraft(null)}
                  className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPersona}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sys-btn-primary disabled:opacity-50 cursor-pointer"
                >
                  {isSavingPersona && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save AI Persona</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
