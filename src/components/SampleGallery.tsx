import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  ListChecks,
  MessageSquareQuote,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { PUBLIC_SAMPLES } from '../data/publicSamples';
import { scrubPii } from '../utils/piiScrubber';

type GalleryTab = 'findings' | 'script' | 'transcript';

const SEVERITY_STYLES: Record<'Critical' | 'High' | 'Medium', string> = {
  Critical: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
  High: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  Medium: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20',
};

const SampleGallery: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>(PUBLIC_SAMPLES[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<GalleryTab>('findings');
  const [showRedacted, setShowRedacted] = useState<boolean>(true);

  const selectedSample = useMemo(
    () => PUBLIC_SAMPLES.find((item) => item.id === selectedId) ?? PUBLIC_SAMPLES[0],
    [selectedId]
  );

  const scrubResult = useMemo(() => {
    if (!selectedSample) return { scrubbed: '', redactionCount: 0 };
    return scrubPii(selectedSample.rawTranscriptSample);
  }, [selectedSample]);

  if (!selectedSample) return null;

  return (
    <section
      id="samples"
      className="py-16 md:py-24 border-b border-[var(--sys-outline-variant)]"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[var(--sys-primary)] mb-3">
              03. Interactive Sample Gallery
            </p>
            <h2 className="text-3xl md:text-4xl font-bold text-[var(--sys-on-surface)] leading-tight mb-3">
              Inspect example research artefacts with zero sign-up.
            </h2>
            <p className="text-base text-[var(--sys-on-surface-secondary)] leading-relaxed">
              Explore illustrative findings, neutrality-audited scripts, and live client-side PII scrubbing on demo transcripts—or try any example study in the participant runner.
            </p>
          </div>

          <Link
            to={`/s/${selectedSample.id}?source=sample-gallery`}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-sm sys-btn-primary whitespace-nowrap self-start lg:self-auto no-underline"
          >
            <span>Try as Participant</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Main Split Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Study Selector */}
          <div className="lg:col-span-4 flex flex-col gap-3">
            {PUBLIC_SAMPLES.map((sample) => {
              const isSelected = sample.id === selectedSample.id;
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => setSelectedId(sample.id)}
                  aria-pressed={isSelected}
                  className={`text-left p-5 rounded-[var(--sys-radius-lg)] border transition-all cursor-pointer ${
                    isSelected
                      ? 'sys-surface-lowest border-[var(--sys-primary)] shadow-xs'
                      : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline-variant)] hover:border-[var(--sys-on-surface-tertiary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sys-primary)]">
                      {sample.sector}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
                      Neutrality {sample.neutralityScore}/100
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[var(--sys-on-surface)] leading-snug">
                    {sample.name}
                  </h3>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
                    {sample.method}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-[var(--sys-outline-variant)] text-xs text-[var(--sys-on-surface-tertiary)] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      {sample.participants} participants
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      {sample.duration}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Artefact Viewer */}
          <div className="lg:col-span-8 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Viewer Top Bar + Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--sys-outline-variant)]">
                <div>
                  <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                    {selectedSample.sector} · {selectedSample.method}
                  </p>
                  <h3 className="text-lg font-bold text-[var(--sys-on-surface)] mt-0.5">
                    {selectedSample.name}
                  </h3>
                </div>

                <div
                  role="tablist"
                  aria-label="Sample study artefacts"
                  className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)] self-start sm:self-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'findings'}
                    onClick={() => setActiveTab('findings')}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'findings'
                        ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                        : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Findings</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'script'}
                    onClick={() => setActiveTab('script')}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'script'
                        ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                        : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>Audited Script</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'transcript'}
                    onClick={() => setActiveTab('transcript')}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'transcript'
                        ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                        : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Redacted Transcript</span>
                  </button>
                </div>
              </div>

              {/* Tab 1: Findings */}
              {activeTab === 'findings' && (
                <div className="space-y-3">
                  {selectedSample.findings.map((finding) => (
                    <div
                      key={finding.title}
                      className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                              SEVERITY_STYLES[finding.severity]
                            }`}
                          >
                            {finding.severity}
                          </span>
                          <h4 className="text-sm font-bold text-[var(--sys-on-surface)]">
                            {finding.title}
                          </h4>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
                          <span>{finding.mentions} mentions</span>
                          <span>Clip {finding.clipTime}</span>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed flex items-start gap-2">
                        <MessageSquareQuote className="w-3.5 h-3.5 text-[var(--sys-primary)] shrink-0 mt-0.5" />
                        <span>“{finding.quote}”</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Tab 2: Audited Script */}
              {activeTab === 'script' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--sys-on-surface)]">
                        Research Objective
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[var(--sys-primary)] tabular-nums">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Neutrality Score: {selectedSample.neutralityScore}/100
                      </span>
                    </div>
                    <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                      {selectedSample.objective}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-[var(--sys-on-surface-tertiary)] uppercase tracking-wide">
                      Audited Task & Reflection Prompts
                    </p>
                    <ol className="space-y-2.5">
                      {selectedSample.scriptQuestions.map((question, index) => (
                        <li
                          key={question}
                          className="p-3.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] flex items-start gap-3 text-sm text-[var(--sys-on-surface)]"
                        >
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] text-xs font-mono font-semibold text-[var(--sys-primary)] shrink-0">
                            {index + 1}
                          </span>
                          <span className="leading-relaxed">{question}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              )}

              {/* Tab 3: Redacted Transcript */}
              {activeTab === 'transcript' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                    <div className="flex items-center gap-2 text-xs">
                      <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
                      <span className="font-semibold text-[var(--sys-on-surface)]">
                        {showRedacted
                          ? `Client-side PII scrubber active (${scrubResult.redactionCount} redactions applied)`
                          : 'Showing raw demo transcript prior to client-side scrubbing'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRedacted((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
                    >
                      {showRedacted ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Compare Raw Demo Text</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Apply PII Redaction</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[var(--sys-on-surface)]">
                      {showRedacted ? scrubResult.scrubbed : selectedSample.rawTranscriptSample}
                    </pre>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Action Strip */}
            <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                Primary task prompt: “{selectedSample.primaryQuestion}”
              </p>
              <Link
                to={`/s/${selectedSample.id}?source=sample-gallery`}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap no-underline shrink-0"
              >
                <span>Try as Participant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SampleGallery;
