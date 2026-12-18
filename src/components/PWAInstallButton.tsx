import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  label?: string;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  label = 'Install App',
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled) {
    return null;
  }

  const widthClass = fullWidth ? 'w-full justify-center' : '';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-secondary whitespace-nowrap shrink-0 cursor-pointer ${widthClass} ${className}`}
        title="Install LyndaPlus as a desktop or mobile app"
      >
        <Download className="w-3.5 h-3.5 text-[var(--sys-primary)] shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs sys-btn-secondary whitespace-nowrap shrink-0 cursor-pointer ${widthClass} ${className}`}
        >
          <Smartphone className="w-3.5 h-3.5 text-[var(--sys-primary)] shrink-0" />
          <span>{label}</span>
        </button>

        {showIOSGuide &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setShowIOSGuide(false);
                }
              }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            >
              <div className="w-full max-w-sm rounded-[var(--sys-radius-xl)] bg-[var(--sys-surface-lowest)] border border-[var(--sys-outline)] p-6 shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3
                      id="ios-install-title"
                      className="text-base font-bold text-[var(--sys-on-surface)]"
                    >
                      Install LyndaPlus on iOS
                    </h3>
                    <p className="text-xs text-[var(--sys-on-surface-secondary)] mt-1">
                      Add LyndaPlus to your Home Screen for full-screen workspace access.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label="Close installation guide"
                    className="p-1.5 rounded-[var(--sys-radius-sm)] text-[var(--sys-on-surface-secondary)] hover:bg-[var(--sys-surface-low)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <ol className="space-y-3 text-xs text-[var(--sys-on-surface)]">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] font-semibold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span className="leading-relaxed">
                      Tap the{' '}
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Share className="w-3.5 h-3.5 text-[var(--sys-primary)]" /> Share
                      </span>{' '}
                      button in the Safari toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-[var(--sys-radius-xs)] bg-[var(--sys-primary-container)] text-[var(--sys-on-primary-container)] font-semibold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span className="leading-relaxed">
                      Scroll down and tap{' '}
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <PlusSquare className="w-3.5 h-3.5 text-[var(--sys-primary)]" /> Add to Home
                        Screen
                      </span>
                      .
                    </span>
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full min-h-[40px] rounded-[var(--sys-radius-sm)] sys-btn-primary text-xs font-semibold cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
};

export default PWAInstallButton;
