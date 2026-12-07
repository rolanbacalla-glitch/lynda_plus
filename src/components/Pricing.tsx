import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Check, CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface PricingTier {
  id: string;
  name: string;
  audience: string;
  monthlyPrice: number | null;
  annualPrice: number | null;
  quotaValue: string;
  quotaUnit: string;
  features: string[];
  featured: boolean;
  cta: string;
}

const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For PMs & designers auditing scripts for free.',
    monthlyPrice: 0,
    annualPrice: 0,
    quotaValue: 'Unlimited',
    quotaUnit: 'script audits · 2 redacted sessions / mo',
    features: [
      'Unlimited Observer Bias Audits (web & Google Docs)',
      'Client-side Privacy Shield preview on 2 sessions/mo',
      'Five-second & first-click prototype testing',
      '1-click Google Drive brief exports',
      '1 creator seat · BYO participant links',
    ],
    featured: false,
    cta: 'Start Free',
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For solo researchers & small product squads.',
    monthlyPrice: 112,
    annualPrice: 89,
    quotaValue: 'Unlimited viewers',
    quotaUnit: '3 creators · 15 redacted sessions / mo',
    features: [
      'Everything in Starter',
      '15 redacted sessions/mo with Privacy Shield',
      'Unlimited viewer seats for PM, Design & Engineering',
      'Public /s/:studyId participant links + Prolific & Respondent routing',
      'Google Drive brief exports & thematic synthesis',
    ],
    featured: false,
    cta: 'Start 14-Day Pro Trial',
  },
  {
    id: 'team',
    name: 'Team',
    audience: 'For product squads testing live flows weekly.',
    monthlyPrice: 379,
    annualPrice: 299,
    quotaValue: 'Unlimited viewers',
    quotaUnit: '10 creators · 40 hrs synthesis / mo',
    features: [
      'Everything in Starter',
      'Full Client-Side Privacy Shield (face, card & IBAN masking)',
      'Unlimited viewer seats for Legal, PM & Engineering',
      'Google Drive Vault sync + Linear & Jira evidence handoff',
      'BYO Customer Panel CRM + Prolific & Respondent routing',
    ],
    featured: true,
    cta: 'Start 14-Day Team Trial',
  },
  {
    id: 'regulated',
    name: 'Regulated',
    audience: 'For UK/EU fintech, health & enterprise orgs.',
    monthlyPrice: 1850,
    annualPrice: 1490,
    quotaValue: 'Sovereign UK/EU',
    quotaUnit: 'unlimited synthesis · custom SLA',
    features: [
      'Everything in Team',
      'Dedicated London (europe-west2) Firestore & storage isolation',
      'Cryptographic pre-ingestion redaction audit certificates',
      'SAML SSO, SCIM provisioning & custom retention policies',
      'Signed DPA, HIPAA BAA & InfoSec onboarding partner',
    ],
    featured: false,
    cta: 'Book Compliance Demo',
  },
];

