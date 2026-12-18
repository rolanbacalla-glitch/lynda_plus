import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from './useAuth';
import {
  deleteSyntheticPersonaDoc,
  deleteSyntheticRunDoc,
  mergeWithDefaultPersonas,
  runSyntheticDryRunApi,
  sanitizePersonaId,
  saveSyntheticPersonaDoc,
  saveSyntheticRunDoc,
  subscribeSyntheticPersonas,
  subscribeSyntheticRuns,
  type SyntheticDryRunRecord,
  type SyntheticPersona,
} from '../services/syntheticPersonaService';
import type { Project } from '../data/mockData';
import { isSafeRasterDataUrl } from '../services/stimulusImageService';

const DEMO_SYNTHETIC_STORAGE_KEY = 'lyndaplus_synthetic_demo_v1';

interface DemoSyntheticStore {
  savedPersonas: SyntheticPersona[];
  runs: SyntheticDryRunRecord[];
}

function loadDemoSyntheticStore(): DemoSyntheticStore {
  if (typeof window === 'undefined') {
    return { savedPersonas: [], runs: [] };
  }
  try {
    const raw = window.sessionStorage.getItem(DEMO_SYNTHETIC_STORAGE_KEY);
    if (!raw) return { savedPersonas: [], runs: [] };
    const parsed = JSON.parse(raw) as Partial<DemoSyntheticStore>;
    return {
      savedPersonas: Array.isArray(parsed.savedPersonas) ? parsed.savedPersonas : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { savedPersonas: [], runs: [] };
  }
}

export function useSyntheticLab() {
  const { currentUser, isDemoMode, isAdmin } = useAuth();

  const isRealFirebaseUser = Boolean(
    currentUser &&
      !isDemoMode &&
      currentUser.emailVerified &&
      currentUser.uid &&
      currentUser.uid !== 'demo-user-123'
  );
  const activeUid = isRealFirebaseUser && currentUser ? currentUser.uid : null;

  const [demoStore, setDemoStore] = useState<DemoSyntheticStore>(loadDemoSyntheticStore);
  const [cloudSavedPersonas, setCloudSavedPersonas] = useState<SyntheticPersona[]>([]);
  const [cloudRuns, setCloudRuns] = useState<SyntheticDryRunRecord[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Persist demo synthetic overrides & dry-runs strictly in ephemeral sessionStorage
  useEffect(() => {
    if (activeUid || !isDemoMode) return;
    try {
      window.sessionStorage.setItem(DEMO_SYNTHETIC_STORAGE_KEY, JSON.stringify(demoStore));
    } catch {
      // Ignore storage quota errors
    }
  }, [demoStore, activeUid, isDemoMode]);

  // Subscribe to segregated Firestore synthetic collections for verified accounts
  useEffect(() => {
    if (!activeUid) return;

    const unsubPersonas = subscribeSyntheticPersonas(
      activeUid,
      isAdmin,
      (items) => {
        setCloudSavedPersonas(items);
        setError(null);
      },
      (err) => {
        setError(err.message);
      }
    );

    const unsubRuns = subscribeSyntheticRuns(
      activeUid,
      isAdmin,
      (items) => {
        setCloudRuns(items);
      },
      (err) => {
        setError(err.message);
      }
    );

    return () => {
      unsubPersonas();
      unsubRuns();
    };
  }, [activeUid, isAdmin]);

  const savedPersonas = activeUid ? cloudSavedPersonas : demoStore.savedPersonas;
  const runs = useMemo(
    () =>
      activeUid
        ? [...demoStore.runs.filter((r) => r.projectId === 'preview_default'), ...cloudRuns]
        : demoStore.runs,
    [activeUid, cloudRuns, demoStore.runs]
  );

  const personas = useMemo(() => mergeWithDefaultPersonas(savedPersonas), [savedPersonas]);

  const hasCustomizedPresets = useMemo(
    () => savedPersonas.some((p) => Boolean(p.basePresetId)),
    [savedPersonas]
  );

  const savePersona = useCallback(
    async (persona: SyntheticPersona): Promise<SyntheticPersona> => {
      setError(null);
      if (activeUid) {
        return saveSyntheticPersonaDoc(activeUid, persona);
      }
      const nextId = persona.basePresetId
        ? persona.basePresetId
        : persona.id || sanitizePersonaId('sp');
      const saved: SyntheticPersona = {
        ...persona,
        id: nextId,
        isPreset: Boolean(persona.basePresetId),
        isCustomized: Boolean(persona.basePresetId),
        updatedAtLabel: 'Edited in session',
      };
      setDemoStore((prev) => ({
        ...prev,
        savedPersonas: [
          saved,
          ...prev.savedPersonas.filter((p) =>
            saved.basePresetId ? p.basePresetId !== saved.basePresetId : p.id !== saved.id
          ),
        ],
      }));
      return saved;
    },
    [activeUid]
  );

  const deletePersona = useCallback(
    async (persona: SyntheticPersona): Promise<void> => {
      setError(null);
      if (activeUid) {
        await deleteSyntheticPersonaDoc(persona.id);
        return;
      }
      setDemoStore((prev) => ({
        ...prev,
        savedPersonas: prev.savedPersonas.filter((p) =>
          persona.basePresetId
            ? p.basePresetId !== persona.basePresetId
            : p.id !== persona.id
        ),
      }));
    },
    [activeUid]
  );

  const resetAllPresets = useCallback(async (): Promise<void> => {
    setError(null);
    if (activeUid) {
      const overrides = cloudSavedPersonas.filter((p) => Boolean(p.basePresetId));
      await Promise.all(overrides.map((p) => deleteSyntheticPersonaDoc(p.id)));
      return;
    }
    setDemoStore((prev) => ({
      ...prev,
      savedPersonas: prev.savedPersonas.filter((p) => !p.basePresetId),
    }));
  }, [activeUid, cloudSavedPersonas]);

  const runDryRun = useCallback(
    async (
      study: Project,
      selectedPersonas: SyntheticPersona[],
      privacyShieldEnabled: boolean
    ): Promise<SyntheticDryRunRecord> => {
      if (!activeUid) {
        const msg =
          'Sign in with Google or a verified email account to run live AI Synthetic Dry-Runs.';
        setError(msg);
        throw new Error(msg);
      }
      setError(null);
      setIsRunning(true);
      try {
        const result = await runSyntheticDryRunApi({
          studyName: study.name,
          method: study.method,
          objective: study.objective,
          primaryQuestion: study.primaryQuestion,
          questions: study.questions,
          privacyShieldEnabled,
          stimulusImageDataUrl: isSafeRasterDataUrl(study.stimulusImageUrl)
            ? study.stimulusImageUrl
            : undefined,
          personas: selectedPersonas,
        });

        const payload = {
          projectId: study.id,
          studyName: study.name,
          method: study.method,
          provider: result.provider,
          isSynthetic: true as const,
          hoursMetered: result.hoursMetered,
          overallReadinessScore: result.overallReadinessScore,
          executiveSummary: result.executiveSummary,
          scriptWarnings: result.scriptWarnings,
          personaReactions: result.personaReactions,
          predictedFrictions: result.predictedFrictions,
          personaNames: selectedPersonas.map((p) => p.name),
        };

        if (activeUid && study.id !== 'preview_default') {
          return await saveSyntheticRunDoc(activeUid, payload);
        }

        const localRun: SyntheticDryRunRecord = {
          ...payload,
          id: sanitizePersonaId('synrun'),
          createdAtLabel: activeUid ? 'Preview Only' : 'Just now (Demo)',
        };
        setDemoStore((prev) => ({
          ...prev,
          runs: [localRun, ...prev.runs].slice(0, 20),
        }));
        return localRun;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to complete synthetic dry-run.';
        setError(msg);
        throw err;
      } finally {
        setIsRunning(false);
      }
    },
    [activeUid]
  );

  const deleteRun = useCallback(
    async (runId: string): Promise<void> => {
      setError(null);
      if (activeUid) {
        await deleteSyntheticRunDoc(runId);
        return;
      }
      setDemoStore((prev) => ({
        ...prev,
        runs: prev.runs.filter((r) => r.id !== runId),
      }));
    },
    [activeUid]
  );

  return {
    personas,
    runs,
    isRunning,
    error,
    setError,
    isCloudSynced: Boolean(activeUid),
    hasCustomizedPresets,
    savePersona,
    deletePersona,
    resetAllPresets,
    runDryRun,
    deleteRun,
  };
}
