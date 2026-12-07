import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, RotateCcw, ShieldCheck } from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { PUBLIC_SAMPLES } from '../data/publicSamples';
import BrandMark from '../components/BrandMark';

const PublicStudyRunner: React.FC = () => {
  const { studyId } = useParams<{ studyId: string }>();
  const [searchParams] = useSearchParams();
  const { projects } = useResearch();

  const source = searchParams.get('source') || 'direct';
  const study = useMemo(
    () =>
      projects.find((p) => p.id === studyId) ||
      PUBLIC_SAMPLES.find((s) => s.id === studyId) ||
      null,
    [projects, studyId]
  );

  const [step, setStep] = useState<'consent' | 'task' | 'done'>('consent');
  const [consentChecked, setConsentChecked] = useState(false);
  const [responseText, setResponseText] = useState('');
  const [confidence, setConfidence] = useState<number>(4);
  const [copiedCode, setCopiedCode] = useState(false);

  const completionCode = useMemo(() => {
    const base = (studyId || 'STUDY').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    return `LP-${base || 'DEMO'}-2026`;
  }, [studyId]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(completionCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (!studyId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--sys-surface-canvas)] p-6">
        <div className="max-w-md w-full rounded-2xl border border-[var(--sys-outline)] bg-[var(--sys-surface-card)] p-8 text-center">
          <h1 className="text-xl font-semibold text-[var(--sys-on-surface)]">Invalid study link</h1>
          <p className="mt-2 text-sm text-[var(--sys-on-surface-muted)]">
            This participant link does not include a study identifier. Please check the URL shared by your researcher.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-sm font-medium text-white"
          >
            Return to LyndaPlus
          </Link>
        </div>
      </div>
    );
  }

  const studyTitle = study?.name || `Research Study (${studyId})`;
  const studyMethod = study?.method || 'Unmoderated Study';
  const studyPrompt =
    study?.primaryQuestion ||
    study?.objective ||
    'Please share your honest, unedited impressions of the workflow or concept described by the researcher.';

  return (
    <div className="min-h-screen bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] flex flex-col">
      <header className="border-b border-[var(--sys-outline)] bg-[var(--sys-surface-card)] px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              aria-label="Return to LyndaPlus home"
              className="inline-flex items-center hover:opacity-90 transition-opacity no-underline"
            >
              <BrandMark size="sm" showWordmark={false} />
            </Link>
            <div>
              <p className="text-sm font-semibold leading-tight">{studyTitle}</p>
              <p className="text-xs text-[var(--sys-on-surface-muted)]">
                {studyMethod} · Participant Runner · Source: {source}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--sys-outline)] px-3 py-1 text-xs font-medium text-[var(--sys-on-surface-muted)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              No account required
            </span>
            <Link
              to={source === 'sample-gallery' ? '/#samples' : '/'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-3 py-1.5 text-xs font-medium text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-2xl w-full rounded-2xl border border-[var(--sys-outline)] bg-[var(--sys-surface-card)] p-6 sm:p-8 shadow-sm">
          {step === 'consent' && (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                  Step 1 of 2 · Consent
                </p>
                <h1 className="mt-1 text-2xl font-semibold">Welcome to {studyTitle}</h1>
                <p className="mt-2 text-sm text-[var(--sys-on-surface-muted)] leading-relaxed">
                  You have been invited to take part in a short research study. Your responses are used solely for
                  product research and are never used to train third-party AI models.
                </p>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[var(--sys-outline)]"
                />
                <span className="text-sm text-[var(--sys-on-surface)]">
                  I consent to share my written responses for this research study and understand I may stop at any time.
                </span>
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!consentChecked}
                  onClick={() => setStep('task')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Begin Study
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 'task' && (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sys-primary)]">
                  Step 2 of 2 · Your Feedback
                </p>
                <h2 className="mt-1 text-xl font-semibold">Research Prompt</h2>
                <p className="mt-2 text-sm text-[var(--sys-on-surface-muted)] leading-relaxed">{studyPrompt}</p>
              </div>

              <div>
                <label htmlFor="participant-response" className="block text-sm font-medium mb-2">
                  Your response
                </label>
                <textarea
                  id="participant-response"
                  rows={5}
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder="Share what was clear, confusing, or unexpected..."
                  className="w-full rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-3.5 text-sm text-[var(--sys-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]"
                />
              </div>

              <div>
                <span className="block text-sm font-medium mb-2">
                  How confident did you feel completing this task? ({confidence}/5)
                </span>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setConfidence(value)}
                      className={`h-10 w-10 rounded-lg border text-sm font-medium transition-colors ${
                        confidence === value
                          ? 'border-[var(--sys-primary)] bg-[var(--sys-primary)] text-white'
                          : 'border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]'
                      }`}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep('consent')}
                  className="text-sm text-[var(--sys-on-surface-muted)] hover:underline"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={responseText.trim().length < 5}
                  onClick={() => setStep('done')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--sys-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Submit Response
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="text-center space-y-5 py-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-semibold">Thank you for taking part</h2>
                <p className="mt-2 text-sm text-[var(--sys-on-surface-muted)]">
                  Your response for <span className="font-medium text-[var(--sys-on-surface)]">{studyTitle}</span> has
                  been recorded.
                </p>
              </div>

              <div className="mx-auto max-w-sm rounded-xl border border-[var(--sys-outline)] bg-[var(--sys-surface-canvas)] p-4">
                <p className="text-xs uppercase tracking-wider text-[var(--sys-on-surface-muted)]">
                  Panel Completion Code ({source})
                </p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <code className="text-base font-mono font-semibold">{completionCode}</code>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--sys-outline)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--sys-surface-card)] cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <p className="text-xs text-[var(--sys-on-surface-muted)] max-w-md mx-auto leading-relaxed">
                {source === 'sample-gallery'
                  ? 'This was an interactive sample preview. In a live study, participants paste the code above into Prolific, Respondent, or User Interviews to confirm completion.'
                  : 'Copy the completion code above and paste it into your recruiting panel to confirm your submission. You may now close this tab or exit below.'}
              </p>

              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  to={source === 'sample-gallery' ? '/#samples' : '/'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-4 py-2 text-xs font-semibold text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{source === 'sample-gallery' ? 'Back to Samples' : 'Return to Home'}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStep('consent');
                    setConsentChecked(false);
                    setResponseText('');
                    setConfidence(4);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sys-outline)] px-4 py-2 text-xs font-semibold text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-canvas)] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Run Again</span>
                </button>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--sys-primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
                >
                  <span>Open Free Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default PublicStudyRunner;
