// Pure, decoupled Driving Physics, Manual/Automatic Transmission, Pimp My Car Tuning & Euro Truck Campus Delivery system

export type TransmissionMode = 'automatic' | 'manual';
export type SpoilerStyle = 'none' | 'lip' | 'gt_wing' | 'rally';
export type UnderglowColor = 'none' | 'cyan' | 'magenta' | 'gold' | 'emerald' | 'red';
export type RimStyle = 'stock' | 'alloy' | 'gold_mesh' | 'chrome_deep';
export type RoofModStyle = 'none' | 'hood_scoop' | 'roof_rack' | 'taxi_sign';

export interface CarTuningConfig {
  name: string;
  paintColor: string;
  spoiler: SpoilerStyle;
  underglow: UnderglowColor;
  rims: RimStyle;
  roofMod: RoofModStyle;
  engineLevel: number; // 1..4
  turboLevel: number; // 0..3
  tiresLevel: number; // 1..3
  brakesLevel: number; // 1..3
  nitrousLevel: number; // 0..3
}

export interface DrivingTelemetry {
  transmission: TransmissionMode;
  gear: number; // -1 = R, 0 = N, 1..5
  rpm: number; // 850..7800
  speedMps: number; // signed forward speed in m/s
  speedKmh: number;
  fuel: number; // 0..100
  nitrous: number; // 0..100
  drifting: boolean;
  boosting: boolean;
  stalling: boolean;
  redline: boolean;
  driftAngle: number; // radians visual slip
  steerAngle: number; // -1..1
  odometerMeters: number;
}

export interface DrivingControlInput {
  throttle: number; // 0..1 (W / Up)
  brake: number; // 0..1 (S / Down)
  steer: number; // -1..1 (A = -1 left, D = +1 right)
  handbrake: boolean; // Space
  boost: boolean; // Shift / B
}

export interface DeliveryRouteSpec {
  id: string;
  title: string;
  cargo: string;
  fromLabel: string;
  toLabel: string;
  pickupX: number;
  pickupZ: number;
  dropoffX: number;
  dropoffZ: number;
  basePayoutNok: number;
  timeLimitSec: number;
  difficulty: 'Easy' | 'Medium' | 'Express';
}

export interface ActiveDeliveryState {
  route: DeliveryRouteSpec;
  phase: 'to_pickup' | 'to_dropoff';
  timeRemainingSec: number;
  integrity: number; // 0..100
  startedAtMs: number;
}

export const PAINT_SWATCHES = [
  { id: 'fjord_blue', label: 'Fjord Metallic', hex: '#0284c7', price: 0 },
  { id: 'midnight', label: 'Midnight Obsidian', hex: '#0f172a', price: 120 },
  { id: 'crimson', label: 'Ålesund Crimson', hex: '#dc2626', price: 150 },
  { id: 'sun_gold', label: 'Sunnmøre Gold', hex: '#eab308', price: 220 },
  { id: 'aurora_mint', label: 'Aurora Emerald', hex: '#10b981', price: 240 },
  { id: 'cyber_pink', label: 'Synthwave Magenta', hex: '#ec4899', price: 280 },
  { id: 'glacier_white', label: 'Glacier Pearl', hex: '#f1f5f9', price: 140 },
  { id: 'sunset_orange', label: 'Sunset Turbo Orange', hex: '#f97316', price: 200 },
  { id: 'violet_drift', label: 'Royal Violet', hex: '#7c3aed', price: 260 },
  { id: 'nordic_olive', label: 'Tactical Pine', hex: '#3f6212', price: 160 },
] as const;

export const UNDERGLOW_HEX: Record<UnderglowColor, number> = {
  none: 0x000000,
  cyan: 0x22d3ee,
  magenta: 0xf43f5e,
  gold: 0xfacc15,
  emerald: 0x34d399,
  red: 0xef4444,
};

export const DEFAULT_CAR_TUNING: CarTuningConfig = {
  name: 'Ålesund GT-R',
  paintColor: '#0284c7',
  spoiler: 'none',
  underglow: 'none',
  rims: 'stock',
  roofMod: 'none',
  engineLevel: 1,
  turboLevel: 0,
  tiresLevel: 1,
  brakesLevel: 1,
  nitrousLevel: 1,
};

