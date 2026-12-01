import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface SimsPieAction {
  id: string;
  label: string;
  emoji: string;
  accent?: 'default' | 'romance' | 'chaos' | 'money' | 'drive' | 'arcade';
  disabled?: boolean;
  onSelect: () => void;
}

export interface SimsPieMenuState {
  screenX: number;
  screenY: number;
  title: string;
  subtitle?: string;
  badge?: string;
  actions: SimsPieAction[];
}

interface SimsPieMenuProps {
  menu: SimsPieMenuState | null;
  onClose: () => void;
}

const ACCENT_STYLES: Record<NonNullable<SimsPieAction['accent']>, string> = {
  default:
    'bg-gradient-to-b from-[#FFFFFF] to-[#CBEBFF] border-[#003E7E] text-[#072B52] shadow-[inset_0_2px_0_rgba(255,255,255,0.9),0_3px_0_#003E7E] hover:from-[#FFFFFF] hover:to-[#A8DCFF]',
  romance:
    'bg-gradient-to-b from-[#FF9AD5] to-[#EB4C9E] border-[#7E0F4B] text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.5),0_3px_0_#7E0F4B] hover:brightness-105',
  chaos:
    'bg-gradient-to-b from-[#FF7B85] to-[#DF2337] border-[#730B17] text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_3px_0_#730B17] hover:brightness-105',
  money:
    'bg-gradient-to-b from-[#FFE96B] to-[#FFB800] border-[#7A4A00] text-[#072B52] shadow-[inset_0_2px_0_rgba(255,255,255,0.72),0_3px_0_#7A4A00] hover:brightness-105',
  drive:
    'bg-gradient-to-b from-[#45C1FF] to-[#0078DB] border-[#00366E] text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.5),0_3px_0_#00366E] hover:brightness-105',
  arcade:
    'bg-gradient-to-b from-[#9E87FF] to-[#5B42E6] border-[#2C1B85] text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.5),0_3px_0_#2C1B85] hover:brightness-105',
};

/**
 * Club Penguin-styled Animated Radial Action Menu opened on Right-Click (or long-press on touch).
 * Physical world actions ONLY — chatting happens via [Enter] at the bottom bar!
 */
