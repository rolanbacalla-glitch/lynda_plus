import React from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useResearch } from '../contexts/ResearchContext';
import { SyntheticDryRunStudio } from '../components/SyntheticDryRunStudio';

export const SyntheticLab: React.FC = () => {
  const { projects } = useResearch();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sys-on-surface)]">
            AI Personas &amp; Synthetic Dry-Run
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1 max-w-2xl">
            Customise pre-test AI personas and stress-test your study scripts before recruiting real human participants. All synthetic runs stay permanently separated from human panel evidence.
          </p>
        </div>

        {projects.length === 0 && (
          <Link
            to="/dashboard/create"
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sys-btn-primary no-underline shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Study</span>
          </Link>
        )}
      </div>

      <SyntheticDryRunStudio />
    </div>
  );
};

export default SyntheticLab;
