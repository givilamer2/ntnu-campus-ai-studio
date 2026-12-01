import React, { useState } from 'react';
import { MapPin, MessageSquarePlus, X } from 'lucide-react';
import type { CampusNoteItem, CampusStoryItem } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface StoriesDrawerProps {
  open: boolean;
  onClose: () => void;
  stories: CampusStoryItem[];
  notes: CampusNoteItem[];
  isSignedIn: boolean;
  onSignIn: () => void;
  onJumpToLocation: (x: number, z: number) => void;
  onPostNote: (landmark: string, message: string) => Promise<boolean>;
  themeTokens: CampusThemeTokens;
}

const LANDMARKS = [
  'Ankeret Hovedbygg',
  'NMK Maritime',
  'Naustene & Borgundfjorden',
  'Fogdegården',
  'Rundkjøringen',
  'Grøntamfiet',
];

export const StoriesDrawer: React.FC<StoriesDrawerProps> = ({
  open,
  onClose,
  stories,
  notes,
  isSignedIn,
  onSignIn,
  onJumpToLocation,
  onPostNote,
  themeTokens,
}) => {
  const [tab, setTab] = useState<'stories' | 'notes'>('stories');
  const [landmark, setLandmark] = useState(LANDMARKS[0]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onPostNote(landmark, message);
      if (ok) setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      aria-label="Campus journal and public notes"
      className={`fixed top-48 left-3 z-30 w-[328px] max-w-[92vw] max-h-[max(12rem,calc(100vh-330px))] sm:top-16 sm:max-h-[calc(100vh-140px)] flex flex-col rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} pointer-events-auto overflow-hidden`}
    >
      <div className={`flex items-center justify-between px-3 py-2 border-b border-current/15 ${themeTokens.surfaceAlt}`}>
        <div className={`flex items-center gap-1 rounded-xl ${themeTokens.surface} ${themeTokens.border} p-0.5`}>
          <button
            type="button"
            onClick={() => setTab('stories')}
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
              tab === 'stories'
                ? themeTokens.accentPrimary
                : `border border-transparent ${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
            }`}
          >
            Dramas ({stories.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
              tab === 'notes'
                ? themeTokens.accentSecondary
                : `border border-transparent ${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
            }`}
          >
            Guestbook ({notes.length})
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close journal"
          className={`p-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {tab === 'stories' ? (
        <div className="p-3 space-y-2 overflow-y-auto">
          {stories.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onJumpToLocation(st.worldX, st.worldZ)}
              className={`w-full text-left rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} p-2.5 space-y-1 transition-colors cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`font-extrabold ${themeTokens.accentPrimaryText} truncate`}>
                  {st.npcNames}
                </span>
                <span className={`font-mono-tabular font-bold ${themeTokens.inkMuted} shrink-0`}>
                  {st.simTimeLabel} · {st.category}
                </span>
              </div>
              <p className="text-xs font-bold leading-snug">{st.textNo}</p>
              <p className={`text-[11px] font-semibold ${themeTokens.inkMuted} italic leading-snug`}>
                {st.textEn}
              </p>
            </button>
          ))}
        </div>
      ) : (
        <div className="p-3 flex flex-col gap-3 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className={`space-y-2 ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 rounded-2xl`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="landmark-select" className="text-[11px] font-extrabold">
                Leave a Public Note
              </label>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className={`text-[10px] font-extrabold ${themeTokens.accentSecondaryText} hover:underline cursor-pointer`}
                >
                  Use Google Name
                </button>
              )}
            </div>
            <select
              id="landmark-select"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              className={`w-full rounded-xl ${themeTokens.surface} ${themeTokens.border} px-2.5 py-1.5 text-xs ${themeTokens.ink} font-bold`}
            >
              {LANDMARKS.map((lm) => (
                <option key={lm} value={lm}>
                  {lm}
                </option>
              ))}
            </select>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={240}
              rows={2}
              placeholder="Write a cozy campus note..."
              className={`w-full rounded-xl ${themeTokens.surface} ${themeTokens.border} px-2.5 py-1.5 text-xs ${themeTokens.ink} placeholder:opacity-65 resize-none font-semibold`}
            />
            <button
              type="submit"
              disabled={submitting || !message.trim()}
              className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl ${themeTokens.accentSecondary} text-xs font-extrabold disabled:opacity-50 cursor-pointer`}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Pinning...' : 'Pin Public Note'}</span>
            </button>
          </form>

          <div className="space-y-2">
            {notes.length === 0 ? (
              <p className={`text-xs font-semibold ${themeTokens.inkMuted} text-center py-4`}>
                No guestbook notes yet. Be the first!
              </p>
            ) : (
              notes.map((n) => (
                <div
                  key={n.noteId}
                  className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-1`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`inline-flex items-center gap-1 font-extrabold ${themeTokens.accentSecondaryText}`}>
                      <MapPin className="w-3 h-3" />
                      {n.targetLandmark}
                    </span>
                    <span className={`${themeTokens.inkMuted} font-mono-tabular font-bold`}>
                      {n.createdAtLabel}
                    </span>
                  </div>
                  <p className="text-xs font-bold leading-snug">{n.message}</p>
                  <p className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>— {n.authorName}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
