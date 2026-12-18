import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  Check,
  CheckSquare,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  GitCompare,
  HardDrive,
  ImagePlus,
  Link2,
  Loader2,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { useAuth } from '../hooks/useAuth';
import { useSyntheticLab } from '../hooks/useSyntheticLab';
import MediaUploadModal from '../components/MediaUploadModal';
import { SyntheticDryRunStudio } from '../components/SyntheticDryRunStudio';
import { exportStudyBriefToDrive } from '../services/googleDriveService';
import {
  exportInsightToJira,
  exportInsightToLinear,
  notifySlackInsight,
} from '../services/integrationService';
import {
  importFigmaFrames,
  isSafeFigmaUrl,
  isSafeHttpsUrl,
  type FigmaImportedFrame,
} from '../services/figmaService';
import {
  compressImageFileToStimulusDataUrl,
  isSafeStimulusImageUrl,
} from '../services/stimulusImageService';
import { ASSETS, mockThemes, type InsightItem } from '../data/mockData';
import { METHOD_PLAYBOOK } from '../data/methodPlaybook';
import { auditResearchQuestion } from '../data/biasAnalyzer';

const HIGHLIGHT_REEL_VIDEO_URL = `${import.meta.env.BASE_URL}samples/ux-highlight-reel.mp4`;

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedLeading = raw.replace(/^[\s]+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedLeading) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

const VIDEO_CHAPTERS = [
  {
    id: 'ch1',
    time: '04:12',
    startSeconds: 0,
    label: 'Address lookup friction',
    speaker: 'Sarah Chen',
    quote:
      '“I typed my street name into the lookup field and thought the form froze when manual entry disappeared.”',
  },
  {
    id: 'ch2',
    time: '09:40',
    startSeconds: 6,
    label: 'Order summary clarity',
    speaker: 'Marcus Miller',
    quote:
      '“Seeing the line-item tax next to the Confirm button gave me immediate confidence on the final charge.”',
  },
  {
    id: 'ch3',
    time: '14:05',
    startSeconds: 24,
    label: 'Seat role hesitation',
    speaker: 'Elena Rodriguez',
    quote:
      '“I wanted to invite our PM as a viewer, but I had to hover over a tiny icon to confirm they couldn’t edit scripts.”',
  },
];

const CLICK_HOTSPOTS = [
  { id: 'h1', x: 61, y: 60, pct: '54%', label: 'Confirm & Pay CTA' },
  { id: 'h2', x: 39, y: 52, pct: '29%', label: 'Address Lookup Input' },
  { id: 'h3', x: 61, y: 42, pct: '17%', label: 'Order Summary Total' },
];

interface TimelineMarker {
  id: string;
  pct: number;
  time: string;
  startSeconds: number;
  kind: 'hesitation' | 'redaction' | 'chapter';
  label: string;
  detail: string;
  chapterId: string;
}

const UNIFIED_TIMELINE_MARKERS: TimelineMarker[] = [
  {
    id: 'tm-1',
    pct: 12,
    time: '04:12',
    startSeconds: 0,
    kind: 'hesitation',
    label: '4.2s Rage-Click Spike',
    detail: 'Participants clicked disabled postcode suggestion 3× before finding manual entry.',
    chapterId: 'ch1',
  },
  {
    id: 'tm-2',
    pct: 36,
    time: '07:18',
    startSeconds: 4,
    kind: 'redaction',
    label: 'In-Buffer IBAN Masking',
    detail: 'Privacy Shield scrubbed 2 live sort codes and 1 card PAN in browser memory.',
    chapterId: 'ch2',
  },
  {
    id: 'tm-3',
    pct: 58,
    time: '09:40',
    startSeconds: 6,
    kind: 'chapter',
    label: 'Order Summary Clarity',
    detail: 'Tax line item adjacent to Confirm reduced final-step hesitation.',
    chapterId: 'ch2',
  },
  {
    id: 'tm-4',
    pct: 84,
    time: '14:05',
    startSeconds: 24,
    kind: 'hesitation',
    label: 'Role Permission Hover Loop',
    detail: 'PMs hovered seat permission badges for 6.1s to verify Viewer vs. Editor scope.',
    chapterId: 'ch3',
  },
];

const SEGMENT_SPLITS = [
  {
    id: 'split-1',
    topic: 'SSO & Workspace Permission Gates',
    segmentA: { name: 'Enterprise Legal & Security', stance: 'Mandates SAML SSO before sharing clip URLs', share: '4/4 accounts' },
    segmentB: { name: 'Self-Serve Product Squads', stance: 'Abandoned onboarding when SSO blocked 1-click invite', share: '3/4 squads' },
    impact: 'High churn risk on self-serve activation · Keep guest viewer links token-scoped',
    chapterId: 'ch3',
  },
  {
    id: 'split-2',
    topic: 'Address Lookup vs. Manual Override',
    segmentA: { name: 'UK Retail Buyers', stance: 'Preferred automatic postcode autocomplete', share: '5/6 users' },
    segmentB: { name: 'EU / Corporate Treasury', stance: 'Needed immediate manual multi-line input', share: '4/4 users' },
    impact: '£18k/mo estimated checkout drop-off · Surface manual fallback link upfront',
    chapterId: 'ch1',
  },
];

