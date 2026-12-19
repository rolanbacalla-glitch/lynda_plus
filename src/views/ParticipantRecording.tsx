import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  Circle,
  Download,
  Loader2,
  Monitor,
  Sparkles,
  Square,
  VideoOff,
} from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { useAuth } from '../hooks/useAuth';
import { analyzeSessionMedia, MAX_MEDIA_BYTES } from '../services/mediaAnalysisService';

type CaptureMode = 'idle' | 'live';
type CaptureSource = 'camera' | 'screen';

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number
) {
  if (srcW <= 0 || srcH <= 0) return;
  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > destRatio) {
    sw = srcH * destRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / destRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, destW, destH);
}

const ParticipantRecording: React.FC = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects, saveSessionAnalysis } = useResearch();
  const { isDemoMode, signInWithGoogle } = useAuth();
  const project = projects.find((p) => p.id === projectId) || projects[0] || null;

  const [captureSource, setCaptureSource] = useState<CaptureSource>('camera');
  const [participantName, setParticipantName] = useState('Participant 1');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('idle');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRefs = useRef<MediaStream[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);

  const stopRenderLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopMediaTracks = useCallback(() => {
    stopRenderLoop();
    for (const stream of streamRefs.current) {
      stream.getTracks().forEach((track) => track.stop());
    }
    streamRefs.current = [];
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [stopRenderLoop]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setElapsedTime((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  useEffect(() => {
    return () => {
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl]);

  const startCanvasRecorderLoop = useCallback(
    (audioTracks: MediaStreamTrack[]) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;

      const drawFrame = () => {
        const w = canvas.width;
        const h = canvas.height;
        ctx.fillStyle = '#0B0C10';
        ctx.fillRect(0, 0, w, h);

        const video = videoRef.current;
        if (video && video.readyState >= 2) {
          drawCoverImage(ctx, video, video.videoWidth || w, video.videoHeight || h, w, h);
        }

        rafRef.current = window.requestAnimationFrame(drawFrame);
      };

      drawFrame();

      if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        return false;
      }

      const canvasStream = canvas.captureStream(30);
      streamRefs.current.push(canvasStream);

      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioTracks,
      ]);

      const preferredMime = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ].find((mime) => MediaRecorder.isTypeSupported(mime));

      chunksRef.current = [];
      const recorder = preferredMime
        ? new MediaRecorder(combined, { mimeType: preferredMime })
        : new MediaRecorder(combined);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          setRecordedBlob(blob);
          setRecordedUrl(url);
        }
        stopMediaTracks();
      };

      recorderRef.current = recorder;
      recorder.start(1000);
      return true;
    },
    [stopMediaTracks]
  );

  const handleStartRecording = async () => {
    setFallbackNotice(null);
    setAnalysisError(null);
    setElapsedTime(0);
    setRecordedBlob(null);

    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    const canCaptureLive =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof MediaRecorder !== 'undefined';

    if (!canCaptureLive) {
      setCaptureMode('idle');
      setFallbackNotice(
        'Camera and screen capture APIs are unavailable in this browser. Please switch to a modern desktop browser or upload an existing recording from Study Insights.'
      );
      return;
    }

    try {
      let primaryStream: MediaStream;
      let micStream: MediaStream | null = null;

      if (captureSource === 'screen' && navigator.mediaDevices.getDisplayMedia) {
        primaryStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        try {
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          micStream = null;
        }
      } else {
        primaryStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
      }

      streamRefs.current = micStream ? [primaryStream, micStream] : [primaryStream];
      setCaptureMode('live');

      if (videoRef.current) {
        videoRef.current.srcObject = primaryStream;
        await videoRef.current.play().catch(() => undefined);
      }

      const audioTracks = [
        ...primaryStream.getAudioTracks(),
        ...(micStream ? micStream.getAudioTracks() : []),
      ];

      const primaryVideoTrack = primaryStream.getVideoTracks()[0];
      if (primaryVideoTrack) {
        primaryVideoTrack.onended = () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
            recorderRef.current = null;
          }
          setIsRecording(false);
        };
      }

      startCanvasRecorderLoop(audioTracks);
      setIsRecording(true);
    } catch {
      stopMediaTracks();
      setCaptureMode('idle');
      setFallbackNotice(
        'Camera or screen permission was denied, or no capture device was detected. Allow access in your browser settings to record, or upload a clip from Study Insights.'
      );
    }
  };

  const handleStopRecording = () => {
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      recorderRef.current = null;
    } else {
      stopMediaTracks();
    }
  };

  const handleAnalyseRecording = async () => {
    if (!project || !recordedBlob) return;
    if (isDemoMode) {
      setAnalysisError('Sign in with Google to transcribe and analyse recordings with server-side Gemini.');
      return;
    }
    if (recordedBlob.size > MAX_MEDIA_BYTES) {
      setAnalysisError('Recorded clip exceeds 40 MB. Record a shorter segment to analyse with Gemini.');
      return;
    }

    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const filename = `${project.id}-session.webm`;
      const file = new File([recordedBlob], filename, { type: 'video/webm' });
      const result = await analyzeSessionMedia({
        file,
        studyName: project.name,
        studyObjective: project.objective,
        participantName: participantName.trim() || 'Participant 1',
      });

      const mediaObjectUrl = URL.createObjectURL(file);
      await saveSessionAnalysis({
        projectId: project.id,
        studyName: project.name,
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

      navigate(`/dashboard/projects/${project.id}/insights`);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to transcribe and synthesise this recording.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  if (!project) {
    return (
      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-10 text-center space-y-4">
        <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">No study selected</h1>
        <p className="text-sm text-[var(--sys-on-surface-secondary)]">
          Create a research study first to launch the Recording Booth.
        </p>
        <Link
          to="/dashboard/create"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary no-underline"
        >
          <span>Create Study</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  const downloadFilename = `${project.id}-session.webm`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
            Recording Booth
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
            {project.name} · Camera or screen WebM capture with automatic transcript PII scrubbing
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setCaptureSource('camera')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] cursor-pointer disabled:opacity-50 ${
              captureSource === 'camera'
                ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                : 'text-[var(--sys-on-surface-secondary)]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Camera + Mic</span>
          </button>
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setCaptureSource('screen')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] cursor-pointer disabled:opacity-50 ${
              captureSource === 'screen'
                ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                : 'text-[var(--sys-on-surface-secondary)]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Screen + Mic</span>
          </button>
        </div>
      </div>

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] px-4 py-3 text-xs text-[var(--sys-on-surface-secondary)]"
        >
          <VideoOff className="w-4 h-4 shrink-0 mt-0.5 text-[var(--sys-primary)]" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="relative aspect-video rounded-[var(--sys-radius-lg)] overflow-hidden border border-[var(--sys-outline-variant)] bg-black">
            {/* Hidden raw capture feed drawn into the compositing canvas */}
            <video ref={videoRef} autoPlay muted playsInline className="hidden" />

            {/* Live compositing canvas */}
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              className={`w-full h-full object-cover ${isRecording ? 'block' : 'hidden'}`}
            />

            {/* Recorded WebM playback preview after stopping */}
            {!isRecording && recordedUrl && (
              <video
                src={recordedUrl}
                controls
                playsInline
                className="w-full h-full object-cover"
              />
            )}

            {/* Pre-flight standby preview */}
            {!isRecording && !recordedUrl && (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center text-white/75">
                {captureSource === 'screen' ? (
                  <Monitor className="w-10 h-10 text-white/50" />
                ) : (
                  <Camera className="w-10 h-10 text-white/50" />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    {captureSource === 'screen'
                      ? 'Ready to capture screen & microphone'
                      : 'Ready to capture camera & microphone'}
                  </p>
                  <p className="text-xs text-white/60 max-w-sm">
                    Your browser will prompt for permission when you click Start Recording.
                  </p>
                </div>
              </div>
            )}

            <div className="pointer-events-none absolute bottom-4 left-4 z-30 bg-black/80 text-white px-3.5 py-2 rounded-[var(--sys-radius-sm)] border border-white/15 font-mono text-xs tabular-nums">
              {isRecording
                ? `REC ${formatTime(elapsedTime)} · ${
                    captureMode === 'live' ? 'Live WebM' : 'Connecting'
                  }`
                : recordedUrl
                  ? `Recorded ${formatTime(elapsedTime)} · WebM Ready`
                  : `Standby · ${captureSource === 'screen' ? 'Screen + Mic' : 'Camera + Mic'} Ready`}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={() => void handleStartRecording()}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs sys-btn-primary cursor-pointer"
              >
                <Circle className="w-3.5 h-3.5 fill-current" />
                <span>{recordedUrl ? 'Record Again' : 'Start Recording'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 text-xs font-semibold rounded-[var(--sys-radius-md)] text-white cursor-pointer"
                style={{ backgroundColor: 'var(--ref-danger)' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Recording</span>
              </button>
            )}

            {recordedUrl && !isRecording && (
              <a
                href={recordedUrl}
                download={downloadFilename}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer no-underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .webm Clip</span>
              </a>
            )}

            {recordedBlob && !isRecording && (
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyseRecording()}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
              >
                {analyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{analyzing ? 'Analysing with Gemini...' : 'Transcribe & Analyse with Gemini'}</span>
              </button>
            )}

            {!isRecording && (
              <button
                type="button"
                onClick={() => navigate(`/dashboard/projects/${project.id}/insights`)}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                <span>Open Insights</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                handleStopRecording();
                navigate('/dashboard/sessions');
              }}
              className="min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {analysisError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] p-3.5 text-xs"
              style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{analysisError}</span>
              </div>
              {isDemoMode && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-3 py-1.5 text-xs sys-btn-primary cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
          <div className="space-y-1.5">
            <label
              htmlFor="booth-participant-name"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Participant Label for Transcript
            </label>
            <input
              id="booth-participant-name"
              type="text"
              value={participantName}
              onChange={(e) => setParticipantName(e.target.value)}
              placeholder="e.g. Participant 1"
              className="w-full h-9 px-3 text-xs sys-input"
            />
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Pre-Flight Checklist</h2>
            <ul className="space-y-3 text-sm text-[var(--sys-on-surface-secondary)]">
              {[
                'Camera + Mic or Screen Share + Mic WebM capture',
                '1280×720 local browser recording before upload',
                'Automatic text PII scrubbing on generated transcripts & notes',
                'Use dummy credentials when testing live forms (video is not auto-masked)',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[var(--sys-primary)] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default ParticipantRecording;
