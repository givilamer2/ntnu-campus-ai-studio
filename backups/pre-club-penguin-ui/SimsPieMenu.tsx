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
  default: 'border-white/25 bg-[#141c2b]/95 text-slate-100 hover:border-emerald-400 hover:bg-[#1b273c]',
  romance: 'border-pink-400/50 bg-[#2a1527]/95 text-pink-100 hover:border-pink-300 hover:bg-[#3a1c36]',
  chaos: 'border-rose-500/50 bg-[#2b1319]/95 text-rose-100 hover:border-rose-400 hover:bg-[#3e1a22]',
  money: 'border-emerald-400/50 bg-[#102821]/95 text-emerald-100 hover:border-emerald-300 hover:bg-[#173a2f]',
  drive: 'border-sky-400/50 bg-[#112336]/95 text-sky-100 hover:border-sky-300 hover:bg-[#17324d]',
  arcade: 'border-indigo-400/50 bg-[#1a1838]/95 text-indigo-100 hover:border-indigo-300 hover:bg-[#25224f]',
};

/**
 * The Sims-inspired Radial Pie Context Menu anchored directly at the clicked 3D person or object.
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
  const marginX = Math.min(200, vw * 0.34);
  const marginY = Math.min(155, vh * 0.28);
  const cx = Math.max(marginX, Math.min(vw - marginX, menu.screenX));
  const cy = Math.max(marginY, Math.min(vh - marginY, menu.screenY));

  const count = menu.actions.length;
  const radiusX = count <= 3 ? 112 : count <= 5 ? 128 : 142;
  const radiusY = count <= 3 ? 72 : count <= 5 ? 88 : 102;

  return (
    <div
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
      {/* Center Target Hub */}
      <div
        style={{ left: cx, top: cy }}
        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-full border-2 border-emerald-400/80 bg-[#0e1522]/95 px-3.5 py-2 text-center shadow-2xl backdrop-blur-md min-w-[108px] max-w-[155px]"
      >
        <div className="flex items-center gap-1 max-w-full">
          <span className="truncate text-[11px] font-black text-white leading-tight">{menu.title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close interaction wheel"
            className="rounded-full p-0.5 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        {menu.subtitle && (
          <span className="truncate max-w-full text-[9px] font-bold text-emerald-300 leading-tight mt-0.5">
            {menu.subtitle}
          </span>
        )}
        {menu.badge && (
          <span className="mt-0.5 rounded bg-amber-400/20 px-1.5 py-0.2 text-[9px] font-black text-amber-300">
            {menu.badge}
          </span>
        )}
      </div>

      {/* Radiating Sims Action Petals */}
      {menu.actions.map((action, idx) => {
        const angle = -Math.PI / 2 + (idx / Math.max(1, count)) * Math.PI * 2;
        const ax = cx + Math.cos(angle) * radiusX;
        const ay = cy + Math.sin(angle) * radiusY;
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
            style={{ left: ax, top: ay }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-[11px] font-extrabold shadow-xl backdrop-blur-md transition-transform hover:scale-105 active:scale-95 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${accentCls}`}
          >
            <span aria-hidden="true" className="text-xs leading-none">
              {action.emoji}
            </span>
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
};
