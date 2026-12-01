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
    'bg-[#F7F1E6] border-[#7E6B59]/50 text-[#31261E] shadow-[0_1px_3px_rgba(49,38,30,0.16)] hover:bg-[#EFE6D8]',
  romance:
    'bg-[#F6E0DC] border-[#B77A75]/70 text-[#5C2E2B] shadow-[0_1px_3px_rgba(49,38,30,0.14)] hover:bg-[#F1D3CE]',
  chaos:
    'bg-[#F3D3D0] border-[#B05A50]/70 text-[#6B241C] shadow-[0_1px_3px_rgba(49,38,30,0.14)] hover:bg-[#EDC4C0]',
  money:
    'bg-[#F5DEA8] border-[#B07A2B]/70 text-[#4A320A] shadow-[0_1px_3px_rgba(49,38,30,0.14)] hover:bg-[#F0D494]',
  drive:
    'bg-[#D6E8E6] border-[#4F8C90]/70 text-[#1F4548] shadow-[0_1px_3px_rgba(49,38,30,0.14)] hover:bg-[#C9E0DE]',
  arcade:
    'bg-[#E3DDEE] border-[#7E6AA8]/70 text-[#3A2D58] shadow-[0_1px_3px_rgba(49,38,30,0.14)] hover:bg-[#D9D1E7]',
};

/**
 * Nordic Oat-styled Animated Radial Action Menu opened on Right-Click (or long-press on touch).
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
          className="cp-card absolute inset-x-2 bottom-2 max-h-[65vh] overflow-hidden rounded-3xl p-3 text-[#31261E] shadow-2xl"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-bold leading-tight">
                {menu.title}
              </h3>
              {menu.subtitle && (
                <p className="mt-0.5 truncate text-[10px] font-extrabold text-[#6B5849]">
                  {menu.subtitle.replace('Press [Enter] to Chat', 'Tap Chat to talk')}
                </p>
              )}
              {menu.badge && (
                <span className="mt-1 inline-flex rounded-full border border-[#8E5B15]/50 bg-[#F3D9A5] px-2 py-0.5 text-[9px] font-black text-[#4A320A]">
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
                className={`flex min-w-0 items-center gap-1.5 rounded-2xl border px-2.5 py-2 text-left text-[11px] font-extrabold leading-tight transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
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
              stroke="#7E6B59"
              strokeWidth="3"
              strokeDasharray="4 4"
              strokeOpacity="0.45"
            />
          );
        })}
      </svg>

      {/* Center Target Hub (Nordic Oat badge) */}
      <div
        style={{ left: cx, top: cy }}
        className="cp-pie-hub-anim cp-dock-bar absolute flex flex-col items-center justify-center rounded-full px-4 py-2 text-center min-w-[114px] max-w-[168px]"
      >
        <div className="flex items-center gap-1.5 max-w-full">
          <span className="font-display truncate text-xs font-bold text-[#31261E] leading-tight">
            {menu.title}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close action wheel"
            className="rounded-full bg-[#31261E]/10 hover:bg-[#31261E]/20 p-0.5 text-[#31261E] cursor-pointer shrink-0 transition"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        {menu.subtitle && (
          <span className="truncate max-w-full text-[9px] font-extrabold text-[#6B5849] leading-tight mt-0.5">
            {menu.subtitle}
          </span>
        )}
        {menu.badge && (
          <span className="mt-1 rounded-full bg-[#F3D9A5] border border-[#8E5B15]/50 px-2 py-0.2 text-[9px] font-black text-[#4A320A]">
            {menu.badge}
          </span>
        )}
      </div>

      {/* Radiating Nordic Oat Action Petals */}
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
            className={`cp-pie-petal-anim absolute flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-transform hover:scale-108 active:scale-95 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${accentCls}`}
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
