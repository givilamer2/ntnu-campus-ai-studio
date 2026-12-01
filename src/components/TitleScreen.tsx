import React, { useState } from 'react';
import { Dices, Hammer, LogIn, Play, Sparkles, User, UserRound } from 'lucide-react';
import type { GenderIdentity } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface TitleScreenProps {
  onStart: (name: string, gender: GenderIdentity) => void;
  /** Enter the sandbox without creating a character or signing in. */
  onStartCreatorMode: () => void;
  /** Open the sign-in dialog so returning players can resume their account. */
  onSignIn: () => void;
  /** Signed-in player's display name, when available. */
  accountName?: string | null;
  /** True while a sign-in attempt is in flight. */
  signingIn?: boolean;
  /** Sign-in error to show inline on the greeting page. */
  authError?: string | null;
  /** Verification / password-reset notice from an email link. */
  authNotice?: string | null;
  themeTokens: CampusThemeTokens;
}

const SAMPLE_STUDENT_NAMES = [
  'Sondre Solvik',
  'Maren Eikrem',
  'Vebjørn Lervik',
  'Nanna Giske',
  'Sigurd Kibsgaard',
  'Ida Margrete Viken',
  'Trygve Hjelset',
  'Linnea Valderhaug',
];

const GENDER_OPTIONS: {
  id: GenderIdentity;
  label: string;
  symbol: string;
  icon: typeof User;
}[] = [
  { id: 'Woman', label: 'Woman', symbol: '♀', icon: UserRound },
  { id: 'Man', label: 'Man', symbol: '♂', icon: User },
  { id: 'Non-binary', label: 'Non-binary', symbol: '⚧', icon: Sparkles },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onStartCreatorMode,
  onSignIn,
  accountName = null,
  signingIn = false,
  authError = null,
  authNotice = null,
  themeTokens,
}) => {
  const [name, setName] = useState('');
  const [gender, setGender] = useState<GenderIdentity | null>(null);

  const trimmedName = name.trim();
  const canEnter = trimmedName.length >= 1 && gender !== null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEnter || !gender) return;
    onStart(trimmedName.slice(0, 48), gender);
  };

  const handleRandomName = () => {
    const pick =
      SAMPLE_STUDENT_NAMES[Math.floor(Math.random() * SAMPLE_STUDENT_NAMES.length)];
    setName(pick);
  };

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className={`pointer-events-auto relative flex flex-col items-stretch gap-3.5 rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-7 py-6 max-w-sm w-full`}
      >

        <div className="flex flex-col items-center gap-1 pt-1 text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight leading-none">
            NTNU Ålesund
          </h1>
          <p className={`text-xs font-extrabold ${themeTokens.accentSecondaryText}`}>
            Campus Liv · Borgundfjorden
          </p>
        </div>

        {accountName ? (
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} px-3 py-2`}
          >
            <span className="text-[11px] font-extrabold truncate">
              Signed in as {accountName}
            </span>
            <span className={`text-[10px] font-bold ${themeTokens.inkMuted} shrink-0`}>
              Character loads automatically
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer disabled:opacity-60`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{signingIn ? 'Signing in…' : 'Sign in to continue your campus'}</span>
          </button>
        )}

        {authError && (
          <p
            role="alert"
            className="text-[11px] font-bold text-rose-700 leading-snug text-center"
          >
            {authError}
          </p>
        )}

        {authNotice && (
          <p
            role="status"
            className="text-[11px] font-bold text-emerald-800 leading-snug text-center break-words"
          >
            {authNotice}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="title-player-name"
            className="flex items-center justify-between text-xs font-extrabold"
          >
            <span>
              Your Name <span className="text-rose-600">*</span>
            </span>
            <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>New Student</span>
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="title-player-name"
              type="text"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name..."
              autoFocus
              className={`flex-1 min-w-0 px-3 py-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/40`}
            />
            <button
              type="button"
              onClick={handleRandomName}
              aria-label="Pick a random Norwegian name"
              title="Randomize name"
              className={`p-2 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
            >
              <Dices className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span>
              Gender <span className="text-rose-600">*</span>
            </span>
            <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
              {gender ? gender : 'Choose one'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Select gender">
            {GENDER_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = gender === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setGender(opt.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-2xl text-[11px] font-extrabold transition-all cursor-pointer ${
                    selected
                      ? themeTokens.accentPrimary
                      : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Icon className="w-3.5 h-3.5" />
                    <span aria-hidden="true">{opt.symbol}</span>
                  </span>
                  <span className="leading-none">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className={`text-[11px] font-semibold text-center leading-snug ${themeTokens.inkMuted}`}>
          Start at Skogshytta cabin in the woods — check the Mirror &amp; Diary to unlock the green door to campus.
        </p>

        <button
          type="submit"
          data-start="true"
          disabled={!canEnter}
          className={`w-full inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl text-sm font-extrabold transition-all ${
            canEnter
              ? `${themeTokens.accentPrimary} ${themeTokens.shadow} active:translate-y-[1px] cursor-pointer`
              : 'bg-black/10 text-black/40 border border-black/10 cursor-not-allowed'
          }`}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Enter Campus</span>
        </button>

        <div className="relative py-0.5">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-current/15" />
          </div>
          <div className="relative flex justify-center">
            <span className={`px-2 text-[10px] font-extrabold ${themeTokens.surface} ${themeTokens.inkMuted}`}>
              OR
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onStartCreatorMode}
          className={`w-full inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl text-xs font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer active:translate-y-[1px] transition-all`}
        >
          <Hammer className="w-4 h-4" />
          <span>Play as Creator — no account needed</span>
        </button>
      </form>
    </div>
  );
};
