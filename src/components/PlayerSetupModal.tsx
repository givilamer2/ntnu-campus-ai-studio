import React, { useEffect, useMemo, useState } from 'react';
import { Car, Check, Dices, Shirt, Sparkles, User, X } from 'lucide-react';
import {
  MBTI_ARCHETYPES,
  MBTI_TYPES,
  mbtiToPersonality,
  personalityToMbti,
  randomizeAppearance,
  randomizeBioStats,
  randomizeMbti,
  randomizePlayerGoal,
  randomizePlayerStats,
} from '../sim/campusEngine';
import {
  WARDROBE_CATEGORIES,
  WARDROBE_OUTFIT_CATALOG,
  applyOutfitToAppearance,
  type WardrobeCategory,
  type WardrobeOutfitPreset,
} from '../sim/wardrobeCatalog';
import type {
  FashionStyle,
  GenderIdentity,
  HairStyle,
  HumanPlayerProfile,
  MbtiType,
  SexualOrientation,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { LiveAvatarPreview3D } from './LiveAvatarPreview3D';

interface PlayerSetupModalProps {
  open: boolean;
  mode?: 'create' | 'edit' | 'looks' | 'diary';
  initialProfile?: HumanPlayerProfile | null;
  userDisplayName: string | null;
  themeTokens: CampusThemeTokens;
  onCancel: () => void;
  onConfirm: (profile: HumanPlayerProfile) => void;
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

const GENDERS: GenderIdentity[] = ['Woman', 'Man', 'Non-binary'];
const ORIENTATIONS: SexualOrientation[] = [
  'Straight',
  'Bisexual',
  'Gay',
  'Lesbian',
  'Pansexual',
  'Asexual',
];
const HAIR_STYLES: HairStyle[] = ['short', 'bob', 'long', 'ponytail', 'curly', 'beanie'];

const FASHION_LABELS: Record<FashionStyle, string> = {
  nordic_chic: 'Nordic Chic',
  sporty: 'Outdoor Sporty',
  cozy_knit: 'Cozy Knit',
  streetwear: 'Streetwear',
  arts_alt: 'Arts & Indie',
  classic_blazer: 'Classic Blazer',
};

export const PlayerSetupModal: React.FC<PlayerSetupModalProps> = ({
  open,
  mode = 'create',
  initialProfile = null,
  userDisplayName,
  themeTokens,
  onCancel,
  onConfirm,
}) => {
  const [name, setName] = useState('');
  const [gender, setGender] = useState<GenderIdentity | null>(null);
  const [outfitId, setOutfitId] = useState<string | undefined>(undefined);
  const [outfitCategory, setOutfitCategory] = useState<'All' | WardrobeCategory>('All');
  const [hoveredOutfit, setHoveredOutfit] = useState<WardrobeOutfitPreset | null>(null);
  const [stats, setStats] = useState(() => randomizePlayerStats('Non-binary'));

  useEffect(() => {
    if (!open) return;
    if ((mode === 'edit' || mode === 'looks' || mode === 'diary') && initialProfile) {
      setName(initialProfile.name);
      setGender(initialProfile.gender);
      setOutfitId(initialProfile.outfitId);
      setStats({
        age: initialProfile.age,
        birthday: initialProfile.birthday,
        orientation: initialProfile.orientation,
        role: initialProfile.role,
        roleNo: initialProfile.roleNo,
        lifeGoalEn: initialProfile.lifeGoalEn,
        lifeGoalNo: initialProfile.lifeGoalNo,
        personality: { ...initialProfile.personality },
        appearance: { ...initialProfile.appearance },
      });
    } else if (mode === 'create') {
      setName('');
      setGender(null);
      const starterPreset = WARDROBE_OUTFIT_CATALOG[0];
      const base = randomizePlayerStats('Non-binary');
      setOutfitId(starterPreset.id);
      setStats({
        ...base,
        appearance: applyOutfitToAppearance(base.appearance, starterPreset),
      });
    }
    setHoveredOutfit(null);
  }, [initialProfile, mode, open]);

  const tryOnOutfits = useMemo(
    () =>
      outfitCategory === 'All'
        ? WARDROBE_OUTFIT_CATALOG
        : WARDROBE_OUTFIT_CATALOG.filter((o) => o.category === outfitCategory),
    [outfitCategory],
  );

  if (!open) return null;

  const trimmedName = name.trim();
  const canJoin = trimmedName.length >= 1 && gender !== null;

  const handleRandomizeName = () => {
    const pick =
      SAMPLE_STUDENT_NAMES[Math.floor(Math.random() * SAMPLE_STUDENT_NAMES.length)];
    setName(pick);
  };

  const handleRandomizeAllStats = () => {
    const randomPreset =
      WARDROBE_OUTFIT_CATALOG[Math.floor(Math.random() * WARDROBE_OUTFIT_CATALOG.length)];
    const rolled = randomizePlayerStats(gender || 'Non-binary');
    setOutfitId(randomPreset.id);
    setStats({
      ...rolled,
      appearance: applyOutfitToAppearance(rolled.appearance, randomPreset),
    });
  };

  const handleEquipTryOn = (preset: WardrobeOutfitPreset) => {
    setOutfitId(preset.id);
    setStats((s) => ({
      ...s,
      appearance: applyOutfitToAppearance(s.appearance, preset),
    }));
  };

  const isLooksOnly = mode === 'looks';
  const isDiaryOnly = mode === 'diary';
  const showLooksSection = mode !== 'diary';
  const showDiarySection = mode !== 'looks';

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canJoin || !gender) return;
    const playerId =
      mode !== 'create' && initialProfile
        ? initialProfile.playerId
        : `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    onConfirm({
      playerId,
      name: trimmedName.slice(0, 48),
      gender,
      outfitId,
      ...stats,
      role: stats.role.trim() || 'Campus Student',
      roleNo: stats.roleNo.trim() || stats.role.trim() || 'NTNU-student',
      lifeGoalEn: stats.lifeGoalEn.trim() || 'Explore NTNU Ålesund',
      lifeGoalNo: stats.lifeGoalNo.trim() || stats.lifeGoalEn.trim() || 'Utforske NTNU Ålesund',
      birthday: stats.birthday.trim() || 'May 17, 2004',
    });
  };

  const { appearance, personality } = stats;
  const livePreviewAppearance = hoveredOutfit
    ? applyOutfitToAppearance(appearance, hoveredOutfit)
    : appearance;
  const activeOutfitPreset =
    hoveredOutfit || WARDROBE_OUTFIT_CATALOG.find((o) => o.id === outfitId) || null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-setup-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3 pointer-events-auto"
    >
      <form
        onSubmit={handleConfirm}
        className={`w-full max-w-[580px] max-h-[90vh] overflow-y-auto rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-4 sm:p-5 space-y-4`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="player-setup-title" className="font-display text-lg sm:text-xl font-bold leading-tight">
                {isLooksOnly
                  ? 'Cabin Mirror · Set Your Looks'
                  : isDiaryOnly
                    ? 'Cabin Diary · Paper Info'
                    : mode === 'edit'
                      ? 'Edit Campus Character'
                      : 'Create Your Campus Character'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border}`}
              >
                <User className="w-3 h-3" />
                {userDisplayName ? userDisplayName : 'Guest Player'}
              </span>
            </div>
            <p className={`text-xs font-semibold ${themeTokens.inkMuted} mt-0.5`}>
              {isLooksOnly
                ? 'Try on outfits, hairstyles & colors live in 3D before heading out.'
                : isDiaryOnly
                  ? 'Write your age, birthday, role, life goal & MBTI type in the cabin diary.'
                  : mode === 'edit'
                    ? 'Customize any trait, outfit color, goal, or personality anytime.'
                    : 'Customize every field or roll the dice — you will arrive by car at Ankeret Plaza!'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel character setup"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Live 3D Try-On Preview (hidden in diary-only mode) + Required Name & Gender */}
        <div
          className={`grid grid-cols-1 ${
            showLooksSection ? 'sm:grid-cols-[200px_1fr]' : ''
          } gap-3 rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3`}
        >
          {showLooksSection && (
            <div className="flex flex-col items-center justify-center gap-1.5">
              <LiveAvatarPreview3D
                appearance={livePreviewAppearance}
                isHumanControlled
                heightClass="h-44 sm:h-48"
                label="Live 3D Try-On · Drag"
              />
              <span className={`text-[10px] font-extrabold text-center ${themeTokens.inkMuted}`}>
                {activeOutfitPreset ? activeOutfitPreset.name : FASHION_LABELS[livePreviewAppearance.fashionStyle]}
              </span>
            </div>
          )}

          {/* Required Fields: Name + Gender */}
          <div className="space-y-3">
            <div>
              <label htmlFor="player-name-input" className="flex items-center justify-between text-xs font-extrabold mb-1">
                <span>
                  Name <span className="text-rose-600">*</span>
                </span>
                <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Required</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your student name..."
                  autoFocus
                  className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/40`}
                />
                <button
                  type="button"
                  onClick={handleRandomizeName}
                  title="Pick a random Norwegian name"
                  aria-label="Randomize name"
                  className={`p-1.5 rounded-xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
                >
                  <Dices className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-extrabold mb-1">
                <span>
                  Gender <span className="text-rose-600">*</span>
                </span>
                <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
                  {gender ? gender : 'Choose one'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Select gender">
                {GENDERS.map((g) => {
                  const selected = gender === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setGender(g)}
                      className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                        selected
                          ? themeTokens.accentPrimary
                          : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Randomize All Stats Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <Sparkles className={`w-3.5 h-3.5 ${themeTokens.accentPrimaryText}`} />
            <span>Custom & Randomizable Details</span>
          </div>
          <button
            type="button"
            onClick={handleRandomizeAllStats}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-extrabold ${themeTokens.accentSecondary} cursor-pointer hover:brightness-105 active:translate-y-[1px] transition-all`}
          >
            <Dices className="w-3.5 h-3.5" />
            <span>Randomize All Stats</span>
          </button>
        </div>

        {/* Editable Stat Sections */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {/* Bio & Orientation */}
          {showDiarySection && (
          <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-extrabold ${themeTokens.accentPrimaryText}`}>
                Bio & Orientation
              </span>
              <button
                type="button"
                onClick={() => setStats((s) => ({ ...s, ...randomizeBioStats() }))}
                aria-label="Randomize bio and orientation"
                className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <Dices className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-[72px_1fr] gap-1.5">
              <label className="space-y-0.5">
                <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Age</span>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={stats.age}
                  onChange={(e) =>
                    setStats((s) => ({
                      ...s,
                      age: Math.max(18, Math.min(99, Number(e.target.value) || 21)),
                    }))
                  }
                  className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
                />
              </label>
              <label className="space-y-0.5">
                <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Orientation</span>
                <select
                  value={stats.orientation}
                  onChange={(e) =>
                    setStats((s) => ({
                      ...s,
                      orientation: e.target.value as SexualOrientation,
                    }))
                  }
                  className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
                >
                  {ORIENTATIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block space-y-0.5">
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Birthday</span>
              <input
                type="text"
                maxLength={32}
                value={stats.birthday}
                onChange={(e) => setStats((s) => ({ ...s, birthday: e.target.value }))}
                className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
              />
            </label>
          </div>
          )}

          {/* Role & Life Goal */}
          {showDiarySection && (
          <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2`}>
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-extrabold ${themeTokens.accentSecondaryText}`}>
                Role & Life Goal
              </span>
              <button
                type="button"
                onClick={() => setStats((s) => ({ ...s, ...randomizePlayerGoal() }))}
                aria-label="Randomize role and life goal"
                className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <Dices className="w-3.5 h-3.5" />
              </button>
            </div>
            <label className="block space-y-0.5">
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Campus Role</span>
              <input
                type="text"
                maxLength={60}
                value={stats.role}
                onChange={(e) =>
                  setStats((s) => ({ ...s, role: e.target.value, roleNo: e.target.value }))
                }
                className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
              />
            </label>
            <label className="block space-y-0.5">
              <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>Life Goal</span>
              <input
                type="text"
                maxLength={120}
                value={stats.lifeGoalEn}
                onChange={(e) =>
                  setStats((s) => ({
                    ...s,
                    lifeGoalEn: e.target.value,
                    lifeGoalNo: e.target.value,
                  }))
                }
                className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-xs font-bold`}
              />
            </label>
          </div>
          )}

          {/* MBTI Personality Type */}
          {showDiarySection && (() => {
            const currentMbti: MbtiType = personality.mbti || personalityToMbti(personality);
            const archetype = MBTI_ARCHETYPES[currentMbti];
            const setMbtiType = (next: MbtiType) => {
              setStats((s) => ({ ...s, personality: mbtiToPersonality(next) }));
            };
            const letterPairs: [0 | 1 | 2 | 3, [string, string], [string, string]][] = [
              [0, ['E', 'I'], ['Extravert', 'Introvert']],
              [1, ['N', 'S'], ['Intuitive', 'Observant']],
              [2, ['F', 'T'], ['Feeling', 'Thinking']],
              [3, ['J', 'P'], ['Judging', 'Perceiving']],
            ];

            return (
              <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-emerald-700">
                    MBTI Personality
                  </span>
                  <button
                    type="button"
                    onClick={() => setMbtiType(randomizeMbti())}
                    aria-label="Randomize MBTI personality"
                    className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
                  >
                    <Dices className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1" role="group" aria-label="MBTI dichotomies">
                  {letterPairs.map(([idx, [optA, optB], [titleA, titleB]]) => {
                    const currLetter = currentMbti[idx];
                    const nextFor = (ch: string) =>
                      (currentMbti.slice(0, idx) + ch + currentMbti.slice(idx + 1)) as MbtiType;
                    return (
                      <div key={idx} className={`rounded-xl ${themeTokens.surface} ${themeTokens.border} p-0.5 flex flex-col gap-0.5`}>
                        <button
                          type="button"
                          title={titleA}
                          onClick={() => setMbtiType(nextFor(optA))}
                          className={`py-0.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                            currLetter === optA ? themeTokens.accentPrimary : `${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
                          }`}
                        >
                          {optA}
                        </button>
                        <button
                          type="button"
                          title={titleB}
                          onClick={() => setMbtiType(nextFor(optB))}
                          className={`py-0.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                            currLetter === optB ? themeTokens.accentPrimary : `${themeTokens.inkMuted} ${themeTokens.surfaceHover}`
                          }`}
                        >
                          {optB}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <select
                  aria-label="Choose MBTI personality type"
                  value={currentMbti}
                  onChange={(e) => setMbtiType(e.target.value as MbtiType)}
                  className={`w-full px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-[11px] font-extrabold`}
                >
                  {MBTI_TYPES.map((code) => (
                    <option key={code} value={code}>
                      {code} — {MBTI_ARCHETYPES[code].title}
                    </option>
                  ))}
                </select>

                <div className={`text-[10px] font-semibold ${themeTokens.inkMuted} leading-snug`}>
                  {archetype.summary}
                </div>
              </div>
            );
          })()}

          {/* Style, Hair & Outfit Colors */}
          {showLooksSection && (
          <div className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-2.5 space-y-2 sm:col-span-2`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-rose-700">Style, Hair & Colors</span>
              <button
                type="button"
                onClick={() => {
                  setOutfitId(undefined);
                  setStats((s) => ({
                    ...s,
                    appearance: randomizeAppearance(gender || 'Non-binary'),
                  }));
                }}
                aria-label="Randomize outfit and appearance"
                className={`p-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
              >
                <Dices className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="Fashion style"
                value={appearance.fashionStyle}
                onChange={(e) => {
                  setOutfitId(undefined);
                  setStats((s) => ({
                    ...s,
                    appearance: {
                      ...s.appearance,
                      fashionStyle: e.target.value as FashionStyle,
                    },
                  }));
                }}
                className={`px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-[11px] font-bold`}
              >
                {(Object.keys(FASHION_LABELS) as FashionStyle[]).map((fs) => (
                  <option key={fs} value={fs}>
                    {FASHION_LABELS[fs]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Hair style"
                value={appearance.hairStyle}
                onChange={(e) =>
                  setStats((s) => ({
                    ...s,
                    appearance: {
                      ...s.appearance,
                      hairStyle: e.target.value as HairStyle,
                    },
                  }))
                }
                className={`px-2 py-1 rounded-lg ${themeTokens.surface} ${themeTokens.border} text-[11px] font-bold capitalize`}
              >
                {HAIR_STYLES.map((hs) => (
                  <option key={hs} value={hs}>
                    {hs}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              {(
                [
                  ['jacketColor', 'Coat'],
                  ['pantsColor', 'Pants'],
                  ['accentColor', 'Accent'],
                  ['hairColor', 'Hair'],
                  ['skinColor', 'Skin'],
                ] as const
              ).map(([cKey, cLabel]) => (
                <label key={cKey} className="flex flex-col items-center gap-0.5 text-[9px] font-bold">
                  <input
                    type="color"
                    aria-label={`${cLabel} color`}
                    value={appearance[cKey]}
                    onChange={(e) => {
                      setOutfitId(undefined);
                      setStats((s) => ({
                        ...s,
                        appearance: { ...s.appearance, [cKey]: e.target.value },
                      }));
                    }}
                    className="w-7 h-6 rounded-md cursor-pointer border border-black/15 bg-transparent p-0"
                  />
                  <span className={themeTokens.inkMuted}>{cLabel}</span>
                </label>
              ))}
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['hasBackpack', 'Pack'],
                  ['hasBeanie', 'Beanie'],
                  ['hasScarf', 'Scarf'],
                  ['hasSkirt', 'Skirt'],
                ] as const
              ).map(([bKey, bLabel]) => {
                const active = appearance[bKey];
                return (
                  <button
                    key={bKey}
                    type="button"
                    onClick={() => {
                      setOutfitId(undefined);
                      setStats((s) => ({
                        ...s,
                        appearance: { ...s.appearance, [bKey]: !active },
                      }));
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                      active
                        ? themeTokens.accentSecondary
                        : `${themeTokens.surface} ${themeTokens.border}`
                    }`}
                  >
                    {active ? `✓ ${bLabel}` : bLabel}
                  </button>
                );
              })}
            </div>
          </div>
          )}
        </div>

        {/* Dedicated Live Clothes Try-On Gallery (56 Campus Outfits!) */}
        {showLooksSection && (
        <div
          data-testid="setup-clothes-tryon"
          className={`rounded-2xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-3 space-y-2`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <Shirt className={`w-3.5 h-3.5 ${themeTokens.accentPrimaryText}`} />
              <span>Clothes Try-On ({WARDROBE_OUTFIT_CATALOG.length} Outfits)</span>
            </div>
            <span className={`text-[10px] font-bold ${themeTokens.inkMuted}`}>
              Tap or hover any outfit to preview live in 3D
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(['All', ...WARDROBE_CATEGORIES] as const).map((cat) => {
              const active = outfitCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setOutfitCategory(cat)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors ${
                    active
                      ? themeTokens.accentSecondary
                      : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div
            onMouseLeave={() => setHoveredOutfit(null)}
            className="flex items-stretch gap-2 overflow-x-auto pb-1.5"
          >
            {tryOnOutfits.map((preset) => {
              const selected = outfitId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onMouseEnter={() => setHoveredOutfit(preset)}
                  onFocus={() => setHoveredOutfit(preset)}
                  onClick={() => handleEquipTryOn(preset)}
                  aria-label={`Try on ${preset.name}`}
                  className={`relative shrink-0 w-24 flex flex-col items-center text-center rounded-xl p-1.5 transition-all cursor-pointer ${
                    selected
                      ? `${themeTokens.surface} border-2 border-amber-500 ring-2 ring-amber-400/30`
                      : `${themeTokens.surface} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {selected && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                  <svg viewBox="0 0 80 86" className="w-11 h-11" aria-hidden="true">
                    {preset.hasBackpack && (
                      <rect x="20" y="34" width="40" height="20" rx="6" fill={preset.accentColor} opacity="0.92" />
                    )}
                    {preset.hasSkirt ? (
                      <path d="M27 54 L53 54 L57 72 L23 72 Z" fill={preset.pantsColor} />
                    ) : (
                      <>
                        <rect x="29" y="54" width="9" height="24" rx="4" fill={preset.pantsColor} />
                        <rect x="42" y="54" width="9" height="24" rx="4" fill={preset.pantsColor} />
                      </>
                    )}
                    <rect x="24" y="27" width="32" height="30" rx="9" fill={preset.jacketColor} />
                    <rect x="16" y="29" width="8" height="21" rx="4" fill={preset.jacketColor} />
                    <rect x="56" y="29" width="8" height="21" rx="4" fill={preset.jacketColor} />
                    {preset.hasScarf && (
                      <path d="M28 26 Q40 33 52 26 L50 33 Q40 38 30 33 Z" fill={preset.accentColor} />
                    )}
                    {preset.hasBeanie && (
                      <>
                        <path d="M29 19 Q40 5 51 19 Z" fill={preset.accentColor} />
                        <circle cx="40" cy="8" r="3" fill={preset.accentColor} />
                      </>
                    )}
                  </svg>
                  <div className="text-[10px] font-extrabold leading-tight line-clamp-2 w-full">
                    {preset.name}
                  </div>
                  <div className="flex items-center gap-0.5 mt-1">
                    {[preset.jacketColor, preset.pantsColor, preset.accentColor].map((col, idx) => (
                      <span
                        key={idx}
                        className="w-2.5 h-2.5 rounded-full border border-black/15"
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Footer Submit */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10">
          <span className={`text-[11px] font-bold ${themeTokens.inkMuted}`}>
            {!canJoin
              ? 'Enter a name & pick a gender to continue'
              : isLooksOnly
                ? 'Mirror looks saved for Skogshytta checklist!'
                : isDiaryOnly
                  ? 'Diary details saved for Skogshytta checklist!'
                  : mode === 'edit'
                    ? 'Updates apply immediately on campus!'
                    : 'Ready for drop-off at Ankeret Plaza!'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canJoin}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold transition-all ${
                canJoin
                  ? `${themeTokens.accentPrimary} cursor-pointer hover:brightness-105 active:translate-y-[1px]`
                  : 'bg-black/10 text-black/40 border border-black/10 cursor-not-allowed'
              }`}
            >
              {mode === 'edit' || isLooksOnly || isDiaryOnly ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {isLooksOnly ? 'Save Looks' : isDiaryOnly ? 'Sign Diary' : 'Save Character'}
                  </span>
                </>
              ) : (
                <>
                  <Car className="w-3.5 h-3.5" />
                  <span>Arrive by Car</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
