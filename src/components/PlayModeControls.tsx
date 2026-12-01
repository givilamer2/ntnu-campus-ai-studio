import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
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
  themeTokens: CampusThemeTokens;
}

export const PlayModeControls: React.FC<PlayModeControlsProps> = ({
  player,
  firstPersonMode,
  modalBlocking = false,
  nearestInteractable,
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
  themeTokens,
}) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const onJoystickMoveRef = useRef(onJoystickMove);
  onJoystickMoveRef.current = onJoystickMove;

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
    onJoystickMoveRef.current(normX, normZ);
  };

  const resetStick = useCallback(() => {
    activePointerRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickMoveRef.current(0, 0);
  }, []);

  // A modal opening (character setup, wardrobe, friends, admin) unmounts or covers the pad
  // mid-drag. Without this the last non-zero vector stays latched in App state and the
  // avatar keeps walking in that direction after the modal closes.
  useEffect(() => {
    if (modalBlocking) resetStick();
  }, [modalBlocking, resetStick]);

  // Safety net: if the pointer is released outside the pad (or the browser cancels the
  // gesture) the pad never sees pointerup, so listen globally while a drag is active.
  // Only the pointer that owns the stick may end it, so lifting a second finger that is
  // orbiting the camera does not cancel movement.
  useEffect(() => {
    const endDrag = (e: PointerEvent) => {
      if (activePointerRef.current !== null && e.pointerId === activePointerRef.current) {
        resetStick();
      }
    };
    const endAll = () => {
      if (activePointerRef.current !== null) resetStick();
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endAll);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      window.removeEventListener('blur', endAll);
    };
  }, [resetStick]);

  // Never leave a stale vector behind when the pad itself unmounts.
  useEffect(() => resetStick, [resetStick]);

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

      {/* Touch-only Virtual Movement Joystick (coarse/mobile screens only, keeps desktop strictly 3 bars) */}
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

      {/* BAR 3 — UNIFIED BOTTOM BAR: Docked Chat + Action Cluster + God Mode Hand Builder */}
      <div
        data-testid="bottom-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1.5 w-max max-w-[96vw]"
      >
        <div
          className={`pointer-events-auto flex flex-col items-center gap-1.5 rounded-2xl ${themeTokens.surface} ${themeTokens.border} ${themeTokens.shadow} ${themeTokens.ink} p-1.5`}
        >
          <CampusChatBox
            chats={chats}
            onSendChat={onSendChat}
            modalBlocking={modalBlocking}
            canQuickEmote={true}
            docked
            placeholder="Chat with players & students nearby..."
            themeTokens={themeTokens}
          />

          <div
            data-testid="play-action-cluster"
            className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-center"
          >
            <button
              type="button"
              onClick={onInteract}
              disabled={!nearestInteractable}
              aria-label={nearestInteractable ? nearestInteractable.actionLabel : 'Interact'}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition-all max-w-[260px] whitespace-nowrap ${
                nearestInteractable
                  ? `${themeTokens.accentPrimary} cursor-pointer hover:brightness-105 active:translate-y-[1px]`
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
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition-all whitespace-nowrap ${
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
              className={`flex items-center gap-1 px-2 py-1 rounded-xl ${themeTokens.surfaceAlt} ${themeTokens.border} ${themeTokens.surfaceHover} text-[11px] font-extrabold cursor-pointer active:scale-95 transition-transform whitespace-nowrap`}
            >
              <ArrowUp className="w-3 h-3" />
              <span>{player.isFlying ? 'Rise [Space]' : 'Jump'}</span>
            </button>

            {player.godModeActive && (
              <>
                <div className={`h-4 w-px ${themeTokens.divider}`} aria-hidden="true" />

                <button
                  type="button"
                  onClick={onToggleFlight}
                  aria-pressed={Boolean(player.isFlying)}
                  aria-label="Toggle God Mode flight"
                  className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-colors ${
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
                    className={`px-1.5 py-0.5 rounded-lg ${themeTokens.surfaceAlt} ${themeTokens.border} text-[11px] font-extrabold max-w-[115px] cursor-pointer`}
                  >
                    <option value="">Empty Hand</option>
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
                  className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition-all ${
                    heldBuildItem
                      ? `${themeTokens.accentSecondary} cursor-pointer hover:brightness-105`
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
      </div>
    </>
  );
};