export const CAMPUS_DELIVERY_ROUTES: DeliveryRouteSpec[] = [
  {
    id: 'del_coffee_nmk',
    title: 'Ankeret Espresso Run',
    cargo: '40kg Fresh Roasted Beans & Kanelboller',
    fromLabel: 'Ankeret Plaza',
    toLabel: 'NMK Maritime Simulator',
    pickupX: 4,
    pickupZ: 34,
    dropoffX: -54,
    dropoffZ: 28,
    basePayoutNok: 180,
    timeLimitSec: 75,
    difficulty: 'Easy',
  },
  {
    id: 'del_robotics_sunde',
    title: 'Subsea Robotics Freight',
    cargo: 'Autonomous ROV Thruster Crates',
    fromLabel: 'NMK Maritime Lot',
    toLabel: 'Sundebygget Robotics Wing',
    pickupX: -40,
    pickupZ: 6,
    dropoffX: 52,
    dropoffZ: 4,
    basePayoutNok: 240,
    timeLimitSec: 70,
    difficulty: 'Medium',
  },
  {
    id: 'del_vending_fogde',
    title: 'Fogdegården Snack Express',
    cargo: '12 Cases Solo Soda & Kvikk Lunsj',
    fromLabel: 'Ankeret Service Bay',
    toLabel: 'Fogdegården Villas',
    pickupX: 10,
    pickupZ: 64,
    dropoffX: 62,
    dropoffZ: -58,
    basePayoutNok: 290,
    timeLimitSec: 80,
    difficulty: 'Medium',
  },
  {
    id: 'del_regatta_pier',
    title: 'Borgundfjorden Regatta Haul',
    cargo: 'Carbon Sails & Lifejackets',
    fromLabel: 'East Parking Depot',
    toLabel: 'Naustene Boathouses',
    pickupX: 76,
    pickupZ: -38,
    dropoffX: -76,
    dropoffZ: -20,
    basePayoutNok: 360,
    timeLimitSec: 85,
    difficulty: 'Express',
  },
  {
    id: 'del_waffle_hill',
    title: 'Terraced Hill Waffle Catering',
    cargo: 'Hot Waffle Irons & Brunost',
    fromLabel: 'Ankeret Plaza',
    toLabel: 'Terraced Hill Overlook',
    pickupX: 2,
    pickupZ: 36,
    dropoffX: -12,
    dropoffZ: -74,
    basePayoutNok: 310,
    timeLimitSec: 72,
    difficulty: 'Express',
  },
  {
    id: 'del_cabin_supply',
    title: 'Skogshytta Timber & Cocoa',
    cargo: 'Firewood & Hot Cocoa Kegs',
    fromLabel: 'Central Roundabout',
    toLabel: 'Skogshytta Forest Trail',
    pickupX: -32,
    pickupZ: 88,
    dropoffX: 22,
    dropoffZ: -95,
    basePayoutNok: 420,
    timeLimitSec: 95,
    difficulty: 'Express',
  },
];

// Gear ratios & speed envelopes (in sim m/s; visual km/h = speedMps * 4.5 for fun arcade-sim feel)
const GEAR_MAX_SPEED_BASE: Record<number, number> = {
  [-1]: 7.2, // Reverse
  0: 0, // Neutral
  1: 7.5,
  2: 12.2,
  3: 17.5,
  4: 22.8,
  5: 28.5,
};

const GEAR_TORQUE_MULT: Record<number, number> = {
  [-1]: 0.95,
  0: 0,
  1: 1.55,
  2: 1.28,
  3: 1.05,
  4: 0.88,
  5: 0.72,
};

export function createInitialDrivingTelemetry(
  transmission: TransmissionMode = 'automatic',
): DrivingTelemetry {
  return {
    transmission,
    gear: transmission === 'manual' ? 1 : 1,
    rpm: 900,
    speedMps: 0,
    speedKmh: 0,
    fuel: 100,
    nitrous: 100,
    drifting: false,
    boosting: false,
    stalling: false,
    redline: false,
    driftAngle: 0,
    steerAngle: 0,
    odometerMeters: 0,
  };
}

