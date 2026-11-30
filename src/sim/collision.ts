import type {
  AmbientCar,
  BusVehicle,
  CampusBike,
  EntityHitbox,
  HumanPlayerState,
  NpcAgent,
} from './types';
import { CAMPUS_HALF_SIZE } from './campusData';

/**
 * Exact shoreline boundary matching the visual Borgundfjorden coast on the left edge.
 * Returns the X coordinate of the water's edge for a given Z.
 */
export function fjordShorelineX(z: number): number {
  if (z < -58 || z > 78) return -138; // inland/no water
  if (z < -18) {
    // tapers inward from (-130, -58) to (-94, -18)
    const t = (z - -58) / 40;
    return -130 + t * 36;
  }
  if (z <= 44) {
    // main dock/naust bay around x = -94..-97
    return -95 - Math.sin(((z + 18) / 62) * Math.PI) * 2.5;
  }
  // tapers back toward (-130, +78)
  const t = (z - 44) / 34;
  return -95 - t * 35;
}

export function isWaterPoint(x: number, z: number): boolean {
  return x < fjordShorelineX(z) + 1.0;
}

/**
 * Compute shortest push vector to keep a circle (x, z, r) outside an Oriented Bounding Box (OBB).
 * Returns null if no collision.
 */
export function resolveCircleVsOBB(
  cx: number,
  cz: number,
  cr: number,
  boxX: number,
  boxZ: number,
  halfW: number,
  halfD: number,
  angle: number,
): { pushX: number; pushZ: number } | null {
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const dx = cx - boxX;
  const dz = cz - boxZ;

  // Transform circle center into box local space
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const clampedX = Math.max(-halfW, Math.min(halfW, lx));
  const clampedZ = Math.max(-halfD, Math.min(halfD, lz));

  const distX = lx - clampedX;
  const distZ = lz - clampedZ;
  const distSq = distX * distX + distZ * distZ;

  if (distSq >= (cr - 1e-6) * (cr - 1e-6)) {
    return null;
  }

  let pushLocalX = 0;
  let pushLocalZ = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const overlap = cr - dist;
    if (overlap <= 1e-6) return null;
    pushLocalX = (distX / dist) * overlap;
    pushLocalZ = (distZ / dist) * overlap;
  } else {
    // Center is strictly inside OBB; push out along shortest axis
    const penX = halfW - Math.abs(lx);
    const penZ = halfD - Math.abs(lz);
    if (penX < penZ) {
      pushLocalX = (lx >= 0 ? 1 : -1) * (penX + cr);
    } else {
      pushLocalZ = (lz >= 0 ? 1 : -1) * (penZ + cr);
    }
  }

  // Transform push vector back to world space
  const wCos = Math.cos(angle);
  const wSin = Math.sin(angle);
  return {
    pushX: pushLocalX * wCos - pushLocalZ * wSin,
    pushZ: pushLocalX * wSin + pushLocalZ * wCos,
  };
}

/**
 * Compute shortest push vector for two circles.
 */
export function resolveCircleVsCircle(
  ax: number,
  az: number,
  ar: number,
  bx: number,
  bz: number,
  br: number,
): { pushX: number; pushZ: number } | null {
  const dx = ax - bx;
  const dz = az - bz;
  const minDist = ar + br;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return null;

  if (distSq < 1e-6) {
    return { pushX: minDist * 0.5, pushZ: 0 };
  }
  const dist = Math.sqrt(distSq);
  const overlap = minDist - dist;
  return {
    pushX: (dx / dist) * overlap,
    pushZ: (dz / dist) * overlap,
  };
}

/**
 * Shared collision solver for any walking citizen or human player against:
 * slab bounds, Borgundfjorden water, solid campus hitboxes, buses, cars, bikes, NPCs, and players.
 */
