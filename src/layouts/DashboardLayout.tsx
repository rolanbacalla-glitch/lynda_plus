import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  PlusCircle,
  Video,
  Users,
  HardDrive,
  Plug,
  CheckSquare,
  Settings,
  LogOut,
  Search,
  Moon,
  Sun,
  Menu,
  X,
  Clock,
  ChevronRight,
  Cloud,
  RotateCcw,
  Shield,
  Mail,
  UserPlus,
  Bot,
  BookOpen,
} from 'lucide-react';
import BuyCreditsModal from '../components/BuyCreditsModal';
import BrandMark from '../components/BrandMark';
import PWAInstallButton from '../components/PWAInstallButton';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../contexts/ThemeContext';
import { useResearch } from '../contexts/ResearchContext';
import { ASSETS } from '../data/mockData';

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview',
  '/dashboard/projects': 'Overview',
  '/dashboard/create': 'Study Composer',
  '/dashboard/preview': 'Participant Preview',
  '/dashboard/sessions': 'Sessions',
  '/dashboard/panel': 'Customer Panel',
  '/dashboard/synthetic-lab': 'AI Personas & Dry-Run',
  '/dashboard/drive': 'Google Drive Vault',
  '/dashboard/integrations': 'Integrations & Handoff',
  '/dashboard/recruitment': 'External Recruiting',
  '/dashboard/tasks': 'Action Items',
  '/dashboard/inbox': 'Messages',
  '/dashboard/settings/team': 'Team & Governance',
  '/dashboard/guide': 'How-To Guide',
  '/dashboard/admin': 'Admin Control Centre',
};