export function getGearLabel(gear: number): string {
  if (gear === -1) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

export function shiftGear(telemetry: DrivingTelemetry, delta: 1 | -1): number {
  const next = Math.max(-1, Math.min(5, telemetry.gear + delta));
  telemetry.gear = next;
  return next;
}

export function getCarPerformanceStats(tuning: CarTuningConfig) {
  const topSpeedMult = 1 + (tuning.engineLevel - 1) * 0.14 + tuning.turboLevel * 0.08;
  const accelMult = 1 + (tuning.engineLevel - 1) * 0.16 + tuning.turboLevel * 0.14;
  const gripMult = 1 + (tuning.tiresLevel - 1) * 0.16;
  const brakeMult = 1 + (tuning.brakesLevel - 1) * 0.18;
  const nitrousPower = tuning.nitrousLevel > 0 ? 1 + tuning.nitrousLevel * 0.22 : 1;
  return { topSpeedMult, accelMult, gripMult, brakeMult, nitrousPower };
}

export function stepDrivingPhysics(
  telemetry: DrivingTelemetry,
  tuning: CarTuningConfig,
  input: DrivingControlInput,
  currentAngle: number,
  dt: number,
): { nextAngle: number; dx: number; dz: number; collisionSpeedKmh: number } {
  const perf = getCarPerformanceStats(tuning);
  const clampDt = Math.min(0.05, Math.max(0.001, dt));

  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));
  const steer = Math.max(-1, Math.min(1, input.steer));
  const hasFuel = telemetry.fuel > 0.2;

  // Automatic transmission shifting logic
  if (telemetry.transmission === 'automatic') {
    if (brake > 0.2 && telemetry.speedMps <= 0.45 && throttle < 0.1) {
      telemetry.gear = -1;
    } else if (throttle > 0.1 && telemetry.gear <= 0 && telemetry.speedMps >= -0.45) {
      telemetry.gear = 1;
    } else if (telemetry.gear >= 1) {
      const gearCap = (GEAR_MAX_SPEED_BASE[telemetry.gear] || 10) * perf.topSpeedMult;
      if (telemetry.gear < 5 && telemetry.speedMps > gearCap * 0.88) {
        telemetry.gear += 1;
      } else if (telemetry.gear > 1) {
        const lowerCap = (GEAR_MAX_SPEED_BASE[telemetry.gear - 1] || 7) * perf.topSpeedMult;
        if (telemetry.speedMps < lowerCap * 0.65) {
          telemetry.gear -= 1;
        }
      }
    }
  }

  // Nitrous boost
  const canBoost =
    input.boost &&
    tuning.nitrousLevel > 0 &&
    telemetry.nitrous > 2 &&
    hasFuel &&
    telemetry.gear >= 1 &&
    throttle > 0.1;
  telemetry.boosting = canBoost;
  if (canBoost) {
    telemetry.nitrous = Math.max(0, telemetry.nitrous - clampDt * 24);
  } else {
    telemetry.nitrous = Math.min(100, telemetry.nitrous + clampDt * (3.5 + tuning.nitrousLevel * 1.2));
  }

  const gear = telemetry.gear;
  const gearCap = (GEAR_MAX_SPEED_BASE[gear] || 0) * perf.topSpeedMult * (canBoost ? perf.nitrousPower : 1);
  const gearTorque = (GEAR_TORQUE_MULT[gear] || 0) * perf.accelMult * (canBoost ? 1.45 : 1);

  // Longitudinal acceleration
  let accel = 0;
  telemetry.stalling = false;

  if (gear === 0) {
    // Neutral: rev engine freely, coast on rolling drag
    accel = -telemetry.speedMps * 0.55;
    if (brake > 0) {
      accel -= Math.sign(telemetry.speedMps) * brake * 18 * perf.brakeMult;
    }
  } else if (gear === -1) {
    // Reverse gear
    const revInput = telemetry.transmission === 'automatic' ? brake : throttle;
    const stopInput = telemetry.transmission === 'automatic' ? throttle : brake;
    if (hasFuel && revInput > 0.05) {
      if (telemetry.speedMps > -gearCap) {
        accel = -revInput * 10.5 * gearTorque;
      }
    }
    if (stopInput > 0.05) {
      accel += stopInput * 19.0 * perf.brakeMult;
    }
    if (revInput <= 0.05 && stopInput <= 0.05) {
      accel = -telemetry.speedMps * 1.6;
    }
  } else {
    // Forward gears 1..5
    const prevGearCap = gear > 1 ? (GEAR_MAX_SPEED_BASE[gear - 1] || 0) * perf.topSpeedMult : 0;
    // Manual lugging / stalling feel if you try to launch in 4th/5th from standstill
    let lugFactor = 1.0;
    if (telemetry.transmission === 'manual' && gear >= 3 && telemetry.speedMps < prevGearCap * 0.32) {
      lugFactor = 0.28;
      telemetry.stalling = throttle > 0.2;
    }

    if (hasFuel && throttle > 0.05) {
      if (telemetry.speedMps < gearCap) {
        accel += throttle * 11.5 * gearTorque * lugFactor;
      } else {
        // Rev limiter gentle drag above gear cap
        accel -= (telemetry.speedMps - gearCap) * 3.8;
      }
    } else {
      // Engine braking + aero drag
      accel -= telemetry.speedMps * (0.65 + Math.abs(telemetry.speedMps) * 0.025);
    }

    if (brake > 0.05) {
      if (telemetry.speedMps > 0.2) {
        accel -= brake * 20.5 * perf.brakeMult;
      } else if (telemetry.transmission === 'manual') {
        telemetry.speedMps = 0;
      }
    }
  }

  // Handbrake deceleration + drift initiation
  const absSpeed = Math.abs(telemetry.speedMps);
  telemetry.drifting = Boolean(input.handbrake && absSpeed > 4.5 && Math.abs(steer) > 0.15);
  if (input.handbrake) {
    accel -= Math.sign(telemetry.speedMps) * (telemetry.drifting ? 6.5 : 16.5);
  }

  const prevSpeed = telemetry.speedMps;
  telemetry.speedMps += accel * clampDt;
  // Prevent brake oscillation across zero
  if (gear >= 1 && brake > 0.1 && prevSpeed >= 0 && telemetry.speedMps < 0) {
    telemetry.speedMps = 0;
  }
  if (gear === -1 && telemetry.transmission === 'manual' && brake > 0.1 && prevSpeed <= 0 && telemetry.speedMps > 0) {
    telemetry.speedMps = 0;
  }
  if (Math.abs(telemetry.speedMps) < 0.04 && throttle < 0.05 && brake < 0.05) {
    telemetry.speedMps = 0;
  }

  // Steering (Ackermann-style: turns only when moving, sharper with handbrake drift)
  telemetry.steerAngle += (steer - telemetry.steerAngle) * (1 - Math.exp(-10 * clampDt));
  const speedTurnFactor = Math.min(1, Math.abs(telemetry.speedMps) / 3.2);
  const highSpeedDamp = 1 / (1 + Math.abs(telemetry.speedMps) * 0.022);
  const dirSign = telemetry.speedMps >= -0.05 ? 1 : -1;
  const driftTurnBoost = telemetry.drifting ? 1.48 : 1.0;
  const turnRate = 2.65 * perf.gripMult * driftTurnBoost * speedTurnFactor * highSpeedDamp;
  const nextAngle = currentAngle + telemetry.steerAngle * turnRate * dirSign * clampDt;

  // Visual drift slip angle
  const targetDrift = telemetry.drifting ? telemetry.steerAngle * 0.34 : 0;
  telemetry.driftAngle += (targetDrift - telemetry.driftAngle) * (1 - Math.exp(-7 * clampDt));

  // Fuel consumption (gentle so it's fun, never annoying)
  if (hasFuel && (throttle > 0.05 || canBoost)) {
    const burn = (0.28 + (telemetry.rpm / 7500) * 0.42) * (canBoost ? 2.2 : 1);
    telemetry.fuel = Math.max(0, telemetry.fuel - burn * clampDt);
  }

  // RPM calculation
  let targetRpm = 880;
  if (gear === 0) {
    targetRpm = 880 + throttle * 5600;
  } else {
    const ratio = Math.min(1.12, Math.abs(telemetry.speedMps) / Math.max(1, gearCap));
    const baseRpm = 1050 + ratio * 6150;
    targetRpm = Math.max(880, baseRpm + throttle * 420 + (canBoost ? 550 : 0));
  }
  telemetry.rpm += (targetRpm - telemetry.rpm) * (1 - Math.exp(-12 * clampDt));
  telemetry.rpm = Math.max(780, Math.min(7800, telemetry.rpm));
  telemetry.redline = telemetry.rpm >= 6650 && gear >= 1;

  // Arcade-sim km/h readout (feels snappy across 260m campus!)
  telemetry.speedKmh = Math.round(Math.abs(telemetry.speedMps) * 4.5);
  const moveDist = telemetry.speedMps * clampDt;
  telemetry.odometerMeters += Math.abs(moveDist);

  const heading = nextAngle - telemetry.driftAngle * 0.35;
  const dx = Math.cos(heading) * moveDist;
  const dz = Math.sin(heading) * moveDist;

  return {
    nextAngle,
    dx,
    dz,
    collisionSpeedKmh: telemetry.speedKmh,
  };
}
