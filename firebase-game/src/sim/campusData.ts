import type { EntityHitbox } from './types';

/**
 * Real-world metric scale: 1 unit = 1 meter.
 * Full diorama slab spans X in [-130, 130], Z in [-130, 130] (260m x 260m).
 * Camera default orbits from (-205, 170, 205) looking at (0, 0, 0),
 * matching the reference NTNU Ålesund isometric cutaway diorama 100%.
 */
export const CAMPUS_HALF_SIZE = 130;

export const ROUNDABOUT_CENTER = { x: -64, z: 96, outerRadius: 15, innerRadius: 6.5 };

export interface RoadPolyline {
  id: string;
  width: number;
  points: { x: number; z: number }[];
}

export const CAMPUS_ROADS: RoadPolyline[] = [
  // Curved coastal highway (Borgundvegen) from upper-left to roundabout
  {
    id: 'coastal_highway',
    width: 10.5,
    points: [
      { x: -116, z: -98 },
      { x: -102, z: -64 },
      { x: -86, z: -26 },
      { x: -79, z: 12 },
      { x: -77, z: 48 },
      { x: -74, z: 76 },
      { x: -67.5, z: 81.2 },
    ],
  },
  // Front-right coastal access road from roundabout to east side
  {
    id: 'south_east_road',
    width: 10.5,
    points: [
      { x: -48.9, z: 96.0 },
      { x: -12, z: 102 },
      { x: 34, z: 104 },
      { x: 78, z: 96 },
      { x: 102, z: 68 },
      { x: 115, z: 22 },
      { x: 120, z: -48 },
      { x: 120, z: -112 },
    ],
  },
  // Central Campus Boulevard (Larsgårdsvegen) from roundabout diagonally up-right (clean clearance from Fogdegården, Ankeret & NMK)
  {
    id: 'campus_boulevard',
    width: 9.2,
    points: [
      { x: -49.5, z: 91.7 },
      { x: -12, z: 88 },
      { x: -4, z: 58 },
      { x: -1, z: 24 },
      { x: 4, z: -12 },
      { x: 10, z: -48 },
      { x: 11, z: -84 },
      { x: 6, z: -106 },
      { x: -14, z: -112 },
    ],
  },
  // North campus connector behind NMK
  {
    id: 'north_connector',
    width: 8.5,
    points: [
      { x: -14, z: -112 },
      { x: -58, z: -112 },
      { x: -98, z: -104 },
      { x: -116, z: -98 },
    ],
  },
];

// Compute Norwegian right-hand lane points (offsetting rightward by laneOffset meters)
export function computeRightHandLanePoints<T extends { x: number; z: number }>(
  points: T[],
  laneOffset = 2.1,
  closed = true,
): T[] {
  const n = points.length;
  if (n < 2) return points;
  return points.map((pt, i) => {
    const prev = points[(i - 1 + n) % n];
    const next = points[(i + 1) % n];
    const p1 = closed || i > 0 ? prev : pt;
    const p2 = closed || i < n - 1 ? next : pt;
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz) || 1;
    // Right-hand side perpendicular to forward (dx, dz) in XZ plane (+X right, +Z south): (-uz, ux)
    const rx = -dz / len;
    const rz = dx / len;
    return {
      ...pt,
      x: Math.round((pt.x + rx * laneOffset) * 10) / 10,
      z: Math.round((pt.z + rz * laneOffset) * 10) / 10,
    };
  });
}

// Bus loop route (visits all 3 bus stops & roundabout on the exact road alignment!)
export const BUS_ROUTE_POINTS: { x: number; z: number; stopId?: string }[] = [
  { x: -104, z: -74 },
  { x: -87, z: -28 },
  { x: -79, z: 16, stopId: 'stop_fjord' }, // Bus Stop 1: Fjord / NMK West
  { x: -76, z: 62 },
  { x: -70, z: 84 },
  { x: -53, z: 89 },
  { x: -12, z: 88 },
  { x: -4, z: 58 },
  { x: -1, z: 26, stopId: 'stop_ankeret' }, // Bus Stop 2: Ankeret / Fogdegården
  { x: 4, z: -12 },
  { x: 10, z: -50 },
  { x: 11, z: -86 },
  { x: 14, z: -105 }, // Pass east of NMK North before the north bus stop
  { x: -18, z: -107, stopId: 'stop_nmk_north' }, // Bus Stop 3: NMK North / Forest Trail
  { x: -58, z: -112 },
  { x: -108, z: -100 },
];

export const BUS_LANE_POINTS = computeRightHandLanePoints(BUS_ROUTE_POINTS, 2.0, true);

// Secondary car loop using front-right road + counter-clockwise roundabout arc (clean lane separation, zero hairpins!)
export const CAR_EAST_LOOP_POINTS: { x: number; z: number }[] = [
  { x: -48, z: 99 },
  { x: -12, z: 104 },
  { x: 36, z: 106 },
  { x: 79, z: 97 },
  { x: 104, z: 68 },
  { x: 117, z: 22 },
  { x: 122, z: -48 },
  { x: 122, z: -102 },
  { x: 117, z: -105 },
  { x: 117, z: -48 },
  { x: 112, z: 20 },
  { x: 99, z: 65 },
  { x: 75, z: 92 },
  { x: 34, z: 99 },
  { x: -12, z: 97 },
  { x: -49, z: 91 },
  { x: -68, z: 84 },
  { x: -76, z: 96 },
  { x: -68, z: 108 },
];

export const CAR_EAST_LANE_POINTS = CAR_EAST_LOOP_POINTS;

