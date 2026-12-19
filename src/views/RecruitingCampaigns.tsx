import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Users } from 'lucide-react';
import RecruitmentEngine from '../components/RecruitmentEngine';
import { useResearch } from '../contexts/ResearchContext';
import { evaluateParticipantCooldown } from '../utils/panelCooldown';

const RecruitingCampaigns: React.FC = () => {
  const { campaigns, participants, sessions } = useResearch();

  const cooldownStats = useMemo(() => {
    let ready = 0;
    let resting = 0;
    for (const p of participants) {
      if (evaluateParticipantCooldown(p, sessions).canInviteSafely) {
        ready += 1;
      } else {
        resting += 1;
      }
    }
    return { ready, resting };
  }, [participants, sessions]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
          Recruiting Campaigns
        </h1>
        <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
          Save participant briefs, track quotas, and check cooldown eligibility for your customer panel.
        </p>
      </div>

      <RecruitmentEngine />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Campaign Briefs */}
        <div className="lg:col-span-8 space-y-4">
          {campaigns.length === 0 ? (
            <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                No recruiting campaigns yet
              </p>
              <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                Use the brief builder above to create a recruiting tracker for your next study.
              </p>
            </section>
          ) : (
            campaigns.map((camp) => {
              const pct = Math.min(100, Math.round((camp.confirmed / Math.max(camp.goal, 1)) * 100));
              return (
                <section
                  key={camp.id}
                  className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5 tabular-nums"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
                        {camp.code} · {camp.region}
                      </p>
                      <h3 className="text-base font-bold text-[var(--sys-on-surface)] mt-0.5">
                        {camp.name}
                      </h3>
                      <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
                        {camp.targetRole} · {camp.skills}
                      </p>
                    </div>
                    <span
                      className="text-xs font-semibold"
                      style={{ color: 'var(--sys-success-fg)' }}
                    >
                      {camp.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                      <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Invited</p>
                      <p className="text-xl font-bold font-mono text-[var(--sys-on-surface)] mt-1">
                        {camp.invited.toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                      <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Screened</p>
                      <p className="text-xl font-bold font-mono text-[var(--sys-primary)] mt-1">
                        {camp.screened}
                      </p>
                    </div>
                    <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                      <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Confirmed</p>
                      <p
                        className="text-xl font-bold font-mono mt-1"
                        style={{ color: 'var(--sys-success-fg)' }}
                      >
                        {camp.confirmed} / {camp.goal}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--sys-on-surface-secondary)]">
                      <span>Quota Progress</span>
                      <span className="font-mono font-semibold text-[var(--sys-on-surface)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--sys-surface-container)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--sys-primary)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Real 30-Day Cooldown Guard Summary */}
        <aside className="lg:col-span-4 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 space-y-5 tabular-nums">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--sys-primary)]" />
              <span>30-Day Cooldown Guard</span>
            </h2>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
              Calculated directly from completed sessions logged against your customer panel directory.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
              <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Ready</p>
              <p
                className="text-2xl font-bold font-mono mt-1"
                style={{ color: 'var(--sys-success-fg)' }}
              >
                {cooldownStats.ready}
              </p>
            </div>
            <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
              <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Resting</p>
              <p className="text-2xl font-bold font-mono text-[var(--sys-on-surface)] mt-1">
                {cooldownStats.resting}
              </p>
            </div>
          </div>

          <Link
            to="/dashboard/panel"
            className="w-full min-h-[40px] px-4 py-2 text-xs sys-btn-secondary inline-flex items-center justify-center gap-2 no-underline"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Open Customer Panel</span>
          </Link>
        </aside>
      </div>
    </div>
  );
};

export default RecruitingCampaigns;
