import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import BrandMark from './BrandMark';
import PWAInstallButton from './PWAInstallButton';

const NAV_LINKS: Array<{ name: string; href?: string; to?: string }> = [
  { name: 'Bias Audit', href: '#bias-audit' },
  { name: 'Privacy Shield', href: '#privacy-shield' },
  { name: 'Samples', href: '#samples' },
  { name: 'Solutions', href: '#solutions' },
  { name: 'Pricing', href: '#pricing' },
  { name: 'How-To Guide', to: '/guide' },
];

const Navbar: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    document.body.style.overflow = isMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMenuOpen]);

  const handleOpenWorkspace = () => {
    setIsMenuOpen(false);
    navigate(currentUser ? '/dashboard' : '/login');
  };

  return (
    <header className="sticky top-0 z-50 h-16 border-b border-[var(--sys-outline-variant)] bg-[var(--sys-surface-canvas)]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-8">
        {/* Zone 1: Geometric logomark + wordmark */}
        <Link to="/" className="shrink-0 no-underline">
          <BrandMark />
        </Link>

        {/* Zone 2: 5 concise single-line navigation links in exact page order */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--sys-on-surface-secondary)]"
        >
          {NAV_LINKS.map((link) =>
            link.to ? (
              <Link
                key={link.name}
                to={link.to}
                className="whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] transition-colors no-underline py-1 border-b border-transparent hover:border-[var(--sys-primary)]"
              >
                {link.name}
              </Link>
            ) : (
              <a
                key={link.name}
                href={link.href}
                className="whitespace-nowrap shrink-0 hover:text-[var(--sys-on-surface)] transition-colors no-underline py-1 border-b border-transparent hover:border-[var(--sys-primary)]"
              >
                {link.name}
              </a>
            )
          )}
        </nav>

        {/* Zone 3: Install App (when available) + 1 primary action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden md:flex items-center">
            <PWAInstallButton />
          </div>
          <button
            type="button"
            onClick={handleOpenWorkspace}
            className="hidden md:inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-sm sys-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            {currentUser ? 'Open Workspace' : 'Sign In'}
          </button>

          <button
            type="button"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface)] hover:bg-[var(--sys-surface-container)] transition-colors"
            aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {isMenuOpen &&
        createPortal(
          <div className="fixed inset-0 top-16 z-40 bg-[var(--sys-surface-canvas)] md:hidden flex flex-col justify-between p-6 border-t border-[var(--sys-outline-variant)]">
            <nav className="flex flex-col gap-2">
              {NAV_LINKS.map((link) =>
                link.to ? (
                  <Link
                    key={link.name}
                    to={link.to}
                    onClick={() => setIsMenuOpen(false)}
                    className="py-3.5 px-4 text-lg font-semibold text-[var(--sys-on-surface)] rounded-[var(--sys-radius-md)] hover:bg-[var(--sys-surface-container)] no-underline"
                  >
                    {link.name}
                  </Link>
                ) : (
                  <a
                    key={link.name}
                    href={link.href}
                    onClick={() => setIsMenuOpen(false)}
                    className="py-3.5 px-4 text-lg font-semibold text-[var(--sys-on-surface)] rounded-[var(--sys-radius-md)] hover:bg-[var(--sys-surface-container)] no-underline"
                  >
                    {link.name}
                  </a>
                )
              )}
            </nav>

            <div className="space-y-2.5">
              <PWAInstallButton fullWidth className="min-h-[44px]" />
              <button
                type="button"
                onClick={handleOpenWorkspace}
                className="w-full min-h-[48px] px-6 py-3 text-sm sys-btn-primary cursor-pointer"
              >
                {currentUser ? 'Open Workspace' : 'Sign In'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};

export default Navbar;