export const SimsPieMenu: React.FC<SimsPieMenuProps> = ({ menu, onClose }) => {
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, onClose]);

  if (!menu) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  // On phones a radial wheel wastes half the screen and is hard to hit.
  // Use a compact bottom sheet instead: entity info sits at the top, actions
  // below it. The same sheet is opened by tapping an entity in Play Mode.
  if (vw < 640) {
    return (
      <div
        data-testid="sims-pie-menu"
        className="fixed inset-0 z-40 pointer-events-auto"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="cp-card absolute inset-x-2 bottom-2 max-h-[65vh] overflow-hidden rounded-3xl p-3 text-[#072B52] shadow-2xl"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-bold leading-tight">
                {menu.title}
              </h3>
              {menu.subtitle && (
                <p className="mt-0.5 truncate text-[10px] font-extrabold text-[#0b5a86]/75">
                  {menu.subtitle.replace('Press [Enter] to Chat', 'Tap Chat to talk')}
                </p>
              )}
              {menu.badge && (
                <span className="mt-1 inline-flex rounded-full border border-[#7A4A00] bg-[#FFE45E] px-2 py-0.5 text-[9px] font-black">
                  {menu.badge}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close action menu"
              className="cp-btn-ice flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 grid max-h-[46vh] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
            {menu.actions.map((action) => (
              <button
                key={action.id}
                type="button"
                disabled={action.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  action.onSelect();
                }}
                className={`flex min-w-0 items-center gap-1.5 rounded-2xl border-2 px-2.5 py-2 text-left text-[11px] font-extrabold leading-tight transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                  ACCENT_STYLES[action.accent || 'default']
                }`}
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  {action.emoji}
                </span>
                <span className="font-display tracking-tight">{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const marginX = Math.min(205, vw * 0.34);
  const marginY = Math.min(160, vh * 0.28);
  const cx = Math.max(marginX, Math.min(vw - marginX, menu.screenX));
  const cy = Math.max(marginY, Math.min(vh - marginY, menu.screenY));

  const count = menu.actions.length;
  const radiusX = count <= 2 ? 108 : count <= 4 ? 124 : 138;
  const radiusY = count <= 2 ? 68 : count <= 4 ? 86 : 100;
  const animKey = `${menu.title}-${Math.round(menu.screenX)}-${Math.round(menu.screenY)}`;

  return (
    <div
      key={animKey}
      data-testid="sims-pie-menu"
      className="fixed inset-0 z-40 pointer-events-auto"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {/* Subtle connector spokes */}
      <svg
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none"
      >
        {menu.actions.map((action, idx) => {
          const angle = -Math.PI / 2 + (idx / Math.max(1, count)) * Math.PI * 2;
          const ax = cx + Math.cos(angle) * radiusX;
          const ay = cy + Math.sin(angle) * radiusY;
          return (
            <line
              key={action.id}
              x1={cx}
              y1={cy}
              x2={ax}
              y2={ay}
              stroke="#003E7E"
              strokeWidth="3"
              strokeDasharray="4 4"
              strokeOpacity="0.45"
            />
          );
        })}
      </svg>

      {/* Center Target Hub (Club Penguin glossy sky-blue badge) */}
      <div
        style={{ left: cx, top: cy }}
        className="cp-pie-hub-anim cp-dock-bar absolute flex flex-col items-center justify-center rounded-full px-4 py-2 text-center min-w-[114px] max-w-[168px]"
      >
        <div className="flex items-center gap-1.5 max-w-full">
          <span className="font-display truncate text-xs font-bold text-white drop-shadow-[0_1px_0_rgba(0,40,90,0.75)] leading-tight">
            {menu.title}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close action wheel"
            className="rounded-full bg-white/25 hover:bg-white/40 p-0.5 text-white cursor-pointer shrink-0 transition"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        {menu.subtitle && (
          <span className="truncate max-w-full text-[9px] font-extrabold text-[#DFF4FF] leading-tight mt-0.5">
            {menu.subtitle}
          </span>
        )}
        {menu.badge && (
          <span className="mt-1 rounded-full bg-[#FFE45E] border border-[#7A4A00] px-2 py-0.2 text-[9px] font-black text-[#072B52]">
            {menu.badge}
          </span>
        )}
      </div>

      {/* Radiating Animated Club Penguin Action Petals */}
      {menu.actions.map((action, idx) => {
        const angle = -Math.PI / 2 + (idx / Math.max(1, count)) * Math.PI * 2;
        const dx = Math.cos(angle) * radiusX;
        const dy = Math.sin(angle) * radiusY;
        const ax = cx + dx;
        const ay = cy + dy;
        const accentCls = ACCENT_STYLES[action.accent || 'default'];

        return (
          <button
            key={action.id}
            type="button"
            disabled={action.disabled}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              action.onSelect();
            }}
            style={
              {
                left: ax,
                top: ay,
                animationDelay: `${idx * 38}ms`,
                '--cp-from-x': `${-dx * 0.65}px`,
                '--cp-from-y': `${-dy * 0.65}px`,
              } as React.CSSProperties
            }
            className={`cp-pie-petal-anim absolute flex items-center gap-1.5 rounded-full border-[2.5px] px-3.5 py-1.5 text-xs font-extrabold transition-transform hover:scale-108 active:scale-95 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${accentCls}`}
          >
            <span aria-hidden="true" className="text-sm leading-none">
              {action.emoji}
            </span>
            <span className="font-display tracking-tight">{action.label}</span>
          </button>
        );
      })}
    </div>
  );
};