const DashboardLayout: React.FC = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [demoResetFeedback, setDemoResetFeedback] = useState(false);
  const [verificationFeedback, setVerificationFeedback] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);

  const {
    logout,
    currentUser,
    isDemoMode,
    isAdmin,
    isRootAdmin,
    signInWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
  } = useAuth();
  const { theme, toggleTheme, setTheme } = useTheme();
  const {
    credits,
    addCredits,
    setSynthesisHoursPool,
    projects,
    participants,
    tasks,
    isCloudSynced,
    cloudError,
    currentUserStatus,
    currentUserPlan,
    resetDemoWorkspace,
  } = useResearch();
  const navigate = useNavigate();
  const location = useLocation();

  const closeMobileNav = () => setIsSidebarOpen(false);

  useEffect(() => {
    document.body.style.overflow = isSidebarOpen ? 'hidden' : '';
    if (!isSidebarOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSidebarOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSidebarOpen]);

  const openTasksCount = useMemo(() => tasks.filter((t) => !t.completed).length, [tasks]);

  const currentSectionTitle = useMemo(() => {
    if (ROUTE_TITLES[location.pathname]) return ROUTE_TITLES[location.pathname];
    if (location.pathname.includes('/insights')) return 'Study Insights';
    if (location.pathname.includes('/session')) return 'Live Session';
    if (location.pathname.includes('/record')) return 'Recording Booth';
    return 'Workspace';
  }, [location.pathname]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const studyHits = projects
      .filter((p) => p.name.toLowerCase().includes(q) || p.method.toLowerCase().includes(q))
      .slice(0, 3)
      .map((p) => ({
        id: `study-${p.id}`,
        label: p.name,
        meta: `Study · ${p.status}`,
        to: `/dashboard/projects/${p.id}/insights`,
      }));
    const participantHits = participants
      .filter((p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q))
      .slice(0, 2)
      .map((p) => ({
        id: `part-${p.id}`,
        label: p.name,
        meta: `Panellist · ${p.role}`,
        to: '/dashboard/panel',
      }));
    const taskHits = tasks
      .filter((t) => t.title.toLowerCase().includes(q))
      .slice(0, 2)
      .map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        meta: `Action · ${t.priority}`,
        to: '/dashboard/tasks',
      }));
    return [...studyHits, ...participantHits, ...taskHits];
  }, [searchQuery, projects, participants, tasks]);

  const handlePurchase = (amount: number) => {
    addCredits(amount);
  };

  const handleResetDemo = () => {
    resetDemoWorkspace();
    const preDemoTheme = window.sessionStorage.getItem('lyndaplus_pre_demo_theme');
    setTheme(preDemoTheme === 'dark' ? 'dark' : 'light');
    setDemoResetFeedback(true);
    window.setTimeout(() => setDemoResetFeedback(false), 2000);
    if (location.pathname.includes('/projects/')) {
      navigate('/dashboard');
    }
  };

  const handleLogout = async () => {
    try {
      if (isDemoMode) {
        const preDemoTheme = window.sessionStorage.getItem('lyndaplus_pre_demo_theme');
        window.sessionStorage.removeItem('lyndaplus_pre_demo_theme');
        if (preDemoTheme === 'dark' || preDemoTheme === 'light') {
          setTheme(preDemoTheme);
        } else {
          setTheme('light');
        }
        resetDemoWorkspace();
      }
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Failed to log out', error);
    }
  };

  const handleExitToLanding = async () => {
    if (isDemoMode) {
      const preDemoTheme = window.sessionStorage.getItem('lyndaplus_pre_demo_theme');
      window.sessionStorage.removeItem('lyndaplus_pre_demo_theme');
      setTheme(preDemoTheme === 'dark' ? 'dark' : 'light');
      resetDemoWorkspace();
      await logout();
    }
    navigate('/');
  };

  const handleUpgradeToGoogleSync = async () => {
    try {
      await signInWithGoogle();
    } catch {
      // Popup closed by user
    }
  };

  const displayName =
    currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Elena Rodriguez';
  const avatarSrc = currentUser?.photoURL || ASSETS.avatarElena;

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--sys-outline-variant)]">
        <button
          type="button"
          onClick={() => void handleExitToLanding()}
          className="cursor-pointer text-left"
          aria-label={isDemoMode ? 'Exit Demo Preview and return to home' : 'Return to home'}
        >
          <BrandMark size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setIsSidebarOpen(false)}
          className="lg:hidden w-9 h-9 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-container)]"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-[var(--sys-on-surface-tertiary)]">
            Research
          </p>
          <nav aria-label="Workspace navigation" className="space-y-0.5">
            <SidebarItem
              to="/dashboard"
              icon={<LayoutGrid className="w-4 h-4" />}
              label="Overview"
              onNavigate={closeMobileNav}
              end
            />
            <SidebarItem
              to="/dashboard/create"
              icon={<PlusCircle className="w-4 h-4" />}
              label="Study Composer"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/sessions"
              icon={<Video className="w-4 h-4" />}
              label="Sessions"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/panel"
              icon={<Users className="w-4 h-4" />}
              label="Participant Panel"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/synthetic-lab"
              icon={<Bot className="w-4 h-4" />}
              label="AI Personas (Dry-Run)"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/recruitment"
              icon={<UserPlus className="w-4 h-4" />}
              label="Recruiting"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/inbox"
              icon={<Mail className="w-4 h-4" />}
              label="Messages"
              onNavigate={closeMobileNav}
            />
          </nav>
        </div>

        <div>
          <p className="px-3 mb-2 text-xs font-medium text-[var(--sys-on-surface-tertiary)]">
            Vault & Handoff
          </p>
          <nav aria-label="Vault and handoff navigation" className="space-y-0.5">
            <SidebarItem
              to="/dashboard/drive"
              icon={<HardDrive className="w-4 h-4" />}
              label="Google Drive Vault"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/integrations"
              icon={<Plug className="w-4 h-4" />}
              label="Integrations"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/tasks"
              icon={<CheckSquare className="w-4 h-4" />}
              label="Action Items"
              count={openTasksCount}
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/settings/team"
              icon={<Settings className="w-4 h-4" />}
              label="Team & Governance"
              onNavigate={closeMobileNav}
            />
            <SidebarItem
              to="/dashboard/guide"
              icon={<BookOpen className="w-4 h-4" />}
              label="How-To Guide"
              onNavigate={closeMobileNav}
            />
          </nav>
        </div>

        {isAdmin && (
          <div>
            <p className="px-3 mb-2 text-xs font-medium text-[var(--sys-primary)]">
              Administration
            </p>
            <nav aria-label="Administrator navigation" className="space-y-0.5">
              <SidebarItem
                to="/dashboard/admin"
                icon={<Shield className="w-4 h-4" />}
                label="Admin Console"
                onNavigate={closeMobileNav}
              />
            </nav>
          </div>
        )}
      </div>

      {/* Bottom Workspace Storage, Synthesis Hours & Account */}
      <div className="p-3 border-t border-[var(--sys-outline-variant)] space-y-2">
        {isDemoMode && (
          <button
            type="button"
            onClick={() => void handleUpgradeToGoogleSync()}
            className="w-full p-2.5 rounded-[var(--sys-radius-md)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer hover:opacity-95 transition-opacity"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Connect Google & Cloud Sync</span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="w-full p-3 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-low)] hover:bg-[var(--sys-surface-container)] border border-[var(--sys-outline-variant)] text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--sys-on-surface-secondary)]">
              <Clock className="w-3.5 h-3.5 text-[var(--sys-primary)]" />
              Synthesis Hours
            </span>
            <span className="font-mono font-semibold text-[var(--sys-on-surface)] tabular-nums">
              {credits.toFixed(1)}h
            </span>
          </div>
          <p className="text-[11px] text-[var(--sys-primary)] font-medium mt-1">
            {isDemoMode
              ? 'Demo sandbox pool →'
              : isRootAdmin
              ? 'Owner pool · Adjust hours →'
              : `${currentUserPlan} plan · Add hours →`}
          </p>
        </button>

        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-[var(--sys-radius-sm)] object-cover border border-[var(--sys-outline-variant)] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--sys-on-surface)] truncate">
                {displayName}
              </p>
              <p className="text-[11px] text-[var(--sys-on-surface-tertiary)] truncate">
                {isRootAdmin
                  ? 'Root Admin · Firestore UK/EU'
                  : isAdmin
                  ? 'Admin · Firestore UK/EU'
                  : isCloudSynced
                  ? 'Firestore UK/EU Synced'
                  : 'Local Demo Preview'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            title={isDemoMode ? 'Exit demo & reset defaults' : 'Sign out'}
            aria-label={isDemoMode ? 'Exit demo & reset defaults' : 'Sign out'}
            className="w-8 h-8 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-container)] transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  if (!isDemoMode && !isRootAdmin && currentUserStatus === 'Suspended') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)] p-6">
        <div className="max-w-md w-full rounded-[var(--sys-radius-lg)] sys-surface-lowest p-8 text-center space-y-5">
          <div
            className="w-12 h-12 rounded-[var(--sys-radius-md)] flex items-center justify-center mx-auto"
            style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
          >
            <Shield className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-[var(--sys-on-surface)]">Account Suspended</h1>
            <p className="text-sm text-[var(--sys-on-surface-secondary)] leading-relaxed">
              Your access for <span className="font-mono">{currentUser?.email}</span> has been
              suspended by a workspace administrator. Contact your admin to reactivate your account.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full min-h-[42px] px-4 py-2 text-xs sys-btn-primary inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[var(--sys-surface-canvas)] text-[var(--sys-on-surface)]">
      {/* Mobile Sidebar Drawer */}
      {isSidebarOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setIsSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-[260px] max-w-[85vw] bg-[var(--sys-surface-lowest)] border-r border-[var(--sys-outline-variant)] h-full">
              {navContent}
            </aside>
          </div>,
          document.body
        )}

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex flex-col w-[260px] shrink-0 sticky top-0 h-screen bg-[var(--sys-surface-lowest)] border-r border-[var(--sys-outline-variant)]">
        {navContent}
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <header className="h-16 sticky top-0 z-30 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-[var(--sys-surface-canvas)]/90 backdrop-blur-md border-b border-[var(--sys-outline-variant)]">
          {/* Left: Mobile trigger + Breadcrumb trail */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden w-10 h-10 rounded-[var(--sys-radius-sm)] flex items-center justify-center text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-container)] cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <Link
                to="/dashboard"
                className="text-[var(--sys-on-surface-tertiary)] hover:text-[var(--sys-on-surface)] no-underline whitespace-nowrap shrink-0"
              >
                Workspace
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-[var(--sys-on-surface-quaternary)] shrink-0" />
              <span className="font-semibold text-[var(--sys-on-surface)] truncate">
                {currentSectionTitle}
              </span>
            </nav>
          </div>

          {/* Right: Live Search + Theme Toggle + Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="relative hidden md:block w-64 lg:w-72"
              onFocus={() => setSearchFocused(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setSearchFocused(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchFocused(false);
                }
              }}
            >
              <Search className="w-4 h-4 text-[var(--sys-on-surface-tertiary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search studies, panellists..."
                aria-label="Search workspace"
                className="w-full h-10 pl-9 pr-3 text-xs sys-input"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-2 w-80 rounded-[var(--sys-radius-md)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] shadow-lg overflow-hidden z-40">
                  {searchResults.length > 0 ? (
                    <ul className="divide-y divide-[var(--sys-outline-variant)]">
                      {searchResults.map((hit) => (
                        <li key={hit.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSearchFocused(false);
                              navigate(hit.to);
                            }}
                            className="w-full text-left px-4 py-2.5 hover:bg-[var(--sys-surface-low)] focus:bg-[var(--sys-surface-low)] focus:outline-none transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-[var(--sys-on-surface)] truncate">
                              {hit.label}
                            </p>
                            <p className="text-[11px] text-[var(--sys-on-surface-tertiary)]">
                              {hit.meta}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-4 py-3 text-xs text-[var(--sys-on-surface-tertiary)]">
                      No matching studies, panellists, or actions.
                    </p>
                  )}
                </div>
              )}
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="w-10 h-10 rounded-[var(--sys-radius-sm)] sys-btn-secondary flex items-center justify-center cursor-pointer shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <Link
              to="/dashboard/create"
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs sys-btn-primary whitespace-nowrap shrink-0 no-underline"
            >
              New Study
            </Link>
          </div>
        </header>

        {isDemoMode && (
          <div
            role="region"
            aria-label="Demo preview controls"
            className="px-4 sm:px-6 lg:px-8 py-2.5 bg-[var(--sys-surface-low)] border-b border-[var(--sys-outline-variant)]"
          >
            <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <p className="text-[var(--sys-on-surface-secondary)]">
                <strong className="text-[var(--sys-on-surface)]">Demo Preview:</strong> Local sandbox with sample data. Changes, settings, and uploads reset automatically when you exit.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{demoResetFeedback ? 'Reset to Defaults' : 'Reset Demo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs sys-btn-secondary cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Exit &amp; Reset</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {!isDemoMode && currentUser && !currentUser.emailVerified && (
          <div
            role="status"
            className="px-4 sm:px-6 lg:px-8 py-2.5 border-b border-[var(--sys-outline-variant)]"
            style={{ backgroundColor: 'var(--sys-warning-bg)', color: 'var(--sys-warning-fg)' }}
          >
            <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <p>
                <strong>Verify your email to create studies:</strong> Check{' '}
                <span className="font-mono">{currentUser.email}</span> for your verification link.
                {verificationFeedback ? ` ${verificationFeedback}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={checkingVerification}
                  onClick={async () => {
                    setCheckingVerification(true);
                    setVerificationFeedback(null);
                    try {
                      await resendVerificationEmail();
                      setVerificationFeedback('Verification email sent.');
                    } catch {
                      setVerificationFeedback('Please wait a minute before resending.');
                    } finally {
                      setCheckingVerification(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 text-xs rounded-[var(--sys-radius-sm)] bg-[var(--sys-surface-lowest)] text-[var(--sys-on-surface)] border border-[var(--sys-outline)] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <span>Resend Email</span>
                </button>
                <button
                  type="button"
                  disabled={checkingVerification}
                  onClick={async () => {
                    setCheckingVerification(true);
                    setVerificationFeedback(null);
                    try {
                      const verified = await refreshAuthUser();
                      if (!verified) {
                        setVerificationFeedback('Not verified yet — click the link in your inbox first.');
                      }
                    } finally {
                      setCheckingVerification(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 text-xs sys-btn-primary cursor-pointer disabled:opacity-50"
                >
                  <span>I&apos;ve Verified — Refresh</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {!isDemoMode && cloudError && (
          <div
            role="alert"
            className="px-4 sm:px-6 lg:px-8 py-2.5 border-b border-[var(--sys-outline-variant)] text-xs"
            style={{ backgroundColor: 'var(--sys-danger-bg)', color: 'var(--sys-danger-fg)' }}
          >
            <div className="max-w-[1280px] mx-auto">
              <strong>Firestore Sync Notice:</strong> {cloudError}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="max-w-[1280px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      <BuyCreditsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onPurchase={handlePurchase}
        onSetPool={setSynthesisHoursPool}
        currentHours={credits}
        userEmail={currentUser?.email || undefined}
      />
    </div>
  );
};

interface SidebarItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  end?: boolean;
  count?: number;
  onNavigate?: () => void;
}

const SidebarItem: React.FC<SidebarItemProps> = ({ to, icon, label, end, count, onNavigate }) => (
  <NavLink
    to={to}
    end={end}
    onClick={onNavigate}
    className={({ isActive }) =>
      `flex items-center justify-between gap-2.5 px-3 min-h-[40px] rounded-[var(--sys-radius-sm)] text-sm font-medium transition-colors no-underline ${
        isActive
          ? 'bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] font-semibold'
          : 'text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-low)] hover:text-[var(--sys-on-surface)]'
      }`
    }
  >
    <span className="flex items-center gap-2.5 min-w-0 truncate">
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </span>
    {typeof count === 'number' && count > 0 && (
      <span className="text-xs font-mono tabular-nums opacity-80 shrink-0">{count}</span>
    )}
  </NavLink>
);

export default DashboardLayout;
