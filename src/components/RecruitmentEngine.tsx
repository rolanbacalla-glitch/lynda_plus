import React, { useState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';

const RecruitmentEngine: React.FC = () => {
  const { addCampaign } = useResearch();
  const [campaignName, setCampaignName] = useState('');
  const [role, setRole] = useState('');
  const [skills, setSkills] = useState('');
  const [region, setRegion] = useState('Europe & UK');
  const [goal, setGoal] = useState(12);
  const [launched, setLaunched] = useState(false);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignName.trim()) return;
    addCampaign({
      name: campaignName.trim(),
      targetRole: role.trim() || 'Target Participant',
      skills: skills.trim() || 'General criteria',
      region,
      status: 'Sourcing',
      goal: Math.max(1, goal),
    });
    setCampaignName('');
    setRole('');
    setSkills('');
    setLaunched(true);
    window.setTimeout(() => setLaunched(false), 3000);
  };

  return (
    <form
      onSubmit={handleLaunch}
      className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[var(--sys-outline-variant)]">
        <div>
          <h2 className="text-lg font-bold text-[var(--sys-on-surface)]">
            External Panel &amp; Recruiting Brief Builder
          </h2>
          <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-0.5">
            Track target criteria and participant quotas locally, then invite participants via Prolific, Respondent, User Interviews, or your own customer list.
          </p>
        </div>
        <span className="text-xs font-mono text-[var(--sys-on-surface-tertiary)]">
          BYO / External Panels
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="campaign-name"
              className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
            >
              Campaign Name
            </label>
            <input
              id="campaign-name"
              type="text"
              required
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="e.g. Q2 Billing & Seats Discovery"
              className="w-full h-10 px-3.5 text-sm sys-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="target-role"
                className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Primary Role
              </label>
              <input
                id="target-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Senior Product Designer"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="target-skills"
                className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Screening Criteria
              </label>
              <input
                id="target-skills"
                type="text"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="e.g. Figma, B2B SaaS billing"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="target-region"
                className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Region
              </label>
              <select
                id="target-region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full h-10 px-3 text-sm sys-input"
              >
                <option value="Europe & UK">Europe &amp; UK</option>
                <option value="Remote Global">Remote Global</option>
                <option value="North America">North America</option>
                <option value="APAC">APAC</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="target-goal"
                className="block text-xs font-semibold text-[var(--sys-on-surface-secondary)]"
              >
                Participant Quota
              </label>
              <input
                id="target-goal"
                type="number"
                min={1}
                max={500}
                value={goal}
                onChange={(e) => setGoal(Number(e.target.value))}
                className="w-full h-10 px-3.5 text-sm font-mono sys-input tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Honest External Panel Handoff Card */}
        <div className="lg:col-span-5 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[var(--sys-on-surface-tertiary)] uppercase tracking-wide">
              How Recruiting Works
            </p>
            <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
              LyndaPlus does not resell a built-in participant marketplace. Save a campaign brief here to track quotas, then distribute your study&apos;s <span className="font-mono">/s/:studyId</span> link through your preferred panel with zero markup.
            </p>
            <ul className="space-y-2 text-xs pt-1">
              {[
                { name: 'Prolific', href: 'https://www.prolific.com/' },
                { name: 'Respondent', href: 'https://www.respondent.io/' },
                { name: 'User Interviews', href: 'https://www.userinterviews.com/' },
              ].map((panel) => (
                <li key={panel.name}>
                  <a
                    href={panel.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--sys-primary)] hover:underline"
                  >
                    <span>{panel.name}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="submit"
            className="w-full min-h-[42px] px-5 py-2.5 text-sm sys-btn-primary inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {launched ? (
              <>
                <Check className="w-4 h-4" />
                <span>Campaign Brief Saved</span>
              </>
            ) : (
              <span>Save Campaign Brief</span>
            )}
          </button>
        </div>
      </div>
    </form>
  );
};

export default RecruitmentEngine;
