import React from 'react';
import {
  Flame,
  Fuel,
  Gauge,
  Navigation,
  Package,
  RefreshCw,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  getGearLabel,
  type ActiveDeliveryState,
  type CarTuningConfig,
  type DrivingTelemetry,
} from '../sim/drivingPhysics';

interface DrivingHUDProps {
  telemetry: DrivingTelemetry;
  tuning: CarTuningConfig;
  activeDelivery: ActiveDeliveryState | null;
  playerX: number;
  playerZ: number;
  onShiftGear: (delta: 1 | -1) => void;
  onToggleTransmission: () => void;
  onHonk: () => void;
  onOpenGarage: () => void;
  onCancelDelivery: () => void;
  onExitVehicle: () => void;
}

export const DrivingHUD: React.FC<DrivingHUDProps> = ({
  telemetry,
  tuning,
  activeDelivery,
  playerX,
  playerZ,
  onShiftGear,
  onToggleTransmission,
  onHonk,
  onOpenGarage,
  onCancelDelivery,
  onExitVehicle,
}) => {
  const rpmPct = Math.min(100, Math.max(4, ((telemetry.rpm - 780) / (7800 - 780)) * 100));
  const gearText = getGearLabel(telemetry.gear);

  // Delivery GPS target calculation
  let deliveryDist = 0;
  let deliveryTargetLabel = '';
  if (activeDelivery) {
    const tx =
      activeDelivery.phase === 'to_pickup'
        ? activeDelivery.route.pickupX
        : activeDelivery.route.dropoffX;
    const tz =
      activeDelivery.phase === 'to_pickup'
        ? activeDelivery.route.pickupZ
        : activeDelivery.route.dropoffZ;
    deliveryDist = Math.round(Math.hypot(tx - playerX, tz - playerZ));
    deliveryTargetLabel =
      activeDelivery.phase === 'to_pickup'
        ? `Pickup: ${activeDelivery.route.fromLabel}`
        : `Dropoff: ${activeDelivery.route.toLabel}`;
  }

  return (
    <>
      {/* Top-center Euro Truck Campus Freight GPS Banner */}
      {activeDelivery && (
        <div
          className="fixed top-48 sm:top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-[min(92vw,460px)] bg-[#101827]/95 border-2 border-amber-400/70 rounded-2xl px-4 py-2.5 shadow-xl text-white"
          data-testid="delivery-gps-banner"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                <Package className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 truncate">
                  {activeDelivery.route.title} • {activeDelivery.route.basePayoutNok} NOK
                </div>
                <div className="text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                  <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">{deliveryTargetLabel}</span>
                  <span className="text-sky-300 font-extrabold shrink-0">({deliveryDist}m)</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelDelivery}
              aria-label="Cancel freight delivery"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/30 text-slate-300 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-3 text-[11px]">
            <div>
              <div className="flex justify-between text-slate-300 font-semibold">
                <span>Cargo Integrity</span>
                <span className={activeDelivery.integrity < 50 ? 'text-rose-400' : 'text-emerald-300'}>
                  {Math.round(activeDelivery.integrity)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1">
                <div
                  className={`h-full transition-all ${
                    activeDelivery.integrity < 50 ? 'bg-rose-500' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, activeDelivery.integrity))}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-300 font-semibold">
                <span>Time Left</span>
                <span className={activeDelivery.timeRemainingSec < 15 ? 'text-rose-400 animate-pulse' : 'text-amber-300'}>
                  {Math.ceil(activeDelivery.timeRemainingSec)}s
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1">
                <div
                  className={`h-full transition-all ${
                    activeDelivery.timeRemainingSec < 15 ? 'bg-rose-500' : 'bg-amber-400'
                  }`}
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (activeDelivery.timeRemainingSec / activeDelivery.route.timeLimitSec) * 100),
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-right Racing / Truck Telemetry Cluster */}
      <div
        className="fixed bottom-32 sm:bottom-4 right-3 sm:right-4 z-30 pointer-events-auto w-[min(92vw,310px)] bg-[#0d1421]/95 border border-sky-400/40 rounded-2xl p-3.5 shadow-2xl text-white select-none"
        data-testid="driving-hud"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Gauge className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-extrabold tracking-wide truncate">{tuning.name}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTransmission}
              aria-label="Toggle automatic or manual transmission"
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border transition ${
                telemetry.transmission === 'manual'
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-sky-500/20 border-sky-400/50 text-sky-200 hover:bg-sky-500/30'
              }`}
            >
              {telemetry.transmission === 'manual' ? 'Manual 5-Spd' : 'Auto'}
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              aria-label="Open Car Garage and Pimp My Car"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-sky-500/30 text-sky-200 transition"
              title="Garage [G]"
            >
              <Wrench className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* RPM Tachometer Bar */}
        <div className="mb-2.5">
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 mb-1">
            <span>RPM {Math.round(telemetry.rpm)}</span>
            <div className="flex items-center gap-1.5">
              {telemetry.drifting && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black">DRIFT</span>
              )}
              {telemetry.boosting && (
                <span className="px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950 font-black">NITRO</span>
              )}
              {telemetry.stalling && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white font-black">SHIFT DOWN!</span>
              )}
              {telemetry.redline && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-black animate-pulse">REDLINE</span>
              )}
            </div>
          </div>
          <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden flex">
            <div
              className={`h-full transition-all duration-75 ${
                telemetry.redline
                  ? 'bg-rose-500'
                  : rpmPct > 70
                    ? 'bg-amber-400'
                    : 'bg-sky-400'
              }`}
              style={{ width: `${rpmPct}%` }}
            />
          </div>
        </div>

        {/* Speedometer + Gear Shifter */}
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-4xl font-black tabular-nums leading-none text-white">
              {telemetry.speedKmh}
            </span>
            <span className="text-[11px] font-bold uppercase text-slate-400">km/h</span>
          </div>

          <div className="flex items-center gap-1.5">
            {telemetry.transmission === 'manual' && (
              <button
                type="button"
                onClick={() => onShiftGear(-1)}
                aria-label="Shift gear down"
                className="w-7 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 font-black text-sm text-amber-300 transition"
                title="Downshift [Q]"
              >
                −
              </button>
            )}
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-xl border-2 ${
                telemetry.gear === -1
                  ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                  : telemetry.gear === 0
                    ? 'bg-slate-700/70 border-slate-500 text-slate-200'
                    : telemetry.redline
                      ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                      : 'bg-sky-500/20 border-sky-400 text-sky-200'
              }`}
            >
              {gearText}
            </div>
            {telemetry.transmission === 'manual' && (
              <button
                type="button"
                onClick={() => onShiftGear(1)}
                aria-label="Shift gear up"
                className="w-7 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 font-black text-sm text-emerald-300 transition"
                title="Upshift [X]"
              >
                +
              </button>
            )}
          </div>
        </div>

        {/* Fuel + Nitrous Bars */}
        <div className="grid grid-cols-2 gap-2.5 mb-2.5 text-[10px] font-bold">
          <div>
            <div className="flex items-center justify-between text-slate-300 mb-0.5">
              <span className="flex items-center gap-1">
                <Fuel className="w-3 h-3 text-amber-300" /> Fuel
              </span>
              <span className={telemetry.fuel < 15 ? 'text-rose-400' : 'text-slate-200'}>
                {Math.round(telemetry.fuel)}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full ${telemetry.fuel < 15 ? 'bg-rose-500' : 'bg-amber-400'}`}
                style={{ width: `${Math.round(telemetry.fuel)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-slate-300 mb-0.5">
              <span className="flex items-center gap-1">
                <Flame className="w-3 h-3 text-cyan-300" /> Nitro
              </span>
              <span className="text-cyan-200">{Math.round(telemetry.nitrous)}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-cyan-400"
                style={{ width: `${Math.round(telemetry.nitrous)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Quick Controls & Key Legend */}
        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onHonk}
            className="flex-1 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1 transition"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-300" /> Horn [H]
          </button>
          <button
            type="button"
            onClick={onExitVehicle}
            className="flex-1 py-1.5 px-2 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-[11px] font-bold text-white flex items-center justify-center gap-1 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Exit [E]
          </button>
        </div>

        <div className="mt-1.5 text-[10px] text-slate-400 text-center leading-tight">
          WASD Drive • Space Drift • Shift Nitro
          {telemetry.transmission === 'manual' ? ' • Q/X or 1-5 Gears' : ' • G Garage'}
        </div>
      </div>
    </>
  );
};
