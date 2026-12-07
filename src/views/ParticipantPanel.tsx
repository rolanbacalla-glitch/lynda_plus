import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FileSpreadsheet, Plus, Search, ShieldCheck, Upload, X } from 'lucide-react';
import ParticipantCard from '../components/ParticipantCard';
import { useResearch } from '../contexts/ResearchContext';
import type { Participant } from '../data/mockData';
import { evaluateParticipantCooldown } from '../utils/panelCooldown';
import { scrubPii } from '../utils/piiScrubber';

const MAX_IMPORT_ROWS = 20;

const SAMPLE_PANEL_CSV = [
  'Name,Role,Company,Location,Tags',
  'Priya Nair,VP of Finance,Harbour Pay,London UK,"Treasury, Approvals"',
  'Tomasz Kowalski,Lead Product Designer,Nordic Grid,Berlin DE,"Enterprise, Onboarding"',
].join('\n');

interface ParsedCsvCandidate {
  name: string;
  role: string;
  company: string;
  location: string;
  tags: string[];
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parsePanelCsv(rawCsv: string): ParsedCsvCandidate[] {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells[0]?.includes('name') &&
    (firstCells[1]?.includes('role') || firstCells[2]?.includes('company'));
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const results: ParsedCsvCandidate[] = [];
  for (const line of dataLines.slice(0, MAX_IMPORT_ROWS)) {
    const [rawName, rawRole, rawCompany, rawLocation, rawTags] = parseCsvLine(line);
    const name = scrubPii(rawName || '').scrubbed.trim().slice(0, 120);
    const role = scrubPii(rawRole || '').scrubbed.trim().slice(0, 120);
    if (!name || !role) continue;

    const company = scrubPii(rawCompany || 'Customer Account').scrubbed.trim().slice(0, 120) || 'Customer Account';
    const location = scrubPii(rawLocation || 'Remote').scrubbed.trim().slice(0, 120) || 'Remote';
    const tags = (rawTags || 'Customer Panel')
      .split(/[;|,]/)
      .map((tag) => scrubPii(tag).scrubbed.trim().slice(0, 48))
      .filter(Boolean)
      .slice(0, 10);

    results.push({ name, role, company, location, tags });
  }
  return results;
}

const ParticipantPanel: React.FC = () => {
  const { participants, sessions, toggleParticipantShortlist, addParticipant } = useResearch();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Ready' | 'Active' | 'Shortlisted'>('All');
  const [selected, setSelected] = useState<Participant | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newLocation, setNewLocation] = useState('London, UK');
  const [newTags, setNewTags] = useState('SaaS, Usability');

  const parsedCsvCandidates = useMemo(() => parsePanelCsv(csvText), [csvText]);