export function resolveWalkerAtPoint(
  startX: number,
  startZ: number,
  r: number,
  selfId: string,
  hitboxes: EntityHitbox[],
  allNpcs: NpcAgent[],
  buses: BusVehicle[],
  cars: AmbientCar[] = [],
  bikes: CampusBike[] = [],
  players: HumanPlayerState[] = [],
): { x: number; z: number; collidedWithId: string | null } {
  let x = startX;
  let z = startZ;
  let collidedWithId: string | null = null;

  // 1. Keep inside campus diorama slab bounds (-124..124) and out of Borgundfjorden water
  const limit = CAMPUS_HALF_SIZE - 5;
  if (x < -limit) x = -limit;
  if (x > limit) x = limit;
  if (z < -limit) z = -limit;
  if (z > limit) z = limit;

  const shoreX = fjordShorelineX(z) + r + 1.0;
  if (x < shoreX && z > -58 && z < 78) {
    x = shoreX;
  }

  // 2. Static entity hitboxes (buildings, houses, boathouses, parked cars, trees, benches, props)
  for (let i = 0; i < hitboxes.length; i++) {
    const hb = hitboxes[i];
    if (!hb.solidForWalkers) continue;

    const maxReach = hb.radius + r + 2;
    if (Math.abs(x - hb.x) > maxReach || Math.abs(z - hb.z) > maxReach) continue;

    if (hb.shape === 'obb') {
      const push = resolveCircleVsOBB(x, z, r, hb.x, hb.z, hb.halfW, hb.halfD, hb.angle);
      if (push) {
        x += push.pushX;
        z += push.pushZ;
        collidedWithId = hb.id;
      }
    } else {
      const push = resolveCircleVsCircle(x, z, r, hb.x, hb.z, hb.radius);
      if (push) {
        x += push.pushX;
        z += push.pushZ;
        collidedWithId = hb.id;
      }
    }
  }

  // 3. Moving 12m Buses (OBB collision)
  for (let i = 0; i < buses.length; i++) {
    const bus = buses[i];
    const maxReach = bus.length * 0.6 + r + 2;
    if (Math.abs(x - bus.x) > maxReach || Math.abs(z - bus.z) > maxReach) continue;
    const push = resolveCircleVsOBB(
      x,
      z,
      r,
      bus.x,
      bus.z,
      bus.length * 0.5,
      bus.width * 0.5,
      bus.angle,
    );
    if (push) {
      x += push.pushX;
      z += push.pushZ;
      collidedWithId = bus.id;
    }
  }

  // 4. Moving Campus Cars (OBB collision)
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    const maxReach = car.length * 0.6 + r + 1.5;
    if (Math.abs(x - car.x) > maxReach || Math.abs(z - car.z) > maxReach) continue;
    const push = resolveCircleVsOBB(
      x,
      z,
      r,
      car.x,
      car.z,
      car.length * 0.5,
      car.width * 0.5,
      car.angle,
    );
    if (push) {
      x += push.pushX;
      z += push.pushZ;
      collidedWithId = car.id;
    }
  }

  // 5. Moving Campus Bicycles (soft circle)
  for (let i = 0; i < bikes.length; i++) {
    const bike = bikes[i];
    if (Math.abs(x - bike.x) > 2.0 || Math.abs(z - bike.z) > 2.0) continue;
    const push = resolveCircleVsCircle(x, z, r, bike.x, bike.z, 0.75);
    if (push) {
      x += push.pushX * 0.8;
      z += push.pushZ * 0.8;
      if (!collidedWithId) collidedWithId = bike.id;
    }
  }

  // 6. Other walking NPCs (personal-space separation)
  for (let i = 0; i < allNpcs.length; i++) {
    const other = allNpcs[i];
    if (
      other.id === selfId ||
      other.state === 'riding_bus' ||
      other.state === 'inside_building' ||
      other.state === 'driving_car' ||
      other.state === 'riding_bike'
    ) {
      continue;
    }
    const dx = x - other.x;
    const dz = z - other.z;
    const minDist = r + other.radius;
    if (Math.abs(dx) > minDist || Math.abs(dz) > minDist) continue;
    const push = resolveCircleVsCircle(x, z, r, other.x, other.z, other.radius);
    if (push) {
      x += push.pushX * 0.55;
      z += push.pushZ * 0.55;
      if (!collidedWithId) collidedWithId = other.id;
    }
  }

  // 7. Outdoor Human Players (arrival car & walking player separation)
  for (let i = 0; i < players.length; i++) {
    const pl = players[i];
    if (pl.playerId === selfId) continue;
    if (pl.activity === 'arriving_car') {
      const push = resolveCircleVsOBB(
        x,
        z,
        r,
        pl.arrivalCarX,
        pl.arrivalCarZ,
        2.15,
        0.95,
        pl.arrivalCarAngle,
      );
      if (push) {
        x += push.pushX;
        z += push.pushZ;
      }
      continue;
    }
    if (
      pl.activity === 'riding_bus' ||
      pl.activity === 'inside_building' ||
      pl.activity === 'driving_car' ||
      pl.activity === 'riding_bike'
    ) {
      continue;
    }
    const dx = x - pl.x;
    const dz = z - pl.z;
    if (Math.abs(dx) > 1.2 || Math.abs(dz) > 1.2) continue;
    const push = resolveCircleVsCircle(x, z, r, pl.x, pl.z, 0.38);
    if (push) {
      x += push.pushX * 0.55;
      z += push.pushZ * 0.55;
    }
  }

  return { x, z, collidedWithId };
}

