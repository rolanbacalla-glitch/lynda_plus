import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[90] flex items-center gap-2 rounded-[var(--sys-radius-md)] border border-[var(--sys-outline)] px-3.5 py-2 text-xs font-medium shadow-lg"
      style={{
        backgroundColor: 'var(--sys-warning-bg)',
        color: 'var(--sys-warning-fg)',
      }}
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached app shell and local workspace data active.</span>
    </div>
  );
};

export default OfflineIndicator;
