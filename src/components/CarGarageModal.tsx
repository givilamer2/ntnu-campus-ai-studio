import React, { useState } from 'react';
import {
  Car,
  Fuel,
  Gauge,
  Navigation,
  Sparkles,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import {
  CAMPUS_DELIVERY_ROUTES,
  PAINT_SWATCHES,
  getCarPerformanceStats,
  type CarTuningConfig,
  type DrivingTelemetry,
  type RimStyle,
  type RoofModStyle,
  type SpoilerStyle,
  type TransmissionMode,
  type UnderglowColor,
} from '../sim/drivingPhysics';
import type { CampusGameplayState } from '../sim/gameplayStore';
import { soundFx } from '../services/soundFx';

interface CarGarageModalProps {
  gameplay: CampusGameplayState;
  telemetry: DrivingTelemetry;
  onClose: () => void;
  onSummonPersonalCar: () => void;
  onSetTransmission: (mode: TransmissionMode) => void;
  onRefuel: () => void;
  onBuyOrEquipPaint: (hex: string, price: number) => void;
  onBuyOrEquipVisual: (
    slot: 'spoiler' | 'underglow' | 'rims' | 'roofMod',
    value: string,
    price: number,
  ) => void;
  onUpgradePerf: (
    stat: 'engineLevel' | 'turboLevel' | 'tiresLevel' | 'brakesLevel' | 'nitrousLevel',
    cost: number,
  ) => void;
  onAcceptDelivery: (routeId: string) => void;
  onCancelDelivery: () => void;
}

const SPOILER_OPTIONS: { id: SpoilerStyle; label: string; price: number }[] = [
  { id: 'none', label: 'Clean Deck', price: 0 },
  { id: 'lip', label: 'Street Lip', price: 140 },
  { id: 'gt_wing', label: 'GT Carbon Wing', price: 320 },
  { id: 'rally', label: 'Fjord Rally Box', price: 260 },
];

const UNDERGLOW_OPTIONS: { id: UnderglowColor; label: string; color: string; price: number }[] = [
  { id: 'none', label: 'Off', color: '#334155', price: 0 },
  { id: 'cyan', label: 'Fjord Cyan', color: '#22d3ee', price: 180 },
  { id: 'magenta', label: 'Synth Pink', color: '#ec4899', price: 210 },
  { id: 'gold', label: 'Solar Gold', color: '#facc15', price: 220 },
  { id: 'emerald', label: 'Aurora Green', color: '#34d399', price: 240 },
  { id: 'red', label: 'Crimson Flame', color: '#ef4444', price: 200 },
];

const RIM_OPTIONS: { id: RimStyle; label: string; price: number }[] = [
  { id: 'stock', label: 'Stock Steel', price: 0 },
  { id: 'alloy', label: 'Sport Alloy', price: 160 },
  { id: 'gold_mesh', label: 'Gold BBS Mesh', price: 290 },
  { id: 'chrome_deep', label: 'Chrome Deep Dish', price: 340 },
];

const ROOF_OPTIONS: { id: RoofModStyle; label: string; price: number }[] = [
  { id: 'none', label: 'Sleek Roof', price: 0 },
  { id: 'hood_scoop', label: 'Turbo Hood Scoop', price: 220 },
  { id: 'roof_rack', label: 'Sunnmøre Kayak Rack', price: 250 },
  { id: 'taxi_sign', label: 'Ålesund Taxi Sign', price: 190 },
];

export const CarGarageModal: React.FC<CarGarageModalProps> = ({
  gameplay,
  telemetry,
  onClose,
  onSummonPersonalCar,
  onSetTransmission,
  onRefuel,
  onBuyOrEquipPaint,
  onBuyOrEquipVisual,
  onUpgradePerf,
  onAcceptDelivery,
  onCancelDelivery,
}) => {
  const [tab, setTab] = useState<'pimp' | 'deliveries'>('pimp');
  const tuning: CarTuningConfig = gameplay.carTuning;
  const perf = getCarPerformanceStats(tuning);

  const perfRows: {
    key: 'engineLevel' | 'turboLevel' | 'tiresLevel' | 'brakesLevel' | 'nitrousLevel';
    label: string;
    val: number;
    max: number;
    baseCost: number;
  }[] = [
    { key: 'engineLevel', label: 'V6 Twin-Cam Engine', val: tuning.engineLevel, max: 4, baseCost: 260 },
    { key: 'turboLevel', label: 'Twin-Turbocharger', val: tuning.turboLevel, max: 3, baseCost: 310 },
    { key: 'tiresLevel', label: 'Nordic Drift Slicks', val: tuning.tiresLevel, max: 3, baseCost: 220 },
    { key: 'brakesLevel', label: 'Carbon Ceramic Brakes', val: tuning.brakesLevel, max: 3, baseCost: 200 },
    { key: 'nitrousLevel', label: 'Nitrous Oxide Kit', val: tuning.nitrousLevel, max: 3, baseCost: 290 },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border-2 border-sky-400/50 bg-[#121926] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0c121c] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">
                Ålesund Auto Works & Freight Dispatch
              </h2>
              <p className="text-xs text-slate-400">
                Pimp your ride in 3D · Manual/Auto Gearbox · Euro Truck Campus Deliveries
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-300">
              {gameplay.nok} kr
            </div>
            <button
              type="button"
              onClick={() => {
                onSummonPersonalCar();
                soundFx.playHorn();
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-sky-400"
            >
              <Car className="h-4 w-4" /> Summon & Drive
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close Garage"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mode Tabs & Transmission Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1622] px-5 py-2.5">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('pimp')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold ${
                tab === 'pimp'
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Pimp My Car
            </button>
            <button
              type="button"
              onClick={() => setTab('deliveries')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold ${
                tab === 'deliveries'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Truck className="h-3.5 w-3.5" /> Campus Freight ({gameplay.deliveriesCompleted} done)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-slate-700 bg-slate-900 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => onSetTransmission('automatic')}
                className={`px-2.5 py-1 ${
                  telemetry.transmission === 'automatic'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Auto (AT)
              </button>
              <button
                type="button"
                onClick={() => onSetTransmission('manual')}
                className={`px-2.5 py-1 ${
                  telemetry.transmission === 'manual'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Manual 5-Spd (Q/E)
              </button>
            </div>
            <button
              type="button"
              disabled={telemetry.fuel >= 99 || gameplay.nok < 35}
              onClick={() => {
                onRefuel();
                soundFx.playCoin();
              }}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
            >
              <Fuel className="h-3.5 w-3.5" /> Refuel {Math.round(telemetry.fuel)}% (35kr)
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'pimp' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Left: Visual Body Shop */}
              <div className="space-y-4">
                {/* Live Car Preview Card */}
                <div className="rounded-2xl border border-slate-700/80 bg-[#0b1019] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">{tuning.name}</span>
                    <span className="flex items-center gap-1 text-xs font-bold text-sky-300">
                      <Gauge className="h-3.5 w-3.5" /> Top {Math.round(128 * perf.topSpeedMult)} km/h
                    </span>
                  </div>
                  {/* Stylized Side Profile Preview */}
                  <div className="relative mt-3 flex h-24 items-center justify-center rounded-xl bg-slate-900/90">
                    {tuning.underglow !== 'none' && (
                      <div
                        className="absolute bottom-3 h-2.5 w-44 rounded-full opacity-80"
                        style={{
                          backgroundColor:
                            UNDERGLOW_OPTIONS.find((u) => u.id === tuning.underglow)?.color || '#22d3ee',
                          boxShadow: `0 0 18px 4px ${UNDERGLOW_OPTIONS.find((u) => u.id === tuning.underglow)?.color || '#22d3ee'}`,
                        }}
                      />
                    )}
                    <svg viewBox="0 0 220 80" className="relative z-10 h-20 w-56">
                      {tuning.spoiler === 'gt_wing' && (
                        <path d="M22 24 L42 24 L38 38 L28 38 Z" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
                      )}
                      {tuning.spoiler === 'lip' && (
                        <rect x="26" y="34" width="14" height="4" rx="1" fill="#0f172a" />
                      )}
                      {tuning.spoiler === 'rally' && (
                        <path d="M20 28 L44 28 L44 38 L24 38 Z" fill={tuning.paintColor} stroke="#fff" strokeWidth="1" />
                      )}
                      {/* Main Body */}
                      <path
                        d="M28 54 L28 39 L58 36 L86 20 L146 20 L172 36 L196 40 L198 54 Z"
                        fill={tuning.paintColor}
                        stroke="rgba(255,255,255,0.3)"
                        strokeWidth="1.5"
                      />
                      {/* Windows */}
                      <path d="M68 35 L90 23 L142 23 L162 35 Z" fill="#1e293b" />
                      {tuning.roofMod === 'hood_scoop' && (
                        <path d="M168 35 L184 35 L182 30 L170 31 Z" fill="#0f172a" />
                      )}
                      {tuning.roofMod === 'roof_rack' && (
                        <rect x="86" y="15" width="56" height="4" rx="2" fill="#f59e0b" />
                      )}
                      {tuning.roofMod === 'taxi_sign' && (
                        <rect x="106" y="12" width="22" height="7" rx="2" fill="#facc15" />
                      )}
                      {/* Wheels */}
                      {[60, 162].map((cx) => (
                        <g key={cx}>
                          <circle cx={cx} cy="56" r="13" fill="#0f172a" />
                          <circle
                            cx={cx}
                            cy="56"
                            r="7.5"
                            fill={
                              tuning.rims === 'gold_mesh'
                                ? '#facc15'
                                : tuning.rims === 'chrome_deep'
                                  ? '#f8fafc'
                                  : tuning.rims === 'alloy'
                                    ? '#94a3b8'
                                    : '#475569'
                            }
                          />
                        </g>
                      ))}
                    </svg>
                  </div>
                </div>

                {/* Paint Swatches */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
                  <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Custom Paint Finish
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {PAINT_SWATCHES.map((p) => {
                      const owned = gameplay.unlockedColors.includes(p.hex);
                      const active = tuning.paintColor === p.hex;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onBuyOrEquipPaint(p.hex, owned ? 0 : p.price);
                            soundFx.playCoin();
                          }}
                          className={`flex flex-col items-center rounded-lg border p-1.5 transition ${
                            active
                              ? 'border-sky-400 bg-sky-500/20'
                              : 'border-slate-700 bg-slate-950/60 hover:border-slate-500'
                          }`}
                        >
                          <span
                            className="h-6 w-full rounded"
                            style={{ backgroundColor: p.hex }}
                          />
                          <span className="mt-1 text-[10px] font-bold text-slate-300">
                            {active ? 'Active' : owned ? 'Owned' : `${p.price}kr`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Neon Underglow */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
                  <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Neon Underglow
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {UNDERGLOW_OPTIONS.map((u) => {
                      const owned = gameplay.unlockedUnderglows.includes(u.id);
                      const active = tuning.underglow === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            onBuyOrEquipVisual('underglow', u.id, owned ? 0 : u.price);
                            soundFx.playCoin();
                          }}
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-bold ${
                            active
                              ? 'border-sky-400 bg-sky-500/20 text-white'
                              : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: u.color }} />
                            {u.label}
                          </span>
                          <span className="text-[10px] text-amber-300">
                            {active ? 'ON' : owned ? 'Use' : `${u.price}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Aero Mods + Performance Tuning */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Spoilers */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Rear Spoiler
                    </div>
                    <div className="space-y-1.5">
                      {SPOILER_OPTIONS.map((s) => {
                        const owned = gameplay.unlockedSpoilers.includes(s.id);
                        const active = tuning.spoiler === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onBuyOrEquipVisual('spoiler', s.id, owned ? 0 : s.price)}
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                              active
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span>{s.label}</span>
                            <span className="text-[10px] text-amber-300">
                              {active ? 'Equipped' : owned ? 'Use' : `${s.price} kr`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rims */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Custom Rims
                    </div>
                    <div className="space-y-1.5">
                      {RIM_OPTIONS.map((r) => {
                        const owned = gameplay.unlockedRims.includes(r.id);
                        const active = tuning.rims === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => onBuyOrEquipVisual('rims', r.id, owned ? 0 : r.price)}
                            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                              active
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span>{r.label}</span>
                            <span className="text-[10px] text-amber-300">
                              {active ? 'Equipped' : owned ? 'Use' : `${r.price} kr`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Roof & Hood Mods */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                  <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Hood & Roof Accessories
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOF_OPTIONS.map((rm) => {
                      const owned = gameplay.unlockedRoofMods.includes(rm.id);
                      const active = tuning.roofMod === rm.id;
                      return (
                        <button
                          key={rm.id}
                          type="button"
                          onClick={() => onBuyOrEquipVisual('roofMod', rm.id, owned ? 0 : rm.price)}
                          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                            active
                              ? 'border-sky-400 bg-sky-500/20 text-white'
                              : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <span>{rm.label}</span>
                          <span className="text-[10px] text-amber-300">
                            {active ? 'ON' : owned ? 'Use' : `${rm.price}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Performance Upgrades */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
                  <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Performance Tuning
                  </div>
                  <div className="space-y-2">
                    {perfRows.map((row) => {
                      const maxed = row.val >= row.max;
                      const cost = Math.round(row.baseCost * (1 + row.val * 0.55));
                      return (
                        <div
                          key={row.key}
                          className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/70 px-3 py-2"
                        >
                          <div className="flex-1">
                            <div className="flex items-center justify-between text-xs font-bold text-white">
                              <span>{row.label}</span>
                              <span className="text-sky-300">Lv {row.val}/{row.max}</span>
                            </div>
                            <div className="mt-1 flex gap-1">
                              {Array.from({ length: row.max }).map((_, i) => (
                                <span
                                  key={i}
                                  className={`h-1.5 flex-1 rounded-full ${
                                    i < row.val ? 'bg-sky-400' : 'bg-slate-800'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={maxed || gameplay.nok < cost}
                            onClick={() => {
                              onUpgradePerf(row.key, cost);
                              soundFx.playGearShift(true);
                            }}
                            className="w-20 rounded-lg bg-amber-500 py-1.5 text-center text-[11px] font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                          >
                            {maxed ? 'MAXED' : `${cost} kr`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* TAB 2: EURO TRUCK SIMULATOR CAMPUS DELIVERIES */
            <div className="space-y-4">
              {gameplay.activeDelivery && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/15 p-4">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Active Freight Contract · {gameplay.activeDelivery.phase === 'to_pickup' ? 'Drive to Pickup' : 'Haul to Dropoff'}
                    </div>
                    <div className="text-base font-black text-white">
                      {gameplay.activeDelivery.route.title} — {gameplay.activeDelivery.route.cargo}
                    </div>
                    <div className="text-xs text-slate-300">
                      Cargo Integrity: {Math.round(gameplay.activeDelivery.integrity)}% · Time Left:{' '}
                      {Math.ceil(gameplay.activeDelivery.timeRemainingSec)}s
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCancelDelivery}
                    className="rounded-xl border border-rose-500/50 bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                  >
                    Abandon Job
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {CAMPUS_DELIVERY_ROUTES.map((route) => {
                  const dist = Math.round(
                    Math.hypot(route.dropoffX - route.pickupX, route.dropoffZ - route.pickupZ),
                  );
                  const isCurrent = gameplay.activeDelivery?.route.id === route.id;
                  return (
                    <div
                      key={route.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-black text-white">{route.title}</h3>
                          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-300">
                            +{route.basePayoutNok} kr
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300">{route.cargo}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1">
                            <Navigation className="h-3 w-3 text-sky-400" />
                            {route.fromLabel} → {route.toLabel}
                          </span>
                          <span>· {dist}m · {route.timeLimitSec}s · {route.difficulty}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => {
                          onAcceptDelivery(route.id);
                          onSummonPersonalCar();
                          soundFx.playGearShift(true);
                          onClose();
                        }}
                        className="mt-3 w-full rounded-xl bg-sky-500 py-2 text-xs font-black text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                      >
                        {isCurrent ? 'In Progress' : 'Accept Contract & Launch Ride'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
