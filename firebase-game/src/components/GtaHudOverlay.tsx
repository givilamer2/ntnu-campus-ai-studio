import React from 'react';
import { ShieldAlert, Siren, Star } from 'lucide-react';
import type { GtaState } from '../sim/gtaSystem';

interface GtaHudOverlayProps {
  gta: GtaState;
  playerNok: number;
  onPayBribe: () => void;
}

/**
 * Minimal real-world GTA Wanted Stars HUD:
 * Completely hidden when wantedStars === 0 and no Busted/Escaped banner is active!
 * Campus pranks & mischief happen directly in-world via the Sims Pie Menu on people, cars, and objects.
 */
export const GtaHudOverlay: React.FC<GtaHudOverlayProps> = ({
  gta,
  playerNok,
  onPayBribe,
}) => {
  const hasStars = gta.wantedStars > 0;
  const showBanner = gta.status === 'busted' || gta.status === 'escaped';

  if (!hasStars && !showBanner) return null;

  const bribeCost = Math.max(90, gta.wantedStars * 95);

  return (
    <>
      {showBanner && (
        <div
          className="fixed inset-x-0 top-48 sm:top-20 z-40 flex justify-center pointer-events-none px-4"
          data-testid="gta-status-banner"
        >
          <div
            className={`rounded-2xl border-2 px-6 py-3 shadow-2xl text-center backdrop-blur-md ${
              gta.status === 'busted'
                ? 'bg-rose-950/90 border-rose-400 text-rose-100'
                : 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
            }`}
          >
            <div className="text-2xl font-black tracking-widest uppercase">
              {gta.status === 'busted' ? '🚨 BUSTED!' : '😎 ESCAPED!'}
            </div>
            <div className="text-xs font-bold mt-1 text-white/90">
              {gta.status === 'busted'
                ? `Campus Security escorted you back to Ankeret • Fine -${gta.bustedFineNok} NOK`
                : `Lost Campus Security! +${gta.escapeBonusNok} NOK • Street Cred Boost!`}
            </div>
          </div>
        </div>
      )}

      {hasStars && (
        <div
          className="fixed top-48 sm:top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex flex-col items-center"
          data-testid="gta-wanted-hud"
        >
          <div className="rounded-2xl border border-rose-500/70 bg-[#1a1119]/95 px-3 py-1.5 text-white shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <Siren className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
              <div className="flex items-center gap-0.5" aria-label={`Wanted level ${gta.wantedStars} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`w-4 h-4 transition ${
                      n <= gta.wantedStars
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-600'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[10px] font-bold text-rose-200 max-w-[150px] truncate">
                {gta.lastInfraction || 'Security pursuit!'}
              </span>
              {gta.status === 'chased' && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-300">
                  <ShieldAlert className="w-3 h-3" /> {Math.ceil(gta.heatDecayTimer)}s
                </span>
              )}
              <button
                type="button"
                disabled={playerNok < bribeCost}
                onClick={onPayBribe}
                className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-[10px] cursor-pointer transition"
              >
                Pay {bribeCost} kr
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
