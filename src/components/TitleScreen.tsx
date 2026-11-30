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
    <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center p-5">
      <form
        onSubmit={handleSubmit}
        className={`pointer-events-auto cp-card relative flex flex-col items-stretch rounded-3xl overflow-hidden ${themeTokens.ink} max-w-sm w-full`}
      >
        {/* Classic Club Penguin glossy sky-blue top banner */}
        <div className="cp-card-header px-6 py-4 text-center text-white">
          <h1 className="font-display text-2xl font-bold tracking-tight leading-none drop-shadow-[0_2px_0_rgba(0,42,92,0.75)]">
            NTNU Ålesund
          </h1>
          <p className="text-xs font-extrabold text-[#DFF5FF] mt-1">
            Campus Liv · Borgundfjorden
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="title-player-name"
              className="flex items-center justify-between text-xs font-extrabold"
            >
              <span>
                Student Name <span className="text-rose-600">*</span>
              </span>
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Saved automatically</span>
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
                className="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-white border-2 border-[#004A94] text-xs font-extrabold text-[#072B52] placeholder:text-[#5B8AB8] focus:outline-none focus:ring-2 focus:ring-[#33B5FF]"
              />
              <button
                type="button"
                onClick={handleRandomName}
                aria-label="Pick a random Norwegian name"
                title="Randomize name"
                className="cp-btn-ice p-2 rounded-2xl cursor-pointer shrink-0"
              >
                <Dices className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span>
                Identity <span className="text-rose-600">*</span>
              </span>
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
                {gender ? gender : 'Choose one'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Select gender">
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
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-2xl text-[11px] font-extrabold transition-all cursor-pointer ${
                      selected ? 'cp-btn-yellow' : 'cp-btn-ice'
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

          <p className={`text-[11px] font-bold text-center leading-snug ${themeTokens.inkMuted}`}>
            Starts in Free Mode overlooking NTNU Ålesund. Your student is remembered next time you visit!
          </p>

          <button
            type="submit"
            data-start="true"
            disabled={!canEnter}
            className={`w-full inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-sm font-display font-bold transition-all ${
              canEnter
                ? 'cp-btn-yellow cursor-pointer'
                : 'bg-[#C8DFF2] text-[#5B81A6] border-2 border-[#8AB0D1] cursor-not-allowed'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Enter Campus</span>
          </button>
        </div>
      </form>
    </div>
  );
};
