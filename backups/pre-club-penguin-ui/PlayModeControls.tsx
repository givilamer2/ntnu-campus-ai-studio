import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Coins,
  FastForward,
  Feather,
  Hammer,
  Hand,
  Package,
  Zap,
} from 'lucide-react';
import { BUILD_CATALOG } from '../sim/buildCatalog';
import type { PlayerInteractableInfo } from '../sim/campusEngine';
import type {
  BuiltItemType,
  HumanChatEntry,
  HumanPlayerState,
} from '../sim/types';
import type { CampusThemeTokens } from '../theme';
import { CampusChatBox } from './CampusChatBox';

interface PlayModeControlsProps {
  player: HumanPlayerState;
  firstPersonMode: boolean;
  pointerLocked?: boolean;
  pointerCaptureWanted?: boolean;
  modalBlocking?: boolean;
  nearestInteractable: PlayerInteractableInfo | null;
  activeQueueLabel?: string | null;
  onCancelQueue?: () => void;
  onSkipArrival?: () => void;
  onInteract: () => void;
  onJump: () => void;
  sprintActive: boolean;
  onToggleSprint: () => void;
  onToggleFlight: () => void;
  onSelectHeldBuildItem: (item: BuiltItemType | null) => void;
  onPlaceHeldItem: () => void;
  onJoystickMove: (moveX: number, moveZ: number) => void;
  chats: HumanChatEntry[];
  onSendChat: (msg: string, audioDataUrl?: string | null, audioDurationMs?: number) => void;
  playerNok?: number;
  themeTokens: CampusThemeTokens;
}

/**
 * Play Mode Controls:
 * - 3rd-Person (The Sims style): Ultra-minimal HUD — just docked Chat + NOK wallet + live action queue pill.
 *   Everything else is done by clicking/tapping directly on the 3D ground, students, cars, vending machines, arcade, and buildings!
 * - 1st-Person POV ([F5]): Preserves full FPS crosshair, touch joystick, [E] Interact, Sprint, Jump & God Mode hand builder.
 */
