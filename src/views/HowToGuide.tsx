import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Moon,
  RotateCcw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import BrandMark from '../components/BrandMark';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../contexts/ThemeContext';
import {
  GUIDE_CATEGORIES,
  GUIDE_CHAPTERS,
  PLAN_QUOTA_REFERENCE,
  QUICK_START_CHECKLIST,
  TROUBLESHOOTING_ITEMS,
  type GuideCategory,
} from '../data/howToGuideData';

const CHECKLIST_STORAGE_KEY = 'lyndaplus_howto_checklist_v1';

function readChecklistState(): string[] {
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

const HowToGuide: React.FC = () => {
  const location = useLocation();
  const isInsideDashboard = location.pathname.startsWith('/dashboard');
  const { currentUser, isAdmin, isDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [activeCategory, setActiveCategory] = useState<GuideCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completedChecklist, setCompletedChecklist] = useState<string[]>(() =>
    readChecklistState()
  );
  const [openFaqIds, setOpenFaqIds] = useState<string[]>([TROUBLESHOOTING_ITEMS[0].id]);

  const toggleChecklistItem = (id: string) => {
    setCompletedChecklist((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const resetChecklist = () => {
    setCompletedChecklist([]);
    try {
      window.localStorage.removeItem(CHECKLIST_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
  };

  const toggleFaq = (id: string) => {
    setOpenFaqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (activeCategory === 'troubleshooting') return [];
    return GUIDE_CHAPTERS.filter((chapter) => {
      if (activeCategory !== 'all' && chapter.category !== activeCategory) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = [
        chapter.title,
        chapter.summary,
        chapter.categoryLabel,
        chapter.audience,
        chapter.callout?.text || '',
        ...chapter.steps.flatMap((s) => [s.title, s.detail]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [activeCategory, normalizedQuery]);

  const filteredTroubleshooting = useMemo(() => {
    if (activeCategory !== 'all' && activeCategory !== 'troubleshooting') return [];
    if (!normalizedQuery) return TROUBLESHOOTING_ITEMS;
    return TROUBLESHOOTING_ITEMS.filter((item) =>
      `${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(normalizedQuery)
    );
  }, [activeCategory, normalizedQuery]);

  const resolveLink = (dashboardTo: string, publicTo: string) => {
    if (isInsideDashboard || currentUser) return dashboardTo;
    return publicTo;
  };

  const renderActionLink = (label: string, to: string, key: string) => {
    const className =
      'inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs sys-btn-secondary whitespace-nowrap shrink-0 no-underline';
    if (to.startsWith('/#')) {
      return (
        <a key={key} href={to} className={className}>
          <span>{label}</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      );
    }
    return (
      <Link key={key} to={to} className={className}>
        <span>{label}</span>
        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    );
  };

  const hasResults = filteredChapters.length > 0 || filteredTroubleshooting.length > 0;

  const content = (
    <div className="space-y-8">
      {/* Header & Search */}
      <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[var(--sys-primary)]">
              User &amp; Administrator Documentation · 9 Chapters · Updated for Current Workspace
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sys-on-surface)] [text-wrap:balance]">
              How to use LyndaPlus from first study to compliance sign-off
            </h1>
            <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
              Step-by-step instructions for composing unbiased scripts, testing Client-Side Privacy
              Shield, dry-running with AI personas, recording sessions, redeeming vouchers, and
              administering workspace teams.
            </p>
          </div>

          <div className="w-full lg:w-80 shrink-0">
            <label htmlFor="guide-search" className="sr-only">
              Search how-to guide
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--sys-on-surface-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="guide-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search privacy, vouchers, recording..."
                className="w-full min-h-[42px] pl-10 pr-9 py-2 text-sm sys-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Guide topic filter"
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--sys-outline-variant)]"
        >
          {GUIDE_CATEGORIES.map((cat) => {
            const selected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs rounded-[var(--sys-radius-sm)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'bg-[var(--sys-primary)] text-[var(--sys-on-primary)] font-semibold'
                    : 'bg-[var(--sys-surface-low)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] font-medium border border-[var(--sys-outline-variant)]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Layout: Sticky TOC + Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Rail: Table of Contents & Quick Reference */}
        <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-6">
          <nav
            aria-label="Guide chapters"
            className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--sys-outline-variant)]">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--sys-on-surface)]">
                <BookOpen className="w-4 h-4 text-[var(--sys-primary)]" aria-hidden="true" />
                On this page
              </span>
              <span className="text-[11px] font-mono text-[var(--sys-on-surface-tertiary)] tabular-nums">
                {GUIDE_CHAPTERS.length} sections
              </span>
            </div>

            <ul className="space-y-1 text-xs">
              <li>
                <a
                  href="#quick-start"
                  onClick={() => {
                    if (activeCategory !== 'all') setActiveCategory('all');
                  }}
                  className="block px-2.5 py-2 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] no-underline transition-colors"
                >
                  Quick-Start Checklist
                </a>
              </li>
              {GUIDE_CHAPTERS.map((chapter) => (
                <li key={chapter.id}>
                  <a
                    href={`#${chapter.id}`}
                    onClick={() => {
                      if (activeCategory !== 'all' && activeCategory !== chapter.category) {
                        setActiveCategory('all');
                      }
                    }}
                    className="flex items-baseline gap-2 px-2.5 py-2 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] no-underline transition-colors"
                  >
                    <span className="font-mono text-[11px] text-[var(--sys-on-surface-tertiary)] shrink-0 tabular-nums">
                      {chapter.number}.
                    </span>
                    <span className="truncate">{chapter.title}</span>
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#troubleshooting"
                  onClick={() => {
                    if (activeCategory !== 'all' && activeCategory !== 'troubleshooting') {
                      setActiveCategory('all');
                    }
                  }}
                  className="block px-2.5 py-2 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-secondary)] hover:text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-low)] no-underline transition-colors"
                >
                  Troubleshooting &amp; FAQ
                </a>
              </li>
            </ul>
          </nav>

          {/* Compact Keyboard / Mode Context Card */}
          <div className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-5 space-y-2.5 text-xs">
            <p className="font-bold text-[var(--sys-on-surface)]">Current Session Mode</p>
            <p className="text-[var(--sys-on-surface-secondary)] leading-relaxed">
              {currentUser && !isDemoMode
                ? isAdmin
                  ? 'Signed in as Workspace Administrator. All researcher and Admin Console links below open directly.'
                  : 'Signed in with UK/EU cloud sync. Researcher workflow links below open directly in your workspace.'
                : isDemoMode
                ? 'Viewing in Demo Workspace preview. Try any workflow safely—demo changes reset on exit.'
                : 'Browsing public documentation. Sign in or launch Demo Workspace to try study creation and recording.'}
            </p>
            {!isInsideDashboard && (
              <div className="pt-1">
                <Link
                  to={currentUser ? '/dashboard' : '/login'}
                  className="inline-flex items-center justify-center w-full min-h-[38px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap no-underline"
                >
                  {currentUser ? 'Open Workspace' : 'Sign In or Try Demo'}
                </Link>
              </div>
            )}
          </div>
        </aside>

        {/* Right Column: Checklist, Chapters, Quota Reference & Troubleshooting */}
        <div className="lg:col-span-9 space-y-8">
          {/* Interactive Quick-Start Checklist (shown in All or Getting Started without search filter) */}
          {(activeCategory === 'all' || activeCategory === 'getting-started') && !normalizedQuery && (
            <section
              id="quick-start"
              className="scroll-mt-24 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-7 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--sys-outline-variant)]">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[var(--sys-on-surface)]">
                    First 10 Minutes Quick-Start Checklist
                  </h2>
                  <p className="text-xs text-[var(--sys-on-surface-secondary)]">
                    Track your walkthrough as you try each core capability. Progress saves locally
                    in this browser.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-xs font-mono font-semibold text-[var(--sys-primary)]">
                    {completedChecklist.length}/{QUICK_START_CHECKLIST.length} completed
                  </span>
                  {completedChecklist.length > 0 && (
                    <button
                      type="button"
                      onClick={resetChecklist}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs sys-btn-secondary whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-[var(--sys-outline-variant)]">
                {QUICK_START_CHECKLIST.map((item, idx) => {
                  const checked = completedChecklist.includes(item.id);
                  const target = resolveLink(item.dashboardTo, item.publicTo);
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleChecklistItem(item.id)}
                          className={`mt-0.5 w-5 h-5 rounded-[var(--sys-radius-xs)] border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[var(--sys-primary)] border-[var(--sys-primary)] text-[var(--sys-on-primary)]'
                              : 'bg-[var(--sys-surface-low)] border-[var(--sys-outline)] text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <div className="min-w-0 space-y-0.5">
                          <p
                            className={`text-sm font-semibold ${
                              checked
                                ? 'line-through text-[var(--sys-on-surface-tertiary)]'
                                : 'text-[var(--sys-on-surface)]'
                            }`}
                          >
                            <span className="font-mono text-xs text-[var(--sys-on-surface-tertiary)] mr-1.5 tabular-nums">
                              0{idx + 1}.
                            </span>
                            {item.label}
                          </p>
                          <p className="text-xs text-[var(--sys-on-surface-secondary)] leading-relaxed">
                            {item.detail}
                          </p>
                        </div>
                      </label>

                      <div className="pl-8 sm:pl-0 shrink-0">
                        {renderActionLink('Try Step', target, `quick-${item.id}`)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Empty Search State */}
          {!hasResults && (
            <section className="rounded-[var(--sys-radius-lg)] sys-surface-lowest p-10 text-center space-y-3">
              <p className="text-base font-bold text-[var(--sys-on-surface)]">
                No guide topics match “{searchQuery}”
              </p>
              <p className="text-xs text-[var(--sys-on-surface-secondary)] max-w-md mx-auto">
                Try searching for a broader term such as Privacy Shield, bias audit, personas,
                vouchers, quotas, Google Drive, or account removal.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory('all');
                  }}
                  className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs sys-btn-secondary cursor-pointer"
                >
                  Clear Search &amp; Filters
                </button>
              </div>
            </section>
          )}

          {/* Guide Chapters */}
          {filteredChapters.map((chapter) => (
            <article
              key={chapter.id}
              id={chapter.id}
              className="scroll-mt-24 rounded-[var(--sys-radius-lg)] sys-surface-lowest p-6 md:p-8 space-y-6"
            >
              <div className="space-y-2 pb-5 border-b border-[var(--sys-outline-variant)]">
                <p className="text-xs text-[var(--sys-on-surface-tertiary)] tabular-nums">
                  <span className="font-mono font-semibold text-[var(--sys-primary)]">
                    {chapter.number}.
                  </span>{' '}
                  {chapter.categoryLabel} · {chapter.audience} · {chapter.readTime}
                </p>
                <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">
                  {chapter.title}
                </h2>
                <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                  {chapter.summary}
                </p>
              </div>

              <ol className="space-y-4">
                {chapter.steps.map((step, index) => (
                  <li key={step.title} className="flex items-start gap-3.5">
                    <span className="font-mono text-xs font-semibold text-[var(--sys-primary)] w-6 pt-0.5 shrink-0 tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--sys-on-surface)]">
                        {step.title}
                      </h3>
                      <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {/* Plan Quota Reference Table inside Chapter 08 (Synthesis Hours & Account) */}
              {chapter.id === 'hours-vouchers-account' && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-[var(--sys-on-surface)] mb-2.5">
                    Default Synthesis Hours by Subscription Plan
                  </p>
                  <div className="overflow-x-auto rounded-[var(--sys-radius-md)] border border-[var(--sys-outline-variant)]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)] text-[var(--sys-on-surface-tertiary)]">
                          <th className="py-2.5 px-3.5 font-semibold">Plan</th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">Default Quota</th>
                          <th className="py-2.5 px-3.5 font-semibold">Best For</th>
                          <th className="py-2.5 px-3.5 font-semibold">Included Highlights</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--sys-outline-variant)] tabular-nums">
                        {PLAN_QUOTA_REFERENCE.map((row) => (
                          <tr key={row.plan}>
                            <td className="py-2.5 px-3.5 font-semibold text-[var(--sys-on-surface)] whitespace-nowrap">
                              {row.plan}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-semibold text-[var(--sys-primary)] text-right whitespace-nowrap">
                              {row.defaultHours}
                            </td>
                            <td className="py-2.5 px-3.5 text-[var(--sys-on-surface-secondary)]">
                              {row.whoFor}
                            </td>
                            <td className="py-2.5 px-3.5 text-[var(--sys-on-surface-secondary)]">
                              {row.keyHighlights}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {chapter.callout && (
                <div className="rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] border border-[var(--sys-outline-variant)] px-4 py-3.5 text-xs leading-relaxed text-[var(--sys-on-surface-secondary)]">
                  <span className="font-semibold text-[var(--sys-on-surface)]">
                    {chapter.callout.label}:{' '}
                  </span>
                  {chapter.callout.text}
                </div>
              )}

              {chapter.actions.length > 0 && (
                <div className="pt-2 border-t border-[var(--sys-outline-variant)] flex flex-wrap items-center gap-2.5">
                  {chapter.actions
                    .filter((action) => !action.adminOnly || isAdmin || !currentUser)
                    .map((action) =>
                      renderActionLink(
                        action.label,
                        resolveLink(action.dashboardTo, action.publicTo),
                        `${chapter.id}-${action.label}`
                      )
                    )}
                </div>
              )}
            </article>
          ))}

          {/* Troubleshooting & FAQ */}
          {filteredTroubleshooting.length > 0 && (
            <section
              id="troubleshooting"
              className="scroll-mt-24 rounded-[var(--sys-radius-lg)] sys-surface-lowest overflow-hidden"
            >
              <div className="p-6 md:p-8 border-b border-[var(--sys-outline-variant)] space-y-1">
                <p className="text-xs font-medium text-[var(--sys-primary)]">
                  Troubleshooting &amp; Common Questions
                </p>
                <h2 className="text-xl font-bold text-[var(--sys-on-surface)]">
                  Quick fixes for sign-in, recording, Drive, and vouchers
                </h2>
              </div>

              <div className="divide-y divide-[var(--sys-outline-variant)]">
                {filteredTroubleshooting.map((item) => {
                  const isOpen = openFaqIds.includes(item.id);
                  return (
                    <div key={item.id} className="px-6 md:px-8">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleFaq(item.id)}
                        className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-[11px] font-medium text-[var(--sys-on-surface-tertiary)]">
                            {item.category}
                          </p>
                          <p className="text-sm font-semibold text-[var(--sys-on-surface)]">
                            {item.question}
                          </p>
                        </div>
                        <span className="text-[var(--sys-on-surface-tertiary)] shrink-0">
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="pb-5 pr-8 text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );

  if (isInsideDashboard) {
    return content;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]">
      <header className="sticky top-0 z-40 h-16 px-6 md:px-10 border-b border-[var(--sys-outline-variant)] bg-[var(--sys-surface-canvas)]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-8">
          <Link to="/" className="shrink-0 no-underline">
            <BrandMark size="sm" />
          </Link>

          <nav
            aria-label="Guide navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--sys-on-surface-secondary)]"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] no-underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </Link>
            <a
              href="/#privacy-shield"
              className="whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] no-underline"
            >
              Privacy Shield
            </a>
            <a
              href="/#pricing"
              className="whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] no-underline"
            >
              Pricing
            </a>
            <a
              href="#troubleshooting"
              className="whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] no-underline"
            >
              Troubleshooting
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--sys-radius-sm)] sys-btn-secondary cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <Link
              to={currentUser ? '/dashboard' : '/login'}
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-sm sys-btn-primary whitespace-nowrap shrink-0 no-underline"
            >
              {currentUser ? 'Open Workspace' : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 py-8 md:py-12 px-6 md:px-10">
        <div className="max-w-7xl mx-auto">{content}</div>
      </main>

      <footer className="py-8 px-6 md:px-10 border-t border-[var(--sys-outline-variant)]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--sys-on-surface-tertiary)]">
          <span>© 2026 LyndaPlus Research Systems · Sovereign UK/EU (europe-west2)</span>
          <div className="flex items-center gap-5">
            <Link to="/" className="hover:text-[var(--sys-on-surface)] no-underline">
              Landing Page
            </Link>
            <Link to="/login" className="hover:text-[var(--sys-on-surface)] no-underline">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default HowToGuide;
