import React from 'react';
import {
  Coins,
  FastForward,
  Feather,
  Hammer,
  Package,
} from 'lucide-react';
import { BUILD_CATALOG } from '../sim/buildCatalog';
import type {
  BuiltItemType,
  HumanChatEntry,
  HumanPlayerState,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { CampusChatBox } from './CampusChatBox';

interface PlayModeControlsProps {
  player: HumanPlayerState;
  modalBlocking?: boolean;
  activeQueueLabel?: string | null;
  onCancelQueue?: () => void;
  onSkipArrival?: () => void;
  onExitActivity?: () => void;
  onToggleFlight: () => void;
  onSelectHeldBuildItem: (item: BuiltItemType | null) => void;
  onPlaceHeldItem: () => void;
  chats: HumanChatEntry[];
  onSendChat: (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => void;
  onChatFocusChange?: (focused: boolean) => void;
  nearbyNpcName?: string | null;
  playerNok?: number;
  themeTokens: CampusThemeTokens;
}

/**
 * Iconic Club Penguin Bottom Blue Dock Bar for Play Mode:
 * - Always-ready rounded white chat input ([Enter] to chat with nearby paused NPCs via fast Gemini AI)
 * - Quick comic emotes + NOK coin counter badge
 * - Left-click entity = inspect stats | Left-click ground = walk | Right-click entity = animated action wheel
 * - Zero [E] interact prompts, zero 1st-person controls!
 */
export const PlayModeControls: React.FC<PlayModeControlsProps> = ({
  player,
  modalBlocking = false,
  activeQueueLabel,
  onCancelQueue,
  onSkipArrival,
  onExitActivity,
  onToggleFlight,
  onSelectHeldBuildItem,
  onPlaceHeldItem,
  chats,
  onSendChat,
  onChatFocusChange,
  nearbyNpcName,
  playerNok,
  themeTokens,
}) => {
  const heldBuildItem = player.heldBuildItem || null;
  const exitActivityLabel =
    player.activity === 'driving_car'
      ? 'Exit Car'
      : player.activity === 'riding_bus'
        ? 'Get Off Bus'
        : player.activity === 'riding_bike'
          ? 'Get Off Bike'
          : player.activity === 'sitting'
            ? 'Stand Up'
            : null;

  return (
    <div
      data-testid="bottom-bar"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="fixed bottom-8 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 w-max max-w-[96vw]"
    >
      {/* Fast Skip Ride pill only during the 3-second arrival car */}
      {player.activity === 'arriving_car' && onSkipArrival && (
        <button
          type="button"
          onClick={onSkipArrival}
          className="cp-btn-yellow pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-display font-bold cursor-pointer"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>Skip Arrival Ride</span>
        </button>
      )}

      {/* Clickable Exit Vehicle / Stand Up pill (replaces [E] key cleanly) */}
      {exitActivityLabel && onExitActivity && (
        <button
          type="button"
          onClick={onExitActivity}
          data-testid="btn-exit-activity"
          className="cp-btn-red pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-display font-bold cursor-pointer"
        >
          <span>{exitActivityLabel}</span>
        </button>
      )}

      {/* Active Queue Pill (only visible while walking to a right-click action) */}
      {activeQueueLabel && (
        <button
          type="button"
          onClick={onCancelQueue}
          title="Click to cancel action"
          className="cp-btn-blue pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-extrabold cursor-pointer"
        >
          <span className="h-2 w-2 rounded-full bg-[#FFE45E] animate-pulse" />
          <span>{activeQueueLabel}</span>
          <span className="text-[10px] opacity-85 ml-0.5">✕</span>
        </button>
      )}

      {/* Classic Club Penguin Glossy Blue Bottom Bar */}
      <div className="cp-dock-bar pointer-events-auto flex w-[300px] max-w-[calc(100vw-16px)] items-center justify-center gap-1.5 rounded-full px-2.5 py-1 flex-wrap sm:w-[500px]">
        <CampusChatBox
          chats={chats}
          localPlayerId={player.playerId}
          onSendChat={onSendChat}
          onFocusChange={onChatFocusChange}
          modalBlocking={modalBlocking}
          canQuickEmote={true}
          docked
          alwaysShowInput
          placeholder={
            nearbyNpcName
              ? `Chat with ${nearbyNpcName} [Enter]...`
              : 'Press Enter to chat with anyone nearby...'
          }
          themeTokens={themeTokens}
        />

        {typeof playerNok === 'number' && (
          <span
            data-testid="hud-nok-wallet"
            className="cp-btn-yellow flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-display font-bold whitespace-nowrap"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>{playerNok} kr</span>
          </span>
        )}

        {/* God Mode Hand Builder (only if Golden Dumpling unlocked) */}
        {player.godModeActive && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleFlight}
              aria-pressed={Boolean(player.isFlying)}
              aria-label="Toggle God Mode flight"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                player.isFlying ? 'cp-btn-yellow' : 'cp-btn-ice'
              }`}
            >
              <Feather className="w-3 h-3" />
              <span>{player.isFlying ? 'Flying' : 'Fly'}</span>
            </button>

            <label className="flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-white shrink-0" />
              <select
                aria-label="Select item to hold in hand"
                value={heldBuildItem || ''}
                onChange={(e) =>
                  onSelectHeldBuildItem((e.target.value || null) as BuiltItemType | null)
                }
                className="px-2 py-1 rounded-full bg-white border-2 border-[#003E7E] text-[#072B52] text-[11px] font-extrabold max-w-[110px] cursor-pointer"
              >
                <option value="">Empty</option>
                {BUILD_CATALOG.map((item) => (
                  <option key={item.type} value={item.type}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              disabled={!heldBuildItem}
              onClick={onPlaceHeldItem}
              aria-label="Place held item in front of character"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap ${
                heldBuildItem
                  ? 'cp-btn-yellow cursor-pointer'
                  : 'bg-white/40 border-2 border-[#003E7E]/40 text-white/70 cursor-not-allowed'
              }`}
            >
              <Hammer className="w-3 h-3" />
              <span>Place</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
