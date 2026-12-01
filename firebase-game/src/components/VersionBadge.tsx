import React from 'react';

/**
 * Bottom-left build stamp so a deployed page can be matched to a commit.
 * Renders the short SHA injected at build time (`__GIT_SHA__`).
 */
export const VersionBadge: React.FC = () => (
  <div
    data-testid="app-version"
    title={`Build commit ${__GIT_SHA__}`}
    className="pointer-events-none fixed bottom-1.5 left-2 z-40 select-none rounded-full border border-[#2b5275]/70 bg-[#071a2f]/70 px-2 py-0.5 font-mono text-[10px] font-bold leading-none text-[#bfe8ff]/90 backdrop-blur-sm"
  >
    v{__GIT_SHA__}
  </div>
);