/**
 * Resolves all static hitbox, vehicle hitbox, citizen personal-space, water, and slab-edge collisions
 * for a single walking NPC, returning the corrected (x, z) and collided entity ID.
 */
export function resolveNpcCollisions(
  npc: NpcAgent,
  hitboxes: EntityHitbox[],
  allNpcs: NpcAgent[],
  buses: BusVehicle[],
  cars: AmbientCar[] = [],
  bikes: CampusBike[] = [],
  players: HumanPlayerState[] = [],
): { x: number; z: number; collidedWithId: string | null } {
  return resolveWalkerAtPoint(
    npc.x,
    npc.z,
    npc.radius,
    npc.id,
    hitboxes,
    allNpcs,
    buses,
    cars,
    bikes,
    players,
  );
}

/**
 * Resolves collisions for a manually-driven car against campus slab bounds, fjord water,
 * solid buildings/trees/props, buses, and other cars using 3 longitudinal hull circles.
 */
export function resolveCarCollisions(
  cx: number,
  cz: number,
  halfLength: number,
  halfWidth: number,
  angle: number,
  selfId: string,
  hitboxes: EntityHitbox[],
  buses: BusVehicle[],
  cars: AmbientCar[],
): { x: number; z: number; collided: boolean } {
  let x = cx;
  let z = cz;
  let collided = false;

  const limit = CAMPUS_HALF_SIZE - halfLength - 2.5;
  if (x < -limit) { x = -limit; collided = true; }
  if (x > limit) { x = limit; collided = true; }
  if (z < -limit) { z = -limit; collided = true; }
  if (z > limit) { z = limit; collided = true; }

  const shoreX = fjordShorelineX(z) + halfWidth + 1.8;
  if (x < shoreX && z > -58 && z < 78) {
    x = shoreX;
    collided = true;
  }

  const fwdX = Math.cos(angle);
  const fwdZ = Math.sin(angle);
  const probeOffsets = [-halfLength * 0.58, 0, halfLength * 0.58];
  const probeR = halfWidth + 0.08;

  for (const off of probeOffsets) {
    const px = x + fwdX * off;
    const pz = z + fwdZ * off;

    for (let i = 0; i < hitboxes.length; i++) {
      const hb = hitboxes[i];
      if (!hb.solidForWalkers) continue;
      const maxReach = hb.radius + probeR + 2;
      if (Math.abs(px - hb.x) > maxReach || Math.abs(pz - hb.z) > maxReach) continue;

      if (hb.shape === 'obb') {
        const push = resolveCircleVsOBB(px, pz, probeR, hb.x, hb.z, hb.halfW, hb.halfD, hb.angle);
        if (push) {
          x += push.pushX;
          z += push.pushZ;
          collided = true;
        }
      } else {
        const push = resolveCircleVsCircle(px, pz, probeR, hb.x, hb.z, hb.radius);
        if (push) {
          x += push.pushX;
          z += push.pushZ;
          collided = true;
        }
      }
    }

    for (let i = 0; i < buses.length; i++) {
      const bus = buses[i];
      const maxReach = bus.length * 0.55 + probeR + 2;
      if (Math.abs(px - bus.x) > maxReach || Math.abs(pz - bus.z) > maxReach) continue;
      const push = resolveCircleVsOBB(
        px,
        pz,
        probeR,
        bus.x,
        bus.z,
        bus.length * 0.5,
        bus.width * 0.5,
        bus.angle,
      );
      if (push) {
        x += push.pushX;
        z += push.pushZ;
        collided = true;
      }
    }

    for (let i = 0; i < cars.length; i++) {
      const other = cars[i];
      if (other.id === selfId) continue;
      const maxReach = other.length * 0.55 + probeR + 1.5;
      if (Math.abs(px - other.x) > maxReach || Math.abs(pz - other.z) > maxReach) continue;
      const push = resolveCircleVsOBB(
        px,
        pz,
        probeR,
        other.x,
        other.z,
        other.length * 0.5,
        other.width * 0.5,
        other.angle,
      );
      if (push) {
        x += push.pushX;
        z += push.pushZ;
        collided = true;
      }
    }
  }

  return { x, z, collided };
}

