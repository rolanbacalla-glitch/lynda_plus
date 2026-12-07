import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { ASSETS } from '../data/mockData';

const PROOF_METRICS = [
  {
    label: 'Pre-Ingestion PII Masking',
    value: 'In-Buffer',
    detail: 'Faces, IBANs & cards blurred before upload',
  },
  {
    label: 'Leading Questions Caught',
    value: 'Before Launch',
    detail: 'Automated bias guardrails for PM & design scripts',
  },
  {
    label: 'Sovereign Cloud Region',
    value: 'europe-west2',
    detail: 'London Firestore isolation + Google Drive Vault',
  },
  {
    label: 'Stakeholder Access',
    value: 'Unlimited',
    detail: 'Zero per-viewer seat tax across product & legal',
  },
];

type ShowcaseTab = 'redaction' | 'bias' | 'synthesis';

const Hero: React.FC = () => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('redaction');
  const [shieldActive, setShieldActive] = useState(true);
  const [biasFixed, setBiasFixed] = useState(false);

  const handleLaunchWorkspace = () => {
    navigate(currentUser ? '/dashboard' : '/login');
  };

  return (
    <section className="pt-14 pb-16 md:pt-20 md:pb-24 border-b border-[var(--sys-outline-variant)]">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        {/* Main Asymmetric 2-Column Hero Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-medium text-[var(--sys-on-surface-tertiary)] mb-5">
                Compliance-First User Research · Client-Side Privacy Shield · Sovereign UK/EU Sync
              </p>

              <h1 className="text-[clamp(2.25rem,4.1vw,3.65rem)] font-bold text-[var(--sys-on-surface)] leading-[1.06] tracking-tight mb-6">
                Usability research built for{' '}
                <span className="font-serif italic font-normal text-[var(--sys-primary)]">
                  regulated
                </span>{' '}
                product teams.
              </h1>

              <p className="text-base md:text-lg text-[var(--sys-on-surface-secondary)] leading-relaxed max-w-xl mb-8">
                Test live billing, KYC, and clinical flows with real customers without Legal blocking your recordings. LyndaPlus masks PII inside the participant’s browser before upload, enforces unbiased scripts, and syncs directly with Google Drive and Linear.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleLaunchWorkspace}
                  className="inline-flex items-center gap-2 min-h-[44px] px-6 py-3 text-sm sys-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{currentUser ? 'Open Workspace' : 'Start Free Workspace'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#privacy-shield"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-3 text-sm sys-btn-secondary whitespace-nowrap shrink-0 no-underline"
                >
                  Test Privacy Shield Live
                </a>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-[var(--sys-outline-variant)] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--sys-on-surface-tertiary)]">
              <span className="inline-flex items-center gap-1.5 text-[var(--sys-on-surface-secondary)] font-medium">
                <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)]" />
                FCA, GDPR &amp; HIPAA Ready
              </span>
              <span aria-hidden="true">·</span>
              <span>Google Drive &amp; Linear Native</span>
              <span aria-hidden="true">·</span>
              <span>BYO Panel or Prolific</span>
            </div>
          </div>

          {/* Right Column: Interactive Product-Led Showcase */}
          <div className="lg:col-span-6">
            <div className="h-full rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden flex flex-col justify-between shadow-sm">
              {/* Top Interactive Mode Bar */}
              <div className="px-5 py-3.5 border-b border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Hero product preview"
                  className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)]"
                >
                  {(
                    [
                      { id: 'redaction', label: 'Privacy Shield' },
                      { id: 'bias', label: 'Bias Guard' },
                      { id: 'synthesis', label: 'Evidence Clips' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-[var(--sys-radius-xs)] transition-colors cursor-pointer whitespace-nowrap ${
                        activeTab === tab.id
                          ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                          : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)] inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-[var(--sys-primary)]" />
                  europe-west2
                </span>
              </div>

              {/* Active Product Canvas */}
              <div className="p-5 md:p-6 flex-1 flex flex-col justify-between gap-5">
                {activeTab === 'redaction' && (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[var(--sys-on-surface)]">
                          Live Production Flow Capture
                        </p>
                        <p className="text-xs text-[var(--sys-on-surface-tertiary)]">
                          app.finway-treasury.co.uk/settlements
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShieldActive((v) => !v)}
                        className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap"
                      >
                        {shieldActive ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect Unmasked</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
                            <span>Enable Shield</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
                      <div className="sm:col-span-8 p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-3 tabular-nums">
                        <div className="flex items-center justify-between text-xs pb-2.5 border-b border-[var(--sys-outline-variant)]">
                          <span className="font-semibold text-[var(--sys-on-surface)]">
                            Treasury Payout #4081
                          </span>
                          <span className="font-mono font-bold text-[var(--sys-on-surface)]">
                            £14,280.00
                          </span>
                        </div>

                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--sys-on-surface-tertiary)]">Source IBAN</span>
                            <span
                              className={`font-mono font-semibold transition-all ${
                                shieldActive
                                  ? 'blur-[5px] select-none text-[var(--sys-on-surface)]'
                                  : 'text-[var(--sys-on-surface)]'
                              }`}
                            >
                              GB29 NWBK 6016 1331
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--sys-on-surface-tertiary)]">Beneficiary</span>
                            <span
                              className={`font-mono transition-all ${
                                shieldActive
                                  ? 'bg-[var(--sys-on-surface)] text-transparent select-none rounded px-1.5'
                                  : 'text-[var(--sys-on-surface)]'
                              }`}
                            >
                              h.lindqvist@finway.co.uk
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="sm:col-span-4 relative rounded-[var(--sys-radius-md)] overflow-hidden border border-[var(--sys-outline-variant)] min-h-[120px] bg-[var(--sys-surface-low)]">
                        <img
                          src={ASSETS.avatarSarah}
                          alt="Participant camera preview inside Privacy Shield"
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover transition-all duration-200 ${
                            shieldActive ? 'blur-lg scale-110' : 'blur-0 scale-100'
                          }`}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex flex-col justify-end p-2.5 text-white">
                          <span className="text-[11px] font-mono">
                            {shieldActive ? 'Face Masked · P-014' : 'Raw Feed'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--sys-outline-variant)] flex items-center justify-between text-xs text-[var(--sys-on-surface-secondary)]">
                      <span>
                        {shieldActive
                          ? 'In-buffer redaction active: 0 raw PII frames written'
                          : 'Raw preview shown for comparison only'}
                      </span>
                      <a
                        href="#privacy-shield"
                        className="font-semibold text-[var(--sys-primary)] hover:underline no-underline whitespace-nowrap"
                      >
                        Full sandbox →
                      </a>
                    </div>
                  </>
                )}

                {activeTab === 'bias' && (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--sys-on-surface)]">
                          Script Prompt #2 · Checkout Discovery
                        </span>
                        <span
                          className="font-mono font-semibold tabular-nums"
                          style={{
                            color: biasFixed ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
                          }}
                        >
                          Neutrality {biasFixed ? '96/100' : '42/100'}
                        </span>
                      </div>
                      <div className="p-3.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] text-sm text-[var(--sys-on-surface)] font-medium">
                        {biasFixed
                          ? '“Walk me through the last time you completed a supplier payout.”'
                          : '“Explain how much you enjoyed using the new checkout experience.”'}
                      </div>
                    </div>

                    <div
                      className="p-4 rounded-[var(--sys-radius-md)] border text-xs space-y-1.5"
                      style={{
                        backgroundColor: biasFixed ? 'var(--sys-success-bg)' : 'var(--sys-danger-bg)',
                        borderColor: 'var(--sys-outline-variant)',
                      }}
                    >
                      <div
                        className="flex items-center gap-2 font-semibold"
                        style={{
                          color: biasFixed ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
                        }}
                      >
                        {biasFixed ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {biasFixed
                            ? 'Neutral Behavioural Prompt Verified'
                            : 'Positive Framing Bias — Flagged “enjoyed”'}
                        </span>
                      </div>
                      <p className="text-[var(--sys-on-surface)] leading-relaxed">
                        {biasFixed
                          ? 'Prompts recall of actual past workflow steps without steering sentiment.'
                          : 'Presumes positive sentiment and nudges participants to omit friction.'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[var(--sys-outline-variant)] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setBiasFixed((v) => !v)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs sys-btn-primary cursor-pointer"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>{biasFixed ? 'Show Original Draft' : 'Apply Neutral Rewrite'}</span>
                      </button>
                      <a
                        href="#bias-audit"
                        className="text-xs font-semibold text-[var(--sys-primary)] hover:underline no-underline"
                      >
                        Test your own prompt →
                      </a>
                    </div>
                  </>
                )}

                {activeTab === 'synthesis' && (
                  <>
                    <div className="space-y-3">
                      <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-2">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold" style={{ color: 'var(--sys-danger-fg)' }}>
                            Critical · 9 mentions · Clip 04:12
                          </span>
                          <span className="font-mono text-[var(--sys-primary)] font-semibold">
                            Linear LIN-214
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[var(--sys-on-surface)]">
                          Postcode lookup hides manual address fallback
                        </p>
                        <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                          “I typed my street name and thought the payout screen froze when manual entry vanished.”
                        </p>
                      </div>

                      <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] space-y-1.5">
                        <p className="text-xs font-semibold text-[var(--sys-primary)]">
                          Segment Split Detected · Enterprise vs. Self-Serve
                        </p>
                        <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                          4/4 Enterprise admins requested SAML gate visibility, while 3/4 self-serve PMs abandoned when forced through SSO setup.
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--sys-outline-variant)] flex items-center justify-between text-xs text-[var(--sys-on-surface-secondary)]">
                      <span>Synced to Google Drive Vault &amp; Linear</span>
                      <a
                        href="#samples"
                        className="font-semibold text-[var(--sys-primary)] hover:underline no-underline"
                      >
                        Inspect sample studies →
                      </a>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Quantified Proof Strip Below Hero Split */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-12 pt-10 border-t border-[var(--sys-outline-variant)] tabular-nums">
          {PROOF_METRICS.map((metric) => (
            <div
              key={metric.label}
              className="p-5 rounded-[var(--sys-radius-md)] sys-surface-lowest"
            >
              <p className="text-xs font-medium text-[var(--sys-on-surface-tertiary)]">
                {metric.label}
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[var(--sys-on-surface)] mt-1.5 font-mono">
                {metric.value}
              </p>
              <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
                {metric.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Hero;
