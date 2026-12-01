import React, { useState } from 'react';
import { Hammer, Move, RotateCw, Sparkles, Trash2, X } from 'lucide-react';
import { BUILD_CATEGORIES, BUILD_CATALOG } from '../sim/buildCatalog';
import type {
  BuiltItemCategory,
  BuiltItemType,
  CampusEventType,
  HumanChatEntry,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { BuildItemThumbnail } from './BuildItemThumbnail';
import { CampusChatBox } from './CampusChatBox';

interface BottomDockProps {
  activeEvent: CampusEventType;
  onTriggerEvent: (ev: CampusEventType) => void;
  selectedBuildType: BuiltItemType | null;
  onSelectBuildType: (type: BuiltItemType | null) => void;
  demolishMode: boolean;
  onToggleDemolish: () => void;
  moveMode: boolean;
  onToggleMove: () => void;
  buildRotationDeg: number;
  onRotateBuild: () => void;
  builtCount: number;
  chats: HumanChatEntry[];
  onSendChat: (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => void;
  modalBlocking?: boolean;
  themeTokens: CampusThemeTokens;
}

const EVENTS: { id: CampusEventType; label: string; emoji: string }[] = [
  { id: 'coffee_rush', label: 'Coffee', emoji: '☕' },
  { id: 'lecture_bell', label: 'Lecture', emoji: '🔔' },
  { id: 'regatta', label: 'Regatta', emoji: '⛵' },
  { id: 'bus_arrival', label: 'Bus Rush', emoji: '🚌' },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  activeEvent,
  onTriggerEvent,
  selectedBuildType,
  onSelectBuildType,
  demolishMode,
  onToggleDemolish,
  moveMode,
  onToggleMove,
  buildRotationDeg,
  onRotateBuild,
  builtCount,
  chats,
  onSendChat,
  modalBlocking = false,
  themeTokens,
}) => {
  const [openDrawer, setOpenDrawer] = useState<'none' | 'events' | 'build'>('none');
  const [buildCategory, setBuildCategory] = useState<BuiltItemCategory>('social');

  const isBuildActive = Boolean(selectedBuildType || demolishMode);

  const toggleDrawer = (tab: 'events' | 'build') => {
    setOpenDrawer((curr) => {
      const next = curr === tab ? 'none' : tab;
      if (next !== 'build') {
        onSelectBuildType(null);
        if (demolishMode) onToggleDemolish();
      } else if (moveMode) {
        onToggleMove();
      }
      return next;
    });
  };

  const categoryItems = BUILD_CATALOG.filter((item) => item.category === buildCategory);

  return (
    <div
      data-testid="bottom-bar"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 w-max max-w-[95vw]"
    >
      {/* Subtle Move Mode Hint */}
      {moveMode && openDrawer === 'none' && (
        <div
          className={`pointer-events-auto rounded-xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-3 py-1 text-[11px] font-extrabold`}
        >
          ✋ Hold & drag any person, vehicle, boat, tree, bench, or prop (or hold 0.4s anytime) · [Esc] Done
        </div>
      )}

      {/* Active Drawer Tray */}
      {openDrawer === 'events' && (
        <div
          role="region"
          aria-label="Campus events"
          className={`pointer-events-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-2.5 py-1.5 flex items-center gap-1.5 flex-wrap justify-center`}
        >
          {EVENTS.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => onTriggerEvent(ev.id)}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeEvent === ev.id
                  ? themeTokens.accentPrimary
                  : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
              }`}
            >
              {ev.emoji} {ev.label}
            </button>
          ))}
        </div>
      )}

      {openDrawer === 'build' && (
        <div
          role="region"
          aria-label="Campus builder palette"
          className={`pointer-events-auto rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-2.5 flex flex-col items-center gap-2 max-w-[94vw]`}
        >
          {isBuildActive && (
            <div className={`text-[11px] font-bold ${themeTokens.inkMuted} ${themeTokens.surfaceAlt} ${themeTokens.border} px-2.5 py-0.5 rounded-lg`}>
              {demolishMode
                ? 'Click any placed piece on campus to remove it'
                : 'Click campus lawn to place · [R] Rotate · [Esc] Done'}
            </div>
          )}

          <div className="flex items-stretch gap-2 overflow-x-auto max-w-full pb-0.5 px-0.5">
            {categoryItems.map((item) => {
              const active = selectedBuildType === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => {
                    if (demolishMode) onToggleDemolish();
                    onSelectBuildType(active ? null : item.type);
                  }}
                  aria-pressed={active}
                  title={item.description}
                  className={`flex flex-col items-center gap-1 px-2 py-1.5 rounded-2xl transition-all cursor-pointer shrink-0 w-[86px] ${
                    active
                      ? `${themeTokens.accentPrimary} -translate-y-0.5`
                      : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                  }`}
                >
                  <div className={`w-12 h-11 rounded-xl ${themeTokens.surface} ${themeTokens.border} flex items-center justify-center p-0.5`}>
                    <BuildItemThumbnail type={item.type} />
                  </div>
                  <span className="text-[11px] font-extrabold leading-tight text-center truncate w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-center w-full pt-1.5 border-t border-current/15">
            <div
              role="tablist"
              aria-label="Build categories"
              className={`flex items-center gap-1 flex-wrap justify-center rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} p-0.5`}
            >
              {BUILD_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={buildCategory === cat.id}
                  onClick={() => setBuildCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    buildCategory === cat.id
                      ? themeTokens.accentSecondary
                      : `border border-transparent ${themeTokens.surfaceHover}`
                  }`}
                >
                  {cat.emoji} {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRotateBuild}
                aria-label="Rotate build piece 45 degrees"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} text-[11px] font-extrabold cursor-pointer whitespace-nowrap`}
              >
                <RotateCw className="w-3 h-3" />
                <span>{buildRotationDeg}°</span>
              </button>

              <button
                type="button"
                onClick={onToggleDemolish}
                aria-label="Toggle demolish mode for placed items"
                aria-pressed={demolishMode}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
                  demolishMode
                    ? themeTokens.accentDanger
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>

              {(selectedBuildType || demolishMode) && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectBuildType(null);
                    if (demolishMode) onToggleDemolish();
                  }}
                  aria-label="Clear active build tool"
                  className={`p-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.surfaceHover} ${themeTokens.border} cursor-pointer`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unified Bottom Bar: Events / Move / Build + Docked Chat */}
      <div
        className={`pointer-events-auto flex flex-col items-center gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-1.5`}
      >
        <CampusChatBox
          chats={chats}
          onSendChat={onSendChat}
          modalBlocking={modalBlocking}
          canQuickEmote={false}
          docked
          placeholder="Press Enter to chat from Creator Mode..."
          themeTokens={themeTokens}
        />

        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-center">
          <button
            type="button"
            onClick={() => toggleDrawer('events')}
            aria-expanded={openDrawer === 'events'}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              openDrawer === 'events'
                ? themeTokens.accentPrimary
                : `border border-transparent ${themeTokens.surfaceHover}`
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Events</span>
          </button>

          <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

          <button
            type="button"
            onClick={() => {
              if (!moveMode) {
                setOpenDrawer('none');
                onSelectBuildType(null);
                if (demolishMode) onToggleDemolish();
              }
              onToggleMove();
            }}
            aria-pressed={moveMode}
            aria-label="Toggle Move mode to drag objects and citizens"
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              moveMode
                ? themeTokens.accentPrimary
                : `border border-transparent ${themeTokens.surfaceHover}`
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span>Move</span>
          </button>

          <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

          <button
            type="button"
            onClick={() => toggleDrawer('build')}
            aria-expanded={openDrawer === 'build'}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
              openDrawer === 'build' || isBuildActive
                ? themeTokens.accentSecondary
                : `border border-transparent ${themeTokens.surfaceHover}`
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>Build{builtCount > 0 ? ` (${builtCount})` : ''}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
