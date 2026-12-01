import React, { useState } from 'react';
import { History } from 'lucide-react';
import { ChangelogModal } from './ChangelogModal';

/**
 * Bottom-left build stamp. Clicking it opens the prompt-grouped changelog.
 * Renders the short SHA injected at build time (`__GIT_SHA__`).
 */
export const VersionBadge: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        data-testid="app-version"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Build v${__GIT_SHA__} — open changelog`}
        title={`Build v${__GIT_SHA__} — open changelog`}
        className="fixed bottom-1.5 left-2 z-40 flex cursor-pointer items-center gap-1 rounded-full border border-[#7E6B59]/55 bg-[#31261E]/75 px-2 py-0.5 font-mono text-[10px] font-bold leading-none text-[#F5EFE4]/90 backdrop-blur-sm transition-colors hover:bg-[#31261E]/90 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E6A23C]"
      >
        <History className="h-3 w-3" aria-hidden="true" />
        <span>v{__GIT_SHA__}</span>
      </button>
      {open && <ChangelogModal onClose={() => setOpen(false)} />}
    </>
  );
};