const Pricing: React.FC = () => {
  const [billing, setBilling] = useState<'annual' | 'monthly'>('annual');
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoEmail, setDemoEmail] = useState('');
  const [demoOrg, setDemoOrg] = useState('');
  const [demoError, setDemoError] = useState('');
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!demoModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDemoModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [demoModalOpen]);

  const handleSelectPlan = (tierId: string) => {
    if (tierId === 'regulated') {
      setDemoError('');
      setDemoSubmitted(false);
      setDemoModalOpen(true);
      return;
    }
    navigate(currentUser ? '/dashboard' : `/login?plan=${encodeURIComponent(tierId)}`);
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = demoEmail.trim();
    const org = demoOrg.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setDemoError('Please enter a valid work email address.');
      return;
    }
    if (!org) {
      setDemoError('Please enter your organisation name.');
      return;
    }

    setDemoError('');
    setDemoSubmitting(true);

    const payload = {
      email,
      organisation: org,
      plan: 'regulated',
      billing,
      submittedAt: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(window.localStorage.getItem('lynda_demo_requests') || '[]');
      window.localStorage.setItem('lynda_demo_requests', JSON.stringify([payload, ...existing]));
    } catch {
      // Ignore storage errors
    }

    const apiBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
    if (apiBase) {
      try {
        await fetch(`${apiBase.replace(/\/$/, '')}/api/demo-request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        // Fallback to local confirmation + mailto link
      }
    }

    setDemoSubmitting(false);
    setDemoSubmitted(true);
  };

  return (
    <section
      id="pricing"
      className="py-20 md:py-28 bg-[var(--sys-surface-lowest)] border-t border-[var(--sys-outline-variant)]"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        {/* Centered Header + Segmented Billing Switch */}
        <div className="text-center max-w-xl mx-auto mb-14 space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--sys-primary)]">
              05. Plans & Pricing
            </p>
            <h2 className="text-3xl md:text-4xl font-bold text-[var(--sys-on-surface)] tracking-tight">
              Plans & Pricing
            </h2>
          </div>

          <div className="flex flex-col items-center gap-2.5">
            <div
              role="group"
              aria-label="Billing frequency"
              className="inline-flex items-center p-1 rounded-full bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]"
            >
              <button
                type="button"
                onClick={() => setBilling('annual')}
                aria-pressed={billing === 'annual'}
                className={`min-h-[36px] px-5 py-1.5 text-xs font-semibold rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  billing === 'annual'
                    ? 'bg-[var(--sys-on-surface)] text-[var(--sys-surface-lowest)] shadow-xs'
                    : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                }`}
              >
                Yearly
              </button>
              <button
                type="button"
                onClick={() => setBilling('monthly')}
                aria-pressed={billing === 'monthly'}
                className={`min-h-[36px] px-5 py-1.5 text-xs font-semibold rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  billing === 'monthly'
                    ? 'bg-[var(--sys-on-surface)] text-[var(--sys-surface-lowest)] shadow-xs'
                    : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
                }`}
              >
                Monthly
              </button>
            </div>
            <p className="text-xs text-[var(--sys-on-surface-secondary)]">
              {billing === 'annual'
                ? 'Saving 20% with yearly billing · Zero viewer seat fees'
                : 'Save 20% with yearly billing · Zero viewer seat fees'}
            </p>
          </div>
        </div>

        {/* 4-Column Tier Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
          {PRICING_TIERS.map((tier) => {
            const activePrice =
              tier.monthlyPrice === null
                ? null
                : billing === 'annual'
                ? tier.annualPrice
                : tier.monthlyPrice;

            const annualSavings =
              tier.monthlyPrice && tier.annualPrice && tier.monthlyPrice > tier.annualPrice
                ? (tier.monthlyPrice - tier.annualPrice) * 12
                : null;

            return (
              <article
                key={tier.id}
                className={`relative rounded-[var(--sys-radius-xl)] p-7 md:p-8 flex flex-col transition-colors ${
                  tier.featured
                    ? 'bg-[var(--sys-surface-lowest)] border-[1.5px] border-[var(--sys-primary)]'
                    : 'bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]'
                }`}
              >
                {tier.featured && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[var(--sys-primary)] text-[var(--sys-on-primary)] text-[11px] font-semibold tracking-wide whitespace-nowrap">
                    Best Value
                  </div>
                )}

                <div className="mb-6">
                  <h3 className="text-base font-bold text-[var(--sys-on-surface)]">
                    {tier.name}
                  </h3>
                  <p className="text-xs italic text-[var(--sys-on-surface-secondary)] mt-1">
                    {tier.audience}
                  </p>
                </div>

                <div className="mb-6 tabular-nums">
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-bold tracking-tight text-[var(--sys-on-surface)]">
                      {activePrice !== null ? `£${activePrice.toLocaleString()}` : 'Custom'}
                    </span>
                    {activePrice !== null && (
                      <span className="text-sm font-medium text-[var(--sys-on-surface-secondary)]">
                        /month
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-1.5">
                    {activePrice === 0
                      ? 'Free forever · No credit card required'
                      : billing === 'annual' && annualSavings
                      ? `Billed annually · Save £${annualSavings.toLocaleString()}/yr`
                      : 'Save up to 20% with yearly billing'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPlan(tier.id)}
                  className={`w-full min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold transition-all whitespace-nowrap cursor-pointer active:scale-[0.985] ${
                    tier.featured
                      ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] hover:opacity-92'
                      : 'bg-[var(--sys-on-surface)] text-[var(--sys-surface-lowest)] hover:opacity-90'
                  }`}
                >
                  {tier.cta}
                </button>

                <div
                  className={`mt-3.5 px-4 py-3 rounded-[var(--sys-radius-md)] text-xs flex items-baseline gap-1.5 tabular-nums ${
                    tier.featured
                      ? 'bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]'
                      : 'bg-[var(--sys-surface-container)]'
                  }`}
                >
                  <span className="font-bold text-[var(--sys-on-surface)] shrink-0">
                    {tier.quotaValue}
                  </span>
                  <span className="text-[var(--sys-on-surface-secondary)] truncate">
                    {tier.quotaUnit}
                  </span>
                </div>

                <hr className="my-6 border-0 border-t border-[var(--sys-outline-variant)]" />

                <ul className="space-y-3.5 flex-1">
                  {tier.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2.5 text-sm text-[var(--sys-on-surface)] leading-snug"
                    >
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          tier.featured
                            ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)]'
                            : 'bg-[var(--sys-on-surface)] text-[var(--sys-surface-lowest)]'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
        {/* Zero-AI-Training & Compliance Pledge */}
        <div className="mt-10 rounded-[var(--sys-radius-lg)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[var(--sys-on-surface-secondary)]">
          <div className="flex items-center gap-2.5 text-[var(--sys-on-surface)] font-medium">
            <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)] shrink-0" />
            <span>Zero-AI-Training &amp; Zero-Data-Retention Pledge: your research transcripts are never used to train foundation models.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] font-medium">UK-GDPR DPA</span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] font-medium">London (europe-west2)</span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline-variant)] font-medium">Zero Viewer Seat Tax</span>
          </div>
        </div>
      </div>

      {/* Compliance Demo Request Modal (Portalled to body) */}
      {demoModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="compliance-demo-title"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setDemoModalOpen(false);
            }}
          >
            <div className="w-full max-w-md rounded-[var(--sys-radius-xl)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h3 id="compliance-demo-title" className="text-lg font-bold text-[var(--sys-on-surface)]">
                    Book a Compliance Demo
                  </h3>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
                    Review UK/EU data residency, DPA/BAA terms, and SAML SSO with our team.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(false)}
                  aria-label="Close modal"
                  className="p-1.5 rounded-lg text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {demoSubmitted ? (
                <div className="py-4 text-center space-y-4">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                      Demo request received for {demoOrg}
                    </p>
                    <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                      We will email <span className="font-medium text-[var(--sys-on-surface)]">{demoEmail}</span> within 1 working day with proposed slots and our security pack.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <a
                      href={`mailto:rolan.bacalla@gmail.com?subject=${encodeURIComponent(`LyndaPlus Compliance Demo — ${demoOrg}`)}&body=${encodeURIComponent(`Hi LyndaPlus team,\n\nWe would like to book a Compliance Demo for ${demoOrg}.\nWork email: ${demoEmail}\nBilling preference: ${billing}\n`)}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--sys-outline)] text-xs font-semibold text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Send via Email
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoModalOpen(false);
                        setDemoEmail('');
                        setDemoOrg('');
                        setDemoSubmitted(false);
                      }}
                      className="px-5 py-2 rounded-full bg-[var(--sys-on-surface)] text-[var(--sys-surface-lowest)] text-xs font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleDemoSubmit(e)} noValidate className="space-y-4">
                  {demoError && (
                    <p
                      role="alert"
                      className="rounded-[var(--sys-radius-md)] px-3 py-2 text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--sys-danger-bg)',
                        color: 'var(--sys-danger-fg)',
                      }}
                    >
                      {demoError}
                    </p>
                  )}
                  <div>
                    <label htmlFor="demo-work-email" className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                      Work email
                    </label>
                    <input
                      id="demo-work-email"
                      type="email"
                      required
                      autoFocus
                      value={demoEmail}
                      onChange={(e) => setDemoEmail(e.target.value)}
                      placeholder="name@company.co.uk"
                      className="w-full rounded-[var(--sys-radius-md)] px-3 py-2 text-sm text-[var(--sys-on-surface)] sys-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="demo-org-name" className="block text-xs font-medium text-[var(--sys-on-surface)] mb-1">
                      Organisation
                    </label>
                    <input
                      id="demo-org-name"
                      type="text"
                      required
                      value={demoOrg}
                      onChange={(e) => setDemoOrg(e.target.value)}
                      placeholder="Acme Financial Ltd"
                      className="w-full rounded-[var(--sys-radius-md)] px-3 py-2 text-sm text-[var(--sys-on-surface)] sys-input"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={demoSubmitting}
                    className="w-full min-h-[42px] rounded-full bg-[var(--sys-primary)] text-[var(--sys-on-primary)] text-sm font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {demoSubmitting ? 'Submitting...' : 'Request Compliance Demo'}
                  </button>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};

export default Pricing;
