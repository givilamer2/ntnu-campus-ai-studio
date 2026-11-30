// Pure, decoupled GTA-style Campus Wanted Stars, Heat & Security Patrol Chase system

export type GtaStatus = 'free' | 'chased' | 'busted' | 'escaped';

export type CampusPrankId =
  | 'fire_alarm_prank'
  | 'vending_shake'
  | 'burnout_donut'
  | 'horn_symphony'
  | 'borrowing_ride';

export interface SecurityPatrolUnit {
  id: string;
  x: number;
  z: number;
  angle: number;
  speed: number;
  sirenPhase: number;
  active: boolean;
}

export interface GtaState {
  wantedStars: number; // 0..5
  heatPoints: number; // 0..500
  heatDecayTimer: number; // seconds remaining before star drops
  streetCred: number;
  karma: number; // -100..100
  arrestProgress: number; // 0..100
  status: GtaStatus;
  bannerTimer: number; // displays BUSTED / ESCAPED banner
  bustedFineNok: number;
  escapeBonusNok: number;
  lastInfraction: string | null;
  patrols: SecurityPatrolUnit[];
  prankCooldownSec: number;
}

export interface CampusPrankDef {
  id: CampusPrankId;
  label: string;
  labelNo: string;
  heatGain: number;
  credGain: number;
  karmaDelta: number;
  summary: string;
}

export const CAMPUS_PRANKS: CampusPrankDef[] = [
  {
    id: 'horn_symphony',
    label: 'Honk Symphony',
    labelNo: 'Tutekonsert på torget',
    heatGain: 38,
    credGain: 15,
    karmaDelta: -4,
    summary: 'Blasted a 10-second horn solo outside Ankeret!',
  },
  {
    id: 'burnout_donut',
    label: 'Ankeret Drift Donut',
    labelNo: 'Sladd på Ankeret-torget',
    heatGain: 72,
    credGain: 35,
    karmaDelta: -8,
    summary: 'Left fresh rubber rings right in front of NMK!',
  },
  {
    id: 'vending_shake',
    label: 'Shake Vending Machine',
    labelNo: 'Rist brusautomaten',
    heatGain: 45,
    credGain: 20,
    karmaDelta: -6,
    summary: 'Shook a free Solo soda loose — Campus Security noticed!',
  },
  {
    id: 'fire_alarm_prank',
    label: 'Foghorn Prank',
    labelNo: 'NMK Tåkelur-spøk',
    heatGain: 120,
    credGain: 65,
    karmaDelta: -14,
    summary: 'Triggered the NMK maritime ship foghorn across Ålesund!',
  },
  {
    id: 'borrowing_ride',
    label: 'Borrow Campus Ride',
    labelNo: 'Lånte bil uten lov',
    heatGain: 85,
    credGain: 40,
    karmaDelta: -10,
    summary: 'Commandeered an active campus vehicle GTA-style!',
  },
];

export function createInitialGtaState(): GtaState {
  return {
    wantedStars: 0,
    heatPoints: 0,
    heatDecayTimer: 0,
    streetCred: 0,
    karma: 10,
    arrestProgress: 0,
    status: 'free',
    bannerTimer: 0,
    bustedFineNok: 0,
    escapeBonusNok: 0,
    lastInfraction: null,
    patrols: [
      { id: 'sec_1', x: -66, z: 76, angle: 0, speed: 0, sirenPhase: 0, active: false },
      { id: 'sec_2', x: 64, z: -26, angle: Math.PI, speed: 0, sirenPhase: 1.5, active: false },
    ],
    prankCooldownSec: 0,
  };
}

export function heatToStars(heat: number): number {
  if (heat >= 360) return 5;
  if (heat >= 250) return 4;
  if (heat >= 155) return 3;
  if (heat >= 75) return 2;
  if (heat >= 25) return 1;
  return 0;
}

export function addWantedHeat(
  gta: GtaState,
  heatDelta: number,
  reason: string,
  credGain = 0,
  karmaDelta = -3,
): { starsChanged: boolean; newStars: number } {
  const prevStars = gta.wantedStars;
  gta.heatPoints = Math.min(500, Math.max(0, gta.heatPoints + heatDelta));
  gta.wantedStars = heatToStars(gta.heatPoints);
  gta.streetCred += credGain;
  gta.karma = Math.max(-100, Math.min(100, gta.karma + karmaDelta));
  gta.lastInfraction = reason;

  if (gta.wantedStars > 0) {
    gta.status = 'chased';
    gta.heatDecayTimer = 14 + gta.wantedStars * 4;
    gta.bannerTimer = 0;
  }
  return { starsChanged: gta.wantedStars !== prevStars, newStars: gta.wantedStars };
}

