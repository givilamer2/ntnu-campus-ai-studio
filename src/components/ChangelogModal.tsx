import React, { useEffect, useMemo } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { CHANGELOG_ENTRIES, type ChangelogCommit } from '../changelog';

interface ChangelogModalProps {
  onClose: () => void;
}

function formatReleaseDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ onClose }) => {
  const allCommits = useMemo(() => {
    const seen = new Set<string>();
    const rows: ChangelogCommit[] = [];
    for (const entry of CHANGELOG_ENTRIES) {
      for (const commit of entry.commits) {
        const sha = commit.sha === 'HEAD' ? __GIT_SHA__ : commit.sha;
        if (seen.has(sha)) continue;
        seen.add(sha);
        rows.push({ sha, subject: commit.subject });
      }
    }
    return rows;
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      data-testid="changelog-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Changelog"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#31261E]/55 p-2.5 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="cp-card flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl text-[#31261E]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="cp-card-header flex items-center justify-between gap-3 px-3.5 py-2.5 text-white sm:px-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold leading-tight sm:text-lg">What’s new</h2>
            <p className="font-mono-tabular text-[10px] font-bold opacity-90 sm:text-[11px]">
              Build v{__GIT_SHA__}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close changelog"
            className="cp-btn-ice flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-2.5 py-2.5 sm:px-4 sm:py-3">
          <details
            open
            className="group mb-2 rounded-2xl border border-[#7E6B59]/25 bg-[#F7F1E6]/60 px-2.5 py-2 sm:px-3"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="font-display text-[12px] font-bold leading-tight text-[#31261E] sm:text-sm">
                Build history ({allCommits.length})
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="mt-2 max-h-64 space-y-0.5 overflow-y-auto border-t border-[#7E6B59]/20 pt-2 pr-1">
              {allCommits.map((commit) => (
                <li key={`history-${commit.sha}`} className="flex gap-1.5 text-[10px]">
                  <span className="shrink-0 rounded bg-[#31261E]/10 px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-[#6B5849]">
                    {commit.sha}
                  </span>
                  <span className="font-medium leading-snug text-[#6B5849]">
                    {commit.subject}
                  </span>
                </li>
              ))}
            </ul>
          </details>

          <div className="flex flex-col gap-2">
            {CHANGELOG_ENTRIES.map((entry, index) => (
              <details
                key={entry.id}
                open={index === 0}
                className="group rounded-2xl border border-[#7E6B59]/25 bg-[#F7F1E6]/60 px-2.5 py-2 sm:px-3"
              >
                <summary className="flex cursor-pointer list-none items-start justify-between gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">
                    <span className="block font-display text-[12px] font-bold leading-tight text-[#31261E] sm:text-sm">
                      {entry.title}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-bold text-[#6B5849]">
                      {formatReleaseDate(entry.date)}
                    </span>
                  </span>
                  <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70 transition-transform group-open:rotate-180" />
                </summary>

                <div className="mt-2 flex flex-col gap-2 border-t border-[#7E6B59]/20 pt-2">
                  <p className="rounded-xl bg-[#F3E3C3] px-2.5 py-1.5 text-[11px] font-semibold leading-snug text-[#4A3823]">
                    <span className="mr-1 font-bold uppercase tracking-wide text-[#8E5B15]">
                      Update
                    </span>
                    {entry.request}
                  </p>

                  <div className="flex flex-col gap-1.5">
                    {entry.groups.map((group) => (
                      <div key={group.heading}>
                        <h3 className="font-display text-[11px] font-bold text-[#8E5B15]">
                          {group.heading}
                        </h3>
                        <ul className="mt-0.5 space-y-0.5">
                          {group.items.map((item) => (
                            <li
                              key={item}
                              className="flex gap-1.5 text-[11px] font-medium leading-snug text-[#4E4035]"
                            >
                              <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-[#E6A23C]" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
