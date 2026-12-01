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
  localPlayerId?: string | null;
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
  localPlayerId,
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
      className="fixed bottom-8 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-2 w-max max-w-[95vw]"
    >
      {/* Subtle Move Mode Hint */}
      {moveMode && openDrawer === 'none' && (
        <div className="cp-card pointer-events-auto rounded-full px-3.5 py-1 text-[11px] font-extrabold text-[#072B52]">
          ✋ Hold & drag any person, vehicle, boat, tree, bench, or prop · [Esc] Done
        </div>
      )}

      {/* Active Drawer Tray: Events */}
      {openDrawer === 'events' && (
        <div
          role="region"
          aria-label="Campus events"
          className="cp-card pointer-events-auto rounded-3xl px-3 py-2 flex items-center gap-1.5 flex-wrap justify-center"
        >
          {EVENTS.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => onTriggerEvent(ev.id)}
              className={`px-3 py-1 rounded-full text-xs font-display font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeEvent === ev.id ? 'cp-btn-yellow' : 'cp-btn-ice'
              }`}
            >
              {ev.emoji} {ev.label}
            </button>
          ))}
        </div>
      )}

      {/* Active Drawer Tray: Build */}
      {openDrawer === 'build' && (
        <div
          role="region"
          aria-label="Campus builder palette"
          className="cp-card pointer-events-auto rounded-3xl p-3 flex flex-col items-center gap-2 max-w-[94vw]"
        >
          {isBuildActive && (
            <div className="text-[11px] font-extrabold text-[#005BB5] bg-[#D6EEFF] border-2 border-[#004A94]/30 px-3 py-0.5 rounded-full">
              {demolishMode
                ? 'Click any placed piece on campus to remove it'
                : 'Click campus lawn to place · [R] Rotate · [Esc] Done'}
            </div>
          )}

          <div className="flex items-stretch gap-2 overflow-x-auto max-w-full pb-1 px-0.5">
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
                    active ? 'cp-btn-yellow -translate-y-0.5' : 'cp-btn-ice'
                  }`}
                >
                  <div className="w-12 h-11 rounded-xl bg-white border-2 border-[#004A94]/40 flex items-center justify-center p-0.5">
                    <BuildItemThumbnail type={item.type} />
                  </div>
                  <span className="text-[11px] font-extrabold leading-tight text-center truncate w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-center w-full pt-1.5 border-t-2 border-[#004A94]/15">
            <div
              role="tablist"
              aria-label="Build categories"
              className="flex items-center gap-1 flex-wrap justify-center rounded-full bg-[#CBEBFF] border-2 border-[#004A94] p-0.5"
            >
              {BUILD_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={buildCategory === cat.id}
                  onClick={() => setBuildCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                    buildCategory === cat.id
                      ? 'cp-btn-blue'
                      : 'text-[#072B52] hover:bg-white/70'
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
                className="cp-btn-ice flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3 h-3" />
                <span>{buildRotationDeg}°</span>
              </button>

              <button
                type="button"
                onClick={onToggleDemolish}
                aria-label="Toggle demolish mode for placed items"
                aria-pressed={demolishMode}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-all ${
                  demolishMode ? 'cp-btn-red' : 'cp-btn-ice'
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
                  className="cp-btn-ice p-1.5 rounded-full cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Classic Club Penguin Glossy Blue Bottom Bar (Free Mode: Pure Sandbox Tools + Chat) */}
      <div className="cp-dock-bar pointer-events-auto flex w-[calc(100vw-16px)] max-w-[calc(100vw-16px)] items-center justify-center gap-1.5 rounded-full px-2 py-1 flex-wrap sm:w-[490px]">
        <CampusChatBox
          chats={chats}
          localPlayerId={localPlayerId}
          onSendChat={onSendChat}
          modalBlocking={modalBlocking}
          canQuickEmote={false}
          docked
          alwaysShowInput
          placeholder="Chat in Free Mode..."
          themeTokens={themeTokens}
        />

        <div className="flex items-center gap-1.5 flex-wrap justify-center">
          <button
            type="button"
            onClick={() => toggleDrawer('events')}
            aria-expanded={openDrawer === 'events'}
            aria-label="Campus events"
            title="Campus events"
            className={`flex items-center justify-center px-2.5 py-1 rounded-full text-xs font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
              openDrawer === 'events' ? 'cp-btn-yellow' : 'cp-btn-ice'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="sr-only">Events</span>
          </button>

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
            title="Move mode"
            className={`flex items-center justify-center px-2.5 py-1 rounded-full text-xs font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
              moveMode ? 'cp-btn-yellow' : 'cp-btn-ice'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span className="sr-only">Move</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('build')}
            aria-expanded={openDrawer === 'build'}
            aria-label="Open build palette"
            title="Build"
            className={`flex items-center justify-center px-2.5 py-1 rounded-full text-xs font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
              openDrawer === 'build' || isBuildActive ? 'cp-btn-yellow' : 'cp-btn-ice'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span className="sr-only">Build{builtCount > 0 ? ` (${builtCount})` : ''}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