export function clearWantedState(gta: GtaState, outcome: 'escaped' | 'busted' | 'free'): void {
  const starsBefore = gta.wantedStars;
  gta.wantedStars = 0;
  gta.heatPoints = 0;
  gta.heatDecayTimer = 0;
  gta.arrestProgress = 0;
  gta.status = outcome;
  for (const p of gta.patrols) {
    p.active = false;
    p.speed = 0;
  }
  if (outcome === 'busted') {
    gta.bustedFineNok = Math.max(80, starsBefore * 110);
    gta.bannerTimer = 4.5;
  } else if (outcome === 'escaped') {
    gta.escapeBonusNok = Math.max(60, starsBefore * 75);
    gta.streetCred += starsBefore * 25;
    gta.bannerTimer = 3.8;
  } else {
    gta.bannerTimer = 0;
  }
}

export function stepGtaSystem(
  gta: GtaState,
  playerX: number,
  playerZ: number,
  playerSpeedKmh: number,
  isInsideSafeHideout: boolean,
  dt: number,
): { event: 'none' | 'busted' | 'escaped'; fineNok: number; bonusNok: number } {
  const clampDt = Math.min(0.05, Math.max(0.001, dt));

  if (gta.prankCooldownSec > 0) {
    gta.prankCooldownSec = Math.max(0, gta.prankCooldownSec - clampDt);
  }

  if (gta.bannerTimer > 0) {
    gta.bannerTimer = Math.max(0, gta.bannerTimer - clampDt);
    if (gta.bannerTimer <= 0 && (gta.status === 'busted' || gta.status === 'escaped')) {
      gta.status = 'free';
    }
  }

  if (gta.wantedStars <= 0) {
    for (const p of gta.patrols) {
      p.active = false;
      p.speed = 0;
    }
    gta.arrestProgress = 0;
    return { event: 'none', fineNok: 0, bonusNok: 0 };
  }

  // Activate 1 patrol for 1-2 stars, 2 patrols for 3-5 stars
  const desiredPatrols = gta.wantedStars >= 3 ? 2 : 1;
  let closestPatrolDist = Infinity;

  for (let i = 0; i < gta.patrols.length; i++) {
    const unit = gta.patrols[i];
    const shouldBeActive = i < desiredPatrols;
    if (shouldBeActive && !unit.active) {
      // Spawn at a clear campus perimeter road ~42m away from player
      const spawnAng = i === 0 ? 0.6 : 3.7;
      unit.x = Math.max(-72, Math.min(82, playerX + Math.cos(spawnAng) * 44));
      unit.z = Math.max(-78, Math.min(86, playerZ + Math.sin(spawnAng) * 44));
      unit.angle = Math.atan2(playerZ - unit.z, playerX - unit.x);
      unit.speed = 6;
      unit.active = true;
    } else if (!shouldBeActive) {
      unit.active = false;
      unit.speed = 0;
      continue;
    }

    unit.sirenPhase += clampDt * 9.5;
    const dx = playerX - unit.x;
    const dz = playerZ - unit.z;
    const dist = Math.hypot(dx, dz);
    if (dist < closestPatrolDist) closestPatrolDist = dist;

    if (!isInsideSafeHideout && dist > 3.2) {
      const targetAngle = Math.atan2(dz, dx);
      let diff = targetAngle - unit.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      unit.angle += diff * (1 - Math.exp(-4.2 * clampDt));

      const chaseTopSpeed = 8.5 + gta.wantedStars * 1.9;
      const desiredSpeed = dist < 8 ? Math.min(chaseTopSpeed, 5.5) : chaseTopSpeed;
      unit.speed += (desiredSpeed - unit.speed) * (1 - Math.exp(-3.5 * clampDt));
      unit.x = Math.max(-84, Math.min(92, unit.x + Math.cos(unit.angle) * unit.speed * clampDt));
      unit.z = Math.max(-92, Math.min(96, unit.z + Math.sin(unit.angle) * unit.speed * clampDt));
    } else {
      unit.speed = Math.max(0, unit.speed - 14 * clampDt);
    }
  }

  // Hideout or outrunning cools heat fast!
  const outOfSight = isInsideSafeHideout || closestPatrolDist > 34;
  if (outOfSight) {
    const coolRate = isInsideSafeHideout ? 4.2 : 1.35;
    gta.heatDecayTimer -= clampDt * coolRate;
    gta.arrestProgress = Math.max(0, gta.arrestProgress - 45 * clampDt);
    if (gta.heatDecayTimer <= 0) {
      clearWantedState(gta, 'escaped');
      return { event: 'escaped', fineNok: 0, bonusNok: gta.escapeBonusNok };
    }
  } else {
    // If security is right on top of player while player is moving slowly -> BUSTED meter fills
    if (closestPatrolDist < 6.4 && playerSpeedKmh < 18) {
      gta.arrestProgress = Math.min(100, gta.arrestProgress + clampDt * 38);
      if (gta.arrestProgress >= 100) {
        clearWantedState(gta, 'busted');
        return { event: 'busted', fineNok: gta.bustedFineNok, bonusNok: 0 };
      }
    } else {
      gta.arrestProgress = Math.max(0, gta.arrestProgress - clampDt * 24);
    }
  }

  return { event: 'none', fineNok: 0, bonusNok: 0 };
}
