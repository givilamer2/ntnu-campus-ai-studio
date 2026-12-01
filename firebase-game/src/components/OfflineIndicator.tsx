import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { CampusThemeTokens } from '../theme';

interface OfflineIndicatorProps {
  themeTokens: CampusThemeTokens;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ themeTokens }) => {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      className={`fixed top-48 sm:top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-3 py-1.5 text-xs font-extrabold pointer-events-auto`}
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-600" />
      <span>Offline Mode — Campus continues locally</span>
    </div>
  );
};
