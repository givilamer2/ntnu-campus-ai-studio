import React, { useState } from 'react';
import { Heart, MapPin, Sparkles, X } from 'lucide-react';
import {
  DATE_VENUES,
  type ActiveDateSession,
  type WooHooCutsceneState,
} from '../sim/gameplayStore';

interface DatingOverlayProps {
  activeDate: ActiveDateSession | null;
  wooHoo: WooHooCutsceneState | null;
  playerX: number;
  playerZ: number;
  afterglowActive: boolean;
  onAdvanceDateBeat: (choiceQuality: 'romantic' | 'funny' | 'deep') => void;
  onEndDate: () => void;
  onCloseWooHoo: () => void;
}

const DATE_BEATS = [
  {
    prompt: 'You arrive together overlooking Ålesund. How do you kick off the date?',
    choices: [
      { id: 'romantic' as const, label: 'Compliment their smile & hold hands', bonus: '+28 Chemistry' },
      { id: 'funny' as const, label: 'Share a hilarious NTNU campus story', bonus: '+22 Chemistry' },
      { id: 'deep' as const, label: 'Ask about their biggest life dream', bonus: '+25 Chemistry' },
    ],
  },
  {
    prompt: 'The fjord breeze settles in and sparks are flying. Next move?',
    choices: [
      { id: 'romantic' as const, label: 'Share warm kanelbolle & stargaze', bonus: '+30 Chemistry' },
      { id: 'deep' as const, label: 'Promise a weekend Sunnmøre road trip', bonus: '+28 Chemistry' },
      { id: 'funny' as const, label: 'Playfully challenge them to a race', bonus: '+22 Chemistry' },
    ],
  },
  {
    prompt: 'Golden Hour Finale! How do you wrap up this unforgettable date?',
    choices: [
      { id: 'romantic' as const, label: 'Lean in for a movie-worthy kiss', bonus: '+36 Chemistry' },
      { id: 'deep' as const, label: 'Say you never want this night to end', bonus: '+32 Chemistry' },
      { id: 'funny' as const, label: 'Take a goofy couple selfie by the fjord', bonus: '+26 Chemistry' },
    ],
  },
];

