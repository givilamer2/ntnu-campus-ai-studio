import React, { useMemo, useState } from 'react';
import { Check, Search, Shirt, Sparkles, X } from 'lucide-react';
import {
  applyOutfitToAppearance,
  WARDROBE_CATEGORIES,
  WARDROBE_OUTFIT_CATALOG,
  type WardrobeCategory,
  type WardrobeOutfitPreset,
} from '../sim/wardrobeCatalog';
import type { HumanPlayerState } from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { LiveAvatarPreview3D } from './LiveAvatarPreview3D';

interface WardrobeTentModalProps {
  open: boolean;
  player: HumanPlayerState;
  themeTokens: CampusThemeTokens;
  onSelectOutfit: (preset: WardrobeOutfitPreset) => void;
  onClose: () => void;
}

export const WardrobeTentModal: React.FC<WardrobeTentModalProps> = ({
  open,
  player,
  themeTokens,
  onSelectOutfit,
  onClose,
}) => {
  const [category, setCategory] = useState<'All' | WardrobeCategory>('All');
  const [query, setQuery] = useState('');
  const [previewPreset, setPreviewPreset] = useState<WardrobeOutfitPreset | null>(null);

  const equippedPreset = useMemo(
    () => WARDROBE_OUTFIT_CATALOG.find((o) => o.id === player.outfitId) || null,
    [player.outfitId],
  );

  const activePreview = previewPreset || equippedPreset;
  const previewAppearance = useMemo(
    () =>
      activePreview
        ? applyOutfitToAppearance(player.appearance, activePreview)
        : player.appearance,
    [activePreview, player.appearance],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WARDROBE_OUTFIT_CATALOG.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.nameNo.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wardrobe-tent-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3 pointer-events-auto"
    >
      <div
        className={`w-full max-w-[780px] max-h-[90vh] flex flex-col rounded-3xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 p-4 pb-3 border-b border-current/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-10 h-10 rounded-2xl ${themeTokens.accentPrimary} flex items-center justify-center shrink-0`}>
              <Shirt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="wardrobe-tent-title" className="font-display text-base sm:text-lg font-bold leading-tight">
                Klesteltet · Campus Wardrobe ({WARDROBE_OUTFIT_CATALOG.length} Outfits)
              </h2>
              <p className={`text-xs font-semibold ${themeTokens.inkMuted}`}>
                Hover or tap any outfit to try it on live in 3D on {player.name}!
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wardrobe tent"
            className={`p-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-4 py-2.5 space-y-2 border-b border-current/10">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeTokens.inkMuted}`} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 56 outfits (e.g. hoodie, oilskin, blazer, beanie)..."
                aria-label="Search wardrobe outfits"
                className={`w-full pl-8 pr-3 py-1.5 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/40`}
              />
            </div>
            <span className={`text-[11px] font-extrabold ${themeTokens.inkMuted} tabular-nums whitespace-nowrap`}>
              {filtered.length} shown
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap pb-0.5">
            {(['All', ...WARDROBE_CATEGORIES] as const).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? themeTokens.accentSecondary
                      : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Body: Live 3D Try-On Stage + Scrollable Outfits Grid */}
        <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[236px_1fr] overflow-hidden">
          <div className={`p-3 border-b md:border-b-0 md:border-r border-current/10 flex flex-col gap-2 shrink-0 ${themeTokens.surfaceAlt}`}>
            <LiveAvatarPreview3D
              appearance={previewAppearance}
              isHumanControlled
              heightClass="h-40 md:h-56"
              label="Live 3D Try-On · Drag"
            />
            <div className="text-center space-y-0.5">
              <div className="text-xs font-extrabold truncate">
                {activePreview ? activePreview.name : 'Custom Fit'}
              </div>
              <div className={`text-[10px] font-semibold ${themeTokens.inkMuted} truncate`}>
                {activePreview ? `${activePreview.nameNo} · ${activePreview.category}` : 'Tailored look'}
              </div>
            </div>
            {previewPreset && previewPreset.id !== player.outfitId && (
              <button
                type="button"
                onClick={() => onSelectOutfit(previewPreset)}
                className={`w-full py-1.5 px-3 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer hover:brightness-105`}
              >
                Wear This Outfit
              </button>
            )}
          </div>

          {/* Outfits Grid */}
          <div className="flex-1 overflow-y-auto p-3.5 grid grid-cols-2 sm:grid-cols-3 auto-rows-max gap-2.5 content-start">
            {filtered.map((preset) => {
              const isEquipped =
                player.outfitId === preset.id ||
                (!player.outfitId &&
                  player.appearance.jacketColor.toLowerCase() === preset.jacketColor.toLowerCase() &&
                  player.appearance.pantsColor.toLowerCase() === preset.pantsColor.toLowerCase() &&
                  player.appearance.accentColor.toLowerCase() === preset.accentColor.toLowerCase());
              const isPreviewing = previewPreset?.id === preset.id;

              return (
                <button
                  key={preset.id}
                  type="button"
                  onMouseEnter={() => setPreviewPreset(preset)}
                  onFocus={() => setPreviewPreset(preset)}
                  onClick={() => {
                    setPreviewPreset(preset);
                    onSelectOutfit(preset);
                  }}
                  className={`relative flex flex-col items-center text-center rounded-2xl p-2.5 transition-all cursor-pointer active:translate-y-[1px] ${
                    isEquipped
                      ? `${themeTokens.surface} border-2 border-amber-500 ring-2 ring-amber-400/35 shadow-sm`
                      : isPreviewing
                        ? `${themeTokens.surface} border-2 border-cyan-500 shadow-sm`
                        : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  {isEquipped && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  )}

                  {/* Mini Outfit SVG */}
                  <svg viewBox="0 0 80 86" className="w-14 h-14 mb-1" aria-hidden="true">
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

                  <div className="text-[11px] font-extrabold leading-tight line-clamp-2">
                    {preset.name}
                  </div>
                  <div className={`text-[10px] font-semibold ${themeTokens.inkMuted} truncate w-full mt-0.5`}>
                    {preset.nameNo}
                  </div>

                  <div className="flex items-center gap-1 mt-1.5">
                    {[preset.jacketColor, preset.pantsColor, preset.accentColor].map((col, idx) => (
                      <span
                        key={idx}
                        className="w-3 h-3 rounded-full border border-black/15"
                        style={{ backgroundColor: col }}
                      />
                    ))}
                    {preset.hasBackpack && <span className="text-[9px] font-bold ml-0.5">🎒</span>}
                    {preset.hasBeanie && <span className="text-[9px] font-bold">🧶</span>}
                    {preset.hasScarf && <span className="text-[9px] font-bold">🧣</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-current/10 text-xs">
          <span className={`inline-flex items-center gap-1.5 font-bold ${themeTokens.inkMuted}`}>
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>
              Equipped: {equippedPreset?.name || 'Custom Fit'}
            </span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold ${themeTokens.accentPrimary} cursor-pointer`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
