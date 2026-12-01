import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { CampusThemeTokens } from '../theme';

interface PWAInstallButtonProps {
  themeTokens: CampusThemeTokens;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ themeTokens }) => {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled || !canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      aria-label="Install NTNU Campus App"
      title="Install NTNU Campus as an app"
      className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold ${themeTokens.accentSecondary} transition-all cursor-pointer whitespace-nowrap shrink-0 hover:brightness-105`}
    >
      <Download className="w-3 h-3" />
      <span className="hidden md:inline">Install App</span>
    </button>
  );
};