const ProjectInsights: React.FC = () => {
  const { projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    projects,
    insights,
    sessionAnalyses,
    studyResponses,
    mediaObjectUrls,
    addInsight,
    promoteInsightToTask,
    updateProjectStimulus,
    updateProjectQuestions,
    logDriveExport,
  } = useResearch();
  const { driveAccessToken, connectGoogleDrive, isDemoMode } = useAuth();
  const { runs: syntheticRuns } = useSyntheticLab();
  const syntheticSectionRef = useRef<HTMLElement | null>(null);

  const project = projects.find((p) => p.id === projectId) || projects[0] || null;
  const [severityFilter, setSeverityFilter] = useState<'All' | InsightItem['severity']>('All');
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>('');
  const [activeChapterId, setActiveChapterId] = useState(
    searchParams.get('chapter') || VIDEO_CHAPTERS[0].id
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [videoProgress, setVideoProgress] = useState(0);
  const [copiedClipLink, setCopiedClipLink] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [exportStatusByInsight, setExportStatusByInsight] = useState<
    Record<string, { text: string; url?: string; isError?: boolean }>
  >({});
  const [figmaDraft, setFigmaDraft] = useState<string | null>(null);
  const [figmaTokenInput, setFigmaTokenInput] = useState('');
  const [importedFrames, setImportedFrames] = useState<FigmaImportedFrame[]>([]);
  const [importingFigma, setImportingFigma] = useState(false);
  const [figmaError, setFigmaError] = useState<string | null>(null);
  const [uploadingStimulusImage, setUploadingStimulusImage] = useState(false);
  const [stimulusUploadNotice, setStimulusUploadNotice] = useState<string | null>(null);
  const [stimulusUploadError, setStimulusUploadError] = useState<string | null>(null);
  const stimulusFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newQuestionInput, setNewQuestionInput] = useState('');
  const [savingQuestions, setSavingQuestions] = useState(false);
  const [questionNotice, setQuestionNotice] = useState<string | null>(null);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const figmaPrototypeUrl = figmaDraft ?? project?.figmaUrl ?? '';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [showHotspots, setShowHotspots] = useState(true);
  const [selectedTimelineId, setSelectedTimelineId] = useState<string>(UNIFIED_TIMELINE_MARKERS[0].id);
  const [showNewForm, setShowNewForm] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newSeverity, setNewSeverity] = useState<InsightItem['severity']>('Opportunity');
  const [exportingDrive, setExportingDrive] = useState(false);
  const [driveExportLink, setDriveExportLink] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);

  const handleExportToDrive = async () => {
    if (!project) return;
    setExportingDrive(true);
    setDriveError(null);
    setDriveExportLink(null);
    try {
      let token = driveAccessToken;
      if (!token) {
        token = await connectGoogleDrive();
      }
      if (!token) {
        setDriveError('Google Drive authorisation is required to export this study brief.');
        return;
      }
      const created = await exportStudyBriefToDrive(token, project, insights, syntheticRuns);
      logDriveExport({
        driveFileId: created.id,
        fileName: created.name,
        mimeType: created.mimeType,
        action: 'export_brief',
        studyName: project.name,
        webViewLink: created.webViewLink || '',
      });
      setDriveExportLink(created.webViewLink || '/dashboard/drive');
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Failed to export brief to Google Drive.');
    } finally {
      setExportingDrive(false);
    }
  };

  const projectAnalyses = useMemo(
    () => (project ? sessionAnalyses.filter((a) => a.projectId === project.id) : []),
    [sessionAnalyses, project]
  );

  const activeAnalysis =
    projectAnalyses.find((a) => a.id === selectedAnalysisId) || projectAnalyses[0] || null;

  const displayChapters = useMemo(
    () => (activeAnalysis?.chapters?.length ? activeAnalysis.chapters : VIDEO_CHAPTERS),
    [activeAnalysis]
  );

  const displayThemes = useMemo(
    () => (activeAnalysis?.themes?.length ? activeAnalysis.themes : mockThemes),
    [activeAnalysis]
  );

  const themeMaxCount = useMemo(
    () => Math.max(...displayThemes.map((t) => t.count), 1),
    [displayThemes]
  );

  const uploadedMediaUrl = activeAnalysis ? mediaObjectUrls[activeAnalysis.id] : undefined;
  const isAudioUpload = Boolean(
    activeAnalysis && /\.(mp3|wav|m4a|ogg)$/i.test(activeAnalysis.fileName)
  );

  const projectResponses = useMemo(
    () => (project ? studyResponses.filter((r) => r.studyId === project.id) : []),
    [studyResponses, project]
  );

  const liveClickPins = useMemo(
    () => projectResponses.filter((r) => r.clickX >= 0 && r.clickY >= 0),
    [projectResponses]
  );

  const allProjectInsights = useMemo(
    () => (project ? insights.filter((i) => i.projectId === project.id) : []),
    [insights, project]
  );

  const severityCounts = useMemo(() => {
    const critical = allProjectInsights.filter((i) => i.severity === 'Critical').length;
    const opportunity = allProjectInsights.filter((i) => i.severity === 'Opportunity').length;
    const positive = allProjectInsights.filter((i) => i.severity === 'Positive').length;
    const total = Math.max(allProjectInsights.length, 1);
    return { critical, opportunity, positive, total };
  }, [allProjectInsights]);

  const studyInsights = useMemo(() => {
    return severityFilter === 'All'
      ? allProjectInsights
      : allProjectInsights.filter((item) => item.severity === severityFilter);
  }, [allProjectInsights, severityFilter]);

  const activeChapter =
    displayChapters.find((c) => c.id === activeChapterId) || displayChapters[0];

  const displayTimelineMarkers = useMemo<TimelineMarker[]>(() => {
    if (!activeAnalysis && allProjectInsights.length === 0 && projectResponses.length === 0) {
      return UNIFIED_TIMELINE_MARKERS;
    }

    const totalPiiRedacted = projectResponses.reduce((sum, r) => sum + (r.piiRedactedCount || 0), 0);
    const derived: TimelineMarker[] = displayChapters.slice(0, 4).map((ch, idx) => {
      const pct = Math.min(92, Math.max(10, Math.round(((idx + 1) / (displayChapters.length + 1)) * 100)));
      const matchingInsight = allProjectInsights[idx];
      const kind: TimelineMarker['kind'] =
        matchingInsight?.severity === 'Critical'
          ? 'hesitation'
          : idx === 1 && totalPiiRedacted > 0
          ? 'redaction'
          : 'chapter';
      return {
        id: `live-tm-${ch.id}`,
        pct,
        time: ch.time,
        startSeconds: ch.startSeconds,
        kind,
        label: ch.label,
        detail: ch.quote,
        chapterId: ch.id,
      };
    });

    if (totalPiiRedacted > 0 && !derived.some((m) => m.kind === 'redaction')) {
      derived.push({
        id: 'live-tm-pii',
        pct: 68,
        time: displayChapters[0]?.time || '00:00',
        startSeconds: displayChapters[0]?.startSeconds || 0,
        kind: 'redaction',
        label: `${totalPiiRedacted} PII Item${totalPiiRedacted === 1 ? '' : 's'} Scrubbed`,
        detail: 'Sensitive identifiers redacted in browser memory before Firestore persistence.',
        chapterId: displayChapters[0]?.id || activeChapter.id,
      });
    }

    return derived.length > 0 ? derived : UNIFIED_TIMELINE_MARKERS;
  }, [activeAnalysis, allProjectInsights, projectResponses, displayChapters, activeChapter]);

  const displaySegmentSplits = useMemo(() => {
    const criticalInsights = allProjectInsights.filter((i) => i.severity === 'Critical');
    const positiveOrOpp = allProjectInsights.filter(
      (i) => i.severity === 'Positive' || i.severity === 'Opportunity'
    );
    const confidentResp = projectResponses.filter((r) => r.confidence >= 4);
    const hesitantResp = projectResponses.filter((r) => r.confidence <= 2);

    if (
      !activeAnalysis &&
      allProjectInsights.length === 0 &&
      projectResponses.length === 0
    ) {
      return SEGMENT_SPLITS;
    }

    const splits: typeof SEGMENT_SPLITS = [];
    if (criticalInsights[0] && positiveOrOpp[0]) {
      splits.push({
        id: `live-split-insights-${project?.id || 'study'}`,
        topic: `${project?.name || 'Study'}: Critical Friction vs. Clear Path`,
        segmentA: {
          name: `Blocked Cohort (${criticalInsights[0].participantName})`,
          stance: criticalInsights[0].title,
          share: `${criticalInsights[0].mentions} mention${criticalInsights[0].mentions === 1 ? '' : 's'}`,
        },
        segmentB: {
          name: `Aligned Cohort (${positiveOrOpp[0].participantName})`,
          stance: positiveOrOpp[0].title,
          share: `${positiveOrOpp[0].mentions} mention${positiveOrOpp[0].mentions === 1 ? '' : 's'}`,
        },
        impact: criticalInsights[0].description,
        chapterId: displayChapters[0]?.id || activeChapter.id,
      });
    }

    if (confidentResp.length > 0 && hesitantResp.length > 0) {
      splits.push({
        id: `live-split-responses-${project?.id || 'study'}`,
        topic: 'Unmoderated Confidence Split (/s/ Runner)',
        segmentA: {
          name: `High Confidence (${confidentResp[0].source})`,
          stance: confidentResp[0].responseText,
          share: `${confidentResp.length}/${projectResponses.length} responses`,
        },
        segmentB: {
          name: `Low Confidence (${hesitantResp[0].source})`,
          stance: hesitantResp[0].responseText,
          share: `${hesitantResp.length}/${projectResponses.length} responses`,
        },
        impact: 'Compare click-coordinate scatter against low-confidence verbatims before shipping.',
        chapterId: displayChapters[Math.min(1, displayChapters.length - 1)]?.id || activeChapter.id,
      });
    }

    return splits.length > 0 ? splits : SEGMENT_SPLITS;
  }, [activeAnalysis, allProjectInsights, projectResponses, project, displayChapters, activeChapter]);

  const handleLogInsight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !newTitle.trim() || !newDescription.trim()) return;
    addInsight({
      projectId: project.id,
      title: newTitle.trim(),
      description: newDescription.trim(),
      severity: newSeverity,
      clipTime: '06:18',
      participantName: 'Researcher Note',
      mentions: 1,
    });
    setNewTitle('');
    setNewDescription('');
    setShowNewForm(false);
  };

  const handleExportCsv = () => {
    if (!project) return;
    const headers = [
      'Record Type',
      'Severity / Confidence',
      'Title / Source',
      'Content',
      'Timestamp / Clip',
      'Mentions / Click Coords',
    ];

    const insightRows = allProjectInsights.map((ins) => [
      'Insight',
      ins.severity,
      ins.title,
      ins.description,
      `${ins.clipTime} (${ins.timestamp})`,
      `${ins.mentions} mentions`,
    ]);

    const responseRows = projectResponses.map((resp) => [
      'Participant Response',
      `Confidence ${resp.confidence}/5`,
      resp.source,
      resp.responseText,
      resp.createdAtLabel,
      resp.clickX >= 0 && resp.clickY >= 0 ? `${resp.clickX}%, ${resp.clickY}%` : 'No click pin',
    ]);

    const csvLines = [headers, ...insightRows, ...responseRows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');

    const blob = new Blob([`\uFEFF${csvLines}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const slug = project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'study';
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slug}-research-export.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!project) {
    return (
      <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-10 text-center space-y-4">
        <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">No study selected</h1>
        <p className="text-sm text-[var(--sys-on-surface-secondary)]">
          Create a research study first to inspect synthesised insights, recordings, and live participant submissions.
        </p>
        <Link
          to="/dashboard/create"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary no-underline"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Study</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Print-Only Executive Brief Banner */}
      <div className="hidden print:block pb-4 mb-4 border-b-2 border-slate-900">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-slate-600">
            LyndaPlus · Executive Research Brief
          </p>
          <p className="text-[11px] font-mono text-slate-600">
            Generated {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </p>
        </div>
        <h1 className="text-2xl font-bold text-slate-950 mt-1">{project.name}</h1>
        <p className="text-xs text-slate-700 mt-1">
          {project.method} · {project.participants} participants · {project.neutralityScore}% Script Neutrality · Privacy Shield Enforced (UK/EU Zero-PII)
        </p>
        {project.objective && (
          <p className="text-xs text-slate-800 mt-2 leading-relaxed">
            <strong>Study Objective:</strong> {project.objective}
          </p>
        )}
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] no-underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Overview</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
            {project.name}
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] tabular-nums">
            {project.method} · {project.participants} participants · {project.neutralityScore}% script neutrality
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              syntheticSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
            <span>AI Dry-Run</span>
          </button>
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Recording</span>
          </button>
          <button
            type="button"
            disabled={exportingDrive}
            onClick={() => void handleExportToDrive()}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{exportingDrive ? 'Exporting...' : 'Export to Drive'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
            title="Print or save an executive PDF research brief"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
          <Link
            to={`/dashboard/projects/${project.id}/session`}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap no-underline"
          >
            <Video className="w-3.5 h-3.5" />
            <span>Open Live Room</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowNewForm((prev) => !prev)}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Insight</span>
          </button>
        </div>
      </div>

      {driveExportLink && (
        <div
          role="status"
          className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ backgroundColor: 'var(--sys-success-bg)', color: 'var(--sys-success-fg)' }}
        >
          <span>Compliance & Synthesis Brief saved to your Google Drive.</span>
          <a
            href={driveExportLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            <span>Open Google Doc</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {driveError && (
        <div
          role="alert"
          className="p-4 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] text-xs"
          style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
        >
          {driveError}
        </div>
      )}

      {/* Inline Add Insight Form */}
      {showNewForm && (
        <form
          onSubmit={handleLogInsight}
          className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--sys-on-surface)]">Add Verified Insight</h2>
            <select
              value={newSeverity}
              onChange={(e) => setNewSeverity(e.target.value as InsightItem['severity'])}
              aria-label="Insight severity"
              className="h-9 px-3 text-xs sys-input"
            >
              <option value="Critical">Critical</option>
              <option value="Opportunity">Opportunity</option>
              <option value="Positive">Positive</option>
            </select>
          </div>
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Headline finding..."
            className="w-full h-10 px-3.5 text-sm sys-input"
          />
          <textarea
            required
            rows={2}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Supporting evidence and observed participant behaviour..."
            className="w-full p-3.5 text-sm sys-input resize-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs sys-btn-primary cursor-pointer">
              Save Insight
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column: Findings + Highlight Reel */}
        <div className="lg:col-span-8 space-y-6">
          {/* Verified Findings */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
            <div className="p-5 border-b border-[var(--sys-outline-variant)] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                Synthesised Findings
              </h2>
              <div className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] print:hidden">
                {(['All', 'Critical', 'Opportunity', 'Positive'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-3 py-1 text-xs font-medium rounded-[var(--sys-radius-xs)] transition-colors cursor-pointer ${
                      severityFilter === sev
                        ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] font-semibold shadow-xs'
                        : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            {/* Severity Distribution Bar */}
            <div className="px-5 py-3 bg-[var(--sys-surface-low)]/60 border-b border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 tabular-nums">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span style={{ color: 'var(--sys-danger-fg)' }} className="font-semibold">
                  {severityCounts.critical} Critical
                </span>
                <span style={{ color: 'var(--sys-warning-fg)' }} className="font-semibold">
                  {severityCounts.opportunity} Opportunity
                </span>
                <span style={{ color: 'var(--sys-success-fg)' }} className="font-semibold">
                  {severityCounts.positive} Positive
                </span>
              </div>
              <div className="flex h-2 w-full sm:w-48 rounded-full overflow-hidden bg-[var(--sys-surface-container)]">
                <div
                  style={{
                    width: `${(severityCounts.critical / severityCounts.total) * 100}%`,
                    backgroundColor: 'var(--sys-danger-fg)',
                  }}
                />
                <div
                  style={{
                    width: `${(severityCounts.opportunity / severityCounts.total) * 100}%`,
                    backgroundColor: 'var(--sys-warning-fg)',
                  }}
                />
                <div
                  style={{
                    width: `${(severityCounts.positive / severityCounts.total) * 100}%`,
                    backgroundColor: 'var(--sys-success-fg)',
                  }}
                />
              </div>
            </div>

            <div className="divide-y divide-[var(--sys-outline-variant)]">
              {studyInsights.map((insight) => (
                <article key={insight.id} className="p-5 md:p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            insight.severity === 'Critical'
                              ? 'var(--sys-danger-fg)'
                              : insight.severity === 'Opportunity'
                              ? 'var(--sys-warning-fg)'
                              : 'var(--sys-success-fg)',
                        }}
                      >
                        {insight.severity}
                      </span>
                      <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                      <span className="text-[var(--sys-on-surface-tertiary)]">
                        {insight.mentions} mentions
                      </span>
                      <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                      <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                        Clip {insight.clipTime}
                      </span>
                    </div>
                    <span className="text-[var(--sys-on-surface-tertiary)]">{insight.timestamp}</span>
                  </div>

                  <h3 className="text-base font-bold text-[var(--sys-on-surface)]">
                    {insight.title}
                  </h3>
                  <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                    {insight.description}
                  </p>

                  <div className="pt-2 flex items-center justify-between gap-4">
                    <span className="text-xs text-[var(--sys-on-surface-tertiary)]">
                      Source: {insight.participantName}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const url = new URL(window.location.href);
                          url.searchParams.set('chapter', activeChapter.id);
                          try {
                            const res = await exportInsightToLinear(
                              insight,
                              url.toString(),
                              undefined,
                              isDemoMode
                            );
                            const safeUrl =
                              res.issueUrl && isSafeHttpsUrl(res.issueUrl) ? res.issueUrl : undefined;
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: res.issueKey ? `Linear: ${res.issueKey}` : res.message,
                                url: safeUrl,
                                isError: !res.ok,
                              },
                            }));
                          } catch (err) {
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: err instanceof Error ? err.message : 'Linear export failed',
                                isError: true,
                              },
                            }));
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                      >
                        Linear
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const url = new URL(window.location.href);
                          url.searchParams.set('chapter', activeChapter.id);
                          try {
                            const res = await exportInsightToJira(
                              insight,
                              url.toString(),
                              undefined,
                              isDemoMode
                            );
                            const safeUrl =
                              res.issueUrl && isSafeHttpsUrl(res.issueUrl) ? res.issueUrl : undefined;
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: res.issueKey ? `Jira: ${res.issueKey}` : res.message,
                                url: safeUrl,
                                isError: !res.ok,
                              },
                            }));
                          } catch (err) {
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: err instanceof Error ? err.message : 'Jira export failed',
                                isError: true,
                              },
                            }));
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                      >
                        Jira
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const url = new URL(window.location.href);
                          url.searchParams.set('chapter', activeChapter.id);
                          try {
                            const res = await notifySlackInsight(
                              insight,
                              project.name,
                              url.toString(),
                              undefined,
                              isDemoMode
                            );
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: res.message,
                                isError: !res.ok,
                              },
                            }));
                          } catch (err) {
                            setExportStatusByInsight((prev) => ({
                              ...prev,
                              [insight.id]: {
                                text: err instanceof Error ? err.message : 'Slack alert failed',
                                isError: true,
                              },
                            }));
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                      >
                        Slack
                      </button>
                      {exportStatusByInsight[insight.id] && (
                        exportStatusByInsight[insight.id].url ? (
                          <a
                            href={exportStatusByInsight[insight.id].url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[var(--sys-primary)] underline"
                          >
                            <span>{exportStatusByInsight[insight.id].text}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span
                            className="text-[11px] font-mono"
                            style={{
                              color: exportStatusByInsight[insight.id].isError
                                ? 'var(--sys-danger-fg)'
                                : 'var(--sys-primary)',
                            }}
                          >
                            {exportStatusByInsight[insight.id].text}
                          </span>
                        )
                      )}
                      <button
                        type="button"
                        disabled={insight.promotedToTask}
                        onClick={() => promoteInsightToTask(insight.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors cursor-pointer disabled:cursor-default ${
                          insight.promotedToTask
                            ? 'bg-[var(--sys-surface-low)] text-[var(--sys-on-surface-tertiary)] border border-[var(--sys-outline-variant)]'
                            : 'sys-btn-secondary'
                        }`}
                      >
                      {insight.promotedToTask ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Added to Tasks</span>
                        </>
                      ) : (
                        <>
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>Promote to Task</span>
                        </>
                      )}
                    </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Interactive Highlight Reel */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                  Highlight Reel Synthesis
                </h2>
                <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-0.5">
                  {activeAnalysis
                    ? `${activeAnalysis.fileName} · ${activeAnalysis.durationLabel} · ${activeAnalysis.createdAtLabel}`
                    : 'Select a timestamped chapter to inspect participant evidence.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {projectAnalyses.length > 1 && (
                  <select
                    aria-label="Select uploaded session analysis"
                    value={activeAnalysis?.id || ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedAnalysisId(nextId);
                      const next = projectAnalyses.find((a) => a.id === nextId);
                      if (next?.chapters?.[0]) {
                        setActiveChapterId(next.chapters[0].id);
                      }
                    }}
                    className="h-9 px-3 text-xs sys-input max-w-[180px]"
                  >
                    {projectAnalyses.map((ana) => (
                      <option key={ana.id} value={ana.id}>
                        {ana.fileName} ({ana.durationLabel})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Clip</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = new URL(window.location.href);
                    url.searchParams.set('chapter', activeChapter.id);
                    void navigator.clipboard.writeText(url.toString());
                    setCopiedClipLink(true);
                    window.setTimeout(() => setCopiedClipLink(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer whitespace-nowrap"
                >
                  {copiedClipLink ? (
                    <Check className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedClipLink ? 'Copied' : 'Copy Clip Link'}</span>
                </button>
                {!isAudioUpload && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !isMuted;
                        setIsMuted(nextMuted);
                        if (videoRef.current) {
                          videoRef.current.muted = nextMuted;
                        }
                      }}
                      aria-label={isMuted ? 'Unmute clip' : 'Mute clip'}
                      className="inline-flex items-center justify-center p-2 rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const video = videoRef.current;
                        if (!video) return;
                        if (video.paused) {
                          void video.play();
                        } else {
                          video.pause();
                        }
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs sys-btn-primary cursor-pointer whitespace-nowrap"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause Reel' : 'Play Clip'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {activeAnalysis && (
              <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--sys-primary)] font-semibold">
                  AI Synthesis Summary
                </p>
                <p className="text-xs text-[var(--sys-on-surface)] leading-relaxed">
                  {activeAnalysis.summary}
                </p>
              </div>
            )}

            {isAudioUpload && uploadedMediaUrl ? (
              <div className="p-5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] space-y-3">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-[var(--sys-on-surface)]">
                  <FileAudio className="w-4 h-4 text-[var(--sys-primary)]" />
                  <span>{activeAnalysis?.fileName}</span>
                </div>
                <audio controls src={uploadedMediaUrl} className="w-full" />
              </div>
            ) : (
              <div className="rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] relative aspect-video bg-[#0B0C10]">
                <video
                  ref={videoRef}
                  src={uploadedMediaUrl || HIGHLIGHT_REEL_VIDEO_URL}
                  poster={ASSETS.heroStudio}
                  controls
                  muted={isMuted}
                  playsInline
                  preload="metadata"
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    if (el.duration > 0) {
                      setVideoProgress((el.currentTime / el.duration) * 100);
                    }
                  }}
                  onClick={() => {
                    const video = videoRef.current;
                    if (!video) return;
                    if (video.paused) {
                      void video.play();
                    } else {
                      video.pause();
                    }
                  }}
                  className="w-full h-full object-cover cursor-pointer"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex flex-col justify-end p-5 md:p-6 text-white">
                  <div className="flex items-center gap-2 text-xs font-mono text-white/80 tabular-nums mb-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-white font-semibold">
                      {activeChapter.time}
                    </span>
                    <span>·</span>
                    <span>{activeChapter.speaker}</span>
                    <span>·</span>
                    <span>{isPlaying ? 'Playing' : 'Paused'}</span>
                  </div>
                  <p className="text-sm md:text-base font-medium leading-relaxed max-w-2xl">
                    {activeChapter.quote}
                  </p>
                  {/* Interactive Scrubber with Chapter Markers */}
                  <div className="pointer-events-auto relative mt-3.5 h-1.5 w-full rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-150"
                      style={{ width: `${videoProgress}%` }}
                    />
                    {displayChapters.map((chapter, idx) => {
                      const leftPct = Math.min(92, Math.max(4, idx * 24 + 4));
                      const isCurrent = chapter.id === activeChapter.id;
                      return (
                        <button
                          key={chapter.id}
                          type="button"
                          title={`${chapter.time} · ${chapter.label}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveChapterId(chapter.id);
                            setSearchParams({ chapter: chapter.id }, { replace: true });
                            const video = videoRef.current;
                            if (video) {
                              video.currentTime = chapter.startSeconds;
                              void video.play();
                            }
                          }}
                          style={{ left: `${leftPct}%` }}
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-[#0B0C10] transition-transform cursor-pointer hover:scale-125 ${
                            isCurrent ? 'bg-[var(--sys-primary)] scale-125' : 'bg-white/85'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {displayChapters.map((chapter) => {
                const active = chapter.id === activeChapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => {
                      setActiveChapterId(chapter.id);
                      setSearchParams({ chapter: chapter.id }, { replace: true });
                      const video = videoRef.current;
                      if (video) {
                        video.currentTime = chapter.startSeconds;
                        void video.play();
                      }
                    }}
                    className={`text-left p-3.5 rounded-[var(--sys-radius-sm)] border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--sys-primary-container)] border-[var(--sys-primary)] text-[var(--sys-on-primary-container)]'
                        : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] text-[var(--sys-on-surface)] hover:border-[var(--sys-outline)]'
                    }`}
                  >
                    <p className="text-xs font-mono font-semibold tabular-nums">{chapter.time}</p>
                    <p className="text-xs font-semibold mt-1 truncate">{chapter.label}</p>
                  </button>
                );
              })}
            </div>

            {activeAnalysis?.transcript && (
              <div className="pt-4 border-t border-[var(--sys-outline-variant)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-on-surface)]">
                    <FileText className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                    <span>Verbatim Transcript (PII-Scrubbed)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(activeAnalysis.transcript);
                      setCopiedTranscript(true);
                      window.setTimeout(() => setCopiedTranscript(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sys-primary)] hover:underline cursor-pointer"
                  >
                    {copiedTranscript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedTranscript ? 'Copied' : 'Copy Transcript'}</span>
                  </button>
                </div>
                <pre className="max-h-56 overflow-y-auto p-3.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-xs font-mono text-[var(--sys-on-surface-secondary)] whitespace-pre-wrap leading-relaxed">
                  {activeAnalysis.transcript}
                </pre>
              </div>
            )}

            {/* Unified Behavioral & Video Event Timeline */}
            <div className="pt-4 border-t border-[var(--sys-outline-variant)] space-y-3 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--sys-on-surface)]">
                  Synchronized Behavioral &amp; Privacy Timeline
                </span>
                <div className="flex items-center gap-4 text-[11px] text-[var(--sys-on-surface-tertiary)]">
                  <span className="inline-flex items-center gap-1">
                    <MousePointerClick className="w-3 h-3 text-[var(--sys-danger-fg)]" />
                    Hesitation Spike
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[var(--sys-primary)]" />
                    PII Redaction
                  </span>
                </div>
              </div>

              <div className="relative h-8 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] px-3 flex items-center">
                <div className="w-full h-1 rounded-full bg-[var(--sys-outline-variant)] relative">
                  <div
                    className="h-full rounded-full bg-[var(--sys-primary)] transition-all duration-150"
                    style={{ width: `${videoProgress}%` }}
                  />
                  {displayTimelineMarkers.map((marker) => {
                    const isSelected = marker.id === selectedTimelineId;
                    return (
                      <button
                        key={marker.id}
                        type="button"
                        onClick={() => {
                          setSelectedTimelineId(marker.id);
                          setActiveChapterId(marker.chapterId);
                          setSearchParams({ chapter: marker.chapterId }, { replace: true });
                          const video = videoRef.current;
                          if (video) {
                            video.currentTime = marker.startSeconds;
                            void video.play();
                          }
                        }}
                        style={{ left: `${marker.pct}%` }}
                        title={`${marker.time} · ${marker.label}`}
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-[var(--sys-surface-lowest)] transition-transform cursor-pointer hover:scale-125 ${
                          isSelected ? 'scale-125 ring-2 ring-[var(--sys-primary)]/40' : ''
                        }`}
                      >
                        <span
                          className="block w-full h-full rounded-full"
                          style={{
                            backgroundColor:
                              marker.kind === 'hesitation'
                                ? 'var(--sys-danger-fg)'
                                : marker.kind === 'redaction'
                                ? 'var(--sys-primary)'
                                : 'var(--sys-success-fg)',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const selectedMarker =
                  displayTimelineMarkers.find((m) => m.id === selectedTimelineId) ||
                  displayTimelineMarkers[0];
                return (
                  <div className="p-3.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--sys-on-surface)]">
                        <span className="font-mono text-[var(--sys-primary)] mr-2">
                          {selectedMarker.time}
                        </span>
                        {selectedMarker.label}
                      </p>
                      <p className="text-[var(--sys-on-surface-secondary)]">
                        {selectedMarker.detail}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </section>

          {/* Segment Splits & Contradiction Detector */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
                  <GitCompare className="w-4 h-4 text-[var(--sys-primary)]" />
                  <span>Segment Splits &amp; Conflicting Evidence</span>
                </h2>
                <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-1">
                  Opposing participant signals surfaced across segments so teams don’t average away critical trade-offs.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {displaySegmentSplits.map((split) => (
                <div
                  key={split.id}
                  className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--sys-on-surface)]">{split.topic}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChapterId(split.chapterId);
                        setSearchParams({ chapter: split.chapterId }, { replace: true });
                        const ch = displayChapters.find((c) => c.id === split.chapterId);
                        if (ch && videoRef.current) {
                          videoRef.current.currentTime = ch.startSeconds;
                          void videoRef.current.play();
                        }
                      }}
                      className="text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                    >
                      Jump to clip →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] space-y-1">
                      <p className="font-semibold text-[var(--sys-on-surface)]">
                        {split.segmentA.name} ·{' '}
                        <span className="font-mono text-[var(--sys-primary)]">{split.segmentA.share}</span>
                      </p>
                      <p className="text-[var(--sys-on-surface-secondary)]">{split.segmentA.stance}</p>
                    </div>
                    <div className="p-3 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] space-y-1">
                      <p className="font-semibold text-[var(--sys-on-surface)]">
                        {split.segmentB.name} ·{' '}
                        <span className="font-mono text-[var(--sys-warning-fg)]">{split.segmentB.share}</span>
                      </p>
                      <p className="text-[var(--sys-on-surface-secondary)]">{split.segmentB.stance}</p>
                    </div>
                  </div>

                  <p className="text-xs font-medium text-[var(--sys-on-surface-tertiary)]">
                    Business Impact: <span className="text-[var(--sys-on-surface)]">{split.impact}</span>
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Live Participant Submissions (/s/:studyId) */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--sys-primary)]" />
                  <span>Live Participant Submissions</span>
                </h2>
                <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-0.5">
                  Responses submitted through <span className="font-mono">/s/{project.id}</span> (automatically PII-scrubbed).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-semibold text-[var(--sys-on-surface)] tabular-nums">
                  {projectResponses.length} response{projectResponses.length === 1 ? '' : 's'}
                </span>
                <Link
                  to="/dashboard/integrations"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-[var(--sys-radius-sm)] border border-[var(--sys-outline-variant)] text-[var(--sys-primary)] font-semibold hover:bg-[var(--sys-surface-low)] no-underline"
                >
                  <span>Share Link</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

            {projectResponses.length === 0 ? (
              <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-xs text-[var(--sys-on-surface-secondary)]">
                No external participant submissions recorded for this study yet. Share{' '}
                <Link
                  to={`/s/${encodeURIComponent(project.id)}`}
                  className="font-mono text-[var(--sys-primary)] underline"
                >
                  /s/{project.id}
                </Link>{' '}
                to collect unmoderated feedback and click-test telemetry.
              </div>
            ) : (
              <div className="space-y-3">
                {projectResponses.map((resp) => (
                  <div
                    key={resp.id}
                    className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2 tabular-nums"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--sys-on-surface)]">
                          Source: {resp.source}
                        </span>
                        <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                        <span className="font-mono text-[var(--sys-primary)]">
                          Confidence {resp.confidence}/5
                        </span>
                        {resp.clickX >= 0 && resp.clickY >= 0 && (
                          <>
                            <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                            <span className="font-mono text-[var(--sys-on-surface-secondary)]">
                              Click ({resp.clickX}%, {resp.clickY}%)
                            </span>
                          </>
                        )}
                        {resp.piiRedactedCount > 0 && (
                          <>
                            <span aria-hidden="true" className="text-[var(--sys-on-surface-quaternary)]">·</span>
                            <span className="inline-flex items-center gap-1 text-[var(--sys-success-fg)] font-medium">
                              <ShieldCheck className="w-3 h-3" />
                              {resp.piiRedactedCount} PII scrubbed
                            </span>
                          </>
                        )}
                      </div>
                      <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                        {resp.createdAtLabel}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                      {resp.responseText}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sidebar Column: Thematic Analysis & Click-Density Map */}
        <div className="lg:col-span-4 space-y-6">
          {/* Thematic Analysis */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Thematic Breakdown</h2>
            <div className="space-y-4 tabular-nums">
              {displayThemes.map((theme) => (
                <div key={theme.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--sys-on-surface)]">{theme.name}</span>
                    <span className="font-mono text-[var(--sys-on-surface-tertiary)]">
                      {theme.count} · {theme.sentiment}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.round((theme.count / themeMaxCount) * 100))}%`,
                        backgroundColor:
                          theme.sentiment === 'Positive'
                            ? 'var(--sys-success-fg)'
                            : theme.sentiment === 'Negative'
                            ? 'var(--sys-danger-fg)'
                            : 'var(--sys-primary)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Study Questionnaire Manager */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
            {(() => {
              const currentQuestions =
                project.questions && project.questions.length > 0
                  ? project.questions
                  : project.primaryQuestion
                  ? [project.primaryQuestion]
                  : [];

              const handleAddStudyQuestion = async () => {
                const text = newQuestionInput.trim();
                if (!text || savingQuestions || currentQuestions.length >= 50) return;
                setSavingQuestions(true);
                setQuestionError(null);
                setQuestionNotice(null);
                try {
                  await updateProjectQuestions(project.id, [...currentQuestions, text]);
                  setNewQuestionInput('');
                  setQuestionNotice('Question added and synced to the live participant link.');
                } catch (err) {
                  setQuestionError(
                    err instanceof Error ? err.message : 'Unable to save question.'
                  );
                } finally {
                  setSavingQuestions(false);
                }
              };

              const handleRemoveStudyQuestion = async (removeIdx: number) => {
                if (savingQuestions || currentQuestions.length <= 1) return;
                setSavingQuestions(true);
                setQuestionError(null);
                setQuestionNotice(null);
                try {
                  const nextList = currentQuestions.filter((_, i) => i !== removeIdx);
                  await updateProjectQuestions(project.id, nextList);
                  setQuestionNotice('Question removed from questionnaire.');
                } catch (err) {
                  setQuestionError(
                    err instanceof Error ? err.message : 'Unable to remove question.'
                  );
                } finally {
                  setSavingQuestions(false);
                }
              };

              const playbook = METHOD_PLAYBOOK[project.method];
              const exceedsRecommended = currentQuestions.length > playbook.fatigueWarningThreshold;

              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                        {project.method === 'Moderated Interview'
                          ? 'Discussion Guide'
                          : 'Study Questionnaire'}
                      </h2>
                      <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                        {project.method} · Recommended {playbook.recommendedMinQuestions}–
                        {playbook.recommendedMaxQuestions} prompts
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[var(--sys-on-surface-tertiary)] tabular-nums">
                      {currentQuestions.length}{' '}
                      {currentQuestions.length === 1 ? 'question' : 'questions'}
                    </span>
                  </div>

                  {exceedsRecommended && (
                    <p
                      className="text-[11px] px-2.5 py-2 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)] leading-relaxed"
                      style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
                    >
                      {playbook.fatigueWarningText}
                    </p>
                  )}

                  <ol className="space-y-2 text-xs">
                    {currentQuestions.map((qText, idx) => {
                      const qAudit = auditResearchQuestion(qText, project.method);
                      return (
                        <li
                          key={idx}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]"
                        >
                          <div className="min-w-0 space-y-1">
                            <div>
                              <span className="font-mono font-semibold text-[var(--sys-primary)] mr-1.5">
                                Q{idx + 1}.
                              </span>
                              <span className="text-[var(--sys-on-surface)] leading-relaxed">
                                {qText}
                              </span>
                            </div>
                            <p
                              className="text-[10px] font-mono tabular-nums"
                              style={{
                                color:
                                  qAudit.status === 'biased'
                                    ? 'var(--sys-danger-fg)'
                                    : qAudit.status === 'warning'
                                    ? 'var(--sys-warning-fg)'
                                    : 'var(--sys-success-fg)',
                              }}
                            >
                              Neutrality {qAudit.score}/100 · {qAudit.category}
                            </p>
                          </div>
                          {currentQuestions.length > 1 && (
                            <button
                              type="button"
                              disabled={savingQuestions}
                              onClick={() => void handleRemoveStudyQuestion(idx)}
                              aria-label={`Remove question ${idx + 1}`}
                              className="p-1 text-[var(--sys-danger-fg)] hover:opacity-75 cursor-pointer shrink-0 disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newQuestionInput}
                      onChange={(e) => setNewQuestionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddStudyQuestion();
                        }
                      }}
                      placeholder="Add another question to this study..."
                      className="flex-1 h-9 px-3 text-xs sys-input"
                    />
                    <button
                      type="button"
                      disabled={savingQuestions || !newQuestionInput.trim() || currentQuestions.length >= 50}
                      onClick={() => void handleAddStudyQuestion()}
                      className="inline-flex items-center gap-1 h-9 px-3 text-xs sys-btn-primary cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{savingQuestions ? 'Saving…' : 'Add'}</span>
                    </button>
                  </div>

                  {questionNotice && (
                    <p
                      className="text-xs px-2.5 py-1.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)]"
                      style={{ backgroundColor: 'var(--sys-success-bg)', color: 'var(--sys-success-fg)' }}
                    >
                      {questionNotice}
                    </p>
                  )}
                  {questionError && (
                    <p
                      role="alert"
                      className="text-xs px-2.5 py-1.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)]"
                      style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
                    >
                      {questionError}
                    </p>
                  )}
                </>
              );
            })()}
          </section>

          {/* Interactive Click Density Layer */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--sys-on-surface)]">
                First-Click Density
              </h2>
              <div className="flex items-center gap-3">
                <input
                  ref={stimulusFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !project) return;
                    setUploadingStimulusImage(true);
                    setStimulusUploadError(null);
                    setStimulusUploadNotice(null);
                    try {
                      const compressed = await compressImageFileToStimulusDataUrl(file);
                      await updateProjectStimulus(project.id, {
                        stimulusImageUrl: compressed.dataUrl,
                      });
                      setStimulusUploadNotice(
                        `Uploaded “${file.name}” (${compressed.approxKb} KB) and synced to this study.`
                      );
                    } catch (err) {
                      setStimulusUploadError(
                        err instanceof Error ? err.message : 'Unable to upload screenshot image.'
                      );
                    } finally {
                      setUploadingStimulusImage(false);
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingStimulusImage}
                  onClick={() => stimulusFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {uploadingStimulusImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingStimulusImage ? 'Uploading…' : 'Upload Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHotspots((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{showHotspots ? 'Hide Markers' : 'Show Markers'}</span>
                </button>
              </div>
            </div>

            {stimulusUploadNotice && (
              <p
                className="text-xs px-2.5 py-1.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)]"
                style={{ backgroundColor: 'var(--sys-success-bg)', color: 'var(--sys-success-fg)' }}
              >
                {stimulusUploadNotice}
              </p>
            )}
            {stimulusUploadError && (
              <p
                role="alert"
                className="text-xs px-2.5 py-1.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)]"
                style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
              >
                {stimulusUploadError}
              </p>
            )}

            <div className="relative rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] aspect-[16/10] bg-[var(--sys-surface-low)]">
              <img
                src={
                  (project.stimulusImageUrl &&
                  (isSafeStimulusImageUrl(project.stimulusImageUrl) ||
                    project.stimulusImageUrl.startsWith('blob:'))
                    ? project.stimulusImageUrl
                    : undefined) || ASSETS.checkoutUi
                }
                alt="Study prototype click-density map"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
              {showHotspots &&
                (liveClickPins.length > 0
                  ? liveClickPins.map((pin, idx) => (
                      <div
                        key={pin.id}
                        style={{ left: `${pin.clickX}%`, top: `${pin.clickY}%` }}
                        title={`${pin.source}: (${pin.clickX}%, ${pin.clickY}%)`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-primary)] text-[var(--sys-on-primary)] font-mono text-[11px] font-bold shadow-md tabular-nums"
                      >
                        #{idx + 1}
                      </div>
                    ))
                  : isDemoMode && project.id === '2'
                  ? CLICK_HOTSPOTS.map((spot) => (
                      <div
                        key={spot.id}
                        style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                        title={`${spot.label}: ${spot.pct}`}
                        className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-primary)] text-[var(--sys-on-primary)] font-mono text-[11px] font-bold shadow-md tabular-nums"
                      >
                        {spot.pct}
                      </div>
                    ))
                  : null)}
            </div>

            {liveClickPins.length > 0 ? (
              <ul className="space-y-2 text-xs tabular-nums">
                {liveClickPins.slice(0, 6).map((pin, idx) => (
                  <li
                    key={pin.id}
                    className="flex items-center justify-between py-1.5 border-b border-[var(--sys-outline-variant)] last:border-b-0"
                  >
                    <span className="text-[var(--sys-on-surface-secondary)]">
                      Participant #{idx + 1} ({pin.source})
                    </span>
                    <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                      {pin.clickX}%, {pin.clickY}%
                    </span>
                  </li>
                ))}
              </ul>
            ) : isDemoMode && project.id === '2' ? (
              <ul className="space-y-2 text-xs tabular-nums">
                {CLICK_HOTSPOTS.map((spot) => (
                  <li
                    key={spot.id}
                    className="flex items-center justify-between py-1.5 border-b border-[var(--sys-outline-variant)] last:border-b-0"
                  >
                    <span className="text-[var(--sys-on-surface-secondary)]">{spot.label}</span>
                    <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                      {spot.pct}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--sys-on-surface-tertiary)] leading-relaxed">
                {project.method === 'First-Click Test'
                  ? `No live clicks recorded yet. Share /s/${project.id} to capture real participant click pins and time-to-first-click.`
                  : `Showing attached visual stimulus for this ${project.method}. Live click pins appear automatically if participants submit First-Click coordinates.`}
              </p>
            )}
          </section>

          {/* Figma Prototype Link & Frame Importer */}
          <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)]">Figma Prototype</h2>
            <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
              Import rendered Figma frames directly onto your First-Click heatmap and live participant runner.
            </p>
            <input
              type="url"
              value={figmaPrototypeUrl}
              onChange={(e) => setFigmaDraft(e.target.value)}
              placeholder="https://www.figma.com/design/... or /proto/..."
              className="w-full h-9 px-3 text-xs sys-input"
            />
            <input
              type="password"
              value={figmaTokenInput}
              onChange={(e) => setFigmaTokenInput(e.target.value)}
              placeholder="Figma PAT (optional if configured on server)"
              className="w-full h-9 px-3 text-xs sys-input"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={importingFigma || !figmaPrototypeUrl.trim()}
                onClick={() => {
                  if (isDemoMode) {
                    setFigmaError('Sign in with Google or a verified email account to import Figma frames.');
                    return;
                  }
                  if (!isSafeFigmaUrl(figmaPrototypeUrl)) {
                    setFigmaError('Enter a valid HTTPS link from figma.com or www.figma.com.');
                    return;
                  }
                  setImportingFigma(true);
                  setFigmaError(null);
                  void importFigmaFrames(figmaPrototypeUrl, figmaTokenInput)
                    .then(async (res) => {
                      setImportedFrames(res.frames);
                      if (res.frames[0]) {
                        await updateProjectStimulus(project.id, {
                          stimulusImageUrl: res.frames[0].imageUrl,
                          figmaUrl: res.normalizedUrl,
                        });
                      }
                    })
                    .catch((err) => {
                      setFigmaError(
                        err instanceof Error ? err.message : 'Unable to import Figma frames.'
                      );
                    })
                    .finally(() => setImportingFigma(false));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-primary cursor-pointer disabled:opacity-40"
              >
                <span>{importingFigma ? 'Importing...' : 'Import Figma Frame'}</span>
              </button>
              {isSafeFigmaUrl(figmaPrototypeUrl) && (
                <a
                  href={figmaPrototypeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sys-primary)] hover:underline"
                >
                  <span>Open in Figma</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
            {figmaError && (
              <p
                role="alert"
                className="text-xs px-2.5 py-1.5 rounded-[var(--sys-radius-xs)] border border-[var(--sys-outline-variant)]"
                style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
              >
                {figmaError}
              </p>
            )}
            {importedFrames.length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {importedFrames.slice(0, 4).map((frame) => {
                  const selected = project.stimulusImageUrl === frame.imageUrl;
                  return (
                    <button
                      key={frame.nodeId}
                      type="button"
                      onClick={() => {
                        void updateProjectStimulus(project.id, {
                          stimulusImageUrl: frame.imageUrl,
                          figmaUrl: isSafeFigmaUrl(figmaPrototypeUrl)
                            ? figmaPrototypeUrl.trim()
                            : undefined,
                        });
                      }}
                      className={`text-left rounded-[var(--sys-radius-xs)] border overflow-hidden cursor-pointer ${
                        selected
                          ? 'border-[var(--sys-primary)] ring-1 ring-[var(--sys-primary)]'
                          : 'border-[var(--sys-outline-variant)]'
                      }`}
                    >
                      <div className="aspect-[16/10] bg-black/5">
                        <img
                          src={frame.imageUrl}
                          alt={frame.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <p className="p-1.5 text-[10px] font-semibold truncate text-[var(--sys-on-surface)]">
                        {frame.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Segregated Synthetic Pre-Test / AI Dry-Run Lab (never blended with human insights above) */}
      <section
        ref={syntheticSectionRef}
        className="pt-8 border-t-2 border-dashed border-[var(--sys-outline-variant)] space-y-4 print:hidden"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--sys-on-surface)] flex items-center gap-2">
              <Bot className="w-5 h-5 text-[var(--sys-primary)]" />
              <span>Synthetic Pre-Test (AI Dry-Run)</span>
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
              Stress-test this study&apos;s script with customisable AI personas before or alongside human recruitment. Strictly isolated from human metrics above.
            </p>
          </div>
          <Link
            to="/dashboard/synthetic-lab"
            className="text-xs font-semibold text-[var(--sys-primary)] hover:underline no-underline shrink-0"
          >
            Open Full AI Personas Lab →
          </Link>
        </div>
        <SyntheticDryRunStudio study={project} compact />
      </section>

      <MediaUploadModal
        isOpen={showUploadModal}
        defaultProjectId={project.id}
        onClose={() => setShowUploadModal(false)}
        onComplete={(analysis) => {
          setSelectedAnalysisId(analysis.id);
          if (analysis.chapters[0]) {
            setActiveChapterId(analysis.chapters[0].id);
          }
        }}
      />
    </div>
  );
};

export default ProjectInsights;
