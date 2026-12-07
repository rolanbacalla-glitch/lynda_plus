import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Circle, Download, ShieldCheck, Square, VideoOff } from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { ASSETS } from '../data/mockData';
import PrivacyOverlay from '../components/PrivacyOverlay';

type CaptureMode = 'idle' | 'live' | 'simulated';

const ParticipantRecording: React.FC = () => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects } = useResearch();
  const project = projects.find((p) => p.id === projectId) || projects[0];

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [shieldActive, setShieldActive] = useState(true);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('idle');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopMediaTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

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

  const handleStartRecording = async () => {
    setFallbackNotice(null);
    setElapsedTime(0);

    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCaptureMode('simulated');
      setFallbackNotice(
        'Camera and microphone APIs are unavailable in this browser. Running in simulated preview mode.'
      );
      setIsRecording(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      setCaptureMode('live');

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      const preferredMime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(
        (mime) => MediaRecorder.isTypeSupported(mime)
      );

      chunksRef.current = [];
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          setRecordedUrl(url);
        }
        stopMediaTracks();
      };

      recorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
    } catch {
      stopMediaTracks();
      setCaptureMode('simulated');
      setFallbackNotice(
        'Camera or microphone permission was denied or no device was found. Continuing in simulated preview mode.'
      );
      setIsRecording(true);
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

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const downloadFilename = `${project.id || 'session'}-recording.webm`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
          Recording Booth
        </h1>
        <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
          {project.name} · Pre-flight privacy check &amp; session capture
        </p>
      </div>

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-container-low)] px-4 py-3 text-xs text-[var(--sys-on-surface-secondary)]"
        >
          <VideoOff className="w-4 h-4 shrink-0 mt-0.5 text-[var(--sys-primary)]" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="relative aspect-video rounded-[var(--sys-radius-lg)] overflow-hidden border border-[var(--sys-outline-variant)] bg-black">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${captureMode === 'live' && isRecording ? 'block' : 'hidden'}`}
            />

            {(captureMode !== 'live' || !isRecording) && (
              <img
                src={ASSETS.heroStudio}
                alt="Camera pre-flight feed"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-80"
              />
            )}

            {shieldActive && <PrivacyOverlay />}

            <div className="absolute bottom-4 left-4 z-30 bg-black/75 text-white px-3.5 py-2 rounded-[var(--sys-radius-sm)] border border-white/15 font-mono text-xs tabular-nums">
              {isRecording
                ? `REC ${formatTime(elapsedTime)} · ${captureMode === 'live' ? 'Live WebM' : 'Simulated'}`
                : recordedUrl
                  ? `Recorded ${formatTime(elapsedTime)} · Ready to download`
                  : 'Standby · Camera Ready'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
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
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .webm Clip</span>
              </a>
            )}

            {!isRecording && (recordedUrl || captureMode === 'simulated') && (
              <button
                type="button"
                onClick={() => navigate(`/dashboard/projects/${project.id}/insights`)}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-primary cursor-pointer"
              >
                <span>Proceed to Synthesis</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShieldActive((s) => !s)}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{shieldActive ? 'Disable Privacy Mask' : 'Enable Privacy Mask'}</span>
            </button>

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
        </div>

        <aside className="lg:col-span-4 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
          <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Pre-Flight Checklist</h2>
          <ul className="space-y-3 text-sm text-[var(--sys-on-surface-secondary)]">
            {[
              'Browser camera & microphone capture (WebM)',
              'Automatic fallback to simulated preview mode',
              'Client-side PII scrubbing ready for transcripts',
              'Privacy overlay & local .webm clip export',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[var(--sys-primary)] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
};

export default ParticipantRecording;