  const filteredParticipants = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return participants.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q));
      const cooldown = evaluateParticipantCooldown(p, sessions);
      const matchesStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Ready' && cooldown.canInviteSafely) ||
        (statusFilter === 'Active' && p.status === 'Active') ||
        (statusFilter === 'Shortlisted' && p.shortlisted);
      return matchesSearch && matchesStatus;
    });
  }, [participants, sessions, searchTerm, statusFilter]);

  const handleAddParticipant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRole.trim()) return;
    addParticipant({
      name: newName.trim(),
      age: 32,
      role: newRole.trim(),
      company: newCompany.trim() || 'Independent',
      experience: '5 years',
      location: newLocation.trim() || 'Remote',
      status: 'Active',
      reliability: 95,
      tags: newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      recentNote: 'Added directly via Workspace Panel Directory.',
    });
    setNewName('');
    setNewRole('');
    setNewCompany('');
    setIsAddOpen(false);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--sys-on-surface)]">
            Participant Panel
          </h1>
          <p className="text-sm text-[var(--sys-on-surface-secondary)] mt-1">
            Verified research panellists with session reliability scores and expertise tags.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/dashboard/recruitment"
            className="inline-flex items-center min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap no-underline"
          >
            Launch Campaign
          </Link>
          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Participant</span>
          </button>
        </div>
      </div>

      {importNotice && (
        <div
          role="status"
          className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] text-xs flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--sys-success-bg)', color: 'var(--sys-success-fg)' }}
        >
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--sys-on-surface-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, role, company, or expertise..."
            aria-label="Search participants"
            className="w-full h-11 pl-10 pr-4 text-sm sys-input"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter participants"
          className="inline-flex items-center gap-1 p-1 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)] self-start md:self-auto"
        >
          {(['All', 'Ready', 'Active', 'Shortlisted'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab}
              onClick={() => setStatusFilter(tab)}
              className={`min-h-[36px] px-4 py-1 text-xs font-semibold rounded-[var(--sys-radius-sm)] transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] shadow-xs'
                  : 'text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Results Grid */}
      {filteredParticipants.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredParticipants.map((participant) => (
            <ParticipantCard
              key={participant.id}
              participant={participant}
              cooldown={evaluateParticipantCooldown(participant, sessions)}
              onInspect={setSelected}
              onToggleShortlist={toggleParticipantShortlist}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest py-16 px-6 text-center space-y-3">
          <h2 className="text-base font-bold text-[var(--sys-on-surface)]">No participants found</h2>
          <p className="text-sm text-[var(--sys-on-surface-secondary)]">
            Adjust your search or add a new verified participant directly.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setStatusFilter('All');
            }}
            className="mt-2 px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Participant Inspector Slide-Over */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Participant profile"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-[var(--sys-surface-lowest)] border-l border-[var(--sys-outline)] h-full p-6 overflow-y-auto flex flex-col justify-between gap-6">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--sys-on-surface-tertiary)]">
                  Participant Profile
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close profile"
                  className="w-9 h-9 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-4">
                <img
                  src={selected.avatar}
                  alt={selected.name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-[var(--sys-radius-md)] object-cover border border-[var(--sys-outline-variant)]"
                />
                <div>
                  <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">{selected.name}</h2>
                  <p className="text-sm text-[var(--sys-on-surface-secondary)]">
                    {selected.role} · {selected.company}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 tabular-nums">
                <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                  <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Reliability</p>
                  <p className="text-xl font-bold font-mono text-[var(--sys-on-surface)] mt-1">
                    {selected.reliability}%
                  </p>
                </div>
                <div className="p-4 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)]">
                  <p className="text-xs text-[var(--sys-on-surface-tertiary)]">Completed</p>
                  <p className="text-xl font-bold font-mono text-[var(--sys-on-surface)] mt-1">
                    {selected.sessionsCompleted} sessions
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-xs font-semibold text-[var(--sys-on-surface-tertiary)]">
                  Researcher Notes
                </p>
                <p className="text-[var(--sys-on-surface-secondary)] leading-relaxed">
                  {selected.recentNote}
                </p>
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-xs font-semibold text-[var(--sys-on-surface-tertiary)]">
                  Domain Expertise
                </p>
                <p className="text-[var(--sys-on-surface)]">{selected.tags.join(' · ')}</p>
              </div>

              {(() => {
                const info = evaluateParticipantCooldown(selected, sessions);
                return (
                  <div
                    className="p-3.5 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] text-xs space-y-1"
                    style={{
                      backgroundColor: info.canInviteSafely
                        ? 'var(--sys-success-bg)'
                        : 'var(--sys-warning-bg)',
                      color: info.canInviteSafely
                        ? 'var(--sys-success-fg)'
                        : 'var(--sys-warning-fg)',
                    }}
                  >
                    <p className="font-semibold inline-flex items-center gap-1.5">
                      {info.canInviteSafely ? (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>{info.label}</span>
                    </p>
                    <p className="opacity-90">{info.detail}</p>
                  </div>
                );
              })()}
            </div>

            <div className="pt-4 border-t border-[var(--sys-outline-variant)] flex gap-2.5">
              <Link
                to="/dashboard/sessions"
                onClick={() => setSelected(null)}
                className="flex-1 min-h-[42px] px-4 py-2 text-xs sys-btn-primary flex items-center justify-center no-underline"
              >
                Schedule Interview
              </Link>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="min-h-[42px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Participant Modal */}
      {isAddOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-participant-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setIsAddOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleAddParticipant}
            className="relative z-10 w-full max-w-md rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="add-participant-title" className="text-lg font-bold text-[var(--sys-on-surface)]">
                Add Participant
              </h2>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full name"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
              <input
                type="text"
                required
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="Role (e.g. Principal Product Manager)"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
              <input
                type="text"
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder="Company"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Location"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Expertise tags (comma separated)"
                className="w-full h-10 px-3.5 text-sm sys-input"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs sys-btn-primary cursor-pointer">
                Add to Panel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import BYO Panel CSV Modal */}
      {isImportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-csv-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setIsImportOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-xl rounded-[var(--sys-radius-lg)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2
                id="import-csv-title"
                className="text-lg font-bold text-[var(--sys-on-surface)] inline-flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--sys-primary)]" />
                <span>Import BYO Panel (CSV)</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                aria-label="Close CSV import modal"
                className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
              Upload a CSV file or paste rows formatted as{' '}
              <span className="font-mono">Name, Role, Company, Location, Tags</span> (up to {MAX_IMPORT_ROWS} panellists per batch). Personal identifiers are scrubbed before saving.
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sys-btn-secondary cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose .CSV File</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    setCsvText(text.slice(0, 50000));
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setCsvText(SAMPLE_PANEL_CSV)}
                className="px-3 py-1.5 text-xs font-semibold text-[var(--sys-primary)] hover:underline cursor-pointer"
              >
                Load Sample CSV
              </button>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={SAMPLE_PANEL_CSV}
              aria-label="CSV participant rows"
              className="w-full p-3 text-xs font-mono sys-input resize-y"
            />

            {parsedCsvCandidates.length > 0 && (
              <div className="rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)] overflow-hidden">
                <div className="px-3 py-2 bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)] text-xs font-semibold text-[var(--sys-on-surface)]">
                  Preview ({parsedCsvCandidates.length} valid row{parsedCsvCandidates.length === 1 ? '' : 's'})
                </div>
                <div className="max-h-40 overflow-y-auto divide-y divide-[var(--sys-outline-variant)] text-xs">
                  {parsedCsvCandidates.map((row, idx) => (
                    <div key={`${row.name}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--sys-on-surface)] truncate">{row.name}</p>
                        <p className="text-[var(--sys-on-surface-tertiary)] truncate">
                          {row.role} · {row.company} · {row.location}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--sys-on-surface-tertiary)] shrink-0">
                        {row.tags.slice(0, 2).join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                className="px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={parsedCsvCandidates.length === 0}
                onClick={() => {
                  parsedCsvCandidates.forEach((candidate) => {
                    addParticipant({
                      name: candidate.name,
                      age: 32,
                      role: candidate.role,
                      company: candidate.company,
                      experience: '5 years',
                      location: candidate.location,
                      status: 'Active',
                      reliability: 95,
                      tags: candidate.tags,
                      recentNote: 'Imported via BYO Panel CSV.',
                    });
                  });
                  setImportNotice(
                    `Imported ${parsedCsvCandidates.length} verified panellist${parsedCsvCandidates.length === 1 ? '' : 's'} into your workspace directory.`
                  );
                  setCsvText('');
                  setIsImportOpen(false);
                }}
                className="px-4 py-2 text-xs sys-btn-primary cursor-pointer disabled:opacity-40"
              >
                Import {parsedCsvCandidates.length > 0 ? parsedCsvCandidates.length : ''} Panellists
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ParticipantPanel;