export const PlayModeControls: React.FC<PlayModeControlsProps> = ({
  player,
  firstPersonMode,
  modalBlocking = false,
  nearestInteractable,
  activeQueueLabel,
  onCancelQueue,
  onSkipArrival,
  onInteract,
  onJump,
  sprintActive,
  onToggleSprint,
  onToggleFlight,
  onSelectHeldBuildItem,
  onPlaceHeldItem,
  onJoystickMove,
  chats,
  onSendChat,
  playerNok,
  themeTokens,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.36;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxR && dist > 0 ? maxR / dist : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;

    setKnobOffset({ x: clampedX, y: clampedY });
    const normX = Math.max(-1, Math.min(1, clampedX / maxR));
    const normZ = Math.max(-1, Math.min(1, -clampedY / maxR));
    onJoystickMove(normX, normZ);
  };

  const resetStick = () => {
    activePointerRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  };

  const heldBuildItem = player.heldBuildItem || null;

  return (
    <>
      {firstPersonMode && (
        <div
          data-testid="fpv-crosshair"
          aria-hidden="true"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none flex items-center justify-center w-6 h-6"
        >
          <span className="absolute w-4 h-0.5 rounded-full bg-white shadow-[0_0_2px_rgba(0,0,0,0.85)]" />
          <span className="absolute w-0.5 h-4 rounded-full bg-white shadow-[0_0_2px_rgba(0,0,0,0.85)]" />
        </div>
      )}

      {/* Touch joystick ONLY in 1st-Person POV on coarse touch devices (3rd-person uses Sims tap-to-walk!) */}
      {firstPersonMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="fixed bottom-24 left-2 z-20 p-2 touch-none select-none pointer-events-auto hidden [@media(pointer:coarse)]:block"
        >
          <div
            ref={padRef}
            role="application"
            aria-label="Virtual movement joystick"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              activePointerRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore pointer capture fallback
              }
              updateStickFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              e.stopPropagation();
              if (activePointerRef.current !== e.pointerId) return;
              updateStickFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (activePointerRef.current !== e.pointerId) return;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              resetStick();
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              resetStick();
            }}
            className={`relative w-20 h-20 rounded-full ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} touch-none select-none flex items-center justify-center cursor-grab active:cursor-grabbing`}
          >
            <div className="w-12 h-12 rounded-full border border-dashed border-current/20 pointer-events-none" />
            <div
              className={`absolute w-8 h-8 rounded-full ${themeTokens.accentSecondary} shadow-md pointer-events-none transition-transform duration-75`}
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
            />
          </div>
        </div>
      )}

      {/* MINIMAL BOTTOM BAR */}
      <div
        data-testid="bottom-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 w-max max-w-[94vw]"
      >
        {/* Fast Skip Ride pill only during the 3-second arrival car */}
        {player.activity === 'arriving_car' && onSkipArrival && (
          <button
            type="button"
            onClick={onSkipArrival}
            className={`pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold shadow-lg cursor-pointer ${themeTokens.accentPrimary}`}
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>Skip Arrival Ride</span>
          </button>
        )}

        {/* Active Sims Queue Pill (only visible while walking to an interaction) */}
        {!firstPersonMode && activeQueueLabel && (
          <button
            type="button"
            onClick={onCancelQueue}
            title="Click to cancel action"
            className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-emerald-400/60 bg-[#0f172a]/90 px-3 py-1 text-[11px] font-bold text-emerald-200 shadow-lg backdrop-blur-sm hover:bg-rose-950/90 hover:text-rose-200 cursor-pointer transition"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{activeQueueLabel}</span>
            <span className="text-[10px] opacity-60">✕</span>
          </button>
        )}

        <div
          className={`pointer-events-auto flex items-center gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} px-2 py-1.5 flex-wrap justify-center`}
        >
          <CampusChatBox
            chats={chats}
            onSendChat={onSendChat}
            modalBlocking={modalBlocking}
            canQuickEmote={true}
            docked
            placeholder="Talk to anyone nearby [Enter]..."
            themeTokens={themeTokens}
          />

          {typeof playerNok === 'number' && (
            <span
              data-testid="hud-nok-wallet"
              className="flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-800 dark:text-amber-300 text-[11px] font-black whitespace-nowrap"
            >
              <Coins className="w-3 h-3 text-amber-600 dark:text-amber-300" />
              <span>{playerNok} kr</span>
            </span>
          )}

          {/* 1st-Person POV keeps full FPS controls ([E] Interact, Sprint, Jump) */}
          {firstPersonMode && (
            <div
              data-testid="play-action-cluster"
              className="flex items-center gap-1 flex-wrap justify-center"
            >
              <button
                type="button"
                onClick={onInteract}
                disabled={!nearestInteractable}
                aria-label={nearestInteractable ? nearestInteractable.actionLabel : 'Interact'}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition-all max-w-[240px] whitespace-nowrap ${
                  nearestInteractable
                    ? `${themeTokens.accentPrimary} cursor-pointer hover:brightness-105`
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.inkMuted} opacity-65 cursor-default`
                }`}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {nearestInteractable ? nearestInteractable.actionLabel : 'Interact [E]'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleSprint}
                aria-pressed={sprintActive}
                aria-label="Toggle sprint speed"
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                  sprintActive
                    ? themeTokens.accentPrimary
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Zap className="w-3 h-3" />
                <span>Sprint</span>
              </button>

              <button
                type="button"
                onClick={onJump}
                aria-label="Jump"
                className={`flex items-center gap-1 px-2 py-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} text-[11px] font-extrabold cursor-pointer whitespace-nowrap`}
              >
                <ArrowUp className="w-3 h-3" />
                <span>{player.isFlying ? 'Rise [Space]' : 'Jump'}</span>
              </button>
            </div>
          )}

          {/* God Mode Hand Builder (only if Golden Dumpling unlocked) */}
          {player.godModeActive && (
            <>
              <button
                type="button"
                onClick={onToggleFlight}
                aria-pressed={Boolean(player.isFlying)}
                aria-label="Toggle God Mode flight"
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap ${
                  player.isFlying
                    ? 'bg-amber-500 text-white'
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover}`
                }`}
              >
                <Feather className="w-3 h-3" />
                <span>{player.isFlying ? 'Flying' : 'Fly'}</span>
              </button>

              <label className="flex items-center gap-1">
                <Package className={`w-3 h-3 ${themeTokens.accentSecondaryText} shrink-0`} />
                <select
                  aria-label="Select item to hold in hand"
                  value={heldBuildItem || ''}
                  onChange={(e) =>
                    onSelectHeldBuildItem((e.target.value || null) as BuiltItemType | null)
                  }
                  className={`px-1.5 py-0.5 rounded-lg ${themeTokens.surfaceAlt} ${themeTokens.border} text-[11px] font-extrabold max-w-[110px] cursor-pointer`}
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
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap ${
                  heldBuildItem
                    ? `${themeTokens.accentSecondary} cursor-pointer`
                    : `${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.inkMuted} opacity-50 cursor-not-allowed`
                }`}
              >
                <Hammer className="w-3 h-3" />
                <span>Place</span>
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
};
