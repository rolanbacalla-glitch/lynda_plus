import React, { useMemo, useState } from 'react';
import { AlertCircle, Cloud, FileAudio, FileVideo, Loader2, ShieldCheck, Upload, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useResearch } from '../contexts/ResearchContext';
import type { SessionAnalysis } from '../data/mockData';
import { analyzeSessionMedia, MAX_MEDIA_BYTES } from '../services/mediaAnalysisService';

interface MediaUploadModalProps {
  isOpen: boolean;
  defaultProjectId?: string;
  onClose: () => void;
  onComplete?: (analysis: SessionAnalysis) => void;
}

const ACCEPTED_MEDIA = '.mp4,.webm,.mov,.mp3,.wav,.m4a,.ogg,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/wav,audio/mp4,audio/ogg';

const MediaUploadModal: React.FC<MediaUploadModalProps> = ({
  isOpen,
  defaultProjectId,
  onClose,
  onComplete,
}) => {
  const { projects, participants, saveSessionAnalysis } = useResearch();
  const { isDemoMode, signInWithGoogle } = useAuth();

  const resolvedDefaultProject = useMemo(() => {
    if (defaultProjectId && projects.some((p) => p.id === defaultProjectId)) {
      return defaultProjectId;
    }
    return projects[0]?.id || '';
  }, [defaultProjectId, projects]);

  const [projectId, setProjectId] = useState(resolvedDefaultProject);
  const [participantName, setParticipantName] = useState(participants[0]?.name || 'Participant 1');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeProject =
    projects.find((p) => p.id === projectId) ||
    projects.find((p) => p.id === resolvedDefaultProject) ||
    projects[0];

  const handleFilePicked = (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (file.size <= 0) {
      setError('Selected file is empty.');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      setError('Recording exceeds 40 MB. Upload an MP4, WebM, MOV, MP3, WAV, M4A, or OGG clip under 40 MB.');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      setError('Sign in with Google to transcribe and analyse recordings with server-side Gemini.');
      return;
    }
    if (!activeProject || !selectedFile) return;

    setIsProcessing(true);
    setError(null);

    try {
      const result = await analyzeSessionMedia({
        file: selectedFile,
        studyName: activeProject.name,
        studyObjective: activeProject.objective,
        participantName: participantName.trim() || 'Participant',
      });

      const mediaObjectUrl = URL.createObjectURL(selectedFile);

      const saved = await saveSessionAnalysis({
        projectId: activeProject.id,
        studyName: activeProject.name,
        participantName: participantName.trim() || 'Participant',
        fileName: result.fileName,
        durationLabel: result.durationLabel,
        summary: result.summary,
        transcript: result.transcript,
        chapters: result.chapters,
        themes: result.themes,
        insights: result.insights,
        mediaObjectUrl,
      });

      setSelectedFile(null);
      onClose();
      if (onComplete) {
        onComplete(saved);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to transcribe and synthesise recording.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const sizeMb = selectedFile ? (selectedFile.size / (1024 * 1024)).toFixed(2) : null;
  const isAudio = selectedFile?.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg)$/i.test(selectedFile?.name || '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-media-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={() => {
          if (!isProcessing) onClose();
        }}
        aria-hidden="true"
      />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 w-full max-w-lg rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="upload-media-modal-title" className="text-lg font-bold text-[var(--sys-on-surface)]">
              Upload Session Recording
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Transcribe audio or video with Gemini, scrub PII automatically, and extract timestamped chapters &amp; insights.
            </p>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          {isDemoMode && (
            <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-primary-container)]/50 border border-[var(--sys-primary)]/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[var(--sys-on-surface)]">
                  Google Sign-In required for live Gemini media analysis
                </p>
                <p className="text-[var(--sys-on-surface-secondary)]">
                  Server-side transcription and video synthesis are disabled in unauthenticated Demo Preview.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signInWithGoogle().catch(() => undefined)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="upload-media-study"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Target Study
            </label>
            <select
              id="upload-media-study"
              value={activeProject?.id || ''}
              disabled={isDemoMode || isProcessing || projects.length === 0}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full h-10 px-3 text-sm sys-input"
            >
              {projects.length === 0 ? (
                <option value="">Create a study first</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="upload-media-participant"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Participant Label
            </label>
            <input
              id="upload-media-participant"
              type="text"
              required
              disabled={isProcessing}
              list="participant-suggestions"
              value={participantName}
              onChange={(e) => setParticipantName(e.target.value)}
              placeholder="e.g. Sarah Chen or Participant 4"
              className="w-full h-10 px-3 text-sm sys-input"
            />
            <datalist id="participant-suggestions">
              {participants.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
              Media File (MP4, WebM, MOV, MP3, WAV, M4A, OGG · max 40 MB)
            </span>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                if (!isProcessing) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!isProcessing) {
                  handleFilePicked(e.dataTransfer.files?.[0]);
                }
              }}
              className={`flex flex-col items-center justify-center gap-2 rounded-[var(--sys-radius-md)] border border-dashed p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[var(--sys-primary)] bg-[var(--sys-primary-container)]/35'
                  : 'border-[var(--sys-outline)] bg-[var(--sys-surface-low)] hover:border-[var(--sys-primary)]'
              } ${isDemoMode || isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
            >
              <input
                type="file"
                accept={ACCEPTED_MEDIA}
                disabled={isDemoMode || isProcessing}
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
                className="sr-only"
              />
              {selectedFile ? (
                <>
                  {isAudio ? (
                    <FileAudio className="w-6 h-6 text-[var(--sys-primary)]" />
                  ) : (
                    <FileVideo className="w-6 h-6 text-[var(--sys-primary)]" />
                  )}
                  <p className="text-xs font-semibold text-[var(--sys-on-surface)] break-all">
                    {selectedFile.name}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
                    {sizeMb} MB · Click to replace
                  </p>
                </>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-[var(--sys-primary)]" />
                  <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                    Drop video or audio here, or click to browse
                  </p>
                  <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                    Runs server-side Gemini multimodal analysis &amp; speech transcription
                  </p>
                </>
              )}
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] px-3 py-2 text-[11px] text-[var(--sys-on-surface-secondary)]">
            <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
            <span>
              Emails, cards, IBANs, and phone numbers are automatically redacted from transcripts before storage.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--sys-radius-sm)] p-3 text-xs"
              style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="pt-1 flex justify-end gap-2">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isDemoMode || isProcessing || !selectedFile || !activeProject}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Analysing Media...</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Transcribe &amp; Synthesise</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default MediaUploadModal;
