import React, { useState } from 'react';
import { Dices, Play, Sparkles, User, UserRound } from 'lucide-react';
import type { GenderIdentity } from '../sim/types';
import type { CampusThemeTokens } from '../theme';

interface TitleScreenProps {
  onStart: (name: string, gender: GenderIdentity) => void;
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
          Starts in Free Mode overlooking NTNU Ålesund — chat with students in-game, build, drive, run vending machines, or jump into Play Mode anytime.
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
          <span>Enter Free Mode</span>
        </button>
      </form>
    </div>
  );
};