// Fetching car drop-off path from the Cabin in the Woods clearing -> Ankeret Plaza drop-off (index 5) -> departs south-west
export const ARRIVAL_DROP_OFF_ROUTE: { x: number; z: number }[] = computeRightHandLanePoints(
  [
    { x: 18, z: -107 }, // 0: Cabin in the Woods clearing pickup
    { x: 10, z: -108 }, // 1: Woods trail onto north connector
    { x: 11, z: -84 },  // 2: Larsgårdsvegen North
    { x: 10, z: -48 },  // 3: Lanternen West
    { x: 4, z: -12 },   // 4: Central Boulevard Mid
    { x: 0, z: 32 },    // 5: Drop-off stop outside Ankeret Plaza
    { x: -3, z: 52 },   // 6: Departure south
    { x: -12, z: 88 },  // 7: Approach roundabout
    { x: -52, z: 91 },  // 8: Exits west
    { x: -75, z: 66 },  // 9: Coastal highway exit
  ],
  2.0,
  false,
);

// Dedicated bike routes along campus walkways and coastal paths for the 1-2 campus cyclists
export const BIKE_ROUTE_POINTS: { x: number; z: number }[] = [
  { x: -86, z: 10 },
  { x: -86, z: 44 },
  { x: -82, z: 58 },
  { x: -68, z: 76 },
  { x: -46, z: 84 },
  { x: -22, z: 84 },
  { x: -12, z: 75 },
  { x: 30, z: 78 },
  { x: 34, z: 52 },
  { x: 28, z: 48 },
  { x: 74, z: 40 },
  { x: 84, z: -18 },
  { x: 40, z: -18 },
  { x: -8, z: -22 },
  { x: -66, z: -22 },
];

export function isPointOnRoad(x: number, z: number, extraMargin = 0.5): boolean {
  const rbDist = Math.hypot(x - ROUNDABOUT_CENTER.x, z - ROUNDABOUT_CENTER.z);
  if (rbDist <= ROUNDABOUT_CENTER.outerRadius + extraMargin && rbDist >= ROUNDABOUT_CENTER.innerRadius - extraMargin) {
    return true;
  }
  for (const road of CAMPUS_ROADS) {
    const halfW = road.width * 0.5 + extraMargin;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq)) : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      if (Math.hypot(x - px, z - pz) <= halfW) return true;
    }
  }
  return false;
}

export interface NavNode {
  x: number;
  z: number;
  neighbors: number[];
}

// Connected campus pedestrian walkway graph that cleanly routes around every building
export const CAMPUS_NAV_NODES: NavNode[] = [
  { x: -88, z: 22, neighbors: [1, 2] }, // 0: Fjord Pier
  { x: -70, z: 16, neighbors: [0, 2, 3, 5] }, // 1: Stop Fjord
  { x: -64, z: 44, neighbors: [0, 1, 3, 4, 9] }, // 2: Fogde West Path
  { x: -34, z: 32, neighbors: [1, 2, 4, 6, 7, 23] }, // 3: NMK South Plaza East
  { x: -30, z: 68, neighbors: [2, 3, 8, 9] }, // 4: Fogdegården Lawn
  { x: -64, z: -22, neighbors: [1, 6, 17, 23] }, // 5: NMK South Apron West
  { x: -4, z: -20, neighbors: [3, 5, 10, 11, 18, 23, 24] }, // 6: Central Boulevard Mid-North
  { x: -2, z: 36, neighbors: [3, 8, 12] }, // 7: Stop Ankeret East Side
  { x: -10, z: 64, neighbors: [4, 7, 9, 13] }, // 8: Fogde East Gate
  { x: -46, z: 86, neighbors: [2, 4, 8] }, // 9: Near Roundabout
  { x: 18, z: -20, neighbors: [6, 11, 14, 25] }, // 10: Ankeret North Walkway
  { x: 16, z: -48, neighbors: [6, 10, 19, 20, 24] }, // 11: Lanternen West Walk
  { x: 24, z: 42, neighbors: [7, 13, 14] }, // 12: Ankeret South Plaza
  { x: 28, z: 66, neighbors: [8, 12, 15] }, // 13: South Parking / Wedge West
  { x: 64, z: 26, neighbors: [10, 12, 15, 16, 25] }, // 14: Ankeret East Passage
  { x: 78, z: 54, neighbors: [13, 14, 16] }, // 15: South Wedge East
  { x: 84, z: -14, neighbors: [14, 15, 21, 25] }, // 16: East Lawn
  { x: -72, z: -102, neighbors: [5, 18] }, // 17: NMK North-West
  { x: -18, z: -102, neighbors: [6, 17, 19, 22] }, // 18: Stop NMK North
  { x: 14, z: -88, neighbors: [11, 18, 20, 22] }, // 19: North Ridge Trail
  { x: 68, z: -84, neighbors: [11, 19, 21] }, // 20: Terraced Amphitheater
  { x: 84, z: -50, neighbors: [16, 20, 25] }, // 21: East Parking Walk
  { x: 18, z: -107, neighbors: [18, 19] }, // 22: Woods Setup Cabin Clearing
  { x: -34, z: -20, neighbors: [3, 5, 6, 24] }, // 23: NMK South Courtyard
  { x: -14, z: -48, neighbors: [6, 11, 23] }, // 24: NMK Mid East Plaza
  { x: 52, z: -18, neighbors: [10, 14, 16, 21] }, // 25: Lab Hall South Walk
];

export function segmentIntersectsAnyBuilding(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  hitboxes: EntityHitbox[],
): boolean {
  const segLen = Math.hypot(bx - ax, bz - az);
  const samples = Math.max(8, Math.ceil(segLen / 3.2));
  for (let s = 1; s < samples; s++) {
    const t = s / samples;
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    // Never route straight across the fjord shoreline bay
    if (px < -93.5 && pz > -22 && pz < 74) return true;
    for (let i = 0; i < hitboxes.length; i++) {
      const hb = hitboxes[i];
      if (!hb.solidForWalkers) continue;
      if (hb.kind !== 'building' && hb.kind !== 'house' && hb.kind !== 'boathouse') continue;
      const cos = Math.cos(-hb.angle);
      const sin = Math.sin(-hb.angle);
      const dx = px - hb.x;
      const dz = pz - hb.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) < hb.halfW + 0.9 && Math.abs(lz) < hb.halfD + 0.9) {
        return true;
      }
    }
  }
  return false;
}