export const DatingOverlay: React.FC<DatingOverlayProps> = ({
  activeDate,
  wooHoo,
  playerX,
  playerZ,
  afterglowActive,
  onAdvanceDateBeat,
  onEndDate,
  onCloseWooHoo,
}) => {
  const [beatModalOpen, setBeatModalOpen] = useState(false);

  const venue = activeDate ? DATE_VENUES.find((v) => v.id === activeDate.venueId) : null;
  const distToVenue = venue ? Math.round(Math.hypot(venue.x - playerX, venue.z - playerZ)) : 0;
  const isAtVenue = distToVenue <= 14;
  const currentBeat = activeDate ? DATE_BEATS[Math.min(DATE_BEATS.length - 1, activeDate.step)] : null;

  return (
    <>
      {/* Afterglow Buff Pill (bottom-left above controls when active) */}
      {afterglowActive && !wooHoo?.active && (
        <div
          className="fixed top-48 sm:top-16 left-4 z-30 pointer-events-none px-3 py-1.5 rounded-xl bg-rose-600/90 border border-rose-300/60 text-white text-xs font-extrabold shadow-lg flex items-center gap-1.5"
          data-testid="afterglow-buff"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-200" />
          Afterglow Buff Active (+50% Mood &amp; Social XP)
        </div>
      )}

      {/* Active Scenic Date Tracker Banner */}
      {activeDate && venue && (
        <div
          className="fixed top-48 sm:top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-[min(92vw,440px)] bg-[#1e1022]/95 border-2 border-pink-400/70 rounded-2xl px-4 py-3 shadow-2xl text-white"
          data-testid="active-date-banner"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-pink-500/25 border border-pink-400/60 flex items-center justify-center shrink-0">
                <Heart className="w-4 h-4 text-pink-300 fill-pink-400" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-pink-200 truncate">
                  Scenic Date with {activeDate.npcName}
                </div>
                <div className="text-[11px] text-slate-200 flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 text-pink-400 shrink-0" />
                  <span className="truncate">{venue.name}</span>
                  <span className="font-extrabold text-pink-300 shrink-0">
                    {isAtVenue ? '• Arrived!' : `• ${distToVenue}m`}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setBeatModalOpen(false);
                onEndDate();
              }}
              aria-label="End scenic date"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/40 text-slate-300 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-3">
            <div className="flex-1">
              <div className="flex justify-between text-[10px] font-bold text-pink-200 mb-0.5">
                <span>Date Chemistry (Step {Math.min(3, activeDate.step + 1)}/3)</span>
                <span>{Math.round(activeDate.chemistry)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-pink-500 to-amber-300 transition-all"
                  style={{ width: `${Math.min(100, activeDate.chemistry)}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setBeatModalOpen(true)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition shrink-0 ${
                isAtVenue
                  ? 'bg-pink-500 hover:bg-pink-400 text-white shadow-lg shadow-pink-500/30'
                  : 'bg-pink-500/25 hover:bg-pink-500/40 border border-pink-400/50 text-pink-100'
              }`}
            >
              {isAtVenue ? 'Date Moment ♥' : 'Chat Now'}
            </button>
          </div>
        </div>
      )}

      {/* Interactive 3-Step Date Moment Modal */}
      {activeDate && venue && beatModalOpen && currentBeat && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1a1020] border-2 border-pink-400/60 rounded-3xl p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-pink-400 fill-pink-400" />
                <h3 className="text-base font-extrabold text-pink-100">
                  Date Moment {activeDate.step + 1} / 3 — {venue.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBeatModalOpen(false)}
                aria-label="Close date moment"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed mb-4">
              {currentBeat.prompt}
            </p>

            <div className="space-y-2">
              {currentBeat.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onAdvanceDateBeat(c.id);
                    if (activeDate.step >= 2) {
                      setBeatModalOpen(false);
                    }
                  }}
                  className="w-full text-left p-3 rounded-2xl bg-pink-500/15 hover:bg-pink-500/30 border border-pink-400/35 hover:border-pink-300 transition flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-bold text-white">{c.label}</span>
                  <span className="text-[10px] font-black text-amber-300 shrink-0">{c.bonus}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tasteful Sims-Style Closed-Door "WooHoo" Private Time Cutaway */}
      {wooHoo && wooHoo.active && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
          data-testid="woohoo-cutscene"
        >
          <div className="w-full max-w-md bg-[#1f1026] border-2 border-rose-400/70 rounded-3xl p-6 text-center text-white shadow-2xl relative overflow-hidden">
            <div className="flex justify-center gap-3 text-3xl mb-3 animate-bounce">
              <span>❤️</span>
              <span>🎆</span>
              <span>✨</span>
              <span>💖</span>
            </div>
            <div className="text-xs font-black uppercase tracking-[0.22em] text-rose-300">
              Do Not Disturb • {wooHoo.locationLabel}
            </div>
            <h2 className="text-2xl font-black text-white mt-1">
              Private Time with {wooHoo.npcName}!
            </h2>
            <p className="text-sm text-pink-100/90 mt-2 italic min-h-[40px]">
              &ldquo;{wooHoo.quip}&rdquo;
            </p>

            <div className="mt-4">
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-pink-400 to-amber-300 transition-all duration-150"
                  style={{ width: `${Math.min(100, wooHoo.progress)}%` }}
                />
              </div>
              <div className="mt-1.5 text-xs font-bold text-amber-200">
                {wooHoo.progress < 100
                  ? 'Fireworks & heart confetti flying...'
                  : '✨ Afterglow Buff Unlocked! +100 Mood & Social Energy!'}
              </div>
            </div>

            {wooHoo.progress >= 100 && (
              <button
                type="button"
                onClick={onCloseWooHoo}
                className="mt-5 w-full py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-400 hover:to-pink-400 text-white font-black text-sm shadow-lg transition"
              >
                Return to Campus Feeling Amazing ✨
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