/**
 * Steering helper: computes a smooth avoidance vector using exact OBB/circle geometry so NPCs
 * hug building walls cleanly without false repulsions from giant OBB bounding spheres.
 */
export function computeAvoidanceSteer(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  hitboxes: EntityHitbox[],
): { steerX: number; steerZ: number } {
  let steerX = 0;
  let steerZ = 0;
  const lookAhead = 3.2;
  const probeX = x + dirX * lookAhead;
  const probeZ = z + dirZ * lookAhead;
  const probeRadius = 1.15;

  for (let i = 0; i < hitboxes.length; i++) {
    const hb = hitboxes[i];
    if (!hb.solidForWalkers) continue;
    const reach = (hb.shape === 'obb' ? Math.hypot(hb.halfW, hb.halfD) : hb.radius) + probeRadius + 1.0;
    if (Math.abs(probeX - hb.x) > reach || Math.abs(probeZ - hb.z) > reach) continue;

    let pushX = 0;
    let pushZ = 0;
    if (hb.shape === 'obb') {
      const push = resolveCircleVsOBB(probeX, probeZ, probeRadius, hb.x, hb.z, hb.halfW, hb.halfD, hb.angle);
      if (!push) continue;
      pushX = push.pushX;
      pushZ = push.pushZ;
    } else {
      const push = resolveCircleVsCircle(probeX, probeZ, probeRadius, hb.x, hb.z, hb.radius);
      if (!push) continue;
      pushX = push.pushX;
      pushZ = push.pushZ;
    }

    const pLen = Math.hypot(pushX, pushZ);
    if (pLen > 1e-4) {
      const nx = pushX / pLen;
      const nz = pushZ / pLen;
      const tx = -nz;
      const tz = nx;
      const sideSign = tx * dirX + tz * dirZ >= 0 ? 1 : -1;
      const weight = Math.min(1.5, pLen * 0.9);
      steerX += (nx * 0.55 + tx * sideSign * 0.95) * weight;
      steerZ += (nz * 0.55 + tz * sideSign * 0.95) * weight;
    }
  }

  // Avoid stepping into Borgundfjorden
  const shoreX = fjordShorelineX(probeZ) + 2.5;
  if (probeX < shoreX && probeZ > -58 && probeZ < 78) {
    steerX += 1.4;
  }

  return { steerX, steerZ };
}

/**
 * Checks whether a bus or car has clear lane space ahead so vehicles keep safe following
 * distance and yield to pedestrians, cyclists, buses, and other cars without overlapping.
 */