export function findCampusPath(
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  hitboxes: EntityHitbox[],
): { x: number; z: number }[] {
  const distDirect = Math.hypot(tx - sx, tz - sz);
  if (distDirect < 24 && !segmentIntersectsAnyBuilding(sx, sz, tx, tz, hitboxes)) {
    return [{ x: tx, z: tz }];
  }

  let startNode = 0;
  let endNode = 0;
  let bestStartClear = Infinity;
  let bestEndClear = Infinity;
  let bestStartAny = Infinity;
  let bestEndAny = Infinity;
  let fallbackStart = 0;
  let fallbackEnd = 0;

  for (let i = 0; i < CAMPUS_NAV_NODES.length; i++) {
    const n = CAMPUS_NAV_NODES[i];
    const ds = (n.x - sx) * (n.x - sx) + (n.z - sz) * (n.z - sz);
    const de = (n.x - tx) * (n.x - tx) + (n.z - tz) * (n.z - tz);
    if (ds < bestStartAny) {
      bestStartAny = ds;
      fallbackStart = i;
    }
    if (de < bestEndAny) {
      bestEndAny = de;
      fallbackEnd = i;
    }
    if (ds < bestStartClear && !segmentIntersectsAnyBuilding(sx, sz, n.x, n.z, hitboxes)) {
      bestStartClear = ds;
      startNode = i;
    }
    if (de < bestEndClear && !segmentIntersectsAnyBuilding(n.x, n.z, tx, tz, hitboxes)) {
      bestEndClear = de;
      endNode = i;
    }
  }
  if (!Number.isFinite(bestStartClear)) startNode = fallbackStart;
  if (!Number.isFinite(bestEndClear)) endNode = fallbackEnd;

  if (startNode === endNode) {
    if (!segmentIntersectsAnyBuilding(sx, sz, tx, tz, hitboxes)) {
      return [{ x: tx, z: tz }];
    }
    return [{ x: CAMPUS_NAV_NODES[startNode].x, z: CAMPUS_NAV_NODES[startNode].z }, { x: tx, z: tz }];
  }

  // Lightweight Dijkstra across walkway nodes
  const dist = new Array(CAMPUS_NAV_NODES.length).fill(Infinity);
  const prev = new Array(CAMPUS_NAV_NODES.length).fill(-1);
  const visited = new Array(CAMPUS_NAV_NODES.length).fill(false);
  dist[startNode] = 0;

  for (let iter = 0; iter < CAMPUS_NAV_NODES.length; iter++) {
    let u = -1;
    let minD = Infinity;
    for (let i = 0; i < dist.length; i++) {
      if (!visited[i] && dist[i] < minD) {
        minD = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endNode) break;
    visited[u] = true;
    const nodeU = CAMPUS_NAV_NODES[u];
    for (const v of nodeU.neighbors) {
      if (visited[v]) continue;
      const nodeV = CAMPUS_NAV_NODES[v];
      const w = Math.hypot(nodeV.x - nodeU.x, nodeV.z - nodeU.z);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }

  const waypoints: { x: number; z: number }[] = [];
  let curr = endNode;
  while (curr !== -1) {
    waypoints.unshift({ x: CAMPUS_NAV_NODES[curr].x, z: CAMPUS_NAV_NODES[curr].z });
    if (curr === startNode) break;
    curr = prev[curr];
  }
  waypoints.push({ x: tx, z: tz });

  // String-pull initial node if next waypoint or target is already unobstructed from start
  if (
    waypoints.length >= 2 &&
    !segmentIntersectsAnyBuilding(sx, sz, waypoints[1].x, waypoints[1].z, hitboxes)
  ) {
    waypoints.shift();
  }
  return waypoints;
}

export interface CameraPreset {
  id: string;
  label: string;
  labelNo: string;
  pos: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'full',
    label: 'Full Campus',
    labelNo: 'Hele Campus',
    pos: [-275, 215, 275],
    target: [0, -6, 6],
  },
  {
    id: 'ankeret',
    label: 'Ankeret Rotunda',
    labelNo: 'Ankeret',
    pos: [-36, 48, 72],
    target: [26, 4, 14],
  },
  {
    id: 'fjord',
    label: 'Fjord & Naust',
    labelNo: 'Naustene',
    pos: [-148, 32, 82],
    target: [-98, 2, 26],
  },
  {
    id: 'roundabout',
    label: 'Roundabout & Buses',
    labelNo: 'Rundkjøring',
    pos: [-110, 34, 146],
    target: [-56, 2, 84],
  },
  {
    id: 'fogdegarden',
    label: 'Fogdegården',
    labelNo: 'Fogdegården',
    pos: [-74, 30, 108],
    target: [-32, 3, 62],
  },
  {
    id: 'terraces',
    label: 'Terraced Hill',
    labelNo: 'Amfiet',
    pos: [14, 52, -16],
    target: [72, 6, -86],
  },
];

// Parked cars arranged neatly in the 3 campus parking lots from the image
export interface ParkedCarSpec {
  id: string;
  x: number;
  z: number;
  angle: number;
  color: string;
}

const CAR_PALETTE = [
  '#d8dde4',
  '#2f3744',
  '#5e6b7c',
  '#9e2f2f',
  '#2c537e',
  '#c49a45',
  '#3e6b58',
  '#1f242c',
  '#b6bec8',
];

function buildParkedCars(): ParkedCarSpec[] {
  const cars: ParkedCarSpec[] = [];
  let idx = 0;

  // 1. Main NMK Parking Lot (left-center, x in [-66, -8], z in [-14, +24])
  const nmkRows = [-10, -2, 6, 15, 22];
  for (let r = 0; r < nmkRows.length; r++) {
    const rz = nmkRows[r];
    for (let cx = -62; cx <= -12; cx += 4.2) {
      // Skip tree island gaps in the middle
      if (r >= 2 && cx > -46 && cx < -36) continue;
      if ((r * 7 + Math.round(cx)) % 5 === 0) continue; // some empty spots
      cars.push({
        id: `parked_nmk_${idx++}`,
        x: cx,
        z: rz,
        angle: r % 2 === 0 ? 0.08 : Math.PI + 0.08,
        color: CAR_PALETTE[idx % CAR_PALETTE.length],
      });
    }
  }

  // 2. Central-Front Parking Lot (below Ankeret, x in [1, +19], z in [+54, +72])
  for (let rz = 56; rz <= 70; rz += 8) {
    for (let cx = 2; cx <= 18; cx += 4.2) {
      if ((rz + Math.round(cx)) % 4 === 0) continue;
      cars.push({
        id: `parked_mid_${idx++}`,
        x: cx,
        z: rz,
        angle: 0,
        color: CAR_PALETTE[(idx + 2) % CAR_PALETTE.length],
      });
    }
  }

  // 3. East Parking Lot (between Lab Hall and East Wing, x in [74, 83], z in [-72, -16])
  for (let cz = -68; cz <= -18; cz += 4.2) {
    if (Math.round(cz) % 7 === 0) continue;
    cars.push({
      id: `parked_east_${idx++}`,
      x: 78,
      z: cz,
      angle: Math.PI / 2,
      color: CAR_PALETTE[(idx + 4) % CAR_PALETTE.length],
    });
  }

  return cars;
}

export const PARKED_CARS: ParkedCarSpec[] = buildParkedCars();

export interface TreeSpec {
  id: string;
  x: number;
  z: number;
  scale: number;
  tint: string;
  isPine: boolean;
}

function buildCampusTrees(): TreeSpec[] {
  const trees: TreeSpec[] = [];
  let idx = 0;

  // Dense back forest ridge (z in [-126, -96], x in [-118, +115])
  for (let gx = -114; gx <= 112; gx += 7.5) {
    for (let gz = -124; gz <= -98; gz += 7.2) {
      // Leave sunlit gravel walking trail & Cabin in the Woods clearing open around (20, -116)
      if (Math.abs(gx - 18) < 6.5) continue;
      if (Math.hypot(gx - 20, gz - -116) < 9.5) continue;
      // Leave terrace opening clear on upper-right
      if (gx > 46 && gz > -110) continue;
      const jx = ((idx * 37) % 10) * 0.35 - 1.7;
      const jz = ((idx * 53) % 10) * 0.35 - 1.7;
      const tx = gx + jx;
      const tz = gz + jz;
      if (Math.hypot(tx - 20, tz - -116) < 8.5) continue;
      if (Math.hypot(tx - -18, tz - -104) < 7.5) continue; // Keep the north bus stop clear
      if (isPointOnRoad(tx, tz, 1.0)) continue;
      trees.push({
        id: `tree_ridge_${idx++}`,
        x: tx,
        z: tz,
        scale: 0.85 + ((idx * 17) % 10) * 0.06,
        tint: idx % 4 === 0 ? '#2f5d32' : idx % 3 === 0 ? '#4c803b' : '#3d6f36',
        isPine: idx % 3 === 0,
      });
    }
  }

  // Coastal embankment trees between fjord road and NMK / parking
  const accentSpots: [number, number, number, string, boolean][] = [
    [-82, -52, 1.0, '#4a7c38', false],
    [-80, -38, 0.9, '#3d6f36', false],
    [-70, 32, 0.95, '#4c803b', false],
    [-68, 46, 1.05, '#3d6f36', false],
    [-64, 60, 0.9, '#578b41', false],
    [-40, 12, 0.8, '#5a8f43', false],
    [-24, 12, 0.85, '#4c803b', false],
    // Fogdegården historic cottage grove
    [-54, 48, 1.1, '#3d6f36', false],
    [-52, 66, 0.95, '#55873e', false],
    [-28, 68, 1.0, '#4c803b', false],
    [-12, 66, 1.15, '#3b6a34', false],
    [-22, 88, 0.85, '#4e833d', false],
    // Roundabout & front-right trees
    [-64, 96, 0.72, '#4a7c38', false],
    [-92, 92, 0.95, '#3d6f36', false],
    [-82, 108, 1.05, '#4c803b', false],
    [-38, 114, 0.9, '#568a40', false],
    [12, 112, 0.95, '#447638', false],
    [52, 112, 0.9, '#d18a32', false], // autumn accent near wedge building
    // Ankeret plaza autumn & green trees
    [4, 34, 0.85, '#d69338', false],
    [16, 40, 0.9, '#c97e2c', false],
    [34, 44, 0.8, '#568a40', false],
    [52, 42, 0.9, '#d18a32', false],
    // East lawn trees
    [82, 34, 1.0, '#4c803b', false],
    [94, 48, 1.05, '#3d6f36', false],
    [102, 12, 0.95, '#568a40', false],
    [66, -16, 0.85, '#447638', false],
  ];

  for (const [x, z, scale, tint, isPine] of accentSpots) {
    if (isPointOnRoad(x, z, 1.0)) continue;
    if (PARKED_CARS.some((pc) => Math.hypot(pc.x - x, pc.z - z) < 3.5)) continue;
    trees.push({
      id: `tree_campus_${idx++}`,
      x,
      z,
      scale,
      tint,
      isPine,
    });
  }

  return trees;
}

export const CAMPUS_TREES: TreeSpec[] = buildCampusTrees();

/**
 * Complete Hitbox Registry for every physical entity on campus.
 * NPCs collide against solidForWalkers obstacles and can interact with every interactable entity.
 */
export function buildCampusHitboxes(): EntityHitbox[] {
  const list: EntityHitbox[] = [
    // --- BUILDINGS ---
    {
      id: 'bldg_nmk_south',
      kind: 'building',
      shape: 'obb',
      x: -36,
      z: -36,
      halfW: 32,
      halfD: 9.5,
      angle: 0.08,
      radius: 33,
      height: 14,
      solidForWalkers: true,
      label: 'NMK Maritime South Wing',
      labelNo: 'NMK Sørfløyen',
      description: 'Norsk Maritimt Kompetansesenter — bridge simulators and maritime innovation labs.',
      interactable: true,
      interactionSpotX: -32.8,
      interactionSpotZ: -24.5,
      entrances: [{ x: -32.8, z: -26.4, angle: -0.08, label: 'NMK Main South Door' }],
    },
    {
      id: 'bldg_nmk_mid',
      kind: 'building',
      shape: 'obb',
      x: -34,
      z: -62,
      halfW: 33,
      halfD: 9.5,
      angle: 0.08,
      radius: 34,
      height: 15,
      solidForWalkers: true,
      label: 'NMK Maritime Center Wing',
      labelNo: 'NMK Midtfløyen',
      description: 'Offshore vessel simulation halls and ocean engineering classrooms.',
      interactable: true,
      interactionSpotX: -34.8,
      interactionSpotZ: -50.2,
      entrances: [{ x: -34.8, z: -52.4, angle: -0.08, label: 'NMK Courtyard Door' }],
    },
    {
      id: 'bldg_nmk_north',
      kind: 'building',
      shape: 'obb',
      x: -32,
      z: -88,
      halfW: 34,
      halfD: 9.5,
      angle: 0.08,
      radius: 35,
      height: 16,
      solidForWalkers: true,
      label: 'NMK Maritime North Wing',
      labelNo: 'NMK Nordfløyen',
      description: 'Marine robotics & autonomous ship research wing.',
      interactable: true,
      interactionSpotX: -27.2,
      interactionSpotZ: -99.8,
      entrances: [{ x: -27.2, z: -97.6, angle: Math.PI - 0.08, label: 'NMK North Entrance' }],
    },
    {
      id: 'bldg_ankeret',
      kind: 'building',
      shape: 'obb',
      x: 33,
      z: 14,
      halfW: 23,
      halfD: 21,
      angle: 0,
      radius: 23,
      height: 13.5,
      solidForWalkers: true,
      label: 'Ankeret (NTNU Main Atrium)',
      labelNo: 'Ankeret Hovedbygg',
      description: 'Iconic circular glass rotunda housing the campus cantina, library, and main auditoriums.',
      interactable: true,
      interactionSpotX: 33,
      interactionSpotZ: 37.6,
      entrances: [
        { x: 33, z: 35.1, angle: 0, label: 'Ankeret Main Glass Atrium Entrance' },
        { x: 9.9, z: 14, angle: -Math.PI / 2, label: 'Ankeret West Boulevard Door' },
      ],
    },
    {
      id: 'bldg_lanternen_tower',
      kind: 'building',
      shape: 'obb',
      x: 28,
      z: -48,
      halfW: 7.5,
      halfD: 22,
      angle: 0,
      radius: 22,
      height: 21,
      solidForWalkers: true,
      label: 'Lanternen Tower Wing',
      labelNo: 'Lanternen Høybygg',
      description: 'Six-story academic research and faculty tower overlooking Borgundfjorden.',
      interactable: true,
      interactionSpotX: 18.2,
      interactionSpotZ: -48,
      entrances: [{ x: 20.4, z: -48, angle: -Math.PI / 2, label: 'Lanternen West Lobby' }],
    },
    {
      id: 'bldg_lab_hall',
      kind: 'building',
      shape: 'obb',
      x: 52,
      z: -46,
      halfW: 16,
      halfD: 19,
      angle: 0,
      radius: 19,
      height: 9.5,
      solidForWalkers: true,
      label: 'Mechatronics & Nursing Labs',
      labelNo: 'Lab- og Verkstedhall',
      description: 'Clinical health simulation suites, prototyping workshops, and student labs.',
      interactable: true,
      interactionSpotX: 52,
      interactionSpotZ: -24.5,
      entrances: [{ x: 52, z: -26.9, angle: 0, label: 'Mechatronics & Nursing Entrance' }],
    },
    {
      id: 'bldg_wedge_south',
      kind: 'building',
      shape: 'obb',
      x: 56,
      z: 70,
      halfW: 18,
      halfD: 13,
      angle: -0.06,
      radius: 18,
      height: 12.5,
      solidForWalkers: true,
      label: 'Teknologibygget (South Wedge)',
      labelNo: 'Teknologibygget',
      description: 'Modern angled white technology and international business faculty wing.',
      interactable: true,
      interactionSpotX: 35.6,
      interactionSpotZ: 68.8,
      entrances: [{ x: 37.9, z: 68.9, angle: -Math.PI / 2 + 0.06, label: 'Teknologibygget West Entrance' }],
    },
    {
      id: 'bldg_east_wing',
      kind: 'building',
      shape: 'obb',
      x: 98,
      z: -48,
      halfW: 10,
      halfD: 34,
      angle: 0,
      radius: 35,
      height: 14,
      solidForWalkers: true,
      label: 'Sundebygget (East Wing)',
      labelNo: 'Sundebygget Øst',
      description: 'Bright east-facing lecture wing beside the green amphitheater terraces.',
      interactable: true,
      interactionSpotX: 85.4,
      interactionSpotZ: -24,
      entrances: [{ x: 87.9, z: -24, angle: -Math.PI / 2, label: 'Sundebygget Main Door' }],
    },

    // --- HISTORIC WOODEN HOUSES (FOGDEGÅRDEN) ---
    {
      id: 'house_fogde_red',
      kind: 'house',
      shape: 'obb',
      x: -42,
      z: 54,
      halfW: 7,
      halfD: 5.5,
      angle: 0.15,
      radius: 9,
      height: 9,
      solidForWalkers: true,
      label: 'Fogdegården Red-Roof Villa',
      labelNo: 'Fogdegården Rødtak',
      description: 'Historic cream-painted Norwegian wooden villa with terracotta roof tiles.',
      interactable: true,
      interactionSpotX: -42.9,
      interactionSpotZ: 61.2,
      entrances: [{ x: -42.8, z: 59.5, angle: -0.15, label: 'Fogdegården Villa Door' }],
    },
    {
      id: 'house_fogde_white',
      kind: 'house',
      shape: 'obb',
      x: -22,
      z: 56,
      halfW: 7.5,
      halfD: 5.5,
      angle: -0.25,
      radius: 9.2,
      height: 9.5,
      solidForWalkers: true,
      label: 'Fogdegården Main White House',
      labelNo: 'Fogdegården Hovedhus',
      description: 'Heritage white timber house hosting cozy student club meetings and quiet study rooms.',
      interactable: true,
      interactionSpotX: -20.6,
      interactionSpotZ: 63.1,
      entrances: [{ x: -20.6, z: 61.3, angle: 0.25, label: 'Fogdegården Porch Door' }],
    },
    {
      id: 'house_cottage_west',
      kind: 'house',
      shape: 'obb',
      x: -41,
      z: 74,
      halfW: 4.5,
      halfD: 4,
      angle: 0.1,
      radius: 6,
      height: 6.5,
      solidForWalkers: true,
      label: 'West Garden Cottage',
      labelNo: 'Vesthuset',
      description: 'Small white wooden Sunnmøre cottage overlooking the coastal roundabout.',
      interactable: true,
      interactionSpotX: -41.5,
      interactionSpotZ: 79.8,
      entrances: [{ x: -41.4, z: 78.0, angle: -0.1, label: 'Vesthuset Front Door' }],
    },
    {
      id: 'house_cottage_east',
      kind: 'house',
      shape: 'obb',
      x: -25,
      z: 77,
      halfW: 4.2,
      halfD: 3.8,
      angle: 0.08,
      radius: 5.6,
      height: 6.2,
      solidForWalkers: true,
      label: 'East Garden Cottage',
      labelNo: 'Østhuset',
      description: 'Traditional whitewashed annex tucked beneath maple trees.',
      interactable: true,
      interactionSpotX: -25.4,
      interactionSpotZ: 82.6,
      entrances: [{ x: -25.3, z: 80.8, angle: -0.08, label: 'Østhuset Front Door' }],
    },
    {
      id: 'bldg_setup_cabin',
      kind: 'house',
      shape: 'obb',
      x: 20,
      z: -116,
      halfW: 5.5,
      halfD: 4.5,
      angle: 0,
      radius: 7.2,
      height: 6.8,
      solidForWalkers: true,
      label: 'Forest Setup Cabin',
      labelNo: 'Skogshytta · Start',
      description: 'Cozy timber cabin in the woods north of campus. Look in the Mirror and write in the Diary to light up the green door & summon your campus ride!',
      interactable: true,
      interactionSpotX: 20,
      interactionSpotZ: -109.8,
      entrances: [{ x: 20, z: -111.5, angle: 0, label: 'Cabin Front Door' }],
    },

    // --- FJORD BOATHOUSES (NAUSTENE) & SAILBOATS ---
    {
      id: 'naust_1',
      kind: 'boathouse',
      shape: 'obb',
      x: -96,
      z: 14,
      halfW: 5,
      halfD: 3.5,
      angle: 0.1,
      radius: 6,
      height: 5.5,
      solidForWalkers: true,
      label: 'Ochre Fjord Boathouse',
      labelNo: 'Gult Naust',
      description: 'Traditional Sunnmøre yellow-ochre boathouse right on Borgundfjorden.',
      interactable: true,
      interactionSpotX: -89.4,
      interactionSpotZ: 14.3,
      entrances: [{ x: -91.0, z: 14.3, angle: Math.PI / 2, label: 'Boathouse East Door' }],
    },
    {
      id: 'naust_2',
      kind: 'boathouse',
      shape: 'obb',
      x: -97,
      z: 27,
      halfW: 5,
      halfD: 3.5,
      angle: 0.1,
      radius: 6,
      height: 5.5,
      solidForWalkers: true,
      label: 'Rowing Club Boathouse',
      labelNo: 'Ronaustet',
      description: 'Timber boathouse storing student kayaks and sailing gear.',
      interactable: true,
      interactionSpotX: -90.2,
      interactionSpotZ: 27.3,
      entrances: [{ x: -92.0, z: 27.3, angle: Math.PI / 2, label: 'Rowing Boathouse Door' }],
    },
    {
      id: 'naust_3',
      kind: 'boathouse',
      shape: 'obb',
      x: -97,
      z: 42,
      halfW: 4.5,
      halfD: 3.2,
      angle: 0.12,
      radius: 5.5,
      height: 5.2,
      solidForWalkers: true,
      label: 'South Fjord Shed',
      labelNo: 'Sørnaustet',
      description: 'Weathered coastal shed with wooden jetty.',
      interactable: true,
      interactionSpotX: -90.2,
      interactionSpotZ: 42.3,
      entrances: [{ x: -92.4, z: 42.3, angle: Math.PI / 2, label: 'South Boathouse Door' }],
    },
    {
      id: 'boat_1',
      kind: 'boat',
      shape: 'circle',
      x: -111,
      z: 8,
      halfW: 2.5,
      halfD: 6,
      angle: 0.25,
      radius: 5.5,
      height: 11,
      solidForWalkers: true,
      label: 'Sailboat "Sunnmøringen"',
      labelNo: 'Seilbåten Sunnmøringen',
      description: 'Student sailing club sloop moored by the timber pier.',
      interactable: true,
      interactionSpotX: -93.0,
      interactionSpotZ: 8,
    },
    {
      id: 'boat_2',
      kind: 'boat',
      shape: 'circle',
      x: -112,
      z: 24,
      halfW: 2.5,
      halfD: 6,
      angle: -0.15,
      radius: 5.5,
      height: 11,
      solidForWalkers: true,
      label: 'Sailboat "Borgund"',
      labelNo: 'Seilbåten Borgund',
      description: 'White keelboat gently bobbing on the fjord swell.',
      interactable: true,
      interactionSpotX: -93.5,
      interactionSpotZ: 23,
    },
    {
      id: 'boat_3',
      kind: 'boat',
      shape: 'circle',
      x: -115,
      z: 40,
      halfW: 2.2,
      halfD: 5,
      angle: 0.35,
      radius: 5,
      height: 9.5,
      solidForWalkers: true,
      label: 'Sailboat "Havbris"',
      labelNo: 'Seilbåten Havbris',
      description: 'Compact regatta sailboat ready for afternoon winds.',
      interactable: true,
      interactionSpotX: -92.5,
      interactionSpotZ: 38,
    },

    // --- BUS STOPS ---
    {
      id: 'stop_fjord',
      kind: 'bus_stop',
      shape: 'circle',
      x: -74,
      z: 16,
      halfW: 2.5,
      halfD: 1.5,
      angle: 0,
      radius: 2.6,
      height: 2.8,
      solidForWalkers: false,
      label: 'Bus Stop: NTNU Fjord / NMK',
      labelNo: 'Busstopp: NMK Vest',
      description: 'Coastal bus bay connecting downtown Ålesund to the maritime campus.',
      interactable: true,
      interactionSpotX: -72,
      interactionSpotZ: 16,
    },
    {
      id: 'stop_ankeret',
      kind: 'bus_stop',
      shape: 'circle',
      x: 4,
      z: 27,
      halfW: 2.2,
      halfD: 1.2,
      angle: 0,
      radius: 2.2,
      height: 2.8,
      solidForWalkers: false,
      label: 'Bus Stop: NTNU Ankeret',
      labelNo: 'Busstopp: NTNU Hovedbygg',
      description: 'Central campus boulevard stop right outside Ankeret plaza.',
      interactable: true,
      interactionSpotX: 5,
      interactionSpotZ: 29,
    },
    {
      id: 'stop_nmk_north',
      kind: 'bus_stop',
      shape: 'circle',
      x: -18,
      z: -104,
      halfW: 2.2,
      halfD: 1.2,
      angle: 0,
      radius: 2.2,
      height: 2.8,
      solidForWalkers: false,
      label: 'Bus Stop: Nordre Campus',
      labelNo: 'Busstopp: Nordre Campus',
      description: 'North campus stop beside the forest walking trail and NMK north wing.',
      interactable: true,
      interactionSpotX: -18,
      interactionSpotZ: -102,
    },

    // --- VENDING MACHINES ---
    {
      id: 'vending_ankeret',
      kind: 'vending',
      shape: 'obb',
      x: 11,
      z: 37,
      halfW: 0.75,
      halfD: 0.55,
      angle: 0,
      radius: 0.9,
      height: 2.1,
      solidForWalkers: true,
      label: 'Ankeret Snack & Soda Vending',
      labelNo: 'Brus- og snacksautomat',
      description: '24/7 campus vending machine stocked with Solo, Kvikk Lunsj, and cold brew.',
      interactable: true,
      interactionSpotX: 11,
      interactionSpotZ: 39.2,
    },
    {
      id: 'vending_nmk',
      kind: 'vending',
      shape: 'obb',
      x: -8,
      z: -24,
      halfW: 0.75,
      halfD: 0.55,
      angle: 0,
      radius: 0.9,
      height: 2.1,
      solidForWalkers: true,
      label: 'NMK Maritime Vending Machine',
      labelNo: 'Kioskautomat NMK',
      description: 'Quick-stop snack and energy drink dispenser outside the NMK south wing.',
      interactable: true,
      interactionSpotX: -8,
      interactionSpotZ: -21.8,
    },
    {
      id: 'vending_wedge',
      kind: 'vending',
      shape: 'obb',
      x: 36,
      z: 66,
      halfW: 0.75,
      halfD: 0.55,
      angle: 0,
      radius: 0.9,
      height: 2.1,
      solidForWalkers: true,
      label: 'Teknologibygget Vending Spot',
      labelNo: 'Snacksautomat Sør',
      description: 'Popular late-study snack & espresso can vending unit.',
      interactable: true,
      interactionSpotX: 34,
      interactionSpotZ: 66,
    },

    // --- REAL-WORLD CAMPUS ACTIVITY KIOSKS (Arcade & Auto Works Garage) ---
    {
      id: 'arcade_kiosk_ankeret',
      kind: 'build_prop',
      shape: 'obb',
      x: 14.4,
      z: 37.0,
      halfW: 0.8,
      halfD: 0.65,
      angle: 0,
      radius: 0.95,
      height: 2.25,
      solidForWalkers: true,
      label: 'NTNU Club Arcade Cabinet',
      labelNo: 'NTNU Arkademaskin',
      description: 'Retro glowing arcade cabinet on Ankeret Plaza featuring 4 Club Penguin-inspired campus mini-games.',
      interactable: true,
      interactionSpotX: 14.4,
      interactionSpotZ: 39.2,
    },
    {
      id: 'garage_kiosk_lot',
      kind: 'build_prop',
      shape: 'obb',
      x: -16.5,
      z: 42.5,
      halfW: 1.25,
      halfD: 0.85,
      angle: 0,
      radius: 1.4,
      height: 2.5,
      solidForWalkers: true,
      label: 'Ålesund Auto Works & Freight Desk',
      labelNo: 'Ålesund Bilverksted & Frakt',
      description: 'Customize your 3D ride (spoilers, neon, rims, turbo), summon your car, or accept Euro Truck campus freight runs.',
      interactable: true,
      interactionSpotX: -16.5,
      interactionSpotZ: 45.0,
    },

    // --- OUTDOOR BENCHES & PLAZAS ---
    {
      id: 'plaza_ankeret_coffee',
      kind: 'plaza',
      shape: 'circle',
      x: 20,
      z: 40,
      halfW: 2.4,
      halfD: 1.8,
      angle: 0,
      radius: 2.4,
      height: 2.4,
      solidForWalkers: true,
      label: 'Ankeret Coffee Kiosk & Plaza',
      labelNo: 'Kaffetorget ved Ankeret',
      description: 'Sunny stone courtyard with outdoor espresso cart, kanelboller, and wooden tables.',
      interactable: true,
      interactionSpotX: 20,
      interactionSpotZ: 43,
    },
    {
      id: 'tent_wardrobe',
      kind: 'wardrobe_tent',
      shape: 'obb',
      x: 42,
      z: 42,
      halfW: 2.8,
      halfD: 2.2,
      angle: 0,
      radius: 3.1,
      height: 3.6,
      solidForWalkers: true,
      label: 'Campus Wardrobe Tent',
      labelNo: 'Klesteltet',
      description: 'Cozy Nordic styling tent stocked with 56 campus outfits, knitwear, and coastal gear.',
      interactable: true,
      interactionSpotX: 39.0,
      interactionSpotZ: 42,
    },
    {
      id: 'bench_plaza_1',
      kind: 'bench',
      shape: 'circle',
      x: 8,
      z: 36,
      halfW: 1.2,
      halfD: 0.5,
      angle: 0,
      radius: 1.4,
      height: 0.9,
      solidForWalkers: true,
      label: 'Courtyard Cedar Bench',
      labelNo: 'Benk ved Ankeret',
      description: 'Warm timber bench beneath autumn maples.',
      interactable: true,
      interactionSpotX: 8,
      interactionSpotZ: 37.8,
    },
    {
      id: 'bench_fjord_1',
      kind: 'bench',
      shape: 'circle',
      x: -88,
      z: 20,
      halfW: 1.2,
      halfD: 0.5,
      angle: 0,
      radius: 1.4,
      height: 0.9,
      solidForWalkers: true,
      label: 'Fjord Pier Bench',
      labelNo: 'Bryggebenken',
      description: 'Overlooks sailboats and the mountains across Borgundfjorden.',
      interactable: true,
      interactionSpotX: -86.5,
      interactionSpotZ: 20,
    },
    {
      id: 'bench_fogde_1',
      kind: 'bench',
      shape: 'circle',
      x: -31,
      z: 65,
      halfW: 1.2,
      halfD: 0.5,
      angle: 0,
      radius: 1.4,
      height: 0.9,
      solidForWalkers: true,
      label: 'Fogdegården Garden Bench',
      labelNo: 'Hagebenken',
      description: 'Quiet green lawn bench between the historic white wooden villas.',
      interactable: true,
      interactionSpotX: -31,
      interactionSpotZ: 67,
    },
    {
      id: 'terrace_amfi',
      kind: 'terrace',
      shape: 'circle',
      x: 74,
      z: -92,
      halfW: 14,
      halfD: 12,
      angle: 0,
      radius: 4,
      height: 8,
      solidForWalkers: false,
      label: 'Green Amphitheater Terraces',
      labelNo: 'Grøntamfiet',
      description: 'Stepped grassy hillside terraces leading up into the lush forest ridge.',
      interactable: true,
      interactionSpotX: 72,
      interactionSpotZ: -90,
    },
    {
      id: 'creator_dumpling',
      kind: 'creator_dumpling',
      shape: 'circle',
      x: 68,
      z: -82,
      halfW: 1.2,
      halfD: 1.2,
      angle: 0,
      radius: 1.35,
      height: 2.2,
      solidForWalkers: true,
      label: 'Mystic Golden Dumpling',
      labelNo: 'Magisk Gylden Dumpling',
      description: 'An ancient glowing Ålesund dumpling perched atop the Green Amphitheater overlook. Eat it to unlock God Mode (Fly, Build-in-Hand & Leave Mortal Body)!',
      interactable: true,
      interactionSpotX: 68,
      interactionSpotZ: -79.4,
    },
    {
      id: 'roundabout_island',
      kind: 'tree',
      shape: 'circle',
      x: -64,
      z: 96,
      halfW: 6,
      halfD: 6,
      angle: 0,
      radius: 6.5,
      height: 6,
      solidForWalkers: true,
      label: 'Campus Roundabout Island',
      labelNo: 'Rundkjøringen',
      description: 'Landscaped circular traffic island connecting the fjord highway and campus boulevard.',
      interactable: true,
      interactionSpotX: -54,
      interactionSpotZ: 96,
    },
  ];

  // Add hitboxes for every parked car (every single parked car has collision + is inspectable/interactable!)
  for (const pc of PARKED_CARS) {
    list.push({
      id: pc.id,
      kind: 'car',
      shape: 'obb',
      x: pc.x,
      z: pc.z,
      halfW: 2.1,
      halfD: 0.95,
      angle: pc.angle,
      radius: 2.3,
      height: 1.5,
      solidForWalkers: true,
      label: 'Parked Campus Car',
      labelNo: 'Parkert bil',
      description: 'Student or staff vehicle parked in the campus lot.',
      interactable: true,
      interactionSpotX: pc.x - Math.sin(pc.angle) * 2.2,
      interactionSpotZ: pc.z + Math.cos(pc.angle) * 2.2,
    });
  }

  // Push doorway markers just outside their wall so entering/exiting never spawns inside the footprint.
  for (const hb of list) {
    for (const entrance of hb.entrances || []) {
      entrance.x += Math.sin(entrance.angle) * 0.85;
      entrance.z += Math.cos(entrance.angle) * 0.85;
    }
  }

  // Add trunk collision hitboxes for campus trees
  for (const tr of CAMPUS_TREES) {
    list.push({
      id: tr.id,
      kind: 'tree',
      shape: 'circle',
      x: tr.x,
      z: tr.z,
      halfW: 1.2 * tr.scale,
      halfD: 1.2 * tr.scale,
      angle: 0,
      radius: 1.25 * tr.scale,
      height: 7.5 * tr.scale,
      solidForWalkers: true,
      label: tr.isPine ? 'Sunnmøre Pine' : 'Campus Birch/Maple',
      labelNo: tr.isPine ? 'Furutre' : 'Løvtre',
      description: 'Part of the lush green woodland framing NTNU Ålesund.',
      interactable: true,
      interactionSpotX: tr.x + 2.2,
      interactionSpotZ: tr.z + 2.2,
    });
  }

  return list;
}
