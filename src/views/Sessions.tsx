import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  Check,
  Download,
  FileCheck2,
  Link2,
  Plus,
  ShieldCheck,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import type { ResearchSession } from '../data/mockData';
import MediaUploadModal from '../components/MediaUploadModal';
import { evaluateParticipantCooldown } from '../utils/panelCooldown';
import { downloadSessionIcs } from '../utils/calendarInvite';
import {
  downloadRedactionCertificate,
  generateRedactionCertificate,
  type RedactionCertificate,
} from '../utils/redactionReceipt';

const getDefaultDateTimeLocal = (): string => {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setHours(11, 30, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const formatScheduledAt = (value: string): string => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value.trim() || 'Upcoming';
  }
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
};

const Sessions: React.FC = () => {
  const navigate = useNavigate();
  const { sessions, projects, participants, addSession } = useResearch();
  const [filter, setFilter] = useState<'All' | ResearchSession['status']>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [participantName, setParticipantName] = useState(participants[0]?.name || '');
  const [scheduledAt, setScheduledAt] = useState(getDefaultDateTimeLocal);
  const [duration, setDuration] = useState('45 min');
  const [privacyShield, setPrivacyShield] = useState(true);
  const [activeCertificate, setActiveCertificate] = useState<RedactionCertificate | null>(null);
  const [copiedSessionId, setCopiedSessionId] = useState<string | null>(null);

  const effectiveProjectId = projects.some((p) => p.id === projectId)
    ? projectId
    : projects[0]?.id || '';
  const effectiveParticipantName =
    participants.length > 0
      ? participants.some((p) => p.name === participantName)
        ? participantName
        : participants[0].name
      : participantName;

  const getBoothUrl = (targetProjectId: string) =>
    `${window.location.origin}/dashboard/projects/${targetProjectId}/record`;

  const handleCopyBoothLink = (session: ResearchSession) => {
    const url = getBoothUrl(session.projectId);
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedSessionId(session.id);
    window.setTimeout(() => {
      setCopiedSessionId((prev) => (prev === session.id ? null : prev));
    }, 2000);
  };

  const selectedParticipantCooldown = useMemo(() => {
    const participant = participants.find((p) => p.name === participantName);
    if (!participant) return null;
    return evaluateParticipantCooldown(participant, sessions);
  }, [participants, participantName, sessions]);

  const handleOpenCertificate = async (session: ResearchSession) => {
    const cert = await generateRedactionCertificate({
      studyName: session.studyName,
      sessionId: session.id,
      rules: {
        biometricFaceBlur: session.privacyShield,
        financialDomMask: session.privacyShield,
        identityDomScrub: session.privacyShield,
      },
    });
    setActiveCertificate(cert);
  };

  const filtered = useMemo(
    () => (filter === 'All' ? sessions : sessions.filter((s) => s.status === filter)),
    [sessions, filter]
  );

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const project = projects.find((p) => p.id === effectiveProjectId) || projects[0];
    if (!project) return;
    const cleanParticipant = effectiveParticipantName.trim() || 'Guest Participant';
    const participant = participants.find((p) => p.name === cleanParticipant);
    addSession({
      projectId: project.id,
      studyName: project.name,
      participantName: cleanParticipant,
      participantRole: participant?.role || 'Verified Panellist',
      scheduledAt: formatScheduledAt(scheduledAt),
      duration,
      status: 'Scheduled',
      privacyShield,
      summary: `Moderated session scheduled for ${project.name}.`,
    });
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">Sessions</h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
            Live interview rooms, upcoming bookings, and synthesised session recordings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setIsUploadModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Recording</span>
          </button>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Session</span>
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Filter sessions"
        className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)]"
      >
        {(['All', 'Live', 'Scheduled', 'Completed'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={filter === tab}
            onClick={() => setFilter(tab)}
            className={`min-h-[36px] px-4 py-1 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors cursor-pointer ${
              filter === tab
                ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest divide-y divide-[var(--sys-outline-variant)]">
        {filtered.map((session) => (
          <div
            key={session.id}
            className="p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[var(--sys-surface-low)]/50 transition-colors"
          >
            <div className="flex items-start gap-4 min-w-0">
              <img
                src={session.participantAvatar}
                alt={session.participantName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-[var(--sys-radius-md)] object-cover border border-[var(--sys-outline-variant)] shrink-0 mt-0.5"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span
                    className="font-semibold"
                    style={{
                      color:
                        session.status === 'Live'
                          ? 'var(--sys-danger-fg)'
                          : session.status === 'Completed'
                          ? 'var(--sys-success-fg)'
                          : 'var(--sys-primary)',
                    }}
                  >
                    {session.status}
                  </span>
                  <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                  <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                    {session.scheduledAt}
                  </span>
                  <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                  <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                    {session.duration}
                  </span>
                  {session.privacyShield && (
                    <>
                      <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                      <span className="inline-flex items-center gap-1 text-[var(--sys-on-surface-secondary)]">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                        Privacy Shield
                      </span>
                    </>
                  )}
                </div>

                <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                  {session.studyName} — {session.participantName}
                </h2>
                <p className="text-xs text-[var(--sys-on-surface-secondary)]">{session.summary}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {session.status !== 'Completed' && (
                <>
                  <button
                    type="button"
                    onClick={() => downloadSessionIcs(session, getBoothUrl(session.projectId))}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
                    title="Download RFC 5545 calendar invite (.ics)"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                    <span>.ics Invite</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyBoothLink(session)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
                    title="Copy participant recording booth URL"
                  >
                    {copiedSessionId === session.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Copy Booth</span>
                      </>
                    )}
                  </button>
                </>
              )}
              {session.privacyShield && (
                <button
                  type="button"
                  onClick={() => void handleOpenCertificate(session)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                  <span>Receipt</span>
                </button>
              )}
              <Link
                to={`/dashboard/projects/${session.projectId}/record`}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs sys-btn-secondary whitespace-nowrap no-underline"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Booth</span>
              </Link>
              <Link
                to={
                  session.status === 'Completed'
                    ? `/dashboard/projects/${session.projectId}/insights`
                    : `/dashboard/projects/${session.projectId}/session`
                }
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 text-xs sys-btn-primary whitespace-nowrap no-underline"
              >
                <span>{session.status === 'Completed' ? 'View Synthesis' : 'Open Live Room'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="py-14 text-center text-sm text-[var(--sys-on-surface-secondary)]">
            No sessions in this status yet.
          </div>
        )}
      </div>

      {/* Schedule Session Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setIsModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSchedule}
            className="relative z-10 w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="schedule-modal-title" className="text-lg font-bold text-[var(--sys-on-surface)]">
                Schedule Interview Session
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="session-study"
                  className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                >
                  Study
                </label>
                {projects.length === 0 ? (
                  <div className="p-3 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-xs text-[var(--sys-on-surface-secondary)] flex items-center justify-between gap-2">
                    <span>Create a study before scheduling a session.</span>
                    <Link
                      to="/dashboard/create"
                      className="font-semibold text-[var(--sys-primary)] hover:underline whitespace-nowrap"
                    >
                      New Study
                    </Link>
                  </div>
                ) : (
                  <select
                    id="session-study"
                    value={effectiveProjectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full h-10 px-3 text-sm sys-input"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="session-participant"
                  className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                >
                  Participant
                </label>
                {participants.length > 0 ? (
                  <select
                    id="session-participant"
                    value={effectiveParticipantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    className="w-full h-10 px-3 text-sm sys-input"
                  >
                    {participants.map((p) => {
                      const cooldown = evaluateParticipantCooldown(p, sessions);
                      return (
                        <option key={p.id} value={p.name}>
                          {p.name} ({p.role}) {cooldown.canInviteSafely ? '' : `· ${cooldown.label}`}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    id="session-participant"
                    type="text"
                    required
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="Enter participant name..."
                    className="w-full h-10 px-3 text-sm sys-input"
                  />
                )}
                {selectedParticipantCooldown && !selectedParticipantCooldown.canInviteSafely && (
                  <p
                    className="mt-1.5 flex items-start gap-1.5 rounded-[var(--sys-radius-sm)] px-2.5 py-2 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--sys-warning-bg)',
                      color: 'var(--sys-warning-fg)',
                    }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{selectedParticipantCooldown.detail}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="session-datetime"
                    className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                  >
                    Date &amp; Time
                  </label>
                  <input
                    id="session-datetime"
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full h-10 px-3 text-sm sys-input"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="session-duration"
                    className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
                  >
                    Duration
                  </label>
                  <select
                    id="session-duration"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full h-10 px-3 text-sm sys-input"
                  >
                    <option value="30 min">30 min</option>
                    <option value="45 min">45 min</option>
                    <option value="60 min">60 min</option>
                  </select>
                </div>
              </div>

              <label
                htmlFor="session-privacy-shield"
                className="flex items-center justify-between pt-2 text-xs font-medium text-[var(--sys-on-surface)] cursor-pointer"
              >
                <span>Enable Privacy Shield redaction</span>
                <input
                  id="session-privacy-shield"
                  type="checkbox"
                  checked={privacyShield}
                  onChange={(e) => setPrivacyShield(e.target.checked)}
                  className="w-4 h-4 accent-[var(--sys-primary)]"
                />
              </label>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={projects.length === 0}
                className="px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
              >
                Confirm Booking
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Redaction Audit Certificate Modal */}
      {activeCertificate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="redaction-cert-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setActiveCertificate(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl tabular-nums">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-[var(--sys-primary)] font-semibold">
                  {activeCertificate.certificateId}
                </p>
                <h2 id="redaction-cert-title" className="text-lg font-bold text-[var(--sys-on-surface)] mt-0.5">
                  Pre-Ingestion Redaction Certificate
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveCertificate(null)}
                aria-label="Close certificate"
                className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--sys-on-surface-tertiary)]">Study</span>
                <span className="font-semibold text-[var(--sys-on-surface)] text-right">
                  {activeCertificate.studyName}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--sys-on-surface-tertiary)]">Region</span>
                <span className="font-mono text-[var(--sys-on-surface)]">
                  {activeCertificate.storageRegion}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--sys-on-surface-tertiary)]">Issued</span>
                <span className="font-mono text-[var(--sys-on-surface)]">
                  {activeCertificate.issuedAt}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <p className="font-semibold text-[var(--sys-on-surface-secondary)]">
                Masked Selectors &amp; Streams
              </p>
              <ul className="space-y-1 font-mono text-[11px] text-[var(--sys-on-surface)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] rounded-[var(--sys-radius-md)] p-3">
                {activeCertificate.maskedSelectors.map((sel) => (
                  <li key={sel}>{sel}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[var(--sys-on-surface-secondary)]">SHA-256 Digest</p>
              <p className="font-mono text-[11px] break-all p-3 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)]">
                {activeCertificate.sha256Digest}
              </p>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveCertificate(null)}
                className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => downloadRedactionCertificate(activeCertificate)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sys-btn-primary cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaUploadModal
        isOpen={isUploadModalOpen}
        defaultProjectId={projectId}
        onClose={() => setIsUploadModalOpen(false)}
        onComplete={(analysis) => {
          navigate(`/dashboard/projects/${analysis.projectId}/insights`);
        }}
      />
    </div>
  );
};

export default Sessions;
