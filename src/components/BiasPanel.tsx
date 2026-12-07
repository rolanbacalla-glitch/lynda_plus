import React, { useMemo, useState } from 'react';
import { CheckCircle2, ShieldAlert, Wand2 } from 'lucide-react';
import { auditResearchQuestion } from '../data/biasAnalyzer';

export interface BiasPanelPrompt {
  id: string;
  text: string;
}

interface BiasPanelProps {
  prompts?: BiasPanelPrompt[];
  onApplyNeutralPrompt?: (neutralText: string) => void;
}

const FALLBACK_PROMPTS: BiasPanelPrompt[] = [
  {
    id: 'starter-1',
    text: 'How much do you love this new billing summary?',
  },
  {
    id: 'starter-2',
    text: 'Describe your frustration with the checkout steps.',
  },
  {
    id: 'starter-3',
    text: 'Walk me through your thought process when inviting a teammate.',
  },
];

const BiasPanel: React.FC<BiasPanelProps> = ({ prompts, onApplyNeutralPrompt }) => {
  const [appliedRewrites, setAppliedRewrites] = useState<Record<string, string>>({});

  const effectivePrompts = prompts && prompts.length > 0 ? prompts : FALLBACK_PROMPTS;

  const evaluatedMetrics = useMemo(() => {
    return effectivePrompts.map((item) => {
      const result = auditResearchQuestion(item.text);
      const statusLabel: 'Neutral' | 'Leading' | 'Biased' =
        result.status === 'neutral'
          ? 'Neutral'
          : result.status === 'biased'
          ? 'Biased'
          : 'Leading';
      return {
        id: item.id,
        original: item.text,
        refined: appliedRewrites[item.id] || result.suggestion || item.text,
        status: statusLabel,
        score: result.score,
      };
    });
  }, [effectivePrompts, appliedRewrites]);

  const handleApply = (id: string, refinedText: string) => {
    setAppliedRewrites((prev) => ({ ...prev, [id]: refinedText }));
    onApplyNeutralPrompt?.(refinedText);
  };

  const neutralCount = evaluatedMetrics.filter(
    (m) => m.status === 'Neutral' || Boolean(appliedRewrites[m.id])
  ).length;
  const neutralityPct = Math.round(
    (neutralCount / Math.max(evaluatedMetrics.length, 1)) * 100
  );

  return (
    <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--sys-on-surface)]">Script Bias Audit</h3>
          <p className="text-xs text-[var(--sys-on-surface-tertiary)] mt-0.5">
            Live neutrality check for moderator prompts
          </p>
        </div>
        <span className="font-mono text-sm font-bold text-[var(--sys-primary)] tabular-nums">
          {neutralityPct}%
        </span>
      </div>

      <div className="h-1.5 rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${neutralityPct}%`,
            backgroundColor:
              neutralityPct === 100 ? 'var(--sys-success-fg)' : 'var(--sys-primary)',
          }}
        />
      </div>

      <div className="space-y-3">
        {evaluatedMetrics.map((metric) => {
          const isNeutral = metric.status === 'Neutral' || Boolean(appliedRewrites[metric.id]);
          return (
            <div
              key={metric.id}
              className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] bg-[var(--sys-surface-low)] space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className="inline-flex items-center gap-1.5 font-semibold"
                  style={{
                    color: isNeutral ? 'var(--sys-success-fg)' : 'var(--sys-danger-fg)',
                  }}
                >
                  {isNeutral ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  <span>{isNeutral ? 'Neutral' : metric.status}</span>
                </span>

                {!isNeutral && (
                  <button
                    type="button"
                    onClick={() => handleApply(metric.id, metric.refined)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Neutralise</span>
                  </button>
                )}
              </div>

              <p className="text-xs text-[var(--sys-on-surface)] leading-relaxed">
                {isNeutral ? metric.refined : metric.original}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default BiasPanel;
