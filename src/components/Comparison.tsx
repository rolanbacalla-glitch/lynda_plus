import React from 'react';
import { CheckCircle2, Minus } from 'lucide-react';

const COMPETITOR_ROWS = [
  {
    dimension: 'Text PII Scrubbing on Responses & Transcripts',
    incumbents: 'Many tools store raw free-text emails, IBANs, cards, and phone numbers in notes',
    lynda: 'Automatic text scrubbing redacts emails, IBANs, cards, phones, NI numbers, sort codes & postcodes',
  },
  {
    dimension: 'Research Rigour for PMs & Designers',
    incumbents: 'Repositories (Dovetail) synthesise transcripts only after biased questions ruin fieldwork',
    lynda: 'Pre-launch Observer Bias Auditor catches leading, priming & hypothetical prompts upfront',
  },
  {
    dimension: 'Participant Recruiting Economics',
    incumbents: 'Marketplace suites charge 3× panel markups and lock customer records inside closed silos',
    lynda: 'BYO customer panel CRM + zero-markup links to Prolific, Respondent & User Interviews',
  },
  {
    dimension: 'Document & Sprint Handoff',
    incumbents: 'Static slide decks and siloed task lists disconnected from where teams actually work',
    lynda: '1-click Google Drive brief exports, Drive script auditing, and Linear/Jira evidence payloads',
  },
  {
    dimension: 'Stakeholder Seat Pricing',
    incumbents: 'Per-viewer licensing restricts Legal, Engineering, and Leadership from watching clips',
    lynda: 'Unlimited viewer seats included on Team & Regulated plans so evidence actually ships',
  },
];

const Comparison: React.FC = () => {
  return (
    <section
      id="compare"
      className="py-16 md:py-24 bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)]"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-10 space-y-12">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--sys-primary)] mb-3">
            04. Competitive Positioning
          </p>
          <h2 className="text-3xl md:text-4xl font-bold text-[var(--sys-on-surface)] leading-tight mb-4">
            Built for what prototype tools and post-hoc repositories miss.
          </h2>
          <p className="text-base text-[var(--sys-on-surface-secondary)] leading-relaxed">
            Keep your existing recruiting panels and issue trackers. Use LyndaPlus for pre-ingestion privacy, rigorous scripts, and sovereign UK/EU synthesis.
          </p>
        </div>

        {/* Comparison Table */}
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)]">
                  <th className="py-4 px-6 text-xs font-semibold text-[var(--sys-on-surface-secondary)]">
                    Decision Criteria
                  </th>
                  <th className="py-4 px-6 text-xs font-semibold text-[var(--sys-on-surface-tertiary)]">
                    Incumbent Stack (Maze / Dovetail / UserTesting)
                  </th>
                  <th className="py-4 px-6 text-xs font-semibold text-[var(--sys-primary)]">
                    LyndaPlus
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sys-outline-variant)] text-sm">
                {COMPETITOR_ROWS.map((row) => (
                  <tr
                    key={row.dimension}
                    className="hover:bg-[var(--sys-surface-low)]/60 transition-colors"
                  >
                    <td className="py-4 px-6 font-semibold text-[var(--sys-on-surface)] align-top">
                      {row.dimension}
                    </td>
                    <td className="py-4 px-6 text-[var(--sys-on-surface-tertiary)] align-top">
                      <span className="inline-flex items-start gap-2">
                        <Minus className="w-4 h-4 shrink-0 mt-0.5 text-[var(--sys-on-surface-quaternary)]" aria-hidden="true" />
                        <span>{row.incumbents}</span>
                      </span>
                    </td>
                    <td className="py-4 px-6 font-medium text-[var(--sys-on-surface)] align-top">
                      <span className="inline-flex items-start gap-2">
                        <CheckCircle2
                          className="w-4 h-4 shrink-0 mt-0.5"
                          style={{ color: 'var(--sys-success-fg)' }}
                          aria-hidden="true"
                        />
                        <span>{row.lynda}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Comparison;
