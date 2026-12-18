import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Eye,
  EyeOff,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import PrivacyOverlay from '../components/PrivacyOverlay';
import BiasPanel from '../components/BiasPanel';
import { useResearch } from '../contexts/ResearchContext';
import { useAuth } from '../hooks/useAuth';
import { ASSETS } from '../data/mockData';
import { METHOD_PLAYBOOK } from '../data/methodPlaybook';
import {
  suggestNeutralFollowUp,
  synthesizeTranscript,
} from '../services/biasAuditService';
import { isSafeStimulusImageUrl } from '../services/stimulusImageService';
import { scrubPii } from '../utils/piiScrubber';

interface TranscriptEntry {
  id: string;
  speaker: 'Participant' | 'Moderator';
  time: string;
  text: string;
  note?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SUGGESTED_FOLLOWUPS = [
  'What did you expect to see when you clicked the address field?',
  'Compared to your current tool, which part of this billing step felt clearest?',
  'Walk me through what made you pause before selecting the plan tier.',
];

const INITIAL_TRANSCRIPT: TranscriptEntry[] = [
  {
    id: 'tr1',
    speaker: 'Participant',
    time: '12:44',
    text: 'I am looking for where to enter my street address manually, because my studio suite does not show up in postal autocomplete.',
    note: 'Friction noted',
  },
  {
    id: 'tr2',
    speaker: 'Moderator',
    time: '12:45',
    text: 'Thank you for sharing that. What did you expect to happen after typing the first few letters?',
  },
  {
    id: 'tr3',
    speaker: 'Participant',
    time: '12:46',
    text: 'Usually there is a secondary link right beneath the dropdown that lets me expand street, city, and postcode fields.',
  },
];

const AgenticSession: React.FC = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects, sessions, addInsight, saveSessionAnalysis, updateSessionStatus } = useResearch();
  const { isDemoMode } = useAuth();

  const project = projects.find((p) => p.id === projectId) || projects[0];
  const activeSession = sessions.find(
    (s) => s.projectId === project?.id && s.status === 'Live'
  );

  const [showPrivacyShield, setShowPrivacyShield] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(765); // 12:45
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(INITIAL_TRANSCRIPT);
  const [askedGuideIndices, setAskedGuideIndices] = useState<Record<number, boolean>>({});
  const [suggestionIdx, setSuggestionIdx] = useState(0);
  const [aiFollowUp, setAiFollowUp] = useState<{
    suggestion: string;
    rationale: string;
    score: number;
  } | null>(null);
  const [loadingFollowUp, setLoadingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const [moderatorInput, setModeratorInput] = useState('');
  const [speakerMode, setSpeakerMode] = useState<'Moderator' | 'Participant'>('Moderator');
  const [savedNotice, setSavedNotice] = useState(false);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const elapsedRef = useRef(elapsedSeconds);
  const speakerModeRef = useRef(speakerMode);

  const [synthesizing, setSynthesizing] = useState(false);
  const [synthesisError, setSynthesisError] = useState<string | null>(null);

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    speakerModeRef.current = speakerMode;
  }, [speakerMode]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors during unmount
      }
    };
  }, []);

  useEffect(() => {
    if (isCameraActive && cameraVideoRef.current && cameraStreamRef.current) {
      cameraVideoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [isCameraActive]);

  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60)
      .toString()
      .padStart(2, '0');
    const secs = (totalSec % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  const structuredSections = useMemo(() => {
    if (!project?.interviewSections || project.interviewSections.length === 0) return [];
    let runningIdx = 0;
    return project.interviewSections.map((section) => {
      const prompts = section.prompts
        .map((p) => p.trim())
        .filter(Boolean)
        .map((text) => {
          const flatIndex = runningIdx;
          runningIdx += 1;
          return { flatIndex, text };
        });
      return {
        ...section,
        indexedPrompts: prompts,
      };
    });
  }, [project]);

  const totalGuideMinutes = useMemo(
    () => structuredSections.reduce((sum, s) => sum + s.durationMinutes, 0),
    [structuredSections]
  );

  const discussionGuide = useMemo(() => {
    if (!project) return [];
    if (structuredSections.length > 0) {
      const fromSections = structuredSections.flatMap((s) =>
        s.indexedPrompts.map((p) => p.text)
      );
      if (fromSections.length > 0) return fromSections;
    }
    const list =
      project.questions && project.questions.length > 0
        ? project.questions.map((q) => q.trim()).filter(Boolean)
        : project.primaryQuestion?.trim()
        ? [project.primaryQuestion.trim()]
        : [];
    return list;
  }, [project, structuredSections]);

  const methodProbes = useMemo(() => {
    if (!project) return SUGGESTED_FOLLOWUPS;
    return METHOD_PLAYBOOK[project.method]?.moderatorProbes || SUGGESTED_FOLLOWUPS;
  }, [project]);

  const currentSuggestion =
    aiFollowUp?.suggestion || methodProbes[suggestionIdx % methodProbes.length];

  const liveBiasPrompts = useMemo(() => {
    const list: Array<{ id: string; text: string }> = [];
    discussionGuide.slice(0, 6).forEach((qText, idx) => {
      list.push({ id: `study-q-${project?.id || 'p'}-${idx}`, text: qText });
    });
    const recentModerator = transcript
      .filter((entry) => entry.speaker === 'Moderator')
      .slice(-2);
    for (const entry of recentModerator) {
      list.push({ id: entry.id, text: entry.text });
    }
    return list;
  }, [project, discussionGuide, transcript]);

  const stimulusSrc = useMemo(() => {
    const raw = project?.stimulusImageUrl;
    if (raw && (isSafeStimulusImageUrl(raw) || raw.startsWith('blob:'))) {
      return raw;
    }
    return ASSETS.checkoutUi;
  }, [project]);

  const handleToggleCamera = async () => {
    setCameraError(null);
    if (isCameraActive) {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setIsCameraActive(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      cameraStreamRef.current = stream;
      setIsCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Camera permission was denied.'
      );
    }
  };

  const handleToggleDictation = () => {
    if (isDictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setIsDictating(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    const recognition = new SpeechCtor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-GB';
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const rawText = result?.[0]?.transcript?.trim();
        if (result?.isFinal && rawText) {
          const { scrubbed, redactionCount } = scrubPii(rawText);
          setTranscript((prev) => [
            ...prev,
            {
              id: `tr-${Date.now()}-${i}`,
              speaker: speakerModeRef.current,
              time: formatTimer(elapsedRef.current),
              text: scrubbed,
              note: redactionCount > 0 ? `${redactionCount} PII scrubbed` : 'Live voice note',
            },
          ]);
        }
      }
    };
    recognition.onerror = () => setIsDictating(false);
    recognition.onend = () => setIsDictating(false);
    recognitionRef.current = recognition;
    recognition.start();
    setIsDictating(true);
  };

  const handleApplyFollowup = () => {
    setTranscript((prev) => [
      ...prev,
      {
        id: `tr-${Date.now()}`,
        speaker: 'Moderator',
        time: formatTimer(elapsedSeconds),
        text: currentSuggestion,
        note: aiFollowUp ? `Gemini neutral follow-up (${aiFollowUp.score}/100)` : 'Neutral follow-up used',
      },
    ]);
    setAiFollowUp(null);
    setSuggestionIdx((i) => i + 1);
  };

  const handleAskGuideQuestion = (index: number, questionText: string) => {
    setTranscript((prev) => [
      ...prev,
      {
        id: `tr-guide-${Date.now()}-${index}`,
        speaker: 'Moderator',
        time: formatTimer(elapsedSeconds),
        text: questionText,
        note: `Discussion Guide Q${index + 1}`,
      },
    ]);
    setAskedGuideIndices((prev) => ({ ...prev, [index]: true }));
  };

  const handleSuggestWithGemini = async () => {
    if (!project) return;
    if (isDemoMode) {
      setFollowUpError('Demo Preview uses preset prompts. Sign in with Google to generate live Gemini follow-ups.');
      return;
    }
    setLoadingFollowUp(true);
    setFollowUpError(null);
    try {
      const recentTranscript = transcript
        .slice(-6)
        .map((t) => `[${t.time}] ${t.speaker}: ${t.text}`)
        .join('\n');
      const res = await suggestNeutralFollowUp({
        studyName: project.name,
        studyObjective: project.objective,
        transcript: recentTranscript,
        questions: discussionGuide,
      });
      setAiFollowUp(res);
    } catch (err) {
      setFollowUpError(
        err instanceof Error ? err.message : 'Unable to fetch Gemini follow-up suggestion.'
      );
    } finally {
      setLoadingFollowUp(false);
    }
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!moderatorInput.trim()) return;
    const { scrubbed, redactionCount } = scrubPii(moderatorInput.trim());
    setTranscript((prev) => [
      ...prev,
      {
        id: `tr-${Date.now()}`,
        speaker: speakerMode,
        time: formatTimer(elapsedSeconds),
        text: scrubbed,
        note: redactionCount > 0 ? `${redactionCount} PII scrubbed` : undefined,
      },
    ]);
    setModeratorInput('');
  };

  const handleBookmarkInsight = () => {
    if (!project) return;
    const latestParticipantLine = [...transcript]
      .reverse()
      .find((entry) => entry.speaker === 'Participant');
    addInsight({
      projectId: project.id,
      title: 'Live session observation bookmarked',
      description:
        latestParticipantLine?.text ||
        'Participant highlighted friction during this live moderated walkthrough.',
      severity: 'Opportunity',
      clipTime: formatTimer(elapsedSeconds),
      participantName: activeSession?.participantName || 'Sarah Chen',
      mentions: 1,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleEndAndSynthesize = async () => {
    if (!project) {
      navigate('/dashboard');
      return;
    }
    if (isDemoMode || transcript.length === 0) {
      navigate(`/dashboard/projects/${project.id}/insights`);
      return;
    }

    setSynthesizing(true);
    setSynthesisError(null);
    try {
      const formattedTranscript = transcript
        .map((entry) => `[${entry.time}] ${entry.speaker}: ${entry.text}`)
        .join('\n');
      const participantName = activeSession?.participantName || 'Sarah Chen';

      const result = await synthesizeTranscript({
        projectId: project.id,
        studyName: project.name,
        participantName,
        transcript: formattedTranscript,
      });

      await saveSessionAnalysis({
        projectId: project.id,
        studyName: project.name,
        participantName,
        fileName: `Live Session · ${formatTimer(elapsedSeconds)}`,
        durationLabel: formatTimer(elapsedSeconds),
        summary: result.summary,
        transcript: result.transcript,
        chapters: result.chapters,
        themes: result.themes,
        insights: result.insights,
      });

      if (activeSession) {
        updateSessionStatus(activeSession.id, 'Completed');
      }

      navigate(`/dashboard/projects/${project.id}/insights`);
    } catch (err) {
      setSynthesisError(
        err instanceof Error ? err.message : 'Unable to synthesise live transcript with Gemini.'
      );
      setSynthesizing(false);
    }
  };

  if (!project) {
    return (
      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-10 text-center space-y-4">
        <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">No active study found</h1>
        <Link to="/dashboard" className="inline-flex px-4 py-2 text-xs sys-btn-primary no-underline">
          Return to Overview
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[var(--sys-outline-variant)]">
        <div className="space-y-1">
          <Link
            to="/dashboard/sessions"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] no-underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Sessions</span>
          </Link>
          <h1 className="text-2xl font-bold text-[var(--sys-on-surface)]">{project.name}</h1>
          <p className="text-xs text-[var(--sys-on-surface-secondary)] font-mono tabular-nums">
            Live Session · {activeSession?.participantName || 'Sarah Chen'} · Elapsed{' '}
            {formatTimer(elapsedSeconds)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleToggleCamera()}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            {isCameraActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
            <span>{isCameraActive ? 'Stop Camera' : 'Enable Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrivacyShield((v) => !v)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            {showPrivacyShield ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPrivacyShield ? 'Privacy Shield On' : 'Privacy Shield Off'}</span>
          </button>

          <button
            type="button"
            onClick={handleBookmarkInsight}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{savedNotice ? 'Saved to Insights' : 'Bookmark Moment'}</span>
          </button>

          <button
            type="button"
            disabled={synthesizing}
            onClick={() => void handleEndAndSynthesize()}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold rounded-[var(--sys-radius-md)] text-white whitespace-nowrap cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--ref-danger)' }}
          >
            {synthesizing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PhoneOff className="w-3.5 h-3.5" />
            )}
            <span>{synthesizing ? 'Synthesising...' : 'End & Synthesise'}</span>
          </button>
        </div>
      </div>

      {(synthesisError || cameraError) && (
        <div
          role="alert"
          className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
        >
          <span>{synthesisError || cameraError}</span>
          {synthesisError && (
            <button
              type="button"
              onClick={() => navigate(`/dashboard/projects/${project.id}/insights`)}
              className="px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] border border-[var(--sys-outline-variant)] cursor-pointer"
            >
              Open Insights Without Synthesis
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Study Stimulus + Optional Camera + Interactive Live Transcript */}
        <div className="lg:col-span-8 space-y-6">
          <div className="relative aspect-video rounded-[var(--sys-radius-lg)] overflow-hidden border border-[var(--sys-outline-variant)] bg-black">
            <img
              src={stimulusSrc}
              alt={`${project.name} stimulus`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain opacity-95"
            />
            {showPrivacyShield && <PrivacyOverlay />}

            {isCameraActive && (
              <div className="absolute top-4 right-4 z-30 w-40 aspect-video rounded-[var(--sys-radius-md)] overflow-hidden border border-white/25 bg-black shadow-lg">
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="absolute bottom-4 left-4 right-4 z-30 flex items-center justify-between gap-4 bg-black/75 text-white px-4 py-2.5 rounded-[var(--sys-radius-md)] border border-white/15 text-xs tabular-nums">
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold">{formatTimer(elapsedSeconds)}</span>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span>{activeSession?.participantName || 'Sarah Chen'} (Live Stimulus)</span>
              </div>
              <span className="font-mono opacity-80">
                {isCameraActive ? 'Camera Active' : showPrivacyShield ? 'Privacy Shield Active' : 'Live Monitor'}
              </span>
            </div>
          </div>

          {/* Live Transcript */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
            <div className="p-5 border-b border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Live Transcript</h2>
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
                  {transcript.length} entries
                </span>
                {speechSupported && (
                  <button
                    type="button"
                    onClick={handleToggleDictation}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-[var(--sys-radius-xs)] border cursor-pointer ${
                      isDictating
                        ? 'border-[var(--ref-danger)] text-[var(--ref-danger)] bg-[var(--sys-danger-bg)]'
                        : 'border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                    }`}
                  >
                    {isDictating ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                    <span>{isDictating ? 'Stop Dictation' : 'Voice Dictate'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-5 space-y-4 max-h-[340px] overflow-y-auto">
              {transcript.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3.5">
                  <div
                    className={`w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-xs font-bold shrink-0 ${
                      entry.speaker === 'Moderator'
                        ? 'bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)]'
                        : 'bg-[var(--sys-surface-container)] text-[var(--sys-on-surface)]'
                    }`}
                  >
                    {entry.speaker === 'Moderator' ? 'M' : 'P'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--sys-on-surface-tertiary)] tabular-nums">
                      <span className="font-semibold text-[var(--sys-on-surface)]">
                        {entry.speaker}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{entry.time}</span>
                      {entry.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--sys-primary)] font-medium">{entry.note}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed mt-1">
                      {entry.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddNote}
              className="p-4 border-t border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] flex flex-wrap items-center gap-2.5"
            >
              <select
                value={speakerMode}
                onChange={(e) =>
                  setSpeakerMode(e.target.value === 'Participant' ? 'Participant' : 'Moderator')
                }
                aria-label="Transcript speaker"
                className="h-10 px-2.5 text-xs sys-input"
              >
                <option value="Moderator">Moderator</option>
                <option value="Participant">Participant</option>
              </select>
              <input
                type="text"
                value={moderatorInput}
                onChange={(e) => setModeratorInput(e.target.value)}
                placeholder={`Log a ${speakerMode.toLowerCase()} line or timestamped observation...`}
                aria-label="Log transcript line"
                className="flex-1 min-w-[200px] h-10 px-3.5 text-sm sys-input"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Log</span>
              </button>
            </form>
          </section>
        </div>

        {/* Right: Discussion Guide, Co-Pilot Follow-up & Bias Audit Panel */}
        <div className="lg:col-span-4 space-y-6">
          {discussionGuide.length > 0 && (
            <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-[var(--sys-primary)]" />
                  <span>
                    {structuredSections.length > 0 ? 'Timeboxed Discussion Guide' : 'Discussion Guide'}
                  </span>
                </h3>
                <span className="text-[11px] font-mono font-semibold text-[var(--sys-on-surface-tertiary)] tabular-nums">
                  {Object.values(askedGuideIndices).filter(Boolean).length}/{discussionGuide.length} asked
                  {totalGuideMinutes > 0 ? ` · ${totalGuideMinutes}m` : ''}
                </span>
              </div>
              {structuredSections.length > 0 ? (
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {structuredSections.map((section) => (
                    <div key={section.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] px-1">
                        <span className="font-semibold text-[var(--sys-on-surface)] truncate">
                          {section.phase} — {section.title}
                        </span>
                        <span className="font-mono text-[var(--sys-primary)] shrink-0 tabular-nums">
                          {section.durationMinutes} min
                        </span>
                      </div>
                      <ol className="space-y-1.5">
                        {section.indexedPrompts.map(({ flatIndex, text }) => {
                          const isAsked = Boolean(askedGuideIndices[flatIndex]);
                          return (
                            <li
                              key={`${section.id}-${flatIndex}`}
                              className={`p-2.5 rounded-[var(--sys-radius-sm)] border text-xs space-y-2 transition-colors ${
                                isAsked
                                  ? 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] opacity-75'
                                  : 'bg-[var(--sys-surface-lowest)] border-[var(--sys-outline-variant)]'
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAskedGuideIndices((prev) => ({
                                      ...prev,
                                      [flatIndex]: !prev[flatIndex],
                                    }))
                                  }
                                  aria-label={
                                    isAsked
                                      ? `Mark Q${flatIndex + 1} unasked`
                                      : `Mark Q${flatIndex + 1} asked`
                                  }
                                  className={`mt-0.5 w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 cursor-pointer ${
                                    isAsked
                                      ? 'bg-[var(--sys-primary)] border-[var(--sys-primary)] text-white'
                                      : 'border-[var(--sys-outline)] bg-transparent'
                                  }`}
                                >
                                  {isAsked && <Check className="w-3 h-3" />}
                                </button>
                                <p
                                  className={`flex-1 leading-relaxed ${
                                    isAsked
                                      ? 'line-through text-[var(--sys-on-surface-tertiary)]'
                                      : 'text-[var(--sys-on-surface)]'
                                  }`}
                                >
                                  <span className="font-mono font-semibold text-[var(--sys-primary)] mr-1">
                                    Q{flatIndex + 1}.
                                  </span>
                                  {text}
                                </p>
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => handleAskGuideQuestion(flatIndex, text)}
                                  className="text-[11px] font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                                >
                                  {isAsked ? 'Ask again' : 'Ask & log in transcript'}
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                </div>
              ) : (
                <ol className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {discussionGuide.map((qText, idx) => {
                    const isAsked = Boolean(askedGuideIndices[idx]);
                    return (
                      <li
                        key={idx}
                        className={`p-2.5 rounded-[var(--sys-radius-sm)] border text-xs space-y-2 transition-colors ${
                          isAsked
                            ? 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] opacity-75'
                            : 'bg-[var(--sys-surface-lowest)] border-[var(--sys-outline-variant)]'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setAskedGuideIndices((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            aria-label={isAsked ? `Mark Q${idx + 1} unasked` : `Mark Q${idx + 1} asked`}
                            className={`mt-0.5 w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 cursor-pointer ${
                              isAsked
                                ? 'bg-[var(--sys-primary)] border-[var(--sys-primary)] text-white'
                                : 'border-[var(--sys-outline)] bg-transparent'
                            }`}
                          >
                            {isAsked && <Check className="w-3 h-3" />}
                          </button>
                          <p className={`flex-1 leading-relaxed ${isAsked ? 'line-through text-[var(--sys-on-surface-tertiary)]' : 'text-[var(--sys-on-surface)]'}`}>
                            <span className="font-mono font-semibold text-[var(--sys-primary)] mr-1">
                              Q{idx + 1}.
                            </span>
                            {qText}
                          </p>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleAskGuideQuestion(idx, qText)}
                            className="text-[11px] font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                          >
                            {isAsked ? 'Ask again' : 'Ask & log in transcript'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}

          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--sys-primary)]" />
                <span>Suggested Follow-up</span>
              </h3>
              <button
                type="button"
                disabled={loadingFollowUp}
                onClick={() => void handleSuggestWithGemini()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sys-btn-secondary cursor-pointer disabled:opacity-50"
              >
                {loadingFollowUp && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{loadingFollowUp ? 'Thinking...' : 'Suggest with Gemini'}</span>
              </button>
            </div>

            <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2">
              <p className="text-sm text-[var(--sys-on-surface)] leading-relaxed">
                “{currentSuggestion}”
              </p>
              {aiFollowUp && (
                <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                  Gemini neutrality {aiFollowUp.score}/100 · {aiFollowUp.rationale}
                </p>
              )}
            </div>

            {followUpError && (
              <p
                role="alert"
                className="p-2.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] text-xs"
                style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
              >
                {followUpError}
              </p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyFollowup}
                className="flex-1 min-h-[40px] px-4 py-2 text-xs sys-btn-primary cursor-pointer"
              >
                Ask & Log in Transcript
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiFollowUp(null);
                  setSuggestionIdx((i) => i + 1);
                }}
                className="min-h-[40px] px-3.5 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Next
              </button>
            </div>
          </section>

          <BiasPanel
            prompts={liveBiasPrompts}
            onApplyNeutralPrompt={(neutralText) => setModeratorInput(neutralText)}
          />
        </div>
      </div>
    </div>
  );
};

export default AgenticSession;