export function isVehicleClearAhead(
  vehX: number,
  vehZ: number,
  vehAngle: number,
  halfLength: number,
  halfWidth: number,
  selfId: string,
  buses: BusVehicle[],
  cars: AmbientCar[],
  bikes: CampusBike[],
  npcs: NpcAgent[],
  players: HumanPlayerState[] = [],
): boolean {
  const cos = Math.cos(-vehAngle);
  const sin = Math.sin(-vehAngle);
  const fwdX = Math.cos(vehAngle);
  const fwdZ = Math.sin(vehAngle);
  const minFwd = halfLength * 0.65;
  const maxPedFwd = halfLength + 3.6;
  const maxVehFwd = halfLength + 6.4;
  const pedLaneHalfW = halfWidth + 0.45;
  const vehLaneHalfW = halfWidth + 0.65;

  // 1. Check walking NPCs directly in road lane ahead
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (
      npc.state === 'riding_bus' ||
      npc.state === 'inside_building' ||
      npc.state === 'driving_car' ||
      npc.state === 'riding_bike'
    ) {
      continue;
    }
    const dx = npc.x - vehX;
    const dz = npc.z - vehZ;
    if (Math.abs(dx) > maxPedFwd + 2 || Math.abs(dz) > maxPedFwd + 2) continue;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (lx > minFwd && lx < maxPedFwd && Math.abs(lz) < pedLaneHalfW) {
      return false;
    }
  }

  // 2. Check outdoor Human Players directly ahead
  for (let i = 0; i < players.length; i++) {
    const pl = players[i];
    if (
      pl.activity === 'riding_bus' ||
      pl.activity === 'inside_building' ||
      pl.activity === 'driving_car' ||
      pl.activity === 'arriving_car'
    ) {
      continue;
    }
    const dx = pl.x - vehX;
    const dz = pl.z - vehZ;
    if (Math.abs(dx) > maxPedFwd + 2 || Math.abs(dz) > maxPedFwd + 2) continue;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (lx > minFwd && lx < maxPedFwd && Math.abs(lz) < pedLaneHalfW) {
      return false;
    }
  }

  // 3. Check Bikes directly ahead
  for (let i = 0; i < bikes.length; i++) {
    const bk = bikes[i];
    const dx = bk.x - vehX;
    const dz = bk.z - vehZ;
    if (Math.abs(dx) > maxPedFwd + 2 || Math.abs(dz) > maxPedFwd + 2) continue;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (lx > minFwd && lx < maxPedFwd + 0.6 && Math.abs(lz) < pedLaneHalfW + 0.15) {
      return false;
    }
  }

  // 4. Check Buses ahead with heading awareness (never deadlock on opposite-lane traffic)
  for (let i = 0; i < buses.length; i++) {
    const b = buses[i];
    if (b.id === selfId) continue;
    const dx = b.x - vehX;
    const dz = b.z - vehZ;
    if (Math.abs(dx) > maxVehFwd + 7 || Math.abs(dz) > maxVehFwd + 7) continue;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const dot = fwdX * Math.cos(b.angle) + fwdZ * Math.sin(b.angle);

    if (dot >= 0.25) {
      // Same direction: maintain smooth following distance
      if (lx > 0.5 && lx < maxVehFwd + 5.2 && Math.abs(lz) < vehLaneHalfW + 0.85) {
        return false;
      }
    } else if (dot > -0.35) {
      // Crossing path: yield at close range with deterministic ID tie-breaker
      if (
        lx > 0.5 &&
        lx < halfLength + 4.8 &&
        Math.abs(lz) < vehLaneHalfW + 0.7 &&
        selfId > b.id
      ) {
        return false;
      }
    } else if (lx > 0.5 && lx < halfLength + 3.2 && Math.abs(lz) < halfWidth + 0.45 && selfId > b.id) {
      return false;
    }
  }

  // 5. Check Cars ahead with heading awareness
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.id === selfId) continue;
    const dx = c.x - vehX;
    const dz = c.z - vehZ;
    if (Math.abs(dx) > maxVehFwd + 4 || Math.abs(dz) > maxVehFwd + 4) continue;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const dot = fwdX * Math.cos(c.angle) + fwdZ * Math.sin(c.angle);

    if (dot >= 0.25) {
      if (lx > 0.5 && lx < maxVehFwd + 2.0 && Math.abs(lz) < vehLaneHalfW + 0.45) {
        return false;
      }
    } else if (dot > -0.35) {
      if (
        lx > 0.5 &&
        lx < halfLength + 3.6 &&
        Math.abs(lz) < vehLaneHalfW + 0.4 &&
        selfId > c.id
      ) {
        return false;
      }
    } else if (lx > 0.5 && lx < halfLength + 2.2 && Math.abs(lz) < halfWidth + 0.3 && selfId > c.id) {
      return false;
    }
  }

  return true;
}

export function isBusClearToMove(
  busX: number,
  busZ: number,
  busAngle: number,
  npcs: NpcAgent[],
  buses: BusVehicle[] = [],
  cars: AmbientCar[] = [],
  bikes: CampusBike[] = [],
  players: HumanPlayerState[] = [],
  selfId = '',
): boolean {
  return isVehicleClearAhead(
    busX,
    busZ,
    busAngle,
    6.0,
    1.28,
    selfId,
    buses,
    cars,
    bikes,
    npcs,
    players,
  );
}

