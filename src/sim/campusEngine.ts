import {
  ARRIVAL_DROP_OFF_ROUTE,
  BIKE_ROUTE_POINTS,
  BUS_LANE_POINTS,
  CAR_EAST_LANE_POINTS,
  CAMPUS_HALF_SIZE,
  buildCampusHitboxes,
  findCampusPath,
} from './campusData';
import {
  computeAvoidanceSteer,
  isBusClearToMove,
  isVehicleClearAhead,
  isWaterPoint,
  resolveCarCollisions,
  resolveCircleVsOBB,
  resolveNpcCollisions,
  resolveWalkerAtPoint,
} from './collision';
import {
  LIFE_GOALS,
  ROLES,
  pickRoutineAwareThought,
  pickThoughtForNpc,
  reactionForEntity,
} from './bilingualBrain';
import {
  buildHitboxForPlacedItem,
  isValidBuildSpot,
} from './buildCatalog';
import {
  applyFurnitureBoost,
  buildInteriorCatalog,
  findNearestInteriorTarget,
  floorCode,
  getInteriorLevel,
  localToWorld,
  pickNpcInteriorSpot,
  resolveIndoorPlayerPosition,
  type BuildingInteriorSpec,
} from './interiorCatalog';
import {
  stepDrivingPhysics,
  type CarTuningConfig,
  type DrivingTelemetry,
} from './drivingPhysics';
import type {
  AmbientCar,
  BuiltItemType,
  BusVehicle,
  CampusBike,
  CampusEventType,
  CampusStoryItem,
  EntityHitbox,
  FashionStyle,
  GenderIdentity,
  HairStyle,
  HumanPlayerProfile,
  HumanPlayerState,
  MbtiType,
  MoodType,
  NpcActivityState,
  NpcAiIntent,
  NpcAiPlan,
  NpcAgent,
  NpcAppearance,
  PersonalityTraits,
  PlacedBuildItem,
  PlayerNeeds,
  RelationshipEntry,
  RelationshipStatus,
  SelectedEntityRef,
  SexualOrientation,
  SimulationState,
  WeatherType,
} from './types';
import { presentationForGender } from './types';

export const MAX_OUTSIDE_WALKERS = 20;

let cachedInteriorCatalog: Record<string, BuildingInteriorSpec> | null = null;
export function getInteriorCatalog(hitboxes: EntityHitbox[]): Record<string, BuildingInteriorSpec> {
  if (!cachedInteriorCatalog) {
    cachedInteriorCatalog = buildInteriorCatalog(hitboxes);
  }
  return cachedInteriorCatalog;
}

export function getBuildingInteriorSpec(buildingId: string): BuildingInteriorSpec | null {
  const catalog = getInteriorCatalog(buildCampusHitboxes());
  return catalog[buildingId] || null;
}

export const DEFAULT_PLAYER_NEEDS: PlayerNeeds = {
  hunger: 78,
  energy: 84,
  caffeine: 68,
  social: 74,
  fun: 80,
  knowledge: 72,
  nature: 76,
};

export interface PlayerControlInput {
  moveX: number;
  moveZ: number;
  rawMoveX?: number;
  rawMoveZ?: number;
  sprint: boolean;
  jump?: boolean;
  descend?: boolean;
  handbrake?: boolean;
  boost?: boolean;
  cameraYaw?: number;
}

export interface PlayerInteractableInfo {
  id: string;
  kind: string;
  label: string;
  actionLabel: string;
  dist: number;
  x: number;
  z: number;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const MBTI_TYPES: MbtiType[] = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
];

export const MBTI_ARCHETYPES: Record<MbtiType, { title: string; summary: string }> = {
  INTJ: { title: 'Architect', summary: 'Strategic, analytical & future-minded' },
  INTP: { title: 'Logician', summary: 'Curious theorist & late-night tinkerer' },
  ENTJ: { title: 'Commander', summary: 'Bold organizer & natural team lead' },
  ENTP: { title: 'Debater', summary: 'Quick-witted explorer of wild ideas' },
  INFJ: { title: 'Advocate', summary: 'Deeply empathetic, thoughtful & idealistic' },
  INFP: { title: 'Mediator', summary: 'Creative daydreamer with warm values' },
  ENFJ: { title: 'Protagonist', summary: 'Charismatic mentor & campus connector' },
  ENFP: { title: 'Campaigner', summary: 'Spontaneous, enthusiastic & social' },
  ISTJ: { title: 'Logistician', summary: 'Reliable planner who meets every deadline' },
  ISFJ: { title: 'Defender', summary: 'Warm caretaker & loyal study partner' },
  ESTJ: { title: 'Executive', summary: 'Decisive coordinator who keeps projects moving' },
  ESFJ: { title: 'Consul', summary: 'Friendly host of coffee & study circles' },
  ISTP: { title: 'Virtuoso', summary: 'Hands-on builder & calm problem solver' },
  ISFP: { title: 'Adventurer', summary: 'Artistic free spirit drawn to the fjord' },
  ESTP: { title: 'Entrepreneur', summary: 'Energetic action-taker & thrill seeker' },
  ESFP: { title: 'Entertainer', summary: 'Playful spark at every campus gathering' },
};

export function mbtiToPersonality(mbti: MbtiType, seed = 42): PersonalityTraits {
  const rng = mulberry32(seed + mbti.charCodeAt(0) * 31 + mbti.charCodeAt(2) * 17);
  const jitter = () => (rng() - 0.5) * 0.14;
  const isE = mbti[0] === 'E';
  const isN = mbti[1] === 'N';
  const isF = mbti[2] === 'F';
  const isJ = mbti[3] === 'J';
  const clamp01 = (v: number) => Math.round(Math.max(0.08, Math.min(0.96, v)) * 100) / 100;
  return {
    mbti,
    extraversion: clamp01((isE ? 0.78 : 0.28) + jitter()),
    conscientiousness: clamp01((isJ ? 0.8 : 0.34) + jitter()),
    curiosity: clamp01((isN ? 0.82 : 0.42) + jitter()),
    spontaneity: clamp01((!isJ ? 0.78 : 0.28) + jitter()),
    dramaProneness: clamp01((isF && !isJ ? 0.66 : isE ? 0.52 : 0.3) + jitter()),
  };
}

export function personalityToMbti(p: Partial<PersonalityTraits> | undefined): MbtiType {
  if (p?.mbti && MBTI_TYPES.includes(p.mbti)) return p.mbti;
  const e = (p?.extraversion ?? 0.5) >= 0.5 ? 'E' : 'I';
  const n = (p?.curiosity ?? 0.5) >= 0.5 ? 'N' : 'S';
  const f = (p?.dramaProneness ?? 0.5) >= 0.48 ? 'F' : 'T';
  const j = (p?.conscientiousness ?? 0.5) >= (p?.spontaneity ?? 0.5) ? 'J' : 'P';
  return `${e}${n}${f}${j}` as MbtiType;
}

export function randomizeMbti(seed?: number): MbtiType {
  const rng = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  return MBTI_TYPES[Math.floor(rng() * MBTI_TYPES.length) % MBTI_TYPES.length];
}

interface CitizenSeed {
  name: string;
  gender: GenderIdentity;
  orientation: SexualOrientation;
  birthday: string;
  age: number;
  roleIdx: number;
  mbti: MbtiType;
}

const CITIZEN_SEEDS: CitizenSeed[] = [
  { name: 'Astrid Marie Solberg', gender: 'Woman', orientation: 'Straight', birthday: 'May 14, 2003', age: 23, roleIdx: 0, mbti: 'ENFJ' },
  { name: 'Mikkel Johan Haugen', gender: 'Man', orientation: 'Straight', birthday: 'Aug 03, 2002', age: 24, roleIdx: 2, mbti: 'ISTP' },
  { name: 'Ingrid Sofie Nystrøm', gender: 'Woman', orientation: 'Bisexual', birthday: 'Feb 19, 2004', age: 22, roleIdx: 1, mbti: 'INFP' },
  { name: 'Sander Olav Bakke', gender: 'Man', orientation: 'Gay', birthday: 'Nov 22, 2001', age: 25, roleIdx: 4, mbti: 'ENFP' },
  { name: 'Frida Eide', gender: 'Woman', orientation: 'Lesbian', birthday: 'Jul 09, 2003', age: 23, roleIdx: 5, mbti: 'INFJ' },
  { name: 'Tobias Emil Moen', gender: 'Man', orientation: 'Straight', birthday: 'Jan 27, 2000', age: 26, roleIdx: 6, mbti: 'ENTJ' },
  { name: 'Nora Linnea Kvalø', gender: 'Woman', orientation: 'Straight', birthday: 'Sep 11, 2004', age: 22, roleIdx: 3, mbti: 'ISFJ' },
  { name: 'Henrik Aas', gender: 'Man', orientation: 'Bisexual', birthday: 'Apr 04, 2002', age: 24, roleIdx: 0, mbti: 'INTP' },
  { name: 'Maja Kristin Brekke', gender: 'Woman', orientation: 'Lesbian', birthday: 'Oct 18, 2003', age: 23, roleIdx: 7, mbti: 'ESFP' },
  { name: 'Kasper Larsen', gender: 'Man', orientation: 'Straight', birthday: 'Dec 06, 2001', age: 25, roleIdx: 2, mbti: 'ENTP' },
  { name: 'Signe Elise Røed', gender: 'Woman', orientation: 'Pansexual', birthday: 'Mar 29, 2005', age: 21, roleIdx: 1, mbti: 'ISFP' },
  { name: 'Oskar Henrik Sæther', gender: 'Man', orientation: 'Gay', birthday: 'Jun 15, 2001', age: 25, roleIdx: 3, mbti: 'ESFJ' },
  { name: 'Tuva Halvorsen', gender: 'Woman', orientation: 'Straight', birthday: 'Jan 12, 2003', age: 23, roleIdx: 0, mbti: 'INTJ' },
  { name: 'Emil Aleksander Vik', gender: 'Man', orientation: 'Straight', birthday: 'Jul 24, 2002', age: 24, roleIdx: 4, mbti: 'ESTP' },
  { name: 'Linnea Johansen', gender: 'Woman', orientation: 'Asexual', birthday: 'Sep 02, 2004', age: 22, roleIdx: 5, mbti: 'ISTJ' },
  { name: 'Jonas Fredrik Dahl', gender: 'Man', orientation: 'Straight', birthday: 'May 28, 1995', age: 31, roleIdx: 6, mbti: 'ESTJ' },
  { name: 'Hedda Camilla Strand', gender: 'Woman', orientation: 'Straight', birthday: 'Feb 07, 1996', age: 30, roleIdx: 1, mbti: 'INFJ' },
  { name: 'Filip Johannes Nygaard', gender: 'Man', orientation: 'Bisexual', birthday: 'Nov 03, 2003', age: 23, roleIdx: 2, mbti: 'ENTP' },
  { name: 'Sofie Karlsen', gender: 'Woman', orientation: 'Straight', birthday: 'Aug 17, 2005', age: 21, roleIdx: 3, mbti: 'ENFP' },
  { name: 'Lukas Martin Ellingsen', gender: 'Man', orientation: 'Straight', birthday: 'Mar 14, 2004', age: 22, roleIdx: 0, mbti: 'ISTP' },
  { name: 'Vilde Amalie Olsen', gender: 'Woman', orientation: 'Bisexual', birthday: 'Oct 29, 2002', age: 24, roleIdx: 7, mbti: 'ISFP' },
  { name: 'Noah Kristiansen', gender: 'Man', orientation: 'Straight', birthday: 'Apr 21, 2005', age: 21, roleIdx: 4, mbti: 'INTP' },
  { name: 'Eline Victoria Berg', gender: 'Woman', orientation: 'Straight', birthday: 'Dec 15, 2003', age: 23, roleIdx: 5, mbti: 'ESFJ' },
  { name: 'Mathias Lunde', gender: 'Man', orientation: 'Pansexual', birthday: 'Jun 08, 2001', age: 25, roleIdx: 2, mbti: 'ENFJ' },
  { name: 'Amalie Hauge', gender: 'Woman', orientation: 'Straight', birthday: 'Jul 30, 1989', age: 37, roleIdx: 6, mbti: 'INTJ' },
  { name: 'Jakob Nilsen', gender: 'Man', orientation: 'Straight', birthday: 'Feb 25, 1987', age: 39, roleIdx: 6, mbti: 'ISTJ' },
  { name: 'Aurora Birkeland', gender: 'Non-binary', orientation: 'Pansexual', birthday: 'Sep 23, 2003', age: 23, roleIdx: 2, mbti: 'INFP' },
  { name: 'Isak Pedersen', gender: 'Man', orientation: 'Straight', birthday: 'Jan 05, 2004', age: 22, roleIdx: 0, mbti: 'ESTP' },
  { name: 'Klara Ødegård', gender: 'Woman', orientation: 'Straight', birthday: 'May 09, 2002', age: 24, roleIdx: 1, mbti: 'ISFJ' },
  { name: 'William Myklebust', gender: 'Man', orientation: 'Asexual', birthday: 'Aug 12, 2000', age: 26, roleIdx: 4, mbti: 'INTJ' },
  { name: 'Selma Henriksen', gender: 'Woman', orientation: 'Straight', birthday: 'Nov 11, 2005', age: 21, roleIdx: 3, mbti: 'ESFP' },
  { name: 'Olav Andersen', gender: 'Man', orientation: 'Straight', birthday: 'Mar 03, 1980', age: 46, roleIdx: 6, mbti: 'ESTJ' },
  { name: 'Martine Syversen', gender: 'Woman', orientation: 'Bisexual', birthday: 'Apr 16, 2004', age: 22, roleIdx: 5, mbti: 'ENFP' },
  { name: 'Eirik Fosse', gender: 'Non-binary', orientation: 'Bisexual', birthday: 'Oct 07, 2002', age: 24, roleIdx: 7, mbti: 'INTP' },
  { name: 'Jenny Tvedt', gender: 'Woman', orientation: 'Straight', birthday: 'Jun 27, 2003', age: 23, roleIdx: 1, mbti: 'ENTJ' },
  { name: 'Håkon Pettersen', gender: 'Non-binary', orientation: 'Asexual', birthday: 'Dec 21, 2001', age: 25, roleIdx: 3, mbti: 'INFJ' },
];

const HAIR_COLORS = ['#d4a359', '#5c3a21', '#271911', '#9c4221', '#e2c275', '#18181b'];
const SKIN_COLORS = ['#f3cbb4', '#e8b99d', '#d9a180', '#f7d8c4', '#c58c6c'];

const JACKET_COLORS = [
  '#c84b31',
  '#2d6a8e',
  '#d49b35',
  '#3e7a5e',
  '#6a4c93',
  '#374151',
  '#b85c38',
  '#1d4e89',
  '#8c3b55',
  '#52796f',
  '#e07a5f',
  '#3d405b',
];

const ACCENT_COLORS = ['#fbbf24', '#ec4899', '#38bdf8', '#34d399', '#a78bfa', '#fb7185'];
const PANTS_COLORS = ['#1e293b', '#334155', '#475569', '#292524', '#1f2937'];

/**
 * Feminine citizen styling palettes. These are intentionally richer and more
 * contrasty than the legacy shared palette, while staying tasteful and
 * campus-appropriate: wool coats, knits, blazers, tailored trousers and
 * knee-length skirts in Nordic berry/teal/camel tones.
 */
export const FEMININE_JACKET_COLORS = [
  '#34506b',
  '#b98a5e',
  '#6d7f6b',
  '#c98b6b',
  '#8fa3a8',
  '#d8c3a3',
  '#2f6f6a',
  '#a34b5e',
  '#4b6b8f',
  '#3a3f4b',
  '#7a5c8f',
  '#2f4f5f',
  '#5b3a5e',
  '#8c3b55',
  '#3e6b5e',
];

const FEMININE_PANTS_COLORS = [
  '#232a33',
  '#2b2f36',
  '#3b3f4a',
  '#4a3f3a',
  '#4b3b4f',
  '#23303a',
  '#5b4636',
];

const FEMININE_ACCENT_COLORS = [
  '#e3c58f',
  '#f2e3cc',
  '#d9b7a3',
  '#a5c9e8',
  '#e8a0a8',
  '#c4b5fd',
  '#9fd3c7',
  '#f4b860',
  '#d9c6a5',
];

/** Chocolate, copper, platinum, ash, black, auburn, honey and warm brown. */
const FEMININE_HAIR_COLORS = [
  '#3b2a20',
  '#6b3f26',
  '#a0522d',
  '#e6dcc3',
  '#8a8378',
  '#141210',
  '#6f2f22',
  '#c49a6c',
  '#503a2c',
];

/** Existing inclusive skin range plus two deeper tones. */
const FEMININE_SKIN_COLORS = [
  '#f7d8c4',
  '#f3cbb4',
  '#e8b99d',
  '#d9a180',
  '#c58c6c',
  '#b07a55',
  '#7d4e35',
];

interface FeminineOutfitColors {
  jacketColor: string;
  pantsColor: string;
  accentColor: string;
}

/** Three curated, contrast-checked colourways per FashionStyle. */
const FEMININE_OUTFITS_BY_STYLE: Record<FashionStyle, FeminineOutfitColors[]> = {
  nordic_chic: [
    { jacketColor: '#34506b', pantsColor: '#232a33', accentColor: '#e3c58f' },
    { jacketColor: '#b98a5e', pantsColor: '#2f2a2a', accentColor: '#f2e3cc' },
    { jacketColor: '#6d7f6b', pantsColor: '#3a3f45', accentColor: '#d9b7a3' },
  ],
  cozy_knit: [
    { jacketColor: '#c98b6b', pantsColor: '#38414d', accentColor: '#f1d7b5' },
    { jacketColor: '#8fa3a8', pantsColor: '#2f3742', accentColor: '#e8d5c4' },
    { jacketColor: '#d8c3a3', pantsColor: '#4a3f3a', accentColor: '#9c6b5a' },
  ],
  sporty: [
    { jacketColor: '#2f6f6a', pantsColor: '#1f2937', accentColor: '#f4b860' },
    { jacketColor: '#a34b5e', pantsColor: '#2b2f36', accentColor: '#e9e2d0' },
    { jacketColor: '#4b6b8f', pantsColor: '#262b33', accentColor: '#f0c987' },
  ],
  classic_blazer: [
    { jacketColor: '#3a3f4b', pantsColor: '#4b3b4f', accentColor: '#d9c6a5' },
    { jacketColor: '#7a5c8f', pantsColor: '#2a2d36', accentColor: '#e6c9a8' },
    { jacketColor: '#2f4f5f', pantsColor: '#3d4048', accentColor: '#c9a07a' },
  ],
  arts_alt: [
    { jacketColor: '#5b3a5e', pantsColor: '#2b2b33', accentColor: '#a5c9e8' },
    { jacketColor: '#8c3b55', pantsColor: '#33323a', accentColor: '#d9b48f' },
    { jacketColor: '#3e6b5e', pantsColor: '#2e2a2f', accentColor: '#e8a0a8' },
  ],
  streetwear: [
    { jacketColor: '#374151', pantsColor: '#1f2937', accentColor: '#f4b860' },
    { jacketColor: '#2d6a8e', pantsColor: '#292524', accentColor: '#e8a0a8' },
    { jacketColor: '#52796f', pantsColor: '#23303a', accentColor: '#f2e3cc' },
  ],
};

/** New feminine hair primitives; the legacy styles stay valid for everyone. */
export const FEMININE_HAIR_STYLES: HairStyle[] = [
  'long',
  'layered_long',
  'wavy_bob',
  'bob',
  'ponytail',
  'braid',
  'curly',
  'bun',
  'beanie',
];

/**
 * Subset surfaced by the current player customizer UI. The extra feminine NPC
 * styles deliberately stay out of player randomization until the UI lists them.
 */
const PLAYER_FEMININE_HAIR_STYLES: HairStyle[] = ['long', 'bob', 'ponytail', 'curly', 'beanie'];

export const FASHION_BY_TRAITS: Record<GenderIdentity, FashionStyle[]> = {
  Woman: ['nordic_chic', 'cozy_knit', 'sporty', 'classic_blazer', 'arts_alt'],
  Man: ['streetwear', 'nordic_chic', 'sporty', 'classic_blazer', 'cozy_knit'],
  'Non-binary': ['arts_alt', 'streetwear', 'cozy_knit', 'nordic_chic'],
};

export const HAIR_BY_GENDER: Record<GenderIdentity, HairStyle[]> = {
  Woman: FEMININE_HAIR_STYLES,
  Man: ['short', 'curly', 'beanie', 'short'],
  'Non-binary': ['bob', 'curly', 'ponytail', 'beanie', 'short'],
};

export function formatSimTime(minuteOfDay: number): string {
  const wrapped = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isOutdoorWalker(npc: NpcAgent): boolean {
  return (
    npc.state !== 'riding_bus' &&
    npc.state !== 'inside_building' &&
    npc.state !== 'driving_car' &&
    npc.state !== 'riding_bike'
  );
}

export function countOutdoorWalkers(npcs: NpcAgent[]): number {
  let count = 0;
  for (let i = 0; i < npcs.length; i++) {
    if (isOutdoorWalker(npcs[i])) count++;
  }
  return count;
}

export function evaluateMood(
  agent: Pick<NpcAgent, 'needs' | 'personality' | 'orientation' | 'partnerId'> & {
    relationships?: Record<string, RelationshipEntry>;
  },
): MoodType {
  if (agent.needs.caffeine < 26) return 'Kaffetørst';
  if (agent.needs.energy < 24) return 'Stressa';
  if (agent.needs.social < 24 && agent.personality.dramaProneness > 0.6) return 'Grumpy';
  const rels = agent.relationships ? Object.values(agent.relationships) : [];
  const hasPartnerOrCrush =
    Boolean(agent.partnerId) ||
    rels.some((r) => r.label === 'Crush' && r.affinity > 62);
  if (
    agent.orientation !== 'Asexual' &&
    hasPartnerOrCrush &&
    agent.needs.energy > 46 &&
    agent.needs.social > 54 &&
    agent.personality.spontaneity > 0.65 &&
    agent.personality.extraversion > 0.52
  ) {
    return 'Yr';
  }
  if (hasPartnerOrCrush && agent.needs.social > 42 && agent.personality.spontaneity > 0.35) {
    return 'Forelsket';
  }
  if (agent.needs.knowledge > 65 && agent.personality.curiosity > 0.5) return 'Inspirert';
  if (agent.needs.nature > 66 && agent.needs.energy > 45) return 'Koselig';
  return 'Lykkelig';
}

function isSpotBlocked(x: number, z: number, hitboxes: EntityHitbox[], buffer = 0.9): boolean {
  if (isWaterPoint(x, z)) return true;
  for (let i = 0; i < hitboxes.length; i++) {
    const hb = hitboxes[i];
    if (!hb.solidForWalkers) continue;
    if (hb.shape === 'obb') {
      if (resolveCircleVsOBB(x, z, buffer, hb.x, hb.z, hb.halfW, hb.halfD, hb.angle)) {
        return true;
      }
    } else {
      const dx = x - hb.x;
      const dz = z - hb.z;
      if (dx * dx + dz * dz < (hb.radius + buffer) * (hb.radius + buffer)) {
        return true;
      }
    }
  }
  return false;
}

function getSafeWalkPoint(rng: () => number, hitboxes: EntityHitbox[]): { x: number; z: number } {
  const anchors = [
    { x: 16, z: 42 }, // Ankeret plaza
    { x: -12, z: 36 }, // Boulevard mid
    { x: -30, z: 65 }, // Fogdegården lawn
    { x: -72, z: 22 }, // Fjord path
    { x: -87, z: 20 }, // Fjord pier edge
    { x: -34, z: -22 }, // NMK south apron
    { x: 35, z: 64 }, // South wedge plaza
    { x: 74, z: -86 }, // Terraced hill
    { x: 84, z: -20 }, // East wing plaza
    { x: -18, z: -100 }, // North stop
    { x: -48, z: 86 }, // Near roundabout
  ];
  for (let attempt = 0; attempt < 25; attempt++) {
    const base = anchors[Math.floor(rng() * anchors.length)];
    const x = base.x + (rng() - 0.5) * 10;
    const z = base.z + (rng() - 0.5) * 10;
    if (!isSpotBlocked(x, z, hitboxes, 0.9)) return { x, z };
  }
  return { x: 16, z: 42 };
}

/**
 * Deterministic, purely cosmetic appearance for a woman citizen. A private PRNG
 * keeps hair/outfit variety per seed without consuming the simulation RNG, so
 * NPC positions, speeds, needs and behavior stay exactly as before.
 */
export function buildFeminineCitizenAppearance(
  seed: number,
  idx: number,
): Omit<NpcAppearance, 'heightScale'> {
  // Offset depends only on the seed, so the per-citizen index cycles through
  // every style/colourway; flags use a separate per-NPC stream.
  const offset = Math.floor(mulberry32(seed >>> 0)() * 4096);
  const rng = mulberry32(((seed >>> 0) ^ Math.imul(idx + 1, 0x9e3779b1)) >>> 0);

  const fashionOptions = FASHION_BY_TRAITS.Woman;
  const fashionStyle = fashionOptions[(idx + offset) % fashionOptions.length];
  const hairStyle = FEMININE_HAIR_STYLES[(idx * 5 + offset) % FEMININE_HAIR_STYLES.length];
  const outfits = FEMININE_OUTFITS_BY_STYLE[fashionStyle];
  const colors = outfits[(idx + offset) % outfits.length];

  // Tasteful knee-length skirts for the tailored/Nordic looks only; sporty and
  // streetwear stay in trousers. No midriff or body-revealing geometry.
  const skirtChance =
    fashionStyle === 'nordic_chic'
      ? 0.7
      : fashionStyle === 'classic_blazer'
        ? 0.55
        : fashionStyle === 'arts_alt'
          ? 0.6
          : fashionStyle === 'cozy_knit'
            ? 0.3
            : 0;
  const hasSkirt = skirtChance > 0 && rng() < skirtChance;
  const hasBackpack =
    fashionStyle === 'sporty' || fashionStyle === 'streetwear' ? rng() < 0.8 : rng() < 0.45;
  const hasScarf =
    fashionStyle === 'cozy_knit' || fashionStyle === 'nordic_chic' || rng() < 0.25;

  return {
    ...colors,
    hairColor: FEMININE_HAIR_COLORS[(idx * 4 + offset * 3) % FEMININE_HAIR_COLORS.length],
    skinColor: FEMININE_SKIN_COLORS[(idx * 2 + offset) % FEMININE_SKIN_COLORS.length],
    hasBackpack,
    hasBeanie: hairStyle === 'beanie',
    hasScarf,
    hasSkirt,
    fashionStyle,
    hairStyle,
    presentation: 'feminine',
  };
}

export function createInitialSimulation(seed = 20261119): SimulationState {
  const rng = mulberry32(seed);
  const hitboxes = buildCampusHitboxes();

  const npcs: NpcAgent[] = CITIZEN_SEEDS.map((cSeed, idx) => {
    const role = ROLES[cSeed.roleIdx % ROLES.length];
    const goal = LIFE_GOALS[idx % LIFE_GOALS.length];
    const pos = getSafeWalkPoint(rng, hitboxes);

    const fashionOptions = FASHION_BY_TRAITS[cSeed.gender];
    const fashionStyle = fashionOptions[idx % fashionOptions.length];
    const hairOptions = HAIR_BY_GENDER[cSeed.gender];
    const hairStyle = hairOptions[(idx + 1) % hairOptions.length];
    const hasBeanie = hairStyle === 'beanie' || (idx % 6 === 0 && hairStyle === 'short');
    const hasSkirt =
      (cSeed.gender === 'Woman' && idx % 3 === 0) ||
      (cSeed.gender === 'Non-binary' && idx % 4 === 0);
    const hasScarf =
      fashionStyle === 'cozy_knit' ||
      fashionStyle === 'nordic_chic' ||
      cSeed.orientation === 'Bisexual' ||
      cSeed.orientation === 'Pansexual';
    const legacyAppearance = {
      jacketColor: JACKET_COLORS[idx % JACKET_COLORS.length],
      pantsColor: PANTS_COLORS[idx % PANTS_COLORS.length],
      hairColor: HAIR_COLORS[(idx * 3) % HAIR_COLORS.length],
      skinColor: SKIN_COLORS[(idx * 2) % SKIN_COLORS.length],
      accentColor: ACCENT_COLORS[idx % ACCENT_COLORS.length],
      hasBackpack: cSeed.roleIdx !== 6 && idx % 5 !== 0,
      hasBeanie,
      hasScarf,
      hasSkirt,
      fashionStyle,
      hairStyle,
      presentation: 'neutral' as const,
    };
    const appearanceData =
      cSeed.gender === 'Woman'
        ? buildFeminineCitizenAppearance(seed, idx)
        : legacyAppearance;

    const npc: NpcAgent = {
      id: `npc_${idx}`,
      name: cSeed.name,
      gender: cSeed.gender,
      orientation: cSeed.orientation,
      birthday: cSeed.birthday,
      age: cSeed.age,
      relationshipStatus: 'Single',
      partnerId: null,
      partnerName: null,
      role: role.en,
      roleNo: role.no,
      appearance: {
        ...appearanceData,
        heightScale: 0.94 + rng() * 0.12,
      },
      x: pos.x,
      z: pos.z,
      vx: 0,
      vz: 0,
      facing: rng() * Math.PI * 2,
      radius: 0.36,
      speed: 1.65 + rng() * 0.55,
      state: 'walking',
      stateTimer: 1 + rng() * 4,
      targetEntityId: null,
      targetX: pos.x,
      targetZ: pos.z,
      waypoints: [],
      stuckTimer: 0,
      lastCheckX: pos.x,
      lastCheckZ: pos.z,
      ridingBusId: null,
      busSeatIndex: -1,
      insideBuildingId: null,
      insideFloor: 0,
      drivingCarId: null,
      ridingBikeId: null,
      personality: mbtiToPersonality(cSeed.mbti, 500 + idx * 19),
      needs: {
        energy: 45 + rng() * 50,
        hunger: 40 + rng() * 55,
        social: 35 + rng() * 55,
        knowledge: 30 + rng() * 60,
        nature: 40 + rng() * 55,
        caffeine: 20 + rng() * 75,
      },
      mood: 'Lykkelig',
      lifeGoalNo: goal.no,
      lifeGoalEn: goal.en,
      currentWillNo: 'Utforsker campus i Ålesund',
      currentWillEn: 'Exploring the Ålesund campus',
      willSource: 'autonomous',
      lifeMemories: [],
      thoughtNo: 'Fin dag!',
      thoughtEn: 'Nice day!',
      thoughtTimer: 8 + rng() * 12,
      speechNo: null,
      speechEn: null,
      speechPartnerId: null,
      speechTimer: 0,
      walkDist: 0,
      relationships: {},
      recentChatLog: [],
    };
    npc.mood = evaluateMood(npc);
    const th = pickThoughtForNpc(npc, idx);
    npc.thoughtNo = th.no;
    npc.thoughtEn = th.en;
    return npc;
  });

  // Seed mutual committed romantic partnerships for >= 35% of citizens (8 couples = 16 / 36 = 44.4%!)
  const couplePairs: [number, number, RelationshipStatus][] = [
    [0, 1, 'In a Relationship'], // Astrid (Woman, Het) & Mikkel (Man, Het)
    [3, 11, 'Dating'], // Sander (Man, Gay) & Oskar (Man, Gay)
    [4, 8, 'In a Relationship'], // Frida (Woman, Lesbian) & Maja (Woman, Lesbian)
    [6, 9, 'Dating'], // Nora (Woman, Het) & Kasper (Man, Het)
    [12, 13, 'In a Relationship'], // Tuva (Woman, Het) & Emil (Man, Het)
    [15, 16, 'Engaged'], // Jonas (Man, Het) & Hedda (Woman, Het)
    [17, 26, 'Dating'], // Filip (Man, Bi) & Aurora (NB, Pan)
    [24, 25, 'Engaged'], // Amalie (Woman, Het) & Jakob (Man, Het)
  ];

  for (const [ia, ib, status] of couplePairs) {
    const a = npcs[ia];
    const b = npcs[ib];
    if (!a || !b) continue;
    a.relationshipStatus = status;
    b.relationshipStatus = status;
    a.partnerId = b.id;
    a.partnerName = b.name;
    b.partnerId = a.id;
    b.partnerName = a.name;

    a.relationships[b.id] = {
      targetId: b.id,
      targetName: b.name,
      affinity: 88,
      trust: 92,
      label: 'Partner',
    };
    b.relationships[a.id] = {
      targetId: a.id,
      targetName: a.name,
      affinity: 88,
      trust: 92,
      label: 'Partner',
    };
  }

  // Seed additional friendships, study buddies, crushes & rivalries
  for (let i = 0; i < npcs.length; i++) {
    const a = npcs[i];
    for (let k = 1; k <= 3; k++) {
      const b = npcs[(i + k * 5) % npcs.length];
      if (a.id === b.id || a.relationships[b.id]) continue;
      const roll = rng();
      let affinity = 25 + Math.floor(rng() * 50);
      let label: RelationshipEntry['label'] = 'Friend';
      if (roll < 0.14) {
        affinity = -35 - Math.floor(rng() * 35);
        label = 'Rival';
      } else if (roll < 0.25 && a.relationshipStatus === 'Single') {
        affinity = 66 + Math.floor(rng() * 20);
        label = 'Crush';
      } else if (roll < 0.58) {
        label = 'Study Buddy';
      }
      a.relationships[b.id] = {
        targetId: b.id,
        targetName: b.name,
        affinity,
        trust: Math.max(10, Math.min(95, 50 + Math.floor(affinity * 0.4))),
        label,
      };
    }
  }

  // 3 Full-Size 12m Buses (capacity = 30 passengers each, strictly in Norwegian right-hand lane!)
  const buses: BusVehicle[] = [
    {
      id: 'bus_fram_1',
      lineName: 'Fram Linje 1 · Sentrum–NTNU',
      color: '#1b857e',
      x: BUS_LANE_POINTS[0].x,
      z: BUS_LANE_POINTS[0].z,
      angle: 0,
      speed: 7.2,
      length: 12.0,
      width: 2.55,
      capacity: 30,
      passengerIds: [],
      routeIndex: 1,
      stopWaitTimer: 0,
      atStopId: null,
      doorsOpen: false,
    },
    {
      id: 'bus_fram_2',
      lineName: 'Fram Linje 2 · Moa–NMK',
      color: '#2563eb',
      x: BUS_LANE_POINTS[5].x,
      z: BUS_LANE_POINTS[5].z,
      angle: 0,
      speed: 6.8,
      length: 12.0,
      width: 2.55,
      capacity: 30,
      passengerIds: [],
      routeIndex: 6,
      stopWaitTimer: 0,
      atStopId: null,
      doorsOpen: false,
    },
    {
      id: 'bus_ntnu_express',
      lineName: 'NTNU Ekspress · Campus Loop',
      color: '#e5e7eb',
      x: BUS_LANE_POINTS[11].x,
      z: BUS_LANE_POINTS[11].z,
      angle: 0,
      speed: 7.5,
      length: 12.0,
      width: 2.55,
      capacity: 30,
      passengerIds: [],
      routeIndex: 12,
      stopWaitTimer: 0,
      atStopId: null,
      doorsOpen: false,
    },
  ];

  // 8 Moving Cars in separated right-hand lanes (first 2 have live citizen drivers!)
  const carColors = ['#e2e8f0', '#334155', '#991b1b', '#1e40af', '#ca8a04', '#065f46'];
  const cars: AmbientCar[] = Array.from({ length: 8 }, (_, i) => {
    const loopType = i % 2 === 0 ? 'coastal' : 'campus';
    const pts = loopType === 'coastal' ? CAR_EAST_LANE_POINTS : BUS_LANE_POINTS;
    const laneSlot = Math.floor(i / 2);
    const idx = Math.floor(((laneSlot * 2 + 1) * pts.length) / 8) % pts.length;
    const nextPt = pts[(idx + 1) % pts.length];
    const startAngle = Math.atan2(nextPt.z - pts[idx].z, nextPt.x - pts[idx].x);
    return {
      id: `car_live_${i}`,
      color: carColors[i % carColors.length],
      x: pts[idx].x,
      z: pts[idx].z,
      angle: startAngle,
      speed: 8.5 + (i % 3) * 1.1,
      length: 4.3,
      width: 1.85,
      routeIndex: (idx + 1) % pts.length,
      loopType,
      driverId: null,
      drivenByPlayerId: null,
    };
  });

  // 2 Campus Bicycles ridden by 2 citizens!
  const bikes: CampusBike[] = [
    {
      id: 'bike_0',
      color: '#2ec4b6',
      x: BIKE_ROUTE_POINTS[0].x,
      z: BIKE_ROUTE_POINTS[0].z,
      angle: 0,
      speed: 4.6,
      riderId: null,
      routeIndex: 1,
    },
    {
      id: 'bike_1',
      color: '#e07a5f',
      x: BIKE_ROUTE_POINTS[5].x,
      z: BIKE_ROUTE_POINTS[5].z,
      angle: 0,
      speed: 4.9,
      riderId: null,
      routeIndex: 6,
    },
  ];

  // 1) npc_0..npc_5 (6): aboard 30-seat buses
  for (let i = 0; i < 6; i++) {
    const npc = npcs[i];
    const bus = buses[i % buses.length];
    npc.state = 'riding_bus';
    npc.ridingBusId = bus.id;
    npc.busSeatIndex = bus.passengerIds.length;
    npc.x = bus.x;
    npc.z = bus.z;
    npc.stateTimer = 10 + rng() * 14;
    npc.currentWillNo = `Tar ${bus.lineName.split('·')[0].trim()}`;
    npc.currentWillEn = `Riding ${bus.lineName.split('·')[0].trim()}`;
    bus.passengerIds.push(npc.id);
  }

  // 2) npc_6..npc_7 (2): driving cars around campus
  for (let i = 0; i < 2; i++) {
    const npc = npcs[6 + i];
    const car = cars[i];
    car.driverId = npc.id;
    npc.state = 'driving_car';
    npc.drivingCarId = car.id;
    npc.x = car.x;
    npc.z = car.z;
    npc.stateTimer = 16 + rng() * 12;
    npc.currentWillNo = 'Kjører bil rundt campus';
    npc.currentWillEn = 'Driving car around campus';
    npc.thoughtNo = 'Kjører til forelesning!';
    npc.thoughtEn = 'Driving to class!';
  }

  // 3) npc_8..npc_9 (2): riding campus bicycles
  for (let i = 0; i < 2; i++) {
    const npc = npcs[8 + i];
    const bike = bikes[i];
    bike.riderId = npc.id;
    npc.state = 'riding_bike';
    npc.ridingBikeId = bike.id;
    npc.x = bike.x;
    npc.z = bike.z;
    npc.stateTimer = 22 + rng() * 15;
    npc.currentWillNo = 'Sykler langs campusstien';
    npc.currentWillEn = 'Cycling along the campus path';
    npc.thoughtNo = 'Herlig sykkeltur!';
    npc.thoughtEn = 'Lovely bike ride!';
  }

  // 4) npc_10..npc_21 (12): inside buildings/houses (positioned beside MazeMap interior furniture!)
  const enterableBuildings = hitboxes.filter((h) => h.kind === 'building' || h.kind === 'house');
  const interiors = getInteriorCatalog(hitboxes);
  for (let i = 10; i < 22; i++) {
    const npc = npcs[i];
    const bldg = enterableBuildings[(i - 10) % enterableBuildings.length];
    const spec = interiors[bldg.id];
    npc.state = 'inside_building';
    npc.insideBuildingId = bldg.id;
    if (spec) {
      const spot = pickNpcInteriorSpot(bldg, spec, i);
      npc.x = spot.x;
      npc.z = spot.z;
      npc.insideFloor = spot.floor;
      npc.facing = spot.facing;
      npc.currentWillNo = `Inne i ${bldg.labelNo} (${spot.code})`;
      npc.currentWillEn = `Inside ${bldg.label} · ${spot.code}`;
      npc.thoughtNo = `[${spot.code}] Bruker ${spot.label}!`;
      npc.thoughtEn = `[${spot.code}] At ${spot.label} indoors.`;
    } else {
      npc.x = bldg.x;
      npc.z = bldg.z;
      npc.insideFloor = 0;
      npc.currentWillNo = `Inne i ${bldg.labelNo}`;
      npc.currentWillEn = `Inside ${bldg.label}`;
      npc.thoughtNo = 'Inne og jobber litt.';
      npc.thoughtEn = 'Studying indoors.';
    }
    npc.stateTimer = 7 + rng() * 16;
  }

  // 5) npc_22..npc_35 (14): Outdoors (strictly <= 20!)
  for (let i = 22; i < npcs.length; i++) {
    chooseNextGoal(npcs[i], hitboxes, npcs, 'normal', rng, i);
  }



  const initialStories: CampusStoryItem[] = [
    {
      id: 'story_init_1',
      category: 'coffee',
      npcIds: ['npc_22', 'npc_23'],
      npcNames: `${npcs[22].name} & ${npcs[23].name}`,
      textNo: `${npcs[22].name} møtte ${npcs[23].name} ved Ankeret-torget for morgenkaffe.`,
      textEn: `${npcs[22].name} met ${npcs[23].name} at Ankeret Plaza for morning coffee.`,
      simTimeLabel: '10:15',
      worldX: 19,
      worldZ: 42,
      createdMs: Date.now() - 60000,
    },
    {
      id: 'story_init_2',
      category: 'romance',
      npcIds: ['npc_0', 'npc_1'],
      npcNames: `${npcs[0].name} & ${npcs[1].name}`,
      textNo: `${npcs[0].name} og ${npcs[1].name} planlegger piknik ved Naustene etter forelesning.`,
      textEn: `${npcs[0].name} and ${npcs[1].name} are planning a picnic by the boathouses after lecture.`,
      simTimeLabel: '10:18',
      worldX: -94,
      worldZ: 22,
      createdMs: Date.now() - 30000,
    },
  ];

  return {
    simMinuteOfDay: 620,
    dayCount: 1,
    weather: 'sun',
    activeEvent: 'normal',
    eventTimer: 0,
    tickCount: 0,
    npcs,
    buses,
    cars,
    bikes,
    hitboxes,
    builtItems: [],
    movedEntities: {},
    deletedEntityIds: [],
    stories: initialStories,
    players: [],
  };
}

function pickInteractableByKind(
  hitboxes: EntityHitbox[],
  kinds: EntityHitbox['kind'][],
  rng: () => number,
): EntityHitbox | null {
  const candidates = hitboxes.filter((h) => h.interactable && kinds.includes(h.kind));
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

function setWalkingTarget(
  npc: NpcAgent,
  tx: number,
  tz: number,
  hitboxes: EntityHitbox[],
): void {
  npc.targetX = tx;
  npc.targetZ = tz;
  npc.waypoints = findCampusPath(npc.x, npc.z, tx, tz, hitboxes);
  npc.stuckTimer = 0;
  npc.lastCheckX = npc.x;
  npc.lastCheckZ = npc.z;
}


const SLEEP_START_MINUTE = 22 * 60;
const SLEEP_END_MINUTE = 7 * 60;

function minuteOfDay(value: number): number {
  return ((value % 1440) + 1440) % 1440;
}

function isSleepTime(simMinuteOfDay: number): boolean {
  const minute = minuteOfDay(simMinuteOfDay);
  return minute >= SLEEP_START_MINUTE || minute < SLEEP_END_MINUTE;
}

function minutesUntilWake(simMinuteOfDay: number): number {
  const minute = minuteOfDay(simMinuteOfDay);
  return minute < SLEEP_END_MINUTE ? SLEEP_END_MINUTE - minute : 1440 - minute + SLEEP_END_MINUTE;
}

const AI_PLAN_KINDS: Record<NpcAiIntent, EntityHitbox['kind'][]> = {
  coffee: ['plaza', 'vending'],
  vending: ['vending'],
  study: ['building', 'house'],
  social: [],
  fjord: ['boathouse', 'boat', 'terrace', 'bench'],
  bus: ['bus_stop'],
  bench: ['bench'],
  explore: ['building', 'house', 'tree', 'boat', 'boathouse', 'bench', 'terrace', 'build_prop', 'vending', 'plaza', 'bus_stop'],
  sleep: ['house', 'building'],
};

function planOffset(seed: string): { x: number; z: number } {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const a = Math.abs(hash);
  return {
    x: (((a % 5) - 2) * 0.55),
    z: (((Math.floor(a / 5) % 5) - 2) * 0.55),
  };
}

function restoreAiNarrative(npc: NpcAgent): boolean {
  const plan = npc.aiPlan;
  if (!plan || plan.expiresAt <= Date.now()) return false;
  if ((npc.pauseForPlayerTimer ?? 0) > 0 || (npc.aiInteractionUntil ?? 0) > Date.now()) return false;
  npc.currentWillNo = plan.willNo.slice(0, 160);
  npc.currentWillEn = plan.willEn.slice(0, 160);
  npc.thoughtNo = plan.thoughtNo.slice(0, 160);
  npc.thoughtEn = plan.thoughtEn.slice(0, 160);
  npc.thoughtTimer = Math.max(npc.thoughtTimer, 120);
  if (plan.mood && MOODS_ORDER.includes(plan.mood)) npc.mood = plan.mood;
  npc.willSource = 'gemma4';
  return true;
}

function tryApplyAiPlan(
  npc: NpcAgent,
  plan: NpcAiPlan,
  hitboxes: EntityHitbox[],
  allNpcs: NpcAgent[],
  rng: () => number,
  simMinuteOfDay: number,
): boolean {
  if (!plan.willNo || !plan.willEn) return false;
  if (plan.intent === 'sleep' && !isSleepTime(simMinuteOfDay)) {
    npc.aiPlan = null;
    return false;
  }
  const allowedKinds = AI_PLAN_KINDS[plan.intent] || [];
  let targetHb: EntityHitbox | null = null;
  let socialTarget: NpcAgent | null = null;

  if (plan.intent === 'social') {
    if (plan.targetNpcId) {
      socialTarget = allNpcs.find((n) => n.id === plan.targetNpcId && n.id !== npc.id && isOutdoorWalker(n)) || null;
    }
    if (!socialTarget) {
      const candidates = allNpcs.filter(
        (n) => n.id !== npc.id && isOutdoorWalker(n) && n.state !== 'socializing',
      );
      if (candidates.length > 0) {
        socialTarget = candidates[Math.floor(rng() * candidates.length)];
      }
    }
    if (!socialTarget) return false;
  } else {
    if (plan.targetEntityId) {
      const candidate = hitboxes.find((h) => h.id === plan.targetEntityId);
      if (candidate && candidate.interactable && allowedKinds.includes(candidate.kind)) {
        targetHb = candidate;
      }
    }
    if (!targetHb) {
      targetHb = pickInteractableByKind(hitboxes, allowedKinds, rng);
    }
    if (!targetHb && plan.intent === 'coffee') {
      targetHb = hitboxes.find((h) => h.id === 'plaza_ankeret_coffee') || null;
    }
    if (!targetHb) return false;
  }

  const offset = planOffset(`${npc.id}:${targetHb?.id || socialTarget?.id || plan.intent}`);
  let tx = socialTarget ? socialTarget.x + offset.x : (targetHb?.interactionSpotX || npc.x) + offset.x;
  let tz = socialTarget ? socialTarget.z + offset.z : (targetHb?.interactionSpotZ || npc.z) + offset.z;
  if (isSpotBlocked(tx, tz, hitboxes, 0.45)) {
    if (socialTarget && !isSpotBlocked(socialTarget.x, socialTarget.z, hitboxes, 0.45)) {
      tx = socialTarget.x;
      tz = socialTarget.z;
    } else if (targetHb && !isSpotBlocked(targetHb.interactionSpotX, targetHb.interactionSpotZ, hitboxes, 0.4)) {
      tx = targetHb.interactionSpotX;
      tz = targetHb.interactionSpotZ;
    } else {
      const safe = getSafeWalkPoint(rng, hitboxes);
      tx = safe.x;
      tz = safe.z;
    }
  }

  npc.targetEntityId = socialTarget ? socialTarget.id : targetHb?.id || null;
  npc.state = 'walking';
  npc.stateTimer = 0;
  setWalkingTarget(npc, tx, tz, hitboxes);
  npc.currentWillNo = plan.willNo.slice(0, 160);
  npc.currentWillEn = plan.willEn.slice(0, 160);
  npc.thoughtNo = plan.thoughtNo.slice(0, 160);
  npc.thoughtEn = plan.thoughtEn.slice(0, 160);
  npc.thoughtTimer = Math.max(npc.thoughtTimer, 120);
  if (plan.mood && MOODS_ORDER.includes(plan.mood)) npc.mood = plan.mood;
  npc.willSource = 'gemma4';
  npc.aiBrainUpdatedMs = Date.now();
  return true;
}

export function chooseNextGoal(
  npc: NpcAgent,
  hitboxes: EntityHitbox[],
  allNpcs: NpcAgent[],
  activeEvent: CampusEventType,
  rng: () => number,
  seedHint: number,
  weather: WeatherType = 'sun',
  cars?: AmbientCar[],
  simMinuteOfDay = 620,
): void {
  const liveInteraction =
    (npc.pauseForPlayerTimer ?? 0) > 0 || (npc.aiInteractionUntil ?? 0) > Date.now();
  const plan = npc.aiPlan;
  if (
    !liveInteraction &&
    plan &&
    plan.expiresAt > Date.now() &&
    tryApplyAiPlan(npc, plan, hitboxes, allNpcs, rng, simMinuteOfDay)
  ) {
    return;
  }

  let coffeeScore = (100 - npc.needs.caffeine) * 1.1 + (100 - npc.needs.hunger) * 0.45;
  let vendingScore = (100 - npc.needs.hunger) * 1.05 + (100 - npc.needs.caffeine) * 0.7;
  let studyScore = (100 - npc.needs.knowledge) * (0.65 + npc.personality.conscientiousness * 0.7);
  let socialScore = (100 - npc.needs.social) * (0.6 + npc.personality.extraversion * 0.8);
  let fjordScore = (100 - npc.needs.nature) * (0.7 + npc.personality.curiosity * 0.5);
  let busScore = npc.personality.spontaneity * 32 + (100 - npc.needs.energy) * 0.4;
  let benchScore = (100 - npc.needs.energy) * 0.8;
  let exploreAnyScore = npc.personality.curiosity * 46;

  // Time-of-day realistic student routines
  const hour = (simMinuteOfDay / 60) % 24;
  if (hour < 10.5) {
    coffeeScore += 34;
    studyScore += 22;
    busScore += 18;
  } else if (hour >= 11.5 && hour <= 13.5) {
    vendingScore += 30;
    coffeeScore += 24;
    socialScore += 22;
  } else if (hour > 13.5 && hour < 17.5) {
    fjordScore += 20;
    studyScore += 18;
    exploreAnyScore += 16;
  } else {
    socialScore += 30;
    benchScore += 26;
    fjordScore += 22;
    studyScore -= 18;
  }

  if (activeEvent === 'coffee_rush') {
    coffeeScore += 55;
    vendingScore += 30;
  }
  if (activeEvent === 'lecture_bell') studyScore += 65;
  if (activeEvent === 'regatta') fjordScore += 65;
  if (activeEvent === 'bus_arrival') busScore += 65;

  // Environmental weather directly shapes NPC decisions
  if (weather === 'rain') {
    studyScore += 42;
    coffeeScore += 28;
    busScore += 24;
    fjordScore -= 30;
    benchScore -= 25;
  } else if (weather === 'snow') {
    studyScore += 36;
    coffeeScore += 34;
    vendingScore += 20;
    benchScore -= 20;
  } else if (weather === 'golden' || weather === 'aurora' || weather === 'breeze') {
    fjordScore += 32;
    socialScore += 22;
    benchScore += 18;
  }

  // Occasionally let a walking citizen hop into an available driverless campus car!
  if (cars && rng() < 0.08) {
    const freeCar = cars.find(
      (c) => !c.driverId && !c.drivenByPlayerId && Math.hypot(c.x - npc.x, c.z - npc.z) < 35,
    );
    if (freeCar) {
      freeCar.driverId = npc.id;
      npc.state = 'driving_car';
      npc.drivingCarId = freeCar.id;
      npc.x = freeCar.x;
      npc.z = freeCar.z;
      npc.stateTimer = 14 + rng() * 14;
      npc.currentWillNo = 'Kjører bil rundt campus';
      npc.currentWillEn = 'Driving car around campus';
      const th = pickThoughtForNpc(npc, seedHint, weather);
      npc.thoughtNo = th.no;
      npc.thoughtEn = th.en;
      return;
    }
  }

  const choices = [
    { key: 'coffee', score: coffeeScore + rng() * 16 },
    { key: 'vending', score: vendingScore + rng() * 18 },
    { key: 'study', score: studyScore + rng() * 18 },
    { key: 'social', score: socialScore + rng() * 16 },
    { key: 'fjord', score: fjordScore + rng() * 16 },
    { key: 'bus', score: busScore + rng() * 14 },
    { key: 'bench', score: benchScore + rng() * 12 },
    { key: 'explore', score: exploreAnyScore + rng() * 18 },
  ];
  choices.sort((a, b) => b.score - a.score);
  const top = choices[0].key;

  let tx = npc.x;
  let tz = npc.z;

  if (top === 'coffee') {
    const plaza = hitboxes.find((h) => h.id === 'plaza_ankeret_coffee') || hitboxes[0];
    npc.targetEntityId = plaza.id;
    tx = plaza.interactionSpotX + (rng() - 0.5) * 3.5;
    tz = plaza.interactionSpotZ + (rng() - 0.5) * 3.5;
    npc.currentWillNo = 'Skaffer kaffe og kanelbolle ved Ankeret';
    npc.currentWillEn = 'Grabbing coffee & cinnamon bun at Ankeret';
  } else if (top === 'vending') {
    const vm = pickInteractableByKind(hitboxes, ['vending'], rng);
    if (vm) {
      npc.targetEntityId = vm.id;
      tx = vm.interactionSpotX;
      tz = vm.interactionSpotZ;
      npc.currentWillNo = `Kjøper snacks fra ${vm.labelNo}`;
      npc.currentWillEn = `Buying snack from ${vm.label}`;
    }
  } else if (top === 'study') {
    const bldg = pickInteractableByKind(hitboxes, ['building', 'house'], rng);
    if (bldg) {
      npc.targetEntityId = bldg.id;
      tx = bldg.interactionSpotX + (rng() - 0.5) * 2.5;
      tz = bldg.interactionSpotZ + (rng() - 0.5) * 2.5;
      npc.currentWillNo = `På vei til ${bldg.labelNo}`;
      npc.currentWillEn = `Heading to ${bldg.label}`;
    }
  } else if (top === 'fjord') {
    const fjordProp = pickInteractableByKind(hitboxes, ['boathouse', 'boat', 'terrace'], rng);
    if (fjordProp) {
      npc.targetEntityId = fjordProp.id;
      tx = fjordProp.interactionSpotX + (rng() - 0.5) * 2.5;
      tz = fjordProp.interactionSpotZ + (rng() - 0.5) * 2.5;
      npc.currentWillNo = `Rusler til ${fjordProp.labelNo}`;
      npc.currentWillEn = `Strolling to ${fjordProp.label}`;
    }
  } else if (top === 'bus') {
    const stop = pickInteractableByKind(hitboxes, ['bus_stop'], rng);
    if (stop) {
      npc.targetEntityId = stop.id;
      tx = stop.interactionSpotX + (rng() - 0.5) * 2.0;
      tz = stop.interactionSpotZ + (rng() - 0.5) * 2.0;
      npc.currentWillNo = `Går til ${stop.labelNo} for å ta bussen`;
      npc.currentWillEn = `Walking to ${stop.label} to catch the bus`;
    }
  } else if (top === 'bench') {
    const bench = pickInteractableByKind(hitboxes, ['bench'], rng);
    if (bench) {
      npc.targetEntityId = bench.id;
      tx = bench.interactionSpotX;
      tz = bench.interactionSpotZ;
      npc.currentWillNo = `Setter seg på ${bench.labelNo}`;
      npc.currentWillEn = `Taking a seat at ${bench.label}`;
    }
  } else if (top === 'social') {
    const candidates = allNpcs.filter(
      (o) =>
        o.id !== npc.id &&
        isOutdoorWalker(o) &&
        o.state !== 'socializing',
    );
    if (candidates.length > 0) {
      let partner = candidates[Math.floor(rng() * candidates.length)];
      if (npc.partnerId) {
        const myPartner = candidates.find((c) => c.id === npc.partnerId);
        if (myPartner && rng() < 0.6) partner = myPartner;
      } else {
        const relIds = Object.keys(npc.relationships);
        if (relIds.length > 0 && rng() < 0.65) {
          const chosenId = relIds[Math.floor(rng() * relIds.length)];
          const found = candidates.find((c) => c.id === chosenId);
          if (found) partner = found;
        }
      }
      npc.targetEntityId = partner.id;
      tx = partner.x;
      tz = partner.z;
      npc.currentWillNo = `Leter opp ${partner.name.split(' ')[0]} for en prat`;
      npc.currentWillEn = `Seeking out ${partner.name.split(' ')[0]} to chat`;
    }
  } else {
    const anyHb = pickInteractableByKind(
      hitboxes,
      ['car', 'tree', 'house', 'boat', 'boathouse', 'bench', 'terrace', 'building', 'build_prop', 'vending'],
      rng,
    );
    if (anyHb) {
      npc.targetEntityId = anyHb.id;
      tx = anyHb.interactionSpotX + (rng() - 0.5) * 1.5;
      tz = anyHb.interactionSpotZ + (rng() - 0.5) * 1.5;
      npc.currentWillNo = `Sjekker ut ${anyHb.labelNo}`;
      npc.currentWillEn = `Checking out ${anyHb.label}`;
    }
  }

  if (isSpotBlocked(tx, tz, hitboxes, 0.45)) {
    const targetHb = npc.targetEntityId ? hitboxes.find((h) => h.id === npc.targetEntityId) : null;
    if (targetHb && !isSpotBlocked(targetHb.interactionSpotX, targetHb.interactionSpotZ, hitboxes, 0.4)) {
      tx = targetHb.interactionSpotX;
      tz = targetHb.interactionSpotZ;
    } else {
      const safe = getSafeWalkPoint(rng, hitboxes);
      tx = safe.x;
      tz = safe.z;
    }
  }

  npc.state = 'walking';
  npc.stateTimer = 0;
  setWalkingTarget(npc, tx, tz, hitboxes);
  const th = pickRoutineAwareThought(npc, simMinuteOfDay, seedHint, weather);
  npc.thoughtNo = th.no;
  npc.thoughtEn = th.en;
}

function addStory(state: SimulationState, story: CampusStoryItem): void {
  state.stories.unshift(story);
  if (state.stories.length > 40) {
    state.stories.length = 40;
  }
}

export function unstickAllVehicles(state: SimulationState): void {
  state.buses.forEach((bus, i) => {
    const idx = (i * 5) % BUS_LANE_POINTS.length;
    const nextPt = BUS_LANE_POINTS[(idx + 1) % BUS_LANE_POINTS.length];
    bus.x = BUS_LANE_POINTS[idx].x;
    bus.z = BUS_LANE_POINTS[idx].z;
    bus.angle = Math.atan2(nextPt.z - bus.z, nextPt.x - bus.x);
    bus.routeIndex = (idx + 1) % BUS_LANE_POINTS.length;
    bus.stopWaitTimer = 0;
    bus.doorsOpen = false;
    bus.blockedTimer = 0;
  });
  state.cars.forEach((car, i) => {
    if (car.drivenByPlayerId) return;
    const pts = car.loopType === 'coastal' ? CAR_EAST_LANE_POINTS : BUS_LANE_POINTS;
    const idx = Math.floor((i * pts.length) / Math.max(1, state.cars.length)) % pts.length;
    const nextPt = pts[(idx + 1) % pts.length];
    car.x = pts[idx].x;
    car.z = pts[idx].z;
    car.angle = Math.atan2(nextPt.z - car.z, nextPt.x - car.x);
    car.routeIndex = (idx + 1) % pts.length;
    car.blockedTimer = 0;
  });
}

function stepVehicles(state: SimulationState, simDt: number, rng: () => number): void {
  // 1. Update 30-capacity Buses along Norwegian right-hand lanes with deadlock-free yielding
  for (const bus of state.buses) {
    if (bus.stopWaitTimer > 0) {
      bus.stopWaitTimer -= simDt;
      bus.doorsOpen = true;
      bus.blockedTimer = 0;
      if (bus.stopWaitTimer <= 0) {
        bus.doorsOpen = false;
        bus.atStopId = null;
        bus.routeIndex = (bus.routeIndex + 1) % BUS_LANE_POINTS.length;
      }
      for (let p = 0; p < bus.passengerIds.length; p++) {
        const rider = state.npcs.find((n) => n.id === bus.passengerIds[p]);
        if (rider) {
          rider.x = bus.x;
          rider.z = bus.z;
          rider.facing = bus.angle;
        }
      }
      for (const pl of state.players) {
        if (pl.activity === 'riding_bus' && pl.activityTargetId === bus.id) {
          pl.x = bus.x;
          pl.z = bus.z;
          pl.facing = bus.angle;
        }
      }
      continue;
    }

    const busClear = isBusClearToMove(
      bus.x,
      bus.z,
      bus.angle,
      state.npcs,
      state.buses,
      state.cars,
      state.bikes,
      state.players,
      bus.id,
    );
    let speedMult = 1.0;
    if (!busClear) {
      bus.blockedTimer = (bus.blockedTimer ?? 0) + simDt;
      if (bus.blockedTimer < 2.2) {
        continue;
      }
      // Deadlock breaker: slowly creep forward so buses never freeze permanently at crossings
      speedMult = 0.45;
    } else {
      bus.blockedTimer = 0;
    }

    const wp = BUS_LANE_POINTS[bus.routeIndex % BUS_LANE_POINTS.length];
    const dx = wp.x - bus.x;
    const dz = wp.z - bus.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 1.8) {
      if (wp.stopId) {
        bus.atStopId = wp.stopId;
        bus.stopWaitTimer = 5.0;
        bus.doorsOpen = true;

        const remainingIds: string[] = [];
        for (const pid of bus.passengerIds) {
          const rider = state.npcs.find((n) => n.id === pid);
          if (!rider) continue;
          const canStepOut = countOutdoorWalkers(state.npcs) < MAX_OUTSIDE_WALKERS;
          if (canStepOut && (rider.stateTimer <= 0 || rng() < 0.45)) {
            rider.state = 'walking';
            rider.ridingBusId = null;
            rider.busSeatIndex = -1;
            const sideNormalX = -Math.sin(bus.angle);
            const sideNormalZ = Math.cos(bus.angle);
            rider.x = bus.x + sideNormalX * 2.4 + (rng() - 0.5) * 1.2;
            rider.z = bus.z + sideNormalZ * 2.4 + (rng() - 0.5) * 1.2;
            rider.thoughtNo = 'Endelig fremme!';
            rider.thoughtEn = 'Finally here!';
            rider.thoughtTimer = 5;
            chooseNextGoal(rider, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount, state.weather, state.cars);
          } else {
            remainingIds.push(pid);
          }
        }
        bus.passengerIds = remainingIds;

        // Board waiting NPCs near this bus stop up to capacity === 30!
        for (const npc of state.npcs) {
          if (bus.passengerIds.length >= bus.capacity) break;
          if (npc.state === 'waiting_bus' && npc.targetEntityId === wp.stopId) {
            const dStop = Math.hypot(npc.x - bus.x, npc.z - bus.z);
            if (dStop < 12) {
              npc.state = 'riding_bus';
              npc.ridingBusId = bus.id;
              npc.busSeatIndex = bus.passengerIds.length;
              npc.stateTimer = 14 + rng() * 14;
              npc.x = bus.x;
              npc.z = bus.z;
              npc.currentWillNo = `Sitter på ${bus.lineName.split('·')[0].trim()} (${bus.passengerIds.length + 1}/30)`;
              npc.currentWillEn = `Aboard ${bus.lineName.split('·')[0].trim()} (${bus.passengerIds.length + 1}/30)`;
              const th = pickThoughtForNpc(npc, state.tickCount, state.weather);
              npc.thoughtNo = th.no;
              npc.thoughtEn = th.en;
              bus.passengerIds.push(npc.id);
              restoreAiNarrative(npc);
            }
          }
        }
      } else {
        bus.routeIndex = (bus.routeIndex + 1) % BUS_LANE_POINTS.length;
      }
    } else {
      const targetAngle = Math.atan2(dz, dx);
      let diff = targetAngle - bus.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bus.angle += diff * Math.min(1, simDt * 5.0);

      const step = Math.min(dist, bus.speed * speedMult * simDt);
      bus.x += (dx / dist) * step;
      bus.z += (dz / dist) * step;
    }

    for (let p = 0; p < bus.passengerIds.length; p++) {
      const rider = state.npcs.find((n) => n.id === bus.passengerIds[p]);
      if (rider) {
        rider.x = bus.x;
        rider.z = bus.z;
        rider.facing = bus.angle;
        rider.stateTimer = Math.max(0, rider.stateTimer - simDt);
      }
    }
    for (const pl of state.players) {
      if (pl.activity === 'riding_bus' && pl.activityTargetId === bus.id) {
        pl.x = bus.x;
        pl.z = bus.z;
        pl.facing = bus.angle;
      }
    }
  }

  // 2. Update Campus Moving Cars (+ citizen drivers, right-hand lanes + deadlock-free flow!)
  for (const car of state.cars) {
    if (car.drivenByPlayerId) {
      const plDriver = state.players.find(
        (p) => p.playerId === car.drivenByPlayerId && p.activity === 'driving_car' && p.activityTargetId === car.id,
      );
      if (plDriver) continue;
      car.drivenByPlayerId = null;
    }

    const clear = isVehicleClearAhead(
      car.x,
      car.z,
      car.angle,
      car.length * 0.5,
      car.width * 0.5,
      car.id,
      state.buses,
      state.cars,
      state.bikes,
      state.npcs,
      state.players,
    );
    let carSpeedMult = 1.0;
    if (!clear) {
      car.blockedTimer = (car.blockedTimer ?? 0) + simDt;
      if (car.blockedTimer > 2.0) {
        carSpeedMult = 0.42;
      } else {
        carSpeedMult = 0;
      }
    } else {
      car.blockedTimer = 0;
    }

    if (carSpeedMult > 0) {
      const pts = car.loopType === 'coastal' ? CAR_EAST_LANE_POINTS : BUS_LANE_POINTS;
      const wp = pts[car.routeIndex % pts.length];
      const dx = wp.x - car.x;
      const dz = wp.z - car.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.8) {
        car.routeIndex = (car.routeIndex + 1) % pts.length;
      } else {
        const targetAngle = Math.atan2(dz, dx);
        let diff = targetAngle - car.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        car.angle += diff * Math.min(1, simDt * 6.5);
        const step = Math.min(dist, car.speed * carSpeedMult * simDt);
        car.x += (dx / dist) * step;
        car.z += (dz / dist) * step;
      }
    }

    if (car.driverId) {
      const driver = state.npcs.find((n) => n.id === car.driverId);
      if (driver && driver.state === 'driving_car') {
        driver.x = car.x;
        driver.z = car.z;
        driver.facing = Math.atan2(Math.cos(car.angle), Math.sin(car.angle));
        driver.stateTimer -= simDt;
        if (driver.stateTimer <= 0 && countOutdoorWalkers(state.npcs) < MAX_OUTSIDE_WALKERS) {
          // Hop out onto nearby curb and walk onto campus
          car.driverId = null;
          driver.drivingCarId = null;
          const curbX = car.x - Math.sin(car.angle) * 2.1;
          const curbZ = car.z + Math.cos(car.angle) * 2.1;
          if (!isSpotBlocked(curbX, curbZ, state.hitboxes, 0.7)) {
            driver.x = curbX;
            driver.z = curbZ;
          } else {
            const safe = getSafeWalkPoint(rng, state.hitboxes);
            driver.x = safe.x;
            driver.z = safe.z;
          }
          chooseNextGoal(driver, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount, state.weather, state.cars);
        }
      } else {
        car.driverId = null;
      }
    }
  }

  // 3. Update 1-2 Campus Bicycles (+ citizen or human riders)
  for (const bike of state.bikes) {
    if (bike.riddenByPlayerId) {
      const plRider = state.players.find(
        (p) => p.playerId === bike.riddenByPlayerId && p.activity === 'riding_bike' && p.activityTargetId === bike.id,
      );
      if (plRider) continue;
      bike.riddenByPlayerId = null;
    }

    const wp = BIKE_ROUTE_POINTS[bike.routeIndex % BIKE_ROUTE_POINTS.length];
    const dx = wp.x - bike.x;
    const dz = wp.z - bike.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.5) {
      bike.routeIndex = (bike.routeIndex + 1) % BIKE_ROUTE_POINTS.length;
    } else {
      const targetAngle = Math.atan2(dz, dx);
      let diff = targetAngle - bike.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bike.angle += diff * Math.min(1, simDt * 7.0);
      const step = Math.min(dist, bike.speed * simDt);
      bike.x += (dx / dist) * step;
      bike.z += (dz / dist) * step;
    }

    if (bike.riderId) {
      const rider = state.npcs.find((n) => n.id === bike.riderId);
      if (rider && rider.state === 'riding_bike') {
        rider.x = bike.x;
        rider.z = bike.z;
        rider.facing = Math.atan2(Math.cos(bike.angle), Math.sin(bike.angle));
        rider.walkDist += bike.speed * simDt;
        rider.needs.nature = Math.min(100, rider.needs.nature + simDt * 2.5);
      }
    }
  }
}

export function stepSimulation(
  state: SimulationState,
  dt: number,
  timeScale = 1,
): void {
  const clampedDt = Math.min(dt, 0.05);
  const simDt = clampedDt * timeScale;
  if (simDt <= 0) return;

  state.tickCount += 1;
  const rng = mulberry32(1337 + state.tickCount * 7919);

  // Real time: one real second advances one real minute of campus time.
  state.simMinuteOfDay += simDt / 60;
  if (state.simMinuteOfDay >= 1440) {
    state.simMinuteOfDay -= 1440;
    state.dayCount += 1;
  }

  if (state.eventTimer > 0) {
    state.eventTimer -= simDt;
    if (state.eventTimer <= 0) {
      state.activeEvent = 'normal';
    }
  }

  stepVehicles(state, simDt, rng);

  // Update each NPC
  for (let i = 0; i < state.npcs.length; i++) {
    const npc = state.npcs[i];

    npc.needs.caffeine = Math.max(5, npc.needs.caffeine - simDt * 0.28);
    npc.needs.social = Math.max(5, npc.needs.social - simDt * 0.22);
    npc.needs.energy = Math.max(8, npc.needs.energy - simDt * 0.16);
    npc.needs.knowledge = Math.max(10, npc.needs.knowledge - simDt * 0.14);
    npc.needs.nature = Math.max(10, npc.needs.nature - simDt * 0.15);
    npc.needs.hunger = Math.max(8, npc.needs.hunger - simDt * 0.18);

    if (npc.speechTimer > 0) {
      npc.speechTimer -= simDt;
      if (npc.speechTimer <= 0) {
        npc.speechNo = null;
        npc.speechEn = null;
        npc.speechPartnerId = null;
      }
    }

    npc.thoughtTimer -= simDt;
    if (npc.thoughtTimer <= 0) {
      npc.mood = evaluateMood(npc);
      const th = pickRoutineAwareThought(npc, state.simMinuteOfDay, state.tickCount + i, state.weather);
      npc.thoughtNo = th.no;
      npc.thoughtEn = th.en;
      npc.thoughtTimer = 14 + rng() * 10;
    }

    npc.playerPauseCooldown = Math.max(0, (npc.playerPauseCooldown ?? 0) - simDt);

    if (
      npc.state === 'riding_bus' ||
      npc.state === 'driving_car' ||
      npc.state === 'riding_bike'
    ) {
      continue;
    }

    if (npc.state === 'inside_building') {
      npc.stateTimer -= simDt;
      const sleeping = npc.aiPlan?.intent === 'sleep';
      if (sleeping) {
        npc.needs.energy = Math.min(100, npc.needs.energy + simDt * 8.0);
      } else {
        npc.needs.knowledge = Math.min(100, npc.needs.knowledge + simDt * 4.5);
        npc.needs.energy = Math.min(100, npc.needs.energy + simDt * 4.0);
      }
      if (npc.stateTimer <= 0) {
        if (countOutdoorWalkers(state.npcs) < MAX_OUTSIDE_WALKERS) {
          const bldg = state.hitboxes.find((h) => h.id === npc.insideBuildingId);
          npc.insideBuildingId = null;
          npc.insideFloor = 0;
          if (bldg && !isSpotBlocked(bldg.interactionSpotX, bldg.interactionSpotZ, state.hitboxes, 0.5)) {
            npc.x = bldg.interactionSpotX + (rng() - 0.5) * 1.5;
            npc.z = bldg.interactionSpotZ + (rng() - 0.5) * 1.5;
          } else {
            const safe = getSafeWalkPoint(rng, state.hitboxes);
            npc.x = safe.x;
            npc.z = safe.z;
          }
          chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i, state.weather, state.cars, state.simMinuteOfDay);
        } else {
          npc.stateTimer = 5 + rng() * 5;
        }
      }
      continue;
    }

    // Player-issued follow command. This is deliberately above the autonomous
    // routine/proximity-pause logic so a companion keeps following until told
    // to stop, even while other NPCs pause for nearby players.
    if (npc.followPlayerId) {
      const followTarget = state.players.find(
        (p) => p.playerId === npc.followPlayerId && p.isHumanControlled,
      );
      if (!followTarget) {
        npc.followPlayerId = null;
      } else {
        npc.aiPlan = null;
        npc.pauseForPlayerTimer = 0;
        npc.pauseTargetPlayerId = null;
        npc.playerPauseCooldown = 0;
        npc.state = 'walking';
        npc.stateTimer = 0;
        npc.targetEntityId = null;
        npc.waypoints = [];
        npc.targetX = followTarget.x;
        npc.targetZ = followTarget.z;
        npc.currentWillNo = 'Følger deg';
        npc.currentWillEn = 'Following you';
        const desired = Math.hypot(followTarget.x - npc.x, followTarget.z - npc.z);
        if (desired > 2.6 && followTarget.activity === 'walking') {
          const speed = Math.min(5.2, 2.3 + (desired - 2.6) * 0.45);
          npc.vx = ((followTarget.x - npc.x) / desired) * speed;
          npc.vz = ((followTarget.z - npc.z) / desired) * speed;
          npc.x += npc.vx * simDt;
          npc.z += npc.vz * simDt;
          npc.walkDist += speed * simDt;
          npc.facing = Math.atan2(npc.vx, npc.vz);
          const resolved = resolveNpcCollisions(
            npc,
            state.hitboxes,
            state.npcs,
            state.buses,
            state.cars,
            state.bikes,
            state.players,
          );
          npc.x = resolved.x;
          npc.z = resolved.z;
          npc.needs.social = Math.min(100, npc.needs.social + simDt * 2.5);
        } else {
          npc.vx = 0;
          npc.vz = 0;
          npc.facing = Math.atan2(followTarget.x - npc.x, followTarget.z - npc.z);
        }
        continue;
      }
    }

    // Decrement proximity pause cooldown
    if ((npc.playerPauseCooldown ?? 0) > 0) {
      npc.playerPauseCooldown = Math.max(0, (npc.playerPauseCooldown ?? 0) - simDt);
    }

    // Auto-pause nearby outdoor NPCs briefly when a human player approaches so they have time to type!
    if ((npc.pauseForPlayerTimer ?? 0) <= 0 && (npc.playerPauseCooldown ?? 0) <= 0 && isOutdoorWalker(npc)) {
      let nearestHuman: HumanPlayerState | null = null;
      let nearestDist = 5.5;
      for (let pi = 0; pi < state.players.length; pi++) {
        const pl = state.players[pi];
        if (
          !pl.isHumanControlled ||
          pl.activity === 'driving_car' ||
          pl.activity === 'riding_bus' ||
          pl.activity === 'arriving_car' ||
          pl.activity === 'inside_building'
        ) {
          continue;
        }
        const d = Math.hypot(pl.x - npc.x, pl.z - npc.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestHuman = pl;
        }
      }
      if (nearestHuman) {
        npc.pauseForPlayerTimer = 18.0;
        npc.pauseTargetPlayerId = nearestHuman.playerId;
        npc.vx = 0;
        npc.vz = 0;
        npc.facing = Math.atan2(nearestHuman.x - npc.x, nearestHuman.z - npc.z);
      }
    }

    // Hold paused NPC facing the player until player walks away or timer expires
    if ((npc.pauseForPlayerTimer ?? 0) > 0) {
      npc.pauseForPlayerTimer = (npc.pauseForPlayerTimer ?? 0) - simDt;
      const targetP = state.players.find(
        (p) => p.playerId === npc.pauseTargetPlayerId && p.isHumanControlled,
      );
      if (
        !targetP ||
        Math.hypot(targetP.x - npc.x, targetP.z - npc.z) > 9.5 ||
        npc.pauseForPlayerTimer <= 0
      ) {
        npc.pauseForPlayerTimer = 0;
        npc.pauseTargetPlayerId = null;
        npc.playerPauseCooldown = 14;
      } else {
        npc.vx = 0;
        npc.vz = 0;
        npc.facing = Math.atan2(targetP.x - npc.x, targetP.z - npc.z);
        continue;
      }
    }

    if (npc.state !== 'walking') {
      npc.stateTimer -= simDt;
      if (npc.state === 'coffee') {
        npc.needs.caffeine = Math.min(100, npc.needs.caffeine + simDt * 9);
        npc.needs.hunger = Math.min(100, npc.needs.hunger + simDt * 5);
      }
      if (npc.state === 'using_vending') {
        npc.needs.hunger = Math.min(100, npc.needs.hunger + simDt * 11);
        npc.needs.caffeine = Math.min(100, npc.needs.caffeine + simDt * 7);
      }
      if (npc.state === 'studying') npc.needs.knowledge = Math.min(100, npc.needs.knowledge + simDt * 6);
      if (npc.state === 'socializing') npc.needs.social = Math.min(100, npc.needs.social + simDt * 7);
      if (npc.state === 'admiring_fjord') npc.needs.nature = Math.min(100, npc.needs.nature + simDt * 7);
      if (npc.state === 'resting_bench') npc.needs.energy = Math.min(100, npc.needs.energy + simDt * 7);
      if (npc.state === 'exploring_entity') npc.needs.nature = Math.min(100, npc.needs.nature + simDt * 4);

      if (npc.stateTimer <= 0) {
        chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i, state.weather, state.cars, state.simMinuteOfDay);
      }
      continue;
    }

    // Track moving social partner if chasing an NPC
    if (npc.targetEntityId && npc.targetEntityId.startsWith('npc_')) {
      const partner = state.npcs.find((n) => n.id === npc.targetEntityId);
      if (partner && isOutdoorWalker(partner)) {
        npc.targetX = partner.x;
        npc.targetZ = partner.z;
        if (npc.waypoints.length > 0) {
          npc.waypoints[npc.waypoints.length - 1] = { x: partner.x, z: partner.z };
        }
      } else {
        chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i, state.weather, state.cars);
        continue;
      }
    }

    // Follow waypoint graph smoothly without getting hung on walls
    const activeWp = npc.waypoints.length > 0 ? npc.waypoints[0] : { x: npc.targetX, z: npc.targetZ };
    const dx = activeWp.x - npc.x;
    const dz = activeWp.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (npc.waypoints.length > 1 && dist < 2.4) {
      npc.waypoints.shift();
      continue;
    }

    if (dist < 2.1) {
      if (npc.targetEntityId && npc.targetEntityId.startsWith('npc_')) {
        const partner = state.npcs.find((n) => n.id === npc.targetEntityId);
        if (partner && isOutdoorWalker(partner) && partner.state !== 'socializing') {
          startSocialInteraction(state, npc, partner);
          continue;
        }
      }

      const hb = state.hitboxes.find((h) => h.id === npc.targetEntityId);
      if (hb) {
        if (hb.kind === 'bus_stop') {
          npc.state = 'waiting_bus';
          npc.stateTimer = 18;
          npc.thoughtNo = 'Venter på bussen...';
          npc.thoughtEn = 'Waiting for bus...';
          npc.thoughtTimer = 12;
        } else if (hb.kind === 'vending') {
          npc.state = 'using_vending';
          npc.stateTimer = 5.5 + rng() * 3;
          const react = reactionForEntity('vending', hb.labelNo, state.tickCount + i);
          npc.thoughtNo = react.no;
          npc.thoughtEn = react.en;
          npc.thoughtTimer = 11;
        } else if (hb.kind === 'plaza') {
          npc.state = 'coffee';
          npc.stateTimer = 7 + rng() * 5;
          const react = reactionForEntity('plaza', hb.labelNo, state.tickCount + i);
          npc.thoughtNo = react.no;
          npc.thoughtEn = react.en;
          npc.thoughtTimer = 12;
        } else if (hb.kind === 'bench') {
          npc.state = 'resting_bench';
          npc.stateTimer = 8 + rng() * 5;
          const react = reactionForEntity('bench', hb.labelNo, state.tickCount + i);
          npc.thoughtNo = react.no;
          npc.thoughtEn = react.en;
          npc.thoughtTimer = 12;
        } else if (hb.kind === 'building' || hb.kind === 'house') {
          const sleepPlan = npc.aiPlan?.intent === 'sleep' && isSleepTime(state.simMinuteOfDay);
          // Enter building/house ~58% of the time; sleep always enters and stays.
          if (sleepPlan || rng() < 0.58) {
            npc.state = 'inside_building';
            npc.insideBuildingId = hb.id;
            const spec = getInteriorCatalog(state.hitboxes)[hb.id];
            if (spec) {
              const spot = pickNpcInteriorSpot(hb, spec, state.tickCount + i);
              npc.x = spot.x;
              npc.z = spot.z;
              npc.insideFloor = spot.floor;
              npc.facing = spot.facing;
              npc.thoughtNo = `[${spot.code}] På ${spot.label} i ${hb.labelNo}.`;
              npc.thoughtEn = `[${spot.code}] Using ${spot.label} inside ${hb.labelNo}.`;
              npc.currentWillNo = `Inne i ${hb.labelNo} (${spot.code})`;
              npc.currentWillEn = `Inside ${hb.label} · ${spot.code}`;
            } else {
              npc.x = hb.x;
              npc.z = hb.z;
              npc.insideFloor = 0;
              npc.thoughtNo = 'Inne og jobber litt.';
              npc.thoughtEn = 'Studying indoors.';
              npc.currentWillNo = `Inne i ${hb.labelNo}`;
              npc.currentWillEn = `Inside ${hb.label}`;
            }
            npc.stateTimer = sleepPlan
              ? Math.max(60, minutesUntilWake(state.simMinuteOfDay) * 60)
              : 10 + rng() * 14;
            npc.thoughtTimer = sleepPlan ? 120 : 12;
          } else {
            npc.state = 'studying';
            npc.stateTimer = 7 + rng() * 5;
            const react = reactionForEntity(hb.kind, hb.labelNo, state.tickCount + i);
            npc.thoughtNo = react.no;
            npc.thoughtEn = react.en;
            npc.thoughtTimer = 12;
          }
        } else if (hb.kind === 'boat' || hb.kind === 'boathouse' || hb.kind === 'terrace') {
          npc.state = 'admiring_fjord';
          npc.stateTimer = 6 + rng() * 5;
          const react = reactionForEntity(hb.kind, hb.labelNo, state.tickCount + i);
          npc.thoughtNo = react.no;
          npc.thoughtEn = react.en;
          npc.thoughtTimer = 12;
        } else {
          npc.state = 'exploring_entity';
          npc.stateTimer = 5 + rng() * 4;
          const react = reactionForEntity(hb.kind, hb.labelNo, state.tickCount + i);
          npc.thoughtNo = react.no;
          npc.thoughtEn = react.en;
          npc.thoughtTimer = 11;
        }
        // Keep the AI-authored narrative; the arrival animation still runs.
        restoreAiNarrative(npc);
        npc.vx = 0;
        npc.vz = 0;
        continue;
      }

      chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i, state.weather, state.cars);
      continue;
    }

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const steer = computeAvoidanceSteer(npc.x, npc.z, dirX, dirZ, state.hitboxes);

    let moveX = dirX + steer.steerX * 1.15;
    let moveZ = dirZ + steer.steerZ * 1.15;
    const moveLen = Math.hypot(moveX, moveZ) || 1;
    moveX /= moveLen;
    moveZ /= moveLen;

    const weatherSpeedMult =
      state.weather === 'rain' ? 1.24 : state.weather === 'snow' ? 0.94 : 1.0;
    const effSpeed = npc.speed * weatherSpeedMult;
    const step = effSpeed * simDt;
    npc.vx = moveX * effSpeed;
    npc.vz = moveZ * effSpeed;
    npc.x += moveX * step;
    npc.z += moveZ * step;
    npc.walkDist += step;
    npc.facing = Math.atan2(moveX, moveZ);

    const resolved = resolveNpcCollisions(
      npc,
      state.hitboxes,
      state.npcs,
      state.buses,
      state.cars,
      state.bikes,
      state.players,
    );
    npc.x = resolved.x;
    npc.z = resolved.z;

    // Stuck-recovery failsafe: if displacement over 1.4s is tiny, nudge around obstacle or re-route cleanly
    npc.stuckTimer += simDt;
    if (npc.stuckTimer >= 1.4) {
      const movedDist = Math.hypot(npc.x - npc.lastCheckX, npc.z - npc.lastCheckZ);
      npc.lastCheckX = npc.x;
      npc.lastCheckZ = npc.z;
      npc.stuckTimer = 0;
      if (movedDist < 0.65) {
        if (isSpotBlocked(npc.x, npc.z, state.hitboxes, 0.35)) {
          const safe = getSafeWalkPoint(rng, state.hitboxes);
          npc.x = safe.x;
          npc.z = safe.z;
          chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i + 31, state.weather, state.cars, state.simMinuteOfDay);
          continue;
        }
        // Try skipping a congested intermediate waypoint first, otherwise pick a fresh goal
        if (npc.waypoints.length > 1) {
          npc.waypoints.shift();
          const sideSign = i % 2 === 0 ? 1 : -1;
          const tangentX = -dirZ * sideSign * 0.9;
          const tangentZ = dirX * sideSign * 0.9;
          if (!isSpotBlocked(npc.x + tangentX, npc.z + tangentZ, state.hitboxes, 0.35)) {
            npc.x += tangentX;
            npc.z += tangentZ;
          }
        } else {
          chooseNextGoal(npc, state.hitboxes, state.npcs, state.activeEvent, rng, state.tickCount + i + 31, state.weather, state.cars, state.simMinuteOfDay);
        }
        continue;
      }
    }

    if (
      resolved.collidedWithId &&
      resolved.collidedWithId.startsWith('npc_') &&
      rng() < Math.min(0.15, 0.04 * (simDt / 0.05)) &&
      npc.speechTimer <= 0
    ) {
      const other = state.npcs.find((n) => n.id === resolved.collidedWithId);
      if (other && other.state === 'walking' && other.speechTimer <= 0) {
        startSocialInteraction(state, npc, other);
      }
    }
  }
}

function startSocialInteraction(state: SimulationState, a: NpcAgent, b: NpcAgent): void {
  // Do not stop NPCs for a conversation directly around the player; their
  // AI-authored will/thought already carries the personality of the moment.
  const humanNearby = state.players.some(
    (p) => p.isHumanControlled && Math.hypot(p.x - a.x, p.z - a.z) < 14,
  );
  if (humanNearby) return;

  a.state = 'socializing';
  b.state = 'socializing';
  a.stateTimer = 8.5;
  b.stateTimer = 8.5;
  a.vx = 0;
  a.vz = 0;
  b.vx = 0;
  b.vz = 0;
  a.facing = Math.atan2(b.x - a.x, b.z - a.z);
  b.facing = Math.atan2(a.x - b.x, a.z - b.z);

  // A short, quiet shared pause. No scripted chatter: their AI-authored
  // wills and thoughts remain the only narrative source.
  const existingRel = a.relationships[b.id];
  const nextAff = Math.max(-100, Math.min(100, (existingRel?.affinity ?? 15) + 1));
  const nextLabel: RelationshipEntry['label'] =
    a.partnerId === b.id
      ? 'Partner'
      : nextAff > 65
        ? 'Crush'
        : nextAff < -15
          ? 'Rival'
          : nextAff > 25
            ? 'Friend'
            : 'Acquaintance';
  a.relationships[b.id] = {
    targetId: b.id,
    targetName: b.name,
    affinity: nextAff,
    trust: Math.max(0, Math.min(100, (existingRel?.trust ?? 50) + 1)),
    label: nextLabel,
  };
  b.relationships[a.id] = {
    targetId: a.id,
    targetName: a.name,
    affinity: nextAff,
    trust: Math.max(0, Math.min(100, (b.relationships[a.id]?.trust ?? 50) + 1)),
    label: nextLabel,
  };
  // If the bulk director wrote a social line, use it; otherwise the meeting
  // stays silent rather than falling back to a canned conversation.
  const aPlan = a.aiPlan && a.aiPlan.expiresAt > Date.now() ? a.aiPlan : null;
  const bPlan = b.aiPlan && b.aiPlan.expiresAt > Date.now() ? b.aiPlan : null;
  const aSayNo = aPlan?.intent === 'social' ? aPlan.sayNo : undefined;
  const aSayEn = aPlan?.intent === 'social' ? aPlan.sayEn : undefined;
  const bSayNo = bPlan?.intent === 'social' ? bPlan.sayNo : undefined;
  const bSayEn = bPlan?.intent === 'social' ? bPlan.sayEn : undefined;
  if (aSayNo && aSayEn) {
    a.speechNo = aSayNo.slice(0, 240);
    a.speechEn = aSayEn.slice(0, 240);
    a.speechPartnerId = b.id;
    a.speechTimer = 8.5;
  }
  if (bSayNo && bSayEn) {
    b.speechNo = bSayNo.slice(0, 240);
    b.speechEn = bSayEn.slice(0, 240);
    b.speechPartnerId = a.id;
    b.speechTimer = 8.5;
  }

  a.mood = evaluateMood(a);
  b.mood = evaluateMood(b);
}

export function triggerCampusEvent(state: SimulationState, event: CampusEventType): void {
  state.activeEvent = event;
  state.eventTimer = 28;
  const rng = mulberry32(state.tickCount + 911);
  const timeLabel = formatSimTime(state.simMinuteOfDay);

  if (event === 'coffee_rush') {
    addStory(state, {
      id: `evt_coffee_${state.tickCount}`,
      category: 'coffee',
      npcIds: [],
      npcNames: 'Ankeret Kaffebar',
      textNo: 'Nystekte kanelboller på Ankeret! Studentene strømmer til torget.',
      textEn: 'Fresh cinnamon buns out at Ankeret! Students are rushing to the plaza.',
      simTimeLabel: timeLabel,
      worldX: 20,
      worldZ: 40,
      createdMs: Date.now(),
    });
  } else if (event === 'lecture_bell') {
    addStory(state, {
      id: `evt_lecture_${state.tickCount}`,
      category: 'study',
      npcIds: [],
      npcNames: 'NTNU Ålesund',
      textNo: 'Forelesningsklokka ringer over NMK, Ankeret og Teknologibygget!',
      textEn: 'Lecture bell rings across NMK, Ankeret, and Teknologibygget!',
      simTimeLabel: timeLabel,
      worldX: 0,
      worldZ: 0,
      createdMs: Date.now(),
    });
  } else if (event === 'regatta') {
    addStory(state, {
      id: `evt_regatta_${state.tickCount}`,
      category: 'fjord',
      npcIds: [],
      npcNames: 'NTNU Seilklubb',
      textNo: 'Studentregatta starter ved Naustene i Borgundfjorden!',
      textEn: 'Student sailboat regatta kicking off down at the Borgundfjorden boathouses!',
      simTimeLabel: timeLabel,
      worldX: -104,
      worldZ: 24,
      createdMs: Date.now(),
    });
  } else if (event === 'bus_arrival') {
    addStory(state, {
      id: `evt_bus_${state.tickCount}`,
      category: 'bus',
      npcIds: [],
      npcNames: 'Fram Buss 30-seter',
      textNo: 'Morgenrush på busstoppene—studenter fyller 30-seters bussene!',
      textEn: 'Commuter rush at the campus stops—students piling into the 30-seat buses!',
      simTimeLabel: timeLabel,
      worldX: 4,
      worldZ: 27,
      createdMs: Date.now(),
    });
  }

  for (let i = 0; i < state.npcs.length; i++) {
    const npc = state.npcs[i];
    if (!isOutdoorWalker(npc)) continue;
    if (rng() < 0.72) {
      chooseNextGoal(npc, state.hitboxes, state.npcs, event, rng, state.tickCount + i, state.weather, state.cars);
    }
  }
}

export function setCampusWeather(state: SimulationState, weather: WeatherType): void {
  state.weather = weather;
  for (let i = 0; i < state.npcs.length; i++) {
    const npc = state.npcs[i];
    if (i % 2 === 0) {
      const th = pickThoughtForNpc(npc, state.tickCount + i * 3, weather);
      if (!restoreAiNarrative(npc)) {
        npc.thoughtNo = th.no;
        npc.thoughtEn = th.en;
        npc.thoughtTimer = 12 + (i % 6);
      }
    }
  }
}

function applyMovedOffsetsToHitboxes(state: SimulationState): void {
  for (const [id, pos] of Object.entries(state.movedEntities)) {
    const hb = state.hitboxes.find((h) => h.id === id);
    if (!hb) continue;
    const dx = pos.x - hb.x;
    const dz = pos.z - hb.z;
    hb.x = pos.x;
    hb.z = pos.z;
    hb.interactionSpotX += dx;
    hb.interactionSpotZ += dz;
  }
}

export function isEntityMovable(
  ref: SelectedEntityRef,
  hitboxes: EntityHitbox[],
  allowPlayers = false,
): boolean {
  if (!ref) return false;
  if (ref.type === 'player') return allowPlayers;
  if (ref.type === 'npc' || ref.type === 'bus' || ref.type === 'car' || ref.type === 'bike') {
    return true;
  }
  const hb = hitboxes.find((h) => h.id === ref.id);
  if (!hb) return false;
  if (
    hb.kind === 'building' ||
    hb.kind === 'house' ||
    hb.kind === 'boathouse' ||
    hb.kind === 'terrace' ||
    hb.id === 'roundabout_island'
  ) {
    return false;
  }
  return true;
}

export function isEntityDeletable(
  ref: SelectedEntityRef,
  hitboxes: EntityHitbox[],
  allowPlayers = false,
): boolean {
  return isEntityMovable(ref, hitboxes, allowPlayers);
}

export function deletedEntityCheck(state: SimulationState, id: string): boolean {
  return state.deletedEntityIds.includes(id);
}

export function deleteWorldEntity(
  state: SimulationState,
  ref: SelectedEntityRef,
  allowPlayers = false,
): boolean {
  if (!ref || !isEntityDeletable(ref, state.hitboxes, allowPlayers)) return false;

  if (ref.type === 'player') {
    const idx = state.players.findIndex((p) => p.playerId === ref.id);
    if (idx === -1) return false;
    const removed = state.players[idx];
    for (const car of state.cars) {
      if (car.drivenByPlayerId === removed.playerId) car.drivenByPlayerId = null;
    }
    for (const bike of state.bikes) {
      if (bike.riddenByPlayerId === removed.playerId) bike.riddenByPlayerId = null;
    }
    state.players.splice(idx, 1);
    return true;
  }

  if (ref.type === 'npc') {
    const idx = state.npcs.findIndex((n) => n.id === ref.id);
    if (idx === -1) return false;
    const removed = state.npcs[idx];
    if (removed.partnerId) {
      const partner = state.npcs.find((p) => p.id === removed.partnerId);
      if (partner) {
        partner.partnerId = null;
        partner.partnerName = null;
        partner.relationshipStatus = 'Single';
      }
    }
    for (const bus of state.buses) {
      bus.passengerIds = bus.passengerIds.filter((pid) => pid !== removed.id);
    }
    for (const car of state.cars) {
      if (car.driverId === removed.id) car.driverId = null;
    }
    for (const bike of state.bikes) {
      if (bike.riderId === removed.id) bike.riderId = null;
    }
    state.npcs.splice(idx, 1);
    if (!state.deletedEntityIds.includes(ref.id)) {
      state.deletedEntityIds.push(ref.id);
    }
    return true;
  }

  if (ref.type === 'bus') {
    const idx = state.buses.findIndex((b) => b.id === ref.id);
    if (idx === -1) return false;
    const bus = state.buses[idx];
    for (const pid of bus.passengerIds) {
      const rider = state.npcs.find((n) => n.id === pid);
      if (rider) {
        rider.state = 'walking';
        rider.ridingBusId = null;
        rider.busSeatIndex = -1;
        rider.x = Math.min(120, Math.max(-92, bus.x + 2.5));
        rider.z = bus.z;
      }
    }
    for (const pl of state.players) {
      if (pl.activity === 'riding_bus' && pl.activityTargetId === bus.id) {
        pl.activity = 'walking';
        pl.activityTargetId = null;
        pl.x = bus.x + 2.5;
        pl.z = bus.z;
      }
    }
    state.buses.splice(idx, 1);
    if (!state.deletedEntityIds.includes(ref.id)) {
      state.deletedEntityIds.push(ref.id);
    }
    return true;
  }

  if (ref.type === 'car') {
    const idx = state.cars.findIndex((c) => c.id === ref.id);
    if (idx === -1) return false;
    const car = state.cars[idx];
    if (car.driverId) {
      const drv = state.npcs.find((n) => n.id === car.driverId);
      if (drv) {
        drv.state = 'walking';
        drv.drivingCarId = null;
        drv.x = car.x + 2.0;
        drv.z = car.z;
      }
    }
    for (const pl of state.players) {
      if (pl.activity === 'driving_car' && pl.activityTargetId === car.id) {
        pl.activity = 'walking';
        pl.activityTargetId = null;
        pl.carSpeed = 0;
        pl.x = car.x + 2.0;
        pl.z = car.z;
      }
    }
    state.cars.splice(idx, 1);
    if (!state.deletedEntityIds.includes(ref.id)) {
      state.deletedEntityIds.push(ref.id);
    }
    return true;
  }

  if (ref.type === 'bike') {
    const idx = state.bikes.findIndex((bk) => bk.id === ref.id);
    if (idx === -1) return false;
    const bike = state.bikes[idx];
    if (bike.riderId) {
      const r = state.npcs.find((n) => n.id === bike.riderId);
      if (r) {
        r.state = 'walking';
        r.ridingBikeId = null;
        r.x = bike.x + 1.2;
        r.z = bike.z;
      }
    }
    for (const pl of state.players) {
      if (pl.activity === 'riding_bike' && pl.activityTargetId === bike.id) {
        pl.activity = 'walking';
        pl.activityTargetId = null;
        pl.carSpeed = 0;
        pl.x = bike.x + 1.2;
        pl.z = bike.z;
      }
    }
    state.bikes.splice(idx, 1);
    if (!state.deletedEntityIds.includes(ref.id)) {
      state.deletedEntityIds.push(ref.id);
    }
    return true;
  }

  // Hitbox (built item OR world prop/tree/bench/parked car/vending/boat)
  if (ref.id.startsWith('build_')) {
    return removeBuiltItem(state, ref.id);
  }
  const hbIdx = state.hitboxes.findIndex((h) => h.id === ref.id);
  if (hbIdx === -1) return false;
  state.hitboxes.splice(hbIdx, 1);
  delete state.movedEntities[ref.id];
  if (!state.deletedEntityIds.includes(ref.id)) {
    state.deletedEntityIds.push(ref.id);
  }
  for (const npc of state.npcs) {
    if (npc.targetEntityId === ref.id) {
      npc.targetEntityId = null;
    }
  }
  return true;
}

/**
 * Start or stop a player-follow command. This is intentionally separate from
 * the camera's `followSelected` flag: the NPC physically walks after the player.
 */
export function setNpcFollowPlayer(
  state: SimulationState,
  npcId: string,
  playerId: string | null,
): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return false;

  if (playerId) {
    const player = state.players.find((p) => p.playerId === playerId && p.isHumanControlled);
    if (!player) return false;
    npc.followPlayerId = playerId;
    npc.aiPlan = null;
    npc.aiInteractionUntil = Math.max(npc.aiInteractionUntil ?? 0, Date.now() + 30_000);
    npc.pauseForPlayerTimer = 0;
    npc.pauseTargetPlayerId = null;
    npc.playerPauseCooldown = 0;
    npc.state = 'walking';
    npc.stateTimer = 0;
    npc.targetEntityId = null;
    npc.waypoints = [];
    npc.insideBuildingId = null;
    npc.insideFloor = 0;
    npc.ridingBusId = null;
    npc.busSeatIndex = -1;
    npc.drivingCarId = null;
    npc.ridingBikeId = null;
    npc.vx = 0;
    npc.vz = 0;
    npc.currentWillNo = 'Følger deg';
    npc.currentWillEn = 'Following you';
    npc.thoughtNo = `Følger etter ${player.name.split(' ')[0]}.`;
    npc.thoughtEn = `Following ${player.name.split(' ')[0]}.`;
    npc.thoughtTimer = 14;
    return true;
  }

  const previousTarget = npc.followPlayerId;
  npc.followPlayerId = null;
  npc.vx = 0;
  npc.vz = 0;
  npc.pauseForPlayerTimer = 22;
  npc.pauseTargetPlayerId = previousTarget ?? null;
  npc.currentWillNo = 'Venter her';
  npc.currentWillEn = 'Waiting here';
  npc.thoughtNo = 'Tar en liten pause her.';
  npc.thoughtEn = 'Taking a short break here.';
  npc.thoughtTimer = 14;
  return true;
}

export function sparkNpcThought(
  state: SimulationState,
  npcId: string,
  thoughtNoInput: string,
  thoughtEnInput: string,
  moodOverride?: MoodType,
): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return false;

  const cleanNo = (thoughtNoInput.trim() || thoughtEnInput.trim()).slice(0, 80);
  const cleanEn = (thoughtEnInput.trim() || thoughtNoInput.trim()).slice(0, 80);
  if (!cleanNo) return false;

  // A direct player action wins over the background director for a short window.
  npc.aiPlan = null;
  npc.aiInteractionUntil = Math.max(npc.aiInteractionUntil ?? 0, Date.now() + 30_000);
  npc.thoughtNo = cleanNo;
  npc.thoughtEn = cleanEn;
  npc.thoughtTimer = 22;

  if (moodOverride) {
    npc.mood = moodOverride;
    if (moodOverride === 'Kaffetørst') {
      npc.needs.caffeine = 14;
    } else if (moodOverride === 'Inspirert') {
      npc.needs.knowledge = 84;
    } else if (moodOverride === 'Stressa') {
      npc.needs.energy = 18;
    } else if (moodOverride === 'Koselig') {
      npc.needs.nature = 84;
      npc.needs.energy = 72;
    } else if (moodOverride === 'Forelsket' || moodOverride === 'Yr') {
      npc.needs.social = 74;
      npc.needs.energy = 75;
    }
  }

  // Nudge outdoor walkers right away so inspired thoughts trigger immediate visible behavior
  if (isOutdoorWalker(npc) && moodOverride) {
    const rng = mulberry32(state.tickCount + 541);
    if (moodOverride === 'Kaffetørst') {
      const plaza = state.hitboxes.find((h) => h.id === 'plaza_ankeret_coffee');
      if (plaza) {
        npc.targetEntityId = plaza.id;
        npc.state = 'walking';
        setWalkingTarget(npc, plaza.interactionSpotX, plaza.interactionSpotZ, state.hitboxes);
        npc.currentWillNo = 'Kaffelysten — går mot Ankeret!';
        npc.currentWillEn = 'Craving coffee — heading to Ankeret!';
      }
    } else if (moodOverride === 'Koselig') {
      const fjord = pickInteractableByKind(state.hitboxes, ['boathouse', 'boat', 'terrace'], rng);
      if (fjord) {
        npc.targetEntityId = fjord.id;
        npc.state = 'walking';
        setWalkingTarget(npc, fjord.interactionSpotX, fjord.interactionSpotZ, state.hitboxes);
        npc.currentWillNo = `Rusler til ${fjord.labelNo}`;
        npc.currentWillEn = `Strolling to ${fjord.label}`;
      }
    } else if (moodOverride === 'Forelsket' || moodOverride === 'Yr') {
      const partner = npc.partnerId
        ? state.npcs.find((n) => n.id === npc.partnerId && isOutdoorWalker(n))
        : state.npcs.find((n) => n.id !== npc.id && isOutdoorWalker(n));
      if (partner) {
        npc.targetEntityId = partner.id;
        npc.state = 'walking';
        setWalkingTarget(npc, partner.x, partner.z, state.hitboxes);
        npc.currentWillNo = `Skynder seg bort til ${partner.name.split(' ')[0]}`;
        npc.currentWillEn = `Hurrying over to ${partner.name.split(' ')[0]}`;
      }
    } else if (moodOverride === 'Inspirert' || moodOverride === 'Stressa') {
      const bldg = pickInteractableByKind(state.hitboxes, ['building', 'house'], rng);
      if (bldg) {
        npc.targetEntityId = bldg.id;
        npc.state = 'walking';
        setWalkingTarget(npc, bldg.interactionSpotX, bldg.interactionSpotZ, state.hitboxes);
        npc.currentWillNo = `På vei til ${bldg.labelNo}`;
        npc.currentWillEn = `Heading to ${bldg.label}`;
      }
    }
  }

  addStory(state, {
    id: `spark_${Date.now()}_${npc.id}`,
    category: moodOverride === 'Forelsket' || moodOverride === 'Yr' ? 'romance' : moodOverride === 'Kaffetørst' ? 'coffee' : 'study',
    npcIds: [npc.id],
    npcNames: npc.name,
    textNo: `${npc.name.split(' ')[0]} fikk en plutselig innskytelse: «${cleanNo}»`,
    textEn: `${npc.name.split(' ')[0]} had a sudden thought spark: "${cleanEn}"`,
    simTimeLabel: formatSimTime(state.simMinuteOfDay),
    worldX: npc.x,
    worldZ: npc.z,
    createdMs: Date.now(),
  });
  return true;
}

export function moveWorldEntity(
  state: SimulationState,
  ref: SelectedEntityRef,
  x: number,
  z: number,
  allowPlayers = false,
): boolean {
  if (!ref || !isEntityMovable(ref, state.hitboxes, allowPlayers)) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const nx = Math.round(Math.max(-124, Math.min(124, x)) * 10) / 10;
  const nz = Math.round(Math.max(-124, Math.min(124, z)) * 10) / 10;

  if (ref.type === 'player') {
    const player = state.players.find((p) => p.playerId === ref.id);
    if (!player) return false;
    if (isWaterPoint(nx, nz)) return false;
    exitPlayerCurrentActivity(state, player);
    const resolved = resolveWalkerAtPoint(
      nx,
      nz,
      0.38,
      player.playerId,
      state.hitboxes,
      state.npcs,
      state.buses,
      state.cars,
      state.bikes,
      state.players,
    );
    player.x = resolved.x;
    player.z = resolved.z;
    player.netX = resolved.x;
    player.netZ = resolved.z;
    player.targetX = resolved.x;
    player.targetZ = resolved.z;
    player.waypoints = [];
    player.vx = 0;
    player.vz = 0;
    player.arrivalProgress = 1;
    player.activity = player.isHumanControlled ? 'walking' : 'npc_takeover';
    player.updatedMs = Date.now();
    return true;
  }

  if (ref.type === 'npc') {
    const npc = state.npcs.find((n) => n.id === ref.id);
    if (!npc) return false;
    if (isWaterPoint(nx, nz)) return false;
    npc.x = nx;
    npc.z = nz;
    const resolved = resolveNpcCollisions(
      npc,
      state.hitboxes,
      state.npcs,
      state.buses,
      state.cars,
      state.bikes,
      state.players,
    );
    npc.x = resolved.x;
    npc.z = resolved.z;
    npc.targetX = npc.x;
    npc.targetZ = npc.z;
    npc.waypoints = [];
    npc.vx = 0;
    npc.vz = 0;
    npc.state = 'walking';
    npc.stateTimer = 1.5;
    npc.insideBuildingId = null;
    npc.ridingBusId = null;
    npc.busSeatIndex = -1;
    npc.drivingCarId = null;
    npc.ridingBikeId = null;
    return true;
  }

  if (ref.type === 'bus') {
    const bus = state.buses.find((b) => b.id === ref.id);
    if (!bus) return false;
    bus.x = nx;
    bus.z = nz;
    bus.stopWaitTimer = 0;
    for (const pid of bus.passengerIds) {
      const rider = state.npcs.find((n) => n.id === pid);
      if (rider) {
        rider.x = nx;
        rider.z = nz;
      }
    }
    return true;
  }

  if (ref.type === 'car') {
    const car = state.cars.find((c) => c.id === ref.id);
    if (!car) return false;
    car.x = nx;
    car.z = nz;
    if (car.driverId) {
      const drv = state.npcs.find((n) => n.id === car.driverId);
      if (drv) {
        drv.x = nx;
        drv.z = nz;
      }
    }
    return true;
  }

  if (ref.type === 'bike') {
    const bike = state.bikes.find((bk) => bk.id === ref.id);
    if (!bike) return false;
    bike.x = nx;
    bike.z = nz;
    if (bike.riderId) {
      const r = state.npcs.find((n) => n.id === bike.riderId);
      if (r) {
        r.x = nx;
        r.z = nz;
      }
    }
    return true;
  }

  const hb = state.hitboxes.find((h) => h.id === ref.id);
  if (!hb) return false;
  if (hb.kind !== 'boat' && isWaterPoint(nx, nz)) return false;

  const dx = nx - hb.x;
  const dz = nz - hb.z;
  hb.x = nx;
  hb.z = nz;
  hb.interactionSpotX = Math.round((hb.interactionSpotX + dx) * 10) / 10;
  hb.interactionSpotZ = Math.round((hb.interactionSpotZ + dz) * 10) / 10;

  if (hb.id.startsWith('build_')) {
    const built = state.builtItems.find((b) => b.id === hb.id);
    if (built) {
      built.x = nx;
      built.z = nz;
    }
  } else {
    state.movedEntities[hb.id] = { x: nx, z: nz };
  }
  return true;
}

function rebuildBuiltHitboxes(state: SimulationState): void {
  state.hitboxes = state.hitboxes.filter((h) => !h.id.startsWith('build_'));
  for (const item of state.builtItems) {
    state.hitboxes.push(buildHitboxForPlacedItem(item));
  }
  applyMovedOffsetsToHitboxes(state);
}

export function placeBuiltItem(
  state: SimulationState,
  itemType: BuiltItemType,
  x: number,
  z: number,
  rotation = 0,
  builderName = 'Campus Guest',
): PlacedBuildItem | null {
  if (!isValidBuildSpot(x, z, itemType, state.hitboxes)) {
    return null;
  }
  const cleanX = Math.round(x * 10) / 10;
  const cleanZ = Math.round(z * 10) / 10;
  const cleanRot = Math.round(rotation * 100) / 100;
  const id = `build_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const item: PlacedBuildItem = {
    id,
    itemType,
    x: cleanX,
    z: cleanZ,
    rotation: cleanRot,
    builderName: builderName.slice(0, 48) || 'Campus Guest',
    createdMs: Date.now(),
  };
  state.builtItems.push(item);
  if (state.builtItems.length > 80) {
    state.builtItems.shift();
  }
  rebuildBuiltHitboxes(state);
  return item;
}

export function removeBuiltItem(state: SimulationState, buildId: string): boolean {
  const idx = state.builtItems.findIndex((b) => b.id === buildId);
  if (idx === -1) return false;
  state.builtItems.splice(idx, 1);
  rebuildBuiltHitboxes(state);
  return true;
}

export function syncBuiltItemsFromRemote(
  state: SimulationState,
  remoteItems: PlacedBuildItem[],
): void {
  state.builtItems = remoteItems.slice(0, 80);
  rebuildBuiltHitboxes(state);
}

// =====================================================================
// PLAY MODE ("CLUB PENGUIN ON CAMPUS") — CHARACTER SETUP, DROP-OFF & GAMEPLAY
// =====================================================================

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PLAYER_ORIENTATIONS: SexualOrientation[] = [
  'Straight',
  'Bisexual',
  'Gay',
  'Lesbian',
  'Pansexual',
  'Asexual',
];

function randPick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function randomizeBioStats(seed?: number): {
  age: number;
  birthday: string;
  orientation: SexualOrientation;
} {
  const rng = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  const age = 19 + Math.floor(rng() * 16);
  const month = randPick(MONTHS, rng);
  const day = String(1 + Math.floor(rng() * 28)).padStart(2, '0');
  const birthYear = 2026 - age;
  return {
    age,
    birthday: `${month} ${day}, ${birthYear}`,
    orientation: randPick(PLAYER_ORIENTATIONS, rng),
  };
}

export function randomizePlayerGoal(seed?: number): {
  role: string;
  roleNo: string;
  lifeGoalEn: string;
  lifeGoalNo: string;
} {
  const rng = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  const role = randPick(ROLES, rng);
  const goal = randPick(LIFE_GOALS, rng);
  return {
    role: role.en,
    roleNo: role.no,
    lifeGoalEn: goal.en,
    lifeGoalNo: goal.no,
  };
}

export function randomizePersonality(seed?: number): PersonalityTraits {
  const s = seed ?? Math.floor(Math.random() * 1e9);
  return mbtiToPersonality(randomizeMbti(s), s);
}

export function randomizeAppearance(
  gender: GenderIdentity = 'Non-binary',
  seed?: number,
): NpcAppearance {
  const rng = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  const isFeminine = gender === 'Woman';
  const fashionStyle = randPick(FASHION_BY_TRAITS[gender] || FASHION_BY_TRAITS['Non-binary'], rng);
  const hairStyle = randPick(
    isFeminine ? PLAYER_FEMININE_HAIR_STYLES : HAIR_BY_GENDER[gender] || HAIR_BY_GENDER['Non-binary'],
    rng,
  );
  return {
    jacketColor: randPick(isFeminine ? FEMININE_JACKET_COLORS : JACKET_COLORS, rng),
    pantsColor: randPick(isFeminine ? FEMININE_PANTS_COLORS : PANTS_COLORS, rng),
    hairColor: randPick(isFeminine ? FEMININE_HAIR_COLORS : HAIR_COLORS, rng),
    skinColor: randPick(isFeminine ? FEMININE_SKIN_COLORS : SKIN_COLORS, rng),
    accentColor: randPick(isFeminine ? FEMININE_ACCENT_COLORS : ACCENT_COLORS, rng),
    hasBackpack: rng() < 0.75,
    hasBeanie: hairStyle === 'beanie' || rng() < 0.25,
    hasScarf: fashionStyle === 'cozy_knit' || rng() < 0.35,
    hasSkirt: isFeminine
      ? fashionStyle !== 'sporty' && fashionStyle !== 'streetwear' && rng() < 0.46
      : gender === 'Non-binary'
        ? rng() < 0.2
        : false,
    fashionStyle,
    hairStyle,
    heightScale: Math.round((0.95 + rng() * 0.1) * 100) / 100,
    presentation: presentationForGender(gender),
  };
}

export function randomizePlayerStats(
  gender: GenderIdentity = 'Non-binary',
  seed?: number,
): Omit<HumanPlayerProfile, 'playerId' | 'name' | 'gender'> {
  const s = seed ?? Math.floor(Math.random() * 1e9);
  return {
    ...randomizeBioStats(s + 11),
    ...randomizePlayerGoal(s + 23),
    personality: randomizePersonality(s + 37),
    appearance: randomizeAppearance(gender, s + 53),
  };
}

function sampleArrivalRoute(progress: number): { x: number; z: number; angle: number } {
  const pts = ARRIVAL_DROP_OFF_ROUTE;
  const maxIdx = pts.length - 1;
  const clamped = Math.max(0, Math.min(1, progress));
  const f = clamped * maxIdx;
  const i = Math.min(maxIdx - 1, Math.floor(f));
  const t = f - i;
  const a = pts[i];
  const b = pts[i + 1];
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    angle: Math.atan2(b.z - a.z, b.x - a.x),
  };
}

export function spawnHumanPlayer(
  state: SimulationState,
  profile: HumanPlayerProfile,
  ownerUid: string,
  skipArrival = false,
): HumanPlayerState {
  const startPose = sampleArrivalRoute(0);
  // By default new players wake inside the Forest Setup Cabin (Skogshytta) until Mirror + Diary are completed
  const spawnInCabin = !skipArrival;
  const spawnX = spawnInCabin ? 20 : 4.2;
  const spawnZ = spawnInCabin ? -113.8 : 34.0;

  const existingIdx = state.players.findIndex((p) => p.playerId === profile.playerId);
  const player: HumanPlayerState = {
    ...profile,
    hasConfiguredLooks: skipArrival ? true : Boolean(profile.hasConfiguredLooks),
    hasConfiguredDiary: skipArrival ? true : Boolean(profile.hasConfiguredDiary),
    isHumanControlled: true,
    isLocal: true,
    ownerUid,
    x: spawnX,
    z: spawnZ,
    vx: 0,
    vz: 0,
    facing: spawnInCabin ? Math.PI : 0,
    jumpY: 0,
    jumpVy: 0,
    walkDist: 0,
    activity: spawnInCabin ? 'inside_building' : 'walking',
    activityTargetId: spawnInCabin ? 'bldg_setup_cabin' : null,
    insideFloor: 0,
    activityTimer: 0,
    carSpeed: 0,
    godModeUnlocked: false,
    godModeActive: false,
    isFlying: false,
    heldBuildItem: null,
    placeSwingTimer: 0,
    needs: { ...DEFAULT_PLAYER_NEEDS },
    mood: evaluateMood({
      needs: DEFAULT_PLAYER_NEEDS,
      personality: profile.personality,
      orientation: profile.orientation,
      partnerId: null,
      relationships: {},
    }),
    relationshipStatus: 'Single',
    partnerId: null,
    partnerName: null,
    relationships: {},
    chatMessage: null,
    chatSentAtMs: 0,
    arrivalProgress: skipArrival ? 1 : 0,
    arrivalCarX: startPose.x,
    arrivalCarZ: startPose.z,
    arrivalCarAngle: startPose.angle,
    thoughtNo: spawnInCabin
      ? 'Sjekk speilet og dagboka for å åpne den grønne døren!'
      : 'Endelig på campus i Ålesund!',
    thoughtEn: spawnInCabin
      ? 'Check the Mirror & Diary to unlock the green door!'
      : 'Finally arriving at NTNU Ålesund!',
    speechNo: null,
    speechEn: null,
    speechTimer: 0,
    targetX: spawnX,
    targetZ: spawnZ,
    waypoints: [],
    stateTimer: 2,
    updatedMs: Date.now(),
  };

  if (existingIdx >= 0) {
    state.players[existingIdx] = player;
  } else {
    state.players.push(player);
  }

  addStory(state, {
    id: `story_join_${Date.now()}_${profile.playerId}`,
    category: 'study',
    npcIds: [],
    npcNames: profile.name,
    textNo: spawnInCabin
      ? `${profile.name} våknet opp i Skogshytta og gjør seg klar for NTNU!`
      : `${profile.name} ankom NTNU Ålesund!`,
    textEn: spawnInCabin
      ? `${profile.name} arrived at the Forest Setup Cabin to prepare for NTNU!`
      : `${profile.name} just arrived at NTNU Ålesund!`,
    simTimeLabel: formatSimTime(state.simMinuteOfDay),
    worldX: spawnX,
    worldZ: spawnZ,
    createdMs: Date.now(),
  });
  return player;
}

export function updateHumanPlayerProfile(
  state: SimulationState,
  playerId: string,
  patch: Partial<HumanPlayerProfile>,
): HumanPlayerState | null {
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;
  if (patch.name !== undefined) player.name = patch.name;
  if (patch.gender !== undefined) player.gender = patch.gender;
  if (patch.age !== undefined) player.age = patch.age;
  if (patch.birthday !== undefined) player.birthday = patch.birthday;
  if (patch.orientation !== undefined) player.orientation = patch.orientation;
  if (patch.role !== undefined) player.role = patch.role;
  if (patch.roleNo !== undefined) player.roleNo = patch.roleNo;
  if (patch.lifeGoalEn !== undefined) player.lifeGoalEn = patch.lifeGoalEn;
  if (patch.lifeGoalNo !== undefined) player.lifeGoalNo = patch.lifeGoalNo;
  if (patch.personality !== undefined) player.personality = { ...patch.personality };
  if (patch.appearance !== undefined) player.appearance = { ...patch.appearance };
  if (patch.outfitId !== undefined) player.outfitId = patch.outfitId;
  if (patch.hasConfiguredLooks !== undefined) player.hasConfiguredLooks = patch.hasConfiguredLooks;
  if (patch.hasConfiguredDiary !== undefined) player.hasConfiguredDiary = patch.hasConfiguredDiary;
  player.updatedMs = Date.now();
  return player;
}

export function canExitSetupCabin(player: Pick<HumanPlayerState, 'hasConfiguredLooks' | 'hasConfiguredDiary'>): boolean {
  return Boolean(player.hasConfiguredLooks && player.hasConfiguredDiary);
}

export function completeCabinLooks(
  state: SimulationState,
  playerId: string,
  patch: Partial<Pick<HumanPlayerProfile, 'appearance' | 'outfitId' | 'gender'>>,
): HumanPlayerState | null {
  const player = updateHumanPlayerProfile(state, playerId, {
    ...patch,
    hasConfiguredLooks: true,
  });
  if (!player) return null;
  player.thoughtNo = player.hasConfiguredDiary
    ? 'Speil og dagbok klare! Den grønne døren lyser nå!'
    : 'Stilen er satt! Skriv i dagboka neste.';
  player.thoughtEn = player.hasConfiguredDiary
    ? 'Looks & Diary complete! The green cabin door is now unlocked!'
    : 'Looks saved! Next, fill out the cabin Diary.';
  return player;
}

export function completeCabinDiary(
  state: SimulationState,
  playerId: string,
  patch: Partial<
    Pick<
      HumanPlayerProfile,
      'age' | 'birthday' | 'orientation' | 'role' | 'roleNo' | 'lifeGoalEn' | 'lifeGoalNo' | 'personality' | 'name' | 'gender'
    >
  >,
): HumanPlayerState | null {
  const player = updateHumanPlayerProfile(state, playerId, {
    ...patch,
    hasConfiguredDiary: true,
  });
  if (!player) return null;
  player.thoughtNo = player.hasConfiguredLooks
    ? 'Dagbok og speil klare! Gå ut gjennom den grønne døren!'
    : 'Dagbok utfylt! Sjekk speilet for å velge antrekk.';
  player.thoughtEn = player.hasConfiguredLooks
    ? 'Diary & Looks complete! Head out the glowing green door!'
    : 'Diary signed! Next, check the vanity mirror to set your looks.';
  return player;
}

export function triggerCabinDeparture(state: SimulationState, player: HumanPlayerState): void {
  const startPose = sampleArrivalRoute(0.01);
  player.activity = 'arriving_car';
  player.activityTargetId = null;
  player.insideFloor = 0;
  player.indoorAction = null;
  player.arrivalProgress = 0.01;
  player.arrivalCarX = startPose.x;
  player.arrivalCarZ = startPose.z;
  player.arrivalCarAngle = startPose.angle;
  player.x = startPose.x;
  player.z = startPose.z;
  player.facing = Math.atan2(Math.cos(startPose.angle), Math.sin(startPose.angle));
  player.thoughtNo = 'Bilen henter meg fra Skogshytta til NTNU Ålesund!';
  player.thoughtEn = 'Car is fetching me from the woods cabin to NTNU Ålesund!';
  player.updatedMs = Date.now();
}

export function toggleGodModeFlight(player: HumanPlayerState): boolean {
  if (!player.godModeActive) return false;
  player.isFlying = !player.isFlying;
  if (player.isFlying) {
    player.jumpY = Math.max(1.4, player.jumpY || 0);
    player.jumpVy = 0;
    player.thoughtNo = 'Svever fritt over Ålesund!';
    player.thoughtEn = 'Soaring weightlessly above Ålesund!';
  } else {
    player.thoughtNo = 'Lander tilbake på campus.';
    player.thoughtEn = 'Descending back toward campus.';
  }
  player.updatedMs = Date.now();
  return player.isFlying;
}

export function placeGodModeItemInFront(
  state: SimulationState,
  player: HumanPlayerState,
  itemType: BuiltItemType,
  builderName?: string,
): PlacedBuildItem | null {
  if (!player.godModeActive || player.activity === 'inside_building') return null;
  const placeX = player.x + Math.sin(player.facing) * 2.5;
  const placeZ = player.z + Math.cos(player.facing) * 2.5;
  const rot = Math.round(player.facing * 100) / 100;
  const created = placeBuiltItem(state, itemType, placeX, placeZ, rot, builderName || player.name);
  player.placeSwingTimer = 0.45;
  if (created) {
    player.thoughtNo = `Plasserte ${itemType.replace(/_/g, ' ')} med egne hender!`;
    player.thoughtEn = `Placed ${itemType.replace(/_/g, ' ')} by hand!`;
  }
  player.updatedMs = Date.now();
  return created;
}

export function leaveMortalBody(state: SimulationState, playerId: string): HumanPlayerState | null {
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;
  player.godModeActive = false;
  player.isFlying = false;
  player.heldBuildItem = null;
  player.jumpY = 0;
  player.jumpVy = 0;
  return setPlayerHumanControl(state, playerId, false);
}

function findSafeExitSpot(
  state: SimulationState,
  player: HumanPlayerState,
  originX: number,
  originZ: number,
  angle: number,
  offsetDist: number,
): { x: number; z: number } {
  const candidates = [
    { x: originX - Math.sin(angle) * offsetDist, z: originZ + Math.cos(angle) * offsetDist },
    { x: originX + Math.sin(angle) * offsetDist, z: originZ - Math.cos(angle) * offsetDist },
    { x: originX - Math.cos(angle) * (offsetDist + 1.0), z: originZ - Math.sin(angle) * (offsetDist + 1.0) },
    { x: originX + Math.cos(angle) * (offsetDist + 1.0), z: originZ + Math.sin(angle) * (offsetDist + 1.0) },
  ];
  const limit = CAMPUS_HALF_SIZE - 5;
  for (const cand of candidates) {
    const cx = Math.min(limit, Math.max(-limit, cand.x));
    const cz = Math.min(limit, Math.max(-limit, cand.z));
    if (isWaterPoint(cx, cz)) continue;
    const resolved = resolveWalkerAtPoint(
      cx,
      cz,
      0.42,
      player.playerId,
      state.hitboxes,
      state.npcs,
      state.buses,
      state.cars,
      state.bikes,
      state.players,
    );
    if (!isWaterPoint(resolved.x, resolved.z)) {
      return resolved;
    }
  }
  return { x: 4.2, z: 34.0 };
}

export function summonPlayerPersonalCar(
  state: SimulationState,
  player: HumanPlayerState,
  paintColor: string,
): AmbientCar | null {
  if (player.activity === 'inside_building') {
    exitPlayerCurrentActivity(state, player);
  }
  const personalId = `player_car_${player.playerId}`;
  let car = state.cars.find((c) => c.id === personalId);

  // Snap summoned car to the closest paved campus road lane so it never clips porches or buildings
  const roadCandidates: Array<{ x: number; z: number; angle: number }> = [];
  for (let i = 0; i < BUS_LANE_POINTS.length; i++) {
    const p = BUS_LANE_POINTS[i];
    const next = BUS_LANE_POINTS[(i + 1) % BUS_LANE_POINTS.length];
    roadCandidates.push({
      x: p.x,
      z: p.z,
      angle: Math.atan2(next.z - p.z, next.x - p.x),
    });
  }
  for (let i = 0; i < CAR_EAST_LANE_POINTS.length; i++) {
    const p = CAR_EAST_LANE_POINTS[i];
    const next = CAR_EAST_LANE_POINTS[(i + 1) % CAR_EAST_LANE_POINTS.length];
    roadCandidates.push({
      x: p.x,
      z: p.z,
      angle: Math.atan2(next.z - p.z, next.x - p.x),
    });
  }
  let safeSpawn = { x: -1, z: 26, angle: 0 };
  let bestDistSq = Infinity;
  for (const pt of roadCandidates) {
    if (isWaterPoint(pt.x, pt.z)) continue;
    const dx = pt.x - player.x;
    const dz = pt.z - player.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      safeSpawn = pt;
    }
  }

  if (!car) {
    car = {
      id: personalId,
      color: paintColor,
      x: safeSpawn.x,
      z: safeSpawn.z,
      angle: safeSpawn.angle,
      speed: 14,
      length: 4.5,
      width: 1.95,
      routeIndex: 0,
      loopType: 'campus',
      driverId: null,
      drivenByPlayerId: player.playerId,
    };
    state.cars.push(car);
  } else {
    car.color = paintColor;
    car.x = safeSpawn.x;
    car.z = safeSpawn.z;
    car.angle = safeSpawn.angle;
    car.drivenByPlayerId = player.playerId;
    car.driverId = null;
  }

  // Release any previous vehicle
  for (const other of state.cars) {
    if (other.id !== personalId && other.drivenByPlayerId === player.playerId) {
      other.drivenByPlayerId = null;
    }
  }

  player.activity = 'driving_car';
  player.activityTargetId = car.id;
  player.carSpeed = 0;
  player.x = car.x;
  player.z = car.z;
  player.thoughtNo = 'Klar for å cruise Ålesund i min egen trimma bil!';
  player.thoughtEn = 'Ready to cruise Ålesund in my custom-tuned ride!';
  player.updatedMs = Date.now();
  return car;
}

export function skipArrivalCar(player: HumanPlayerState): void {
  if (player.activity !== 'arriving_car') return;
  player.arrivalProgress = 0.56;
  const carPose = sampleArrivalRoute(0.56);
  player.arrivalCarX = carPose.x;
  player.arrivalCarZ = carPose.z;
  player.arrivalCarAngle = carPose.angle;
  player.activity = 'walking';
  player.x = Math.min(120, Math.max(-90, carPose.x - Math.sin(carPose.angle) * 2.4));
  player.z = Math.min(120, Math.max(-120, carPose.z + Math.cos(carPose.angle) * 2.4));
  player.facing = Math.PI * 0.5;
  player.thoughtNo = 'Fremme på Ankeret-torget!';
  player.thoughtEn = 'Arrived at Ankeret Plaza!';
  player.updatedMs = Date.now();
}

/**
 * Sims-style click/tap-to-move command: computes an obstacle-avoiding campus path
 * (or indoor floor path) and moves the character smoothly to the clicked destination.
 */
export function commandPlayerWalkTo(
  state: SimulationState,
  player: HumanPlayerState,
  targetX: number,
  targetZ: number,
  run = false,
): void {
  if (player.activity === 'arriving_car') {
    skipArrivalCar(player);
  }
  if (
    player.activity === 'sitting' ||
    player.activity === 'playing_ping_pong' ||
    player.activity === 'using_vending' ||
    player.activity === 'drinking_coffee'
  ) {
    player.activity = 'walking';
    player.activityTargetId = null;
    player.activityTimer = 0;
  }
  if (player.activity === 'driving_car' || player.activity === 'riding_bus' || player.activity === 'riding_bike') {
    exitPlayerCurrentActivity(state, player);
  }

  const clampedX = Math.max(-122, Math.min(122, targetX));
  const clampedZ = Math.max(-122, Math.min(122, targetZ));
  player.walkRun = run;
  player.walkStuckTimer = 0;
  player.targetX = clampedX;
  player.targetZ = clampedZ;

  if (player.activity === 'inside_building') {
    player.indoorAction = null;
    player.activityTimer = 0;
    player.waypoints = [{ x: clampedX, z: clampedZ }];
    return;
  }

  if (isWaterPoint(clampedX, clampedZ)) {
    return;
  }
  const route = findCampusPath(player.x, player.z, clampedX, clampedZ, state.hitboxes);
  player.waypoints = route.length > 0 ? route : [{ x: clampedX, z: clampedZ }];
  player.updatedMs = Date.now();
}

function exitPlayerCurrentActivity(state: SimulationState, player: HumanPlayerState): void {
  if (player.activity === 'driving_car' && player.activityTargetId) {
    const car = state.cars.find((c) => c.id === player.activityTargetId);
    if (car) {
      car.drivenByPlayerId = null;
      const safe = findSafeExitSpot(state, player, car.x, car.z, car.angle, 2.35);
      player.x = safe.x;
      player.z = safe.z;
    }
  } else if (player.activity === 'riding_bike' && player.activityTargetId) {
    const bike = state.bikes.find((b) => b.id === player.activityTargetId);
    if (bike) {
      bike.riddenByPlayerId = null;
      const safe = findSafeExitSpot(state, player, bike.x, bike.z, bike.angle, 1.35);
      player.x = safe.x;
      player.z = safe.z;
    }
  } else if (player.activity === 'riding_bus' && player.activityTargetId) {
    const bus = state.buses.find((b) => b.id === player.activityTargetId);
    if (bus) {
      const safe = findSafeExitSpot(state, player, bus.x, bus.z, bus.angle, 2.8);
      player.x = safe.x;
      player.z = safe.z;
    }
  } else if (player.activity === 'inside_building' && player.activityTargetId) {
    const hb = state.hitboxes.find((h) => h.id === player.activityTargetId);
    if (hb) {
      let bestDoorX = hb.interactionSpotX;
      let bestDoorZ = hb.interactionSpotZ;
      let bestDist = Infinity;
      for (const door of hb.entrances || []) {
        const d = Math.hypot(door.x - player.x, door.z - player.z);
        if (d < bestDist) {
          bestDist = d;
          bestDoorX = door.x;
          bestDoorZ = door.z;
        }
      }
      player.x = bestDoorX;
      player.z = bestDoorZ;
    }
    player.indoorAction = null;
    player.insideFloor = 0;
  }
  player.activity = 'walking';
  player.activityTargetId = null;
  player.insideFloor = 0;
  player.activityTimer = 0;
  player.indoorAction = null;
  player.carSpeed = 0;
}

export function exitIndoorBuilding(state: SimulationState, player: HumanPlayerState): boolean {
  if (player.activity !== 'inside_building') return false;
  exitPlayerCurrentActivity(state, player);
  player.thoughtNo = 'Tilbake ut i frisk Ålesund-luft!';
  player.thoughtEn = 'Stepped back outdoors onto campus!';
  return true;
}

export function changeIndoorFloor(
  state: SimulationState,
  player: HumanPlayerState,
  targetFloor: number,
): boolean {
  if (player.activity !== 'inside_building' || !player.activityTargetId) return false;
  const hb = state.hitboxes.find((h) => h.id === player.activityTargetId);
  const spec = hb ? getInteriorCatalog(state.hitboxes)[hb.id] : undefined;
  if (!hb || !spec || !spec.levels[targetFloor]) return false;

  const lvl = spec.levels[targetFloor];
  player.insideFloor = targetFloor;
  player.indoorAction = null;
  player.activityTimer = 0;
  const resolved = resolveIndoorPlayerPosition(hb, spec, player.x, player.z, 0.38, targetFloor);
  player.x = resolved.x;
  player.z = resolved.z;
  player.thoughtNo = `Tok trappen/heisen til ${lvl.code} · ${lvl.nameNo}`;
  player.thoughtEn = `Moved to ${lvl.code} · ${lvl.name}`;
  player.updatedMs = Date.now();
  return true;
}

export function setPlayerHumanControl(
  state: SimulationState,
  playerId: string,
  humanControlled: boolean,
): HumanPlayerState | null {
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;

  if (!humanControlled) {
    // Human stopped controlling -> autonomous NPC takeover begins
    exitPlayerCurrentActivity(state, player);
    player.isHumanControlled = false;
    player.activity = 'npc_takeover';
    player.stateTimer = 0.5;
    player.waypoints = [];
    player.jumpY = 0;
    player.jumpVy = 0;
    player.speechNo = null;
    player.speechEn = null;
    player.speechTimer = 0;
    player.mood = evaluateMood(player);
    player.thoughtNo = 'Utforsker campus på egen hånd';
    player.thoughtEn = 'Exploring campus autonomously';
  } else {
    // Human took control -> ALL autonomous NPC behavior freezes cleanly
    player.isHumanControlled = true;
    player.activity = 'walking';
    player.activityTargetId = null;
    player.waypoints = [];
    player.vx = 0;
    player.vz = 0;
    player.stateTimer = 0;
    player.jumpY = 0;
    player.jumpVy = 0;
    player.speechNo = null;
    player.speechEn = null;
    player.speechTimer = 0;
    player.mood = evaluateMood(player);
    player.thoughtNo = 'Tilbake i kontroll!';
    player.thoughtEn = 'Back in control!';
  }
  player.updatedMs = Date.now();
  return player;
}

export function mergeRemotePlayers(
  state: SimulationState,
  remotePlayers: HumanPlayerState[],
  localPlayerId: string | null,
  preferLiveNet = false,
): void {
  const byId = new Map<string, HumanPlayerState>();
  for (const rp of remotePlayers) {
    byId.set(rp.playerId, rp);
  }
  const existingById = new Map<string, HumanPlayerState>();
  for (const p of state.players) {
    existingById.set(p.playerId, p);
  }

  const nextList: HumanPlayerState[] = [];
  const existingLocal = localPlayerId ? existingById.get(localPlayerId) : undefined;
  if (existingLocal) {
    nextList.push(existingLocal);
    byId.delete(existingLocal.playerId);
  }
  for (const rp of byId.values()) {
    const prev = existingById.get(rp.playerId);
    const normalizedPersonality: PersonalityTraits = {
      mbti: personalityToMbti(rp.personality),
      extraversion: rp.personality?.extraversion ?? 0.5,
      conscientiousness: rp.personality?.conscientiousness ?? 0.5,
      curiosity: rp.personality?.curiosity ?? 0.5,
      spontaneity: rp.personality?.spontaneity ?? 0.5,
      dramaProneness: rp.personality?.dramaProneness ?? 0.5,
    };
    if (prev && rp.playerId !== localPlayerId) {
      const mergedNeeds = rp.needs ? { ...DEFAULT_PLAYER_NEEDS, ...rp.needs } : prev.needs;
      // Firestore is only a periodic checkpoint; RTDB/WebSocket packets are the live stream.
      // This merge re-runs whenever ANY player doc changes, so blindly adopting rp.x/rp.z
      // would yank every remote avatar back to a stale checkpoint and rubber-band it.
      // Callers pass preferLiveNet only while a live transport is actually connected, so a
      // checkpoint still wins on fresh join or when RTDB/WebSocket is down.
      const hasLiveNet =
        preferLiveNet && prev.netX !== undefined && prev.netZ !== undefined;
      nextList.push({
        ...rp,
        personality: normalizedPersonality,
        // Keep current interpolated visual pose while targeting newest network pose smoothly
        x: prev.x,
        z: prev.z,
        facing: prev.facing,
        walkDist: prev.walkDist,
        netX: hasLiveNet ? prev.netX : rp.x,
        netZ: hasLiveNet ? prev.netZ : rp.z,
        netFacing: hasLiveNet ? (prev.netFacing ?? rp.facing) : rp.facing,
        netVx: rp.vx,
        netVz: rp.vz,
        jumpY: hasLiveNet ? prev.jumpY : (rp.jumpY ?? prev.jumpY ?? 0),
        jumpVy: hasLiveNet ? prev.jumpVy : (rp.jumpVy ?? prev.jumpVy ?? 0),
        needs: mergedNeeds,
        mood: rp.mood || evaluateMood({ ...rp, needs: mergedNeeds, personality: normalizedPersonality }),
        relationshipStatus: rp.relationshipStatus || prev.relationshipStatus || 'Single',
        partnerId: rp.partnerId ?? prev.partnerId ?? null,
        partnerName: rp.partnerName ?? prev.partnerName ?? null,
        relationships: rp.relationships || prev.relationships || {},
        hasConfiguredLooks: rp.hasConfiguredLooks ?? prev.hasConfiguredLooks,
        hasConfiguredDiary: rp.hasConfiguredDiary ?? prev.hasConfiguredDiary,
        godModeUnlocked: rp.godModeUnlocked ?? prev.godModeUnlocked,
        godModeActive: rp.godModeActive ?? prev.godModeActive,
        isLocal: false,
      });
    } else {
      const mergedNeeds = rp.needs ? { ...DEFAULT_PLAYER_NEEDS, ...rp.needs } : { ...DEFAULT_PLAYER_NEEDS };
      nextList.push({
        ...rp,
        personality: normalizedPersonality,
        netX: rp.x,
        netZ: rp.z,
        netFacing: rp.facing,
        netVx: rp.vx,
        netVz: rp.vz,
        jumpY: rp.jumpY ?? 0,
        jumpVy: rp.jumpVy ?? 0,
        needs: mergedNeeds,
        mood: rp.mood || evaluateMood({ ...rp, needs: mergedNeeds, personality: normalizedPersonality }),
        relationshipStatus: rp.relationshipStatus || 'Single',
        partnerId: rp.partnerId ?? null,
        partnerName: rp.partnerName ?? null,
        relationships: rp.relationships || {},
        isLocal: rp.playerId === localPlayerId,
      });
    }
  }
  state.players = nextList;
}

export interface LivePlayerPose {
  playerId: string;
  x?: number;
  z?: number;
  facing?: number;
  jumpY?: number;
  carSpeed?: number;
  activity?: string;
  activityTargetId?: string | null;
  insideFloor?: number;
  arrivalProgress?: number;
  chatMessage?: string | null;
  chatSentAtMs?: number;
  isHumanControlled?: boolean;
  updatedMs?: number;
}

/**
 * Applies one low-latency WebSocket pose to an already-known player. Profiles
 * still arrive through the document checkpoint; this only overrides the live
 * pose and the fields that change every tick.
 */
export function applyLivePlayerPose(
  state: SimulationState,
  packet: LivePlayerPose,
  localPlayerId: string | null,
): HumanPlayerState | null {
  if (!packet.playerId || packet.playerId === localPlayerId) return null;
  const player = state.players.find((candidate) => candidate.playerId === packet.playerId);
  if (!player || player.isLocal) return null;

  if (typeof packet.x === 'number' && Number.isFinite(packet.x)) player.netX = packet.x;
  if (typeof packet.z === 'number' && Number.isFinite(packet.z)) player.netZ = packet.z;
  if (typeof packet.facing === 'number' && Number.isFinite(packet.facing)) {
    player.netFacing = packet.facing;
  }
  if (typeof packet.jumpY === 'number' && Number.isFinite(packet.jumpY)) {
    player.jumpY = Math.max(player.jumpY, Math.min(5, packet.jumpY));
  }
  if (typeof packet.carSpeed === 'number' && Number.isFinite(packet.carSpeed)) {
    player.carSpeed = packet.carSpeed;
  }
  if (typeof packet.activity === 'string') {
    player.activity = packet.activity as HumanPlayerState['activity'];
  }
  if (packet.activityTargetId === null || typeof packet.activityTargetId === 'string') {
    player.activityTargetId = packet.activityTargetId;
  }
  if (typeof packet.insideFloor === 'number' && Number.isFinite(packet.insideFloor)) {
    player.insideFloor = Math.round(packet.insideFloor);
  }
  if (typeof packet.arrivalProgress === 'number' && Number.isFinite(packet.arrivalProgress)) {
    player.arrivalProgress = Math.max(0, Math.min(1, packet.arrivalProgress));
  }
  if (packet.chatMessage === null || typeof packet.chatMessage === 'string') {
    player.chatMessage = packet.chatMessage;
  }
  if (typeof packet.chatSentAtMs === 'number' && Number.isFinite(packet.chatSentAtMs)) {
    player.chatSentAtMs = packet.chatSentAtMs;
  }
  if (typeof packet.isHumanControlled === 'boolean') {
    player.isHumanControlled = packet.isHumanControlled;
  }
  if (typeof packet.updatedMs === 'number' && Number.isFinite(packet.updatedMs)) {
    player.updatedMs = Math.max(player.updatedMs, packet.updatedMs);
  }
  return player;
}

/** Removes a remote player from the live roster without touching the local avatar. */
export function removeRemotePlayer(
  state: SimulationState,
  playerId: string,
  localPlayerId: string | null,
): boolean {
  if (!playerId || playerId === localPlayerId) return false;
  const before = state.players.length;
  state.players = state.players.filter((player) => player.playerId !== playerId);
  return state.players.length !== before;
}

export function filterGuestPlayersToPurge<T extends { playerId: string; ownerUid?: string }>(
  players: T[],
  excludePlayerId?: string | null,
): T[] {
  return players.filter(
    (p) => p.playerId !== excludePlayerId && (!p.ownerUid || p.ownerUid === 'guest'),
  );
}

const GREETING_PATTERN =
  /^(hi|hei|hello|hallo|hey|heia|yo|hola|god\s*morgen|god\s*dag)\b|\b(hi|hei|hello|hallo|hey|heia)\b/i;

export function isGreetingMessage(text: string): boolean {
  return GREETING_PATTERN.test(text.trim());
}

export function greetNpcFromPlayer(
  state: SimulationState,
  npcId: string,
  targetPlayer?: { playerId?: string; x?: number; z?: number },
  greeterName = 'Campus Visitor',
): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return false;
  if (
    npc.state === 'riding_bus' ||
    npc.state === 'driving_car' ||
    npc.state === 'riding_bike'
  ) {
    return false;
  }
  const linkedPlayer =
    targetPlayer?.playerId
      ? state.players.find((p) => p.playerId === targetPlayer.playerId)
      : undefined;
  const px = targetPlayer?.x ?? linkedPlayer?.x;
  const pz = targetPlayer?.z ?? linkedPlayer?.z;

  npc.pauseForPlayerTimer = 10.0;
  npc.pauseTargetPlayerId = targetPlayer?.playerId ?? null;
  npc.playerPauseCooldown = 0;
  npc.vx = 0;
  npc.vz = 0;
  if (typeof px === 'number' && typeof pz === 'number') {
    npc.facing = Math.atan2(px - npc.x, pz - npc.z);
  }
  // No scripted greeting speech: the AI reply is requested by the caller.
  npc.speechNo = null;
  npc.speechEn = null;
  npc.speechTimer = 0;
  return true;
}

export function sendPlayerChat(
  state: SimulationState,
  playerId: string,
  rawMessage: string,
): string | null {
  const msg = rawMessage.trim().slice(0, 140);
  if (!msg) return null;
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;

  player.chatMessage = msg;
  player.chatSentAtMs = Date.now();
  player.updatedMs = Date.now();
  if (!player.needs) player.needs = { ...DEFAULT_PLAYER_NEEDS };
  player.needs.social = Math.min(100, player.needs.social + 10);
  player.needs.fun = Math.min(100, player.needs.fun + 5);

  const nearby = state.npcs
    .filter((n) => isOutdoorWalker(n))
    .map((n) => ({ npc: n, d: Math.hypot(n.x - player.x, n.z - player.z) }))
    .filter((item) => item.d < 12)
    .sort((a, b) => a.d - b.d);
  if (nearby.length > 0) {
    const closest = nearby[0].npc;
    // Keep the nearest NPC attentive, but do not generate scripted speech.
    closest.pauseForPlayerTimer = 22;
    closest.pauseTargetPlayerId = player.playerId;
    closest.playerPauseCooldown = 0;
    closest.vx = 0;
    closest.vz = 0;
    closest.facing = Math.atan2(player.x - closest.x, player.z - closest.z);
    closest.speechNo = null;
    closest.speechEn = null;
    closest.speechTimer = 0;
  }
  return msg;
}

/**
 * Keeps the nearest NPC within 10m paused & facing the player while the player is typing in chat.
 */
export function holdNearbyNpcForChat(
  state: SimulationState,
  playerId: string,
  durationSec = 20.0,
): NpcAgent | null {
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) return null;
  let closest: NpcAgent | null = null;
  let bestDist = 10.0;
  for (let i = 0; i < state.npcs.length; i++) {
    const n = state.npcs[i];
    if (n.state === 'riding_bus' || n.state === 'driving_car' || n.state === 'riding_bike') continue;
    if (player.activity === 'inside_building') {
      if (n.state !== 'inside_building' || n.insideBuildingId !== player.activityTargetId) continue;
    } else if (n.state === 'inside_building') {
      continue;
    }
    const d = Math.hypot(n.x - player.x, n.z - player.z);
    if (d < bestDist) {
      bestDist = d;
      closest = n;
    }
  }
  if (closest) {
    closest.pauseForPlayerTimer = Math.max(closest.pauseForPlayerTimer ?? 0, durationSec);
    closest.pauseTargetPlayerId = player.playerId;
    closest.playerPauseCooldown = 0;
    closest.vx = 0;
    closest.vz = 0;
    closest.facing = Math.atan2(player.x - closest.x, player.z - closest.z);
  }
  return closest;
}

export function findNearestPlayerInteractable(
  state: SimulationState,
  player: HumanPlayerState,
): PlayerInteractableInfo | null {
  if (player.activity === 'arriving_car') {
    return {
      id: 'skip_arrival',
      kind: 'arrival',
      label: 'Campus Arrival Sedan',
      actionLabel: 'Step Out Here',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'driving_car' && player.activityTargetId) {
    return {
      id: player.activityTargetId,
      kind: 'exit_car',
      label: 'Campus Car',
      actionLabel: 'Park & Exit Car',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'riding_bus' && player.activityTargetId) {
    const bus = state.buses.find((b) => b.id === player.activityTargetId);
    return {
      id: player.activityTargetId,
      kind: 'exit_bus',
      label: bus?.lineName || 'Fram Bus',
      actionLabel: 'Step Off Bus',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'riding_bike' && player.activityTargetId) {
    return {
      id: player.activityTargetId,
      kind: 'exit_bike',
      label: 'Campus Bike',
      actionLabel: 'Hop Off Bike',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'sitting') {
    return {
      id: 'stand_up',
      kind: 'stand',
      label: 'Seat',
      actionLabel: 'Stand Up',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'playing_ping_pong') {
    return {
      id: 'stop_pong',
      kind: 'stop_pong',
      label: 'Ping-Pong Table',
      actionLabel: 'Stop Playing',
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }
  if (player.activity === 'inside_building' && player.activityTargetId) {
    const bldg = state.hitboxes.find((h) => h.id === player.activityTargetId);
    const spec = bldg ? getInteriorCatalog(state.hitboxes)[bldg.id] : undefined;
    if (bldg && spec) {
      const target = findNearestInteriorTarget(bldg, spec, player.x, player.z, player.insideFloor ?? 0);
      if (target.kind === 'furniture') {
        const isCabinDoor = target.item.actionKind === 'cabin_door' && bldg.id === 'bldg_setup_cabin';
        const doorReady = canExitSetupCabin(player);
        return {
          id: `${bldg.id}::${target.item.id}`,
          kind: 'use_furniture',
          label: target.item.label,
          actionLabel: isCabinDoor
            ? doorReady
              ? 'Step Out Green Door · Ride to Campus'
              : 'Door Locked — Set Mirror & Diary First'
            : target.item.actionLabel,
          dist: target.dist,
          x: target.worldX,
          z: target.worldZ,
        };
      }
      const isSetupCabinExit = bldg.id === 'bldg_setup_cabin';
      const cabinReady = canExitSetupCabin(player);
      return {
        id: bldg.id,
        kind: 'exit_building',
        label: bldg.label,
        actionLabel: isSetupCabinExit
          ? cabinReady
            ? 'Step Out Green Door · Ride to Campus'
            : 'Door Locked — Set Mirror & Diary First'
          : target.door.label,
        dist: target.dist,
        x: target.worldX,
        z: target.worldZ,
      };
    }
    return {
      id: player.activityTargetId,
      kind: 'exit_building',
      label: bldg?.label || 'Building',
      actionLabel: `Exit ${bldg?.labelNo || 'Building'}`,
      dist: 0,
      x: player.x,
      z: player.z,
    };
  }

  const options: PlayerInteractableInfo[] = [];

  for (const bus of state.buses) {
    const d = Math.hypot(bus.x - player.x, bus.z - player.z);
    if (d < 8.5 && bus.passengerIds.length < bus.capacity) {
      options.push({
        id: bus.id,
        kind: 'board_bus',
        label: bus.lineName,
        actionLabel: `Board Bus (${bus.passengerIds.length}/30)`,
        dist: d,
        x: bus.x,
        z: bus.z,
      });
    }
  }

  for (const car of state.cars) {
    if (car.drivenByPlayerId && car.drivenByPlayerId !== player.playerId) continue;
    const d = Math.hypot(car.x - player.x, car.z - player.z);
    if (d < 4.6) {
      options.push({
        id: car.id,
        kind: 'drive_car',
        label: 'Campus Car',
        actionLabel: 'Drive Car',
        dist: d,
        x: car.x,
        z: car.z,
      });
    }
  }

  for (const bike of state.bikes) {
    if (bike.riddenByPlayerId && bike.riddenByPlayerId !== player.playerId) continue;
    const d = Math.hypot(bike.x - player.x, bike.z - player.z);
    if (d < 3.4) {
      options.push({
        id: bike.id,
        kind: 'ride_bike',
        label: 'Campus Bicycle',
        actionLabel: 'Ride Bike',
        dist: d,
        x: bike.x,
        z: bike.z,
      });
    }
  }

  for (const hb of state.hitboxes) {
    if (!hb.interactable) continue;
    if (hb.kind === 'tree' || hb.kind === 'terrace') continue;

    // For buildings/houses/boathouses, check nearest door entrance
    if (hb.entrances && hb.entrances.length > 0) {
      let bestDoorDist = Infinity;
      let bestDoorX = hb.interactionSpotX;
      let bestDoorZ = hb.interactionSpotZ;
      for (const door of hb.entrances) {
        const dd = Math.hypot(door.x - player.x, door.z - player.z);
        if (dd < bestDoorDist) {
          bestDoorDist = dd;
          bestDoorX = door.x;
          bestDoorZ = door.z;
        }
      }
      if (bestDoorDist < 4.6) {
        options.push({
          id: hb.id,
          kind: 'enter_building',
          label: hb.label,
          actionLabel: `Enter ${hb.labelNo}`,
          dist: bestDoorDist,
          x: bestDoorX,
          z: bestDoorZ,
        });
      }
      continue;
    }

    const d = Math.hypot(hb.x - player.x, hb.z - player.z);
    if (hb.kind === 'car' && d < 3.6) {
      options.push({
        id: hb.id,
        kind: 'drive_parked_car',
        label: hb.label,
        actionLabel: 'Drive Parked Car',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'vending' && d < 3.6) {
      options.push({
        id: hb.id,
        kind: 'use_vending',
        label: hb.label,
        actionLabel: 'Vending Tycoon & Snacks',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'plaza' && d < 4.4) {
      options.push({
        id: hb.id,
        kind: 'drink_coffee',
        label: hb.label,
        actionLabel: 'Coffee & Barista Arcade',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'wardrobe_tent' && d < 4.5) {
      options.push({
        id: hb.id,
        kind: 'open_wardrobe',
        label: hb.label,
        actionLabel: 'Change Outfit (56)',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'creator_dumpling' && d < 3.6) {
      options.push({
        id: hb.id,
        kind: 'eat_dumpling',
        label: hb.label,
        actionLabel: 'Eat Mystic Dumpling (God Mode)',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'bench' && d < 3.0) {
      options.push({
        id: hb.id,
        kind: 'sit',
        label: hb.label,
        actionLabel: 'Sit & Relax',
        dist: d,
        x: hb.x,
        z: hb.z,
      });
    } else if (hb.kind === 'build_prop' && d < 3.8) {
      if (hb.id.includes('vending_kiosk')) {
        options.push({ id: hb.id, kind: 'use_vending', label: hb.label, actionLabel: 'Manage Vending Kiosk', dist: d, x: hb.x, z: hb.z });
      } else if (hb.id.includes('coffee_stand') || hb.id.includes('food_truck')) {
        options.push({ id: hb.id, kind: 'drink_coffee', label: hb.label, actionLabel: 'Order Coffee / Waffle', dist: d, x: hb.x, z: hb.z });
      } else if (hb.id.includes('ping_pong')) {
        options.push({ id: hb.id, kind: 'play_ping_pong', label: hb.label, actionLabel: 'Play Ping-Pong', dist: d, x: hb.x, z: hb.z });
      } else if (
        hb.id.includes('bench') ||
        hb.id.includes('picnic_table') ||
        hb.id.includes('cafe_umbrella') ||
        hb.id.includes('gazebo')
      ) {
        options.push({ id: hb.id, kind: 'sit', label: hb.label, actionLabel: 'Have a Seat', dist: d, x: hb.x, z: hb.z });
      }
    }
  }

  for (const npc of state.npcs) {
    if (!isOutdoorWalker(npc)) continue;
    const d = Math.hypot(npc.x - player.x, npc.z - player.z);
    if (d < 3.3) {
      options.push({
        id: npc.id,
        kind: 'greet_npc',
        label: npc.name,
        actionLabel: `Chat / Date ${npc.name.split(' ')[0]} (${npc.personality.mbti})`,
        dist: d + 0.5,
        x: npc.x,
        z: npc.z,
      });
    }
  }

  if (options.length === 0) return null;
  options.sort((a, b) => a.dist - b.dist);
  return options[0];
}

export function executePlayerInteraction(
  state: SimulationState,
  player: HumanPlayerState,
): { performed: boolean; message: string | null; action?: string; entityId?: string; npcId?: string } {
  const target = findNearestPlayerInteractable(state, player);
  if (!target) return { performed: false, message: null };
  if (!player.needs) player.needs = { ...DEFAULT_PLAYER_NEEDS };

  if (target.kind === 'arrival') {
    player.activity = 'walking';
    player.arrivalProgress = 1;
    player.x = Math.min(120, Math.max(-92, player.arrivalCarX - Math.sin(player.arrivalCarAngle) * 2.3));
    player.z = Math.min(120, Math.max(-120, player.arrivalCarZ + Math.cos(player.arrivalCarAngle) * 2.3));
    player.thoughtNo = 'Klar for å utforske campus!';
    player.thoughtEn = 'Ready to explore campus!';
    return { performed: true, message: 'Stepped out onto campus!' };
  }

  if (target.kind === 'exit_building' && player.activityTargetId === 'bldg_setup_cabin') {
    if (!canExitSetupCabin(player)) {
      const missing: string[] = [];
      if (!player.hasConfiguredLooks) missing.push('Mirror (Looks)');
      if (!player.hasConfiguredDiary) missing.push('Diary (Paper Info)');
      return {
        performed: true,
        action: 'cabin_door_locked',
        message: `Cabin door is locked — complete ${missing.join(' & ')} inside first!`,
      };
    }
    triggerCabinDeparture(state, player);
    return {
      performed: true,
      action: 'cabin_depart',
      message: 'Green door unlocked! Car is fetching you from the woods to NTNU Ålesund!',
    };
  }

  if (target.kind === 'exit_car' || target.kind === 'exit_bus' || target.kind === 'exit_bike' || target.kind === 'exit_building') {
    exitPlayerCurrentActivity(state, player);
    return { performed: true, message: `Exited ${target.label}` };
  }

  if (target.kind === 'stand' || target.kind === 'stop_pong') {
    player.activity = 'walking';
    player.activityTargetId = null;
    player.activityTimer = 0;
    return { performed: true, message: 'Back on your feet' };
  }

  if (target.kind === 'board_bus') {
    const bus = state.buses.find((b) => b.id === target.id);
    if (!bus) return { performed: false, message: null };
    player.activity = 'riding_bus';
    player.activityTargetId = bus.id;
    player.x = bus.x;
    player.z = bus.z;
    player.thoughtNo = `Tar ${bus.lineName.split('·')[0].trim()}!`;
    player.thoughtEn = `Riding ${bus.lineName.split('·')[0].trim()}!`;
    return { performed: true, message: `Boarded ${bus.lineName}` };
  }

  if (target.kind === 'drive_car') {
    const car = state.cars.find((c) => c.id === target.id);
    if (!car) return { performed: false, message: null };
    let stoleFromNpc = false;
    if (car.driverId) {
      const npc = state.npcs.find((n) => n.id === car.driverId);
      if (npc) {
        stoleFromNpc = true;
        npc.state = 'walking';
        npc.drivingCarId = null;
        npc.x = car.x - Math.sin(car.angle) * 2.2;
        npc.z = car.z + Math.cos(car.angle) * 2.2;
        npc.speechNo = 'Hei! Det er bilen min! Campus-vakt!!';
        npc.speechEn = 'Hey! That is my car! Campus Security!!';
        npc.speechTimer = 7;
      }
      car.driverId = null;
    }
    car.drivenByPlayerId = player.playerId;
    player.activity = 'driving_car';
    player.activityTargetId = car.id;
    player.carSpeed = 0;
    player.x = car.x;
    player.z = car.z;
    player.thoughtNo = 'Kjører rundt NTNU Ålesund!';
    player.thoughtEn = 'Cruising around NTNU Ålesund!';
    return {
      performed: true,
      action: stoleFromNpc ? 'stole_car' : 'drive_car',
      entityId: car.id,
      message: stoleFromNpc
        ? 'Commandeered campus ride! Watch out for Campus Security!'
        : 'Driving car — W/S throttle, A/D steer, Space drift, Q/E shift!',
    };
  }

  if (target.kind === 'drive_parked_car') {
    const hbIdx = state.hitboxes.findIndex((h) => h.id === target.id);
    if (hbIdx === -1) return { performed: false, message: null };
    const hb = state.hitboxes[hbIdx];
    const colorMatch = hb.description.match(/#[0-9a-fA-F]{6}/);
    const liveCarId = `car_${hb.id}`;
    const newCar: AmbientCar = {
      id: liveCarId,
      color: colorMatch ? colorMatch[0] : '#334155',
      x: hb.x,
      z: hb.z,
      angle: hb.angle,
      speed: 10.5,
      length: 4.3,
      width: 1.85,
      routeIndex: 0,
      loopType: 'campus',
      driverId: null,
      drivenByPlayerId: player.playerId,
    };
    state.cars.push(newCar);
    state.hitboxes.splice(hbIdx, 1);
    if (!state.deletedEntityIds.includes(hb.id)) {
      state.deletedEntityIds.push(hb.id);
    }
    player.activity = 'driving_car';
    player.activityTargetId = liveCarId;
    player.carSpeed = 0;
    player.x = newCar.x;
    player.z = newCar.z;
    player.thoughtNo = 'Kjører ut fra parkeringsplassen!';
    player.thoughtEn = 'Pulling out of the campus parking lot!';
    return { performed: true, message: 'Started parked car!' };
  }

  if (target.kind === 'ride_bike') {
    const bike = state.bikes.find((b) => b.id === target.id);
    if (!bike) return { performed: false, message: null };
    if (bike.riderId) {
      const npc = state.npcs.find((n) => n.id === bike.riderId);
      if (npc) {
        npc.state = 'walking';
        npc.ridingBikeId = null;
        npc.x = bike.x + 1.4;
        npc.z = bike.z;
      }
      bike.riderId = null;
    }
    bike.riddenByPlayerId = player.playerId;
    player.activity = 'riding_bike';
    player.activityTargetId = bike.id;
    player.carSpeed = 0;
    player.x = bike.x;
    player.z = bike.z;
    return { performed: true, message: 'Hopped on campus bicycle!' };
  }

  if (target.kind === 'enter_building') {
    const hb = state.hitboxes.find((h) => h.id === target.id);
    if (!hb) return { performed: false, message: null };
    const spec = getInteriorCatalog(state.hitboxes)[hb.id];
    player.activity = 'inside_building';
    player.activityTargetId = hb.id;
    player.insideFloor = 0;
    player.indoorAction = null;
    if (spec) {
      // Spawn just inside the nearest doorway (or spec default foyer) and avoid furniture collision
      const rawSpawnX = hb.x + (target.x - hb.x) * 0.78;
      const rawSpawnZ = hb.z + (target.z - hb.z) * 0.78;
      const fallbackWorld = localToWorld(hb, spec.entryLocalX, spec.entryLocalZ);
      const useDoor = Number.isFinite(rawSpawnX) && Number.isFinite(rawSpawnZ);
      const resolved = resolveIndoorPlayerPosition(
        hb,
        spec,
        useDoor ? rawSpawnX : fallbackWorld.x,
        useDoor ? rawSpawnZ : fallbackWorld.z,
        0.38,
        0,
      );
      player.x = resolved.x;
      player.z = resolved.z;
      player.facing = Math.atan2(hb.x - player.x, hb.z - player.z);
    } else {
      player.x = hb.x;
      player.z = hb.z;
    }
    player.thoughtNo = `Inne i ${hb.labelNo} (1F)!`;
    player.thoughtEn = `Inside ${hb.label} · 1F!`;
    return { performed: true, message: `Entered ${hb.labelNo} (1F)` };
  }

  if (target.kind === 'use_furniture') {
    const [bldgId, furnId] = target.id.split('::');
    const hb = state.hitboxes.find((h) => h.id === bldgId);
    const spec = hb ? getInteriorCatalog(state.hitboxes)[hb.id] : undefined;
    const curFloor = player.insideFloor ?? 0;
    const item = spec ? getInteriorLevel(spec, curFloor).furniture.find((f) => f.id === furnId) : undefined;
    if (!hb || !spec || !item) return { performed: false, message: null };

    if ((item.actionKind === 'stairs_up' || item.actionKind === 'stairs_down') && typeof item.targetFloor === 'number') {
      const changed = changeIndoorFloor(state, player, item.targetFloor);
      if (!changed) return { performed: false, message: null };
      return {
        performed: true,
        message: `${item.thoughtEn} (${floorCode(item.targetFloor)})`,
        action: 'change_floor',
      };
    }

    if (item.actionKind === 'mirror') {
      player.facing = Math.atan2(target.x - player.x, target.z - player.z);
      player.thoughtNo = item.thoughtNo;
      player.thoughtEn = item.thoughtEn;
      return {
        performed: true,
        message: 'Opened Cabin Mirror — customize your looks & outfits!',
        action: 'open_mirror',
      };
    }

    if (item.actionKind === 'diary') {
      player.facing = Math.atan2(target.x - player.x, target.z - player.z);
      player.thoughtNo = item.thoughtNo;
      player.thoughtEn = item.thoughtEn;
      return {
        performed: true,
        message: 'Opened Cabin Diary — set your bio, role & MBTI!',
        action: 'open_diary',
      };
    }

    if (item.actionKind === 'cabin_door') {
      if (!canExitSetupCabin(player)) {
        const missing: string[] = [];
        if (!player.hasConfiguredLooks) missing.push('Mirror (Looks)');
        if (!player.hasConfiguredDiary) missing.push('Diary (Paper Info)');
        return {
          performed: true,
          action: 'cabin_door_locked',
          message: `Cabin door is locked — complete ${missing.join(' & ')} inside first!`,
        };
      }
      triggerCabinDeparture(state, player);
      return {
        performed: true,
        action: 'cabin_depart',
        message: 'Green door unlocked! Car is fetching you from the woods to NTNU Ålesund!',
      };
    }

    player.indoorAction = item.actionKind;
    player.activityTimer = 4.2;
    player.facing = Math.atan2(target.x - player.x, target.z - player.z);
    applyFurnitureBoost(player, item);
    player.mood = evaluateMood(player);
    player.thoughtNo = item.thoughtNo;
    player.thoughtEn = item.thoughtEn;
    return { performed: true, message: item.thoughtEn, action: `furniture_${item.actionKind}` };
  }

  if (target.kind === 'open_wardrobe') {
    player.needs.fun = Math.min(100, player.needs.fun + 12);
    player.thoughtNo = 'På tide å teste nytt antrekk!';
    player.thoughtEn = 'Time to try on a fresh campus fit!';
    return {
      performed: true,
      message: 'Opened Campus Wardrobe Tent!',
      action: 'open_wardrobe',
    };
  }

  if (target.kind === 'eat_dumpling') {
    player.activity = 'eating_dumpling';
    player.activityTargetId = target.id;
    player.activityTimer = 2.4;
    player.godModeUnlocked = true;
    player.godModeActive = true;
    player.needs.hunger = 100;
    player.needs.energy = 100;
    player.needs.fun = 100;
    player.thoughtNo = 'Den gyldne dumplingen ga gudemakt (Fly & Bygg)!';
    player.thoughtEn = 'Mystic Golden Dumpling unlocked God Mode — Fly & Build with your own hands!';
    return {
      performed: true,
      message: 'Mystic Golden Dumpling eaten! God Mode unlocked — Fly & Build-in-Hand!',
      action: 'eat_dumpling',
    };
  }

  if (target.kind === 'use_vending') {
    player.activity = 'using_vending';
    player.activityTargetId = target.id;
    player.activityTimer = 2.6;
    player.needs.hunger = Math.min(100, player.needs.hunger + 24);
    player.needs.caffeine = Math.min(100, player.needs.caffeine + 12);
    player.needs.fun = Math.min(100, player.needs.fun + 8);
    player.thoughtNo = 'Sjekker brusautomaten og inntektene!';
    player.thoughtEn = 'Checking the vending machine & tycoon revenue!';
    return {
      performed: true,
      action: 'open_vending',
      entityId: target.id,
      message: 'Opened Vending Machine Tycoon & Snacks!',
    };
  }

  if (target.kind === 'drink_coffee') {
    player.activity = 'drinking_coffee';
    player.activityTargetId = target.id;
    player.activityTimer = 3.5;
    player.needs.caffeine = Math.min(100, player.needs.caffeine + 30);
    player.needs.hunger = Math.min(100, player.needs.hunger + 15);
    player.needs.energy = Math.min(100, player.needs.energy + 12);
    player.thoughtNo = 'Varm kaffe & fersk kanelbolle!';
    player.thoughtEn = 'Hot coffee & fresh cinnamon bun!';
    return {
      performed: true,
      action: 'drink_coffee',
      entityId: target.id,
      message: 'Enjoying fresh coffee & kanelbolle!',
    };
  }

  if (target.kind === 'sit') {
    player.activity = 'sitting';
    player.activityTargetId = target.id;
    player.x = target.x;
    player.z = target.z;
    player.thoughtNo = 'Deilig å hvile beina litt.';
    player.thoughtEn = 'Nice to take a seat for a moment.';
    return { performed: true, message: 'Relaxing on seat' };
  }

  if (target.kind === 'play_ping_pong') {
    player.activity = 'playing_ping_pong';
    player.activityTargetId = target.id;
    player.x = target.x + 1.6;
    player.z = target.z;
    player.facing = -Math.PI / 2;
    player.needs.fun = Math.min(100, player.needs.fun + 16);
    return { performed: true, message: 'Playing campus ping-pong!' };
  }

  if (target.kind === 'greet_npc') {
    const npc = state.npcs.find((n) => n.id === target.id);
    if (npc) {
      npc.pauseForPlayerTimer = 20.0;
      npc.pauseTargetPlayerId = player.playerId;
      npc.vx = 0;
      npc.vz = 0;
      npc.facing = Math.atan2(player.x - npc.x, player.z - npc.z);
      player.facing = Math.atan2(npc.x - player.x, npc.z - player.z);
      player.needs.social = Math.min(100, player.needs.social + 10);
      return {
        performed: true,
        action: 'greet_npc',
        npcId: npc.id,
        entityId: npc.id,
        message: `Chatting with ${npc.name} (${npc.personality.mbti})`,
      };
    }
  }

  return { performed: false, message: null };
}

export interface StepHumanDrivingOpts {
  telemetry?: DrivingTelemetry;
  tuning?: CarTuningConfig;
  onCarCollision?: (speedKmh: number) => void;
  datePartnerNpcId?: string | null;
}

export function stepHumanPlayers(
  state: SimulationState,
  simDt: number,
  localPlayerId: string | null,
  input: PlayerControlInput,
  drivingOpts?: StepHumanDrivingOpts,
): void {
  const nowMs = Date.now();
  const rng = mulberry32(state.tickCount + 733);

  for (let i = 0; i < state.players.length; i++) {
    const player = state.players[i];
    if (!player.needs) player.needs = { ...DEFAULT_PLAYER_NEEDS };
    if (typeof player.needs.knowledge !== 'number') player.needs.knowledge = DEFAULT_PLAYER_NEEDS.knowledge;
    if (typeof player.needs.nature !== 'number') player.needs.nature = DEFAULT_PLAYER_NEEDS.nature;
    if (!player.relationships) player.relationships = {};
    if (!player.relationshipStatus) player.relationshipStatus = 'Single';
    if (player.speechTimer > 0) {
      player.speechTimer = Math.max(0, player.speechTimer - simDt);
      if (player.speechTimer <= 0) {
        player.speechNo = null;
        player.speechEn = null;
      }
    }

    // Expire overhead chat bubble after 8.5s
    if (player.chatMessage && nowMs - player.chatSentAtMs > 8500) {
      player.chatMessage = null;
    }

    if ((player.placeSwingTimer ?? 0) > 0) {
      player.placeSwingTimer = Math.max(0, (player.placeSwingTimer ?? 0) - simDt);
    }

    // 1. Snappy Arrival Drop-Off Sequence (Cabin in the Woods -> Ankeret Plaza in ~3.2s)
    if (player.activity === 'arriving_car') {
      player.arrivalProgress = Math.min(1, player.arrivalProgress + simDt * 0.175);
      const carPose = sampleArrivalRoute(player.arrivalProgress);
      player.arrivalCarX = carPose.x;
      player.arrivalCarZ = carPose.z;
      player.arrivalCarAngle = carPose.angle;
      player.x = carPose.x;
      player.z = carPose.z;
      player.facing = Math.atan2(Math.cos(carPose.angle), Math.sin(carPose.angle));

      // Drop-off stop outside Ankeret Plaza (index 5 = 0.556)
      if (player.arrivalProgress >= 0.56) {
        player.activity = 'walking';
        player.x = Math.min(120, Math.max(-90, carPose.x - Math.sin(carPose.angle) * 2.4));
        player.z = Math.min(120, Math.max(-120, carPose.z + Math.cos(carPose.angle) * 2.4));
        player.facing = Math.PI * 0.5;
        player.thoughtNo = 'Fremme på Ankeret-torget!';
        player.thoughtEn = 'Arrived at Ankeret Plaza!';
      }
      continue;
    }

    // Continue animating drop-off car driving off north cleanly after drop-off
    if (player.arrivalProgress > 0 && player.arrivalProgress < 1) {
      player.arrivalProgress = Math.min(1, player.arrivalProgress + simDt * 0.22);
      const carPose = sampleArrivalRoute(player.arrivalProgress);
      player.arrivalCarX = carPose.x;
      player.arrivalCarZ = carPose.z;
      player.arrivalCarAngle = carPose.angle;
    }

    // 2. Smooth 60fps Remote Human Interpolation OR Autonomous NPC Takeover
    // Strict Rule: When a human is actively controlling (isHumanControlled === true), ALL autonomous NPC AI freezes!
    if (player.isHumanControlled && player.playerId !== localPlayerId) {
      player.waypoints = [];
      if (player.netX !== undefined && player.netZ !== undefined) {
        const dxNet = player.netX - player.x;
        const dzNet = player.netZ - player.z;
        const dNet = Math.hypot(dxNet, dzNet);
        if (dNet > 14) {
          player.x = player.netX;
          player.z = player.netZ;
          player.facing = player.netFacing ?? player.facing;
        } else {
          const alpha = 1 - Math.exp(-14 * simDt);
          player.x += dxNet * alpha;
          player.z += dzNet * alpha;
          const moveStep = dNet * alpha;
          if (moveStep > 0.005) player.walkDist += moveStep;
          if (player.netFacing !== undefined) {
            let df = player.netFacing - player.facing;
            while (df > Math.PI) df -= Math.PI * 2;
            while (df < -Math.PI) df += Math.PI * 2;
            player.facing += df * alpha;
          }
        }
      }
      continue;
    }

    if (!player.isHumanControlled) {
      // Autonomous NPC takeover ONLY runs after human stops controlling
      player.needs.hunger = Math.max(12, player.needs.hunger - simDt * 0.14);
      player.needs.energy = Math.max(14, player.needs.energy - simDt * 0.11);
      player.needs.caffeine = Math.max(10, player.needs.caffeine - simDt * 0.18);
      player.needs.social = Math.max(18, player.needs.social - simDt * 0.12);
      player.needs.fun = Math.max(18, player.needs.fun - simDt * 0.1);
      player.needs.knowledge = Math.min(100, Math.max(15, player.needs.knowledge + simDt * 0.08));
      player.needs.nature = Math.min(100, Math.max(15, player.needs.nature + (player.x < -30 ? simDt * 0.28 : -simDt * 0.06)));
      player.mood = evaluateMood(player);

      if (player.waypoints.length === 0) {
        player.stateTimer -= simDt;
        if (player.stateTimer <= 0) {
          const targetHb = pickInteractableByKind(
            state.hitboxes,
            ['plaza', 'vending', 'bench', 'building', 'boathouse', 'terrace'],
            rng,
          );
          const dest = targetHb
            ? { x: targetHb.interactionSpotX, z: targetHb.interactionSpotZ }
            : getSafeWalkPoint(rng, state.hitboxes);
          player.targetX = dest.x;
          player.targetZ = dest.z;
          player.waypoints = findCampusPath(player.x, player.z, dest.x, dest.z, state.hitboxes);
          player.activity = 'npc_takeover';
          player.stateTimer = 4 + rng() * 5;
          if (targetHb) {
            player.thoughtNo = `På vei til ${targetHb.labelNo}`;
            player.thoughtEn = `Heading to ${targetHb.label}`;
            player.needs.social = Math.min(100, player.needs.social + 4);
            player.needs.energy = Math.min(100, player.needs.energy + 3);
          }
        }
      } else {
        const wp = player.waypoints[0];
        const dx = wp.x - player.x;
        const dz = wp.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.0) {
          player.waypoints.shift();
          player.vx = 0;
          player.vz = 0;
        } else {
          const mx = dx / dist;
          const mz = dz / dist;
          const spd = 1.85;
          player.vx = mx * spd;
          player.vz = mz * spd;
          player.x += player.vx * simDt;
          player.z += player.vz * simDt;
          player.walkDist += spd * simDt;
          player.facing = Math.atan2(mx, mz);
          const res = resolveWalkerAtPoint(
            player.x,
            player.z,
            0.38,
            player.playerId,
            state.hitboxes,
            state.npcs,
            state.buses,
            state.cars,
            state.bikes,
            state.players,
          );
          player.x = res.x;
          player.z = res.z;
        }
      }
      continue;
    }

    // 3. Active Local Human-Controlled Needs, Jump Physics & Movement (AI behavior frozen; Sims click-to-move preserved!)
    player.needs.hunger = Math.max(4, player.needs.hunger - simDt * 0.22);
    player.needs.energy = Math.max(6, player.needs.energy - simDt * (input.sprint ? 0.34 : 0.16));
    player.needs.caffeine = Math.max(4, player.needs.caffeine - simDt * 0.26);
    player.needs.social = Math.max(6, player.needs.social - simDt * 0.18);
    player.needs.fun = Math.max(6, player.needs.fun - simDt * 0.15);
    player.needs.knowledge = Math.max(6, player.needs.knowledge - simDt * 0.08);
    player.needs.nature = Math.min(100, Math.max(6, player.needs.nature + (player.x < -30 ? simDt * 0.45 : -simDt * 0.1)));

    if (player.activity === 'drinking_coffee') {
      player.needs.caffeine = Math.min(100, player.needs.caffeine + simDt * 14);
      player.needs.hunger = Math.min(100, player.needs.hunger + simDt * 6);
    } else if (player.activity === 'using_vending' || player.activity === 'eating_dumpling') {
      player.needs.hunger = Math.min(100, player.needs.hunger + simDt * 15);
      player.needs.caffeine = Math.min(100, player.needs.caffeine + simDt * 8);
    } else if (player.activity === 'sitting') {
      player.needs.energy = Math.min(100, player.needs.energy + simDt * 12);
    } else if (player.activity === 'inside_building') {
      player.needs.energy = Math.min(100, player.needs.energy + simDt * 10);
      player.needs.knowledge = Math.min(100, player.needs.knowledge + simDt * 11);
    } else if (player.activity === 'playing_ping_pong') {
      player.needs.fun = Math.min(100, player.needs.fun + simDt * 14);
      player.needs.social = Math.min(100, player.needs.social + simDt * 6);
    }
    player.mood = evaluateMood(player);

    // If the player is on an active scenic date, keep their date companion strolling happily beside them!
    if (drivingOpts?.datePartnerNpcId && player.playerId === localPlayerId && player.activity === 'walking') {
      const dateNpc = state.npcs.find((n) => n.id === drivingOpts.datePartnerNpcId);
      if (dateNpc && isOutdoorWalker(dateNpc)) {
        const dxD = player.x - dateNpc.x;
        const dzD = player.z - dateNpc.z;
        const distD = Math.hypot(dxD, dzD);
        dateNpc.mood = 'Forelsket';
        dateNpc.pauseForPlayerTimer = 2.5;
        if (distD > 2.4 && distD < 45) {
          const followSpd = Math.min(5.2, 2.3 + (distD - 2.4) * 0.45);
          dateNpc.vx = (dxD / distD) * followSpd;
          dateNpc.vz = (dzD / distD) * followSpd;
          dateNpc.x += dateNpc.vx * simDt;
          dateNpc.z += dateNpc.vz * simDt;
          dateNpc.walkDist += followSpd * simDt;
          dateNpc.facing = Math.atan2(dateNpc.vx, dateNpc.vz);
          const res = resolveNpcCollisions(
            dateNpc,
            state.hitboxes,
            state.npcs,
            state.buses,
            state.cars,
            state.bikes,
            state.players,
          );
          dateNpc.x = res.x;
          dateNpc.z = res.z;
        } else {
          dateNpc.vx = 0;
          dateNpc.vz = 0;
          dateNpc.facing = Math.atan2(dxD, dzD);
        }
      }
    }

    const canJump =
      player.activity === 'walking' ||
      player.activity === 'inside_building' ||
      player.activity === 'npc_takeover' ||
      player.activity === 'using_vending' ||
      player.activity === 'eating_dumpling' ||
      player.activity === 'drinking_coffee';

    if (player.godModeActive && canJump) {
      if (input.jump) {
        player.isFlying = true;
        player.jumpY = Math.min(34, (player.jumpY ?? 0) + (input.sprint ? 13.0 : 8.5) * simDt);
        player.jumpVy = 0;
        if (player.activity !== 'inside_building') {
          player.activity = 'walking';
          player.activityTimer = 0;
        }
      } else if (input.descend && (player.jumpY ?? 0) > 0) {
        player.jumpY = Math.max(0, (player.jumpY ?? 0) - (input.sprint ? 13.0 : 8.5) * simDt);
        player.jumpVy = 0;
        if (player.jumpY <= 0.02) {
          player.jumpY = 0;
          player.isFlying = false;
        }
      } else if (!player.isFlying && ((player.jumpY ?? 0) > 0 || (player.jumpVy ?? 0) !== 0)) {
        player.jumpVy = (player.jumpVy ?? 0) - 17.5 * simDt;
        player.jumpY = (player.jumpY ?? 0) + player.jumpVy * simDt;
        if (player.jumpY <= 0) {
          player.jumpY = 0;
          player.jumpVy = 0;
        }
      }
    } else {
      player.isFlying = false;
      if (input.jump && canJump && (player.jumpY ?? 0) <= 0.01) {
        // Noticeably higher jump when sprinting, but keep the arc compact.
        player.jumpVy = input.sprint ? 7.4 : 5.6;
        if (player.activity !== 'inside_building') {
          player.activity = 'walking';
          player.activityTimer = 0;
        } else {
          player.indoorAction = null;
        }
      }
      if ((player.jumpY ?? 0) > 0 || (player.jumpVy ?? 0) !== 0) {
        player.jumpVy = (player.jumpVy ?? 0) - 17.5 * simDt;
        player.jumpY = (player.jumpY ?? 0) + player.jumpVy * simDt;
        if (player.jumpY <= 0) {
          player.jumpY = 0;
          player.jumpVy = 0;
        }
      }
    }

    const inputMag = Math.hypot(input.moveX, input.moveZ);
    const hasInput = inputMag > 0.08;
    const rawX = hasInput ? input.moveX / inputMag : 0;
    const rawZ = hasInput ? input.moveZ / inputMag : 0;

    // Rotate movement vector by cameraYaw when in FPS / camera-relative mode:
    // rawZ = -1 (W / Up) moves along forward (sin(yaw), cos(yaw)), rawX = +1 (D / Right) moves along (-cos(yaw), sin(yaw))
    let inX = rawX;
    let inZ = rawZ;
    if (hasInput && typeof input.cameraYaw === 'number' && Number.isFinite(input.cameraYaw)) {
      const fwdX = Math.sin(input.cameraYaw);
      const fwdZ = Math.cos(input.cameraYaw);
      const rightX = -Math.cos(input.cameraYaw);
      const rightZ = Math.sin(input.cameraYaw);
      const forwardAmount = -rawZ;
      const strafeAmount = rawX;
      inX = fwdX * forwardAmount + rightX * strafeAmount;
      inZ = fwdZ * forwardAmount + rightZ * strafeAmount;
    }

    if (player.activity === 'driving_car' && player.activityTargetId) {
      const car = state.cars.find((c) => c.id === player.activityTargetId);
      if (!car) {
        player.activity = 'walking';
        player.activityTargetId = null;
        continue;
      }

      if (drivingOpts?.telemetry && drivingOpts?.tuning && player.playerId === localPlayerId) {
        // Realistic Manual/Automatic transmission + drift + turbo physics!
        const rawFwd = input.rawMoveZ ?? 0; // +1 = W (forward), -1 = S (brake/reverse)
        const rawStr = input.rawMoveX ?? 0; // -1 = A (left), +1 = D (right)
        const step = stepDrivingPhysics(
          drivingOpts.telemetry,
          drivingOpts.tuning,
          {
            throttle: Math.max(0, rawFwd),
            brake: Math.max(0, -rawFwd),
            steer: rawStr,
            handbrake: Boolean(input.handbrake || input.jump),
            boost: Boolean(input.boost || input.sprint),
          },
          car.angle,
          simDt,
        );
        car.angle = step.nextAngle;
        const nextX = car.x + step.dx;
        const nextZ = car.z + step.dz;
        const col = resolveCarCollisions(
          nextX,
          nextZ,
          car.length * 0.5,
          car.width * 0.5,
          car.angle,
          car.id,
          state.hitboxes,
          state.buses,
          state.cars,
        );
        car.x = col.x;
        car.z = col.z;
        if (col.collided) {
          if (step.collisionSpeedKmh > 22) {
            drivingOpts.onCarCollision?.(step.collisionSpeedKmh);
          }
          drivingOpts.telemetry.speedMps *= 0.25;
        }
        player.carSpeed = drivingOpts.telemetry.speedMps;
      } else {
        const maxSpd = input.sprint ? 16.0 : 11.8;
        if (hasInput) {
          const targetAng = Math.atan2(inZ, inX);
          let diff = targetAng - car.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          car.angle += diff * (1 - Math.exp(-4.8 * simDt));
          player.carSpeed = Math.min(maxSpd, player.carSpeed + simDt * 14.0);
        } else {
          player.carSpeed = Math.max(0, player.carSpeed - simDt * 18.0);
        }
        const nextX = car.x + Math.cos(car.angle) * player.carSpeed * simDt;
        const nextZ = car.z + Math.sin(car.angle) * player.carSpeed * simDt;
        const col = resolveCarCollisions(
          nextX,
          nextZ,
          car.length * 0.5,
          car.width * 0.5,
          car.angle,
          car.id,
          state.hitboxes,
          state.buses,
          state.cars,
        );
        car.x = col.x;
        car.z = col.z;
        if (col.collided) player.carSpeed *= 0.35;
      }

      player.x = car.x;
      player.z = car.z;
      player.facing = Math.atan2(Math.cos(car.angle), Math.sin(car.angle));
      continue;
    }

    if (player.activity === 'riding_bike' && player.activityTargetId) {
      const bike = state.bikes.find((b) => b.id === player.activityTargetId);
      if (!bike) {
        player.activity = 'walking';
        player.activityTargetId = null;
        continue;
      }
      const maxSpd = input.sprint ? 8.8 : 6.4;
      if (hasInput) {
        const targetAng = Math.atan2(inZ, inX);
        let diff = targetAng - bike.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bike.angle += diff * (1 - Math.exp(-7.0 * simDt));
        player.carSpeed = Math.min(maxSpd, player.carSpeed + simDt * 12.0);
      } else {
        player.carSpeed = Math.max(0, player.carSpeed - simDt * 14.0);
      }
      const nextX = bike.x + Math.cos(bike.angle) * player.carSpeed * simDt;
      const nextZ = bike.z + Math.sin(bike.angle) * player.carSpeed * simDt;
      const col = resolveWalkerAtPoint(
        nextX,
        nextZ,
        0.55,
        player.playerId,
        state.hitboxes,
        state.npcs,
        state.buses,
        state.cars,
        state.bikes.filter((b) => b.id !== bike.id),
        state.players,
      );
      bike.x = col.x;
      bike.z = col.z;
      player.x = bike.x;
      player.z = bike.z;
      player.walkDist += player.carSpeed * simDt;
      player.facing = Math.atan2(Math.cos(bike.angle), Math.sin(bike.angle));
      continue;
    }

    if (player.activity === 'riding_bus') {
      continue;
    }

    if (player.activity === 'inside_building' && player.activityTargetId) {
      const bldg = state.hitboxes.find((h) => h.id === player.activityTargetId);
      const spec = bldg ? getInteriorCatalog(state.hitboxes)[bldg.id] : undefined;
      if (!bldg || !spec) {
        player.activity = 'walking';
        player.activityTargetId = null;
        player.indoorAction = null;
        continue;
      }
      if (player.indoorAction) {
        player.activityTimer -= simDt;
        if (player.activityTimer <= 0 || hasInput) {
          player.indoorAction = null;
          player.activityTimer = 0;
        }
      }
      if (hasInput) {
        player.waypoints = [];
        const speed = input.sprint ? 5.2 : 3.2;
        player.vx = inX * speed;
        player.vz = inZ * speed;
        player.x += player.vx * simDt;
        player.z += player.vz * simDt;
        player.walkDist += speed * simDt;
        player.facing = Math.atan2(inX, inZ);
        const resolved = resolveIndoorPlayerPosition(
          bldg,
          spec,
          player.x,
          player.z,
          0.38,
          player.insideFloor ?? 0,
        );
        player.x = resolved.x;
        player.z = resolved.z;
      } else if (player.waypoints.length > 0) {
        const wp = player.waypoints[0];
        const dx = wp.x - player.x;
        const dz = wp.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.48) {
          player.waypoints.shift();
          player.vx = 0;
          player.vz = 0;
        } else {
          const speed = player.walkRun ? 5.0 : 3.2;
          const step = Math.min(dist, speed * simDt);
          const dirX = dx / dist;
          const dirZ = dz / dist;
          const prevX = player.x;
          const prevZ = player.z;
          player.vx = dirX * speed;
          player.vz = dirZ * speed;
          player.x += dirX * step;
          player.z += dirZ * step;
          player.facing = Math.atan2(dirX, dirZ);
          const resolved = resolveIndoorPlayerPosition(
            bldg,
            spec,
            player.x,
            player.z,
            0.38,
            player.insideFloor ?? 0,
          );
          player.x = resolved.x;
          player.z = resolved.z;
          const moved = Math.hypot(player.x - prevX, player.z - prevZ);
          player.walkDist += moved;
          if (moved < 0.015 * simDt * 60) {
            player.walkStuckTimer = (player.walkStuckTimer ?? 0) + simDt;
            if (player.walkStuckTimer > 0.75) {
              player.waypoints.shift();
              player.walkStuckTimer = 0;
            }
          } else {
            player.walkStuckTimer = 0;
          }
        }
      } else {
        player.vx = 0;
        player.vz = 0;
      }
      continue;
    }

    if (
      player.activity === 'using_vending' ||
      player.activity === 'drinking_coffee' ||
      player.activity === 'eating_dumpling'
    ) {
      player.activityTimer -= simDt;
      if (player.activityTimer <= 0 || hasInput || player.waypoints.length > 0) {
        player.activity = 'walking';
        player.activityTimer = 0;
      }
      if (!hasInput && player.waypoints.length === 0) continue;
    }

    if (player.activity === 'sitting' || player.activity === 'playing_ping_pong') {
      if (hasInput || player.waypoints.length > 0) {
        player.activity = 'walking';
        player.activityTargetId = null;
      } else {
        continue;
      }
    }

    // Standard Walking Movement (manual WASD/Arrows OR Sims click-to-move waypoints OR God Mode flight)
    if (hasInput) {
      player.waypoints = [];
      const flyingHigh = Boolean(player.godModeActive && player.isFlying && (player.jumpY ?? 0) > 2.4);
      const speed = flyingHigh ? (input.sprint ? 16.0 : 9.8) : input.sprint ? 5.6 : 3.3;
      player.vx = inX * speed;
      player.vz = inZ * speed;
      player.x += player.vx * simDt;
      player.z += player.vz * simDt;
      player.walkDist += (flyingHigh ? 0 : speed * simDt);
      player.facing = Math.atan2(inX, inZ);
      if (flyingHigh) {
        player.x = Math.max(-126, Math.min(126, player.x));
        player.z = Math.max(-126, Math.min(126, player.z));
      } else {
        const res = resolveWalkerAtPoint(
          player.x,
          player.z,
          0.38,
          player.playerId,
          state.hitboxes,
          state.npcs,
          state.buses,
          state.cars,
          state.bikes,
          state.players,
        );
        player.x = res.x;
        player.z = res.z;
      }
    } else if (player.waypoints.length > 0) {
      const wp = player.waypoints[0];
      const dx = wp.x - player.x;
      const dz = wp.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.65) {
        player.waypoints.shift();
        player.vx = 0;
        player.vz = 0;
      } else {
        const speed = player.walkRun ? 5.6 : 3.5;
        const step = Math.min(dist, speed * simDt);
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const prevX = player.x;
        const prevZ = player.z;
        player.vx = dirX * speed;
        player.vz = dirZ * speed;
        player.x += dirX * step;
        player.z += dirZ * step;
        player.facing = Math.atan2(dirX, dirZ);
        const res = resolveWalkerAtPoint(
          player.x,
          player.z,
          0.38,
          player.playerId,
          state.hitboxes,
          state.npcs,
          state.buses,
          state.cars,
          state.bikes,
          state.players,
        );
        player.x = res.x;
        player.z = res.z;
        const moved = Math.hypot(player.x - prevX, player.z - prevZ);
        player.walkDist += moved;
        if (moved < 0.015 * simDt * 60) {
          player.walkStuckTimer = (player.walkStuckTimer ?? 0) + simDt;
          if (player.walkStuckTimer > 1.1) {
            player.waypoints.shift();
            player.walkStuckTimer = 0;
          }
        } else {
          player.walkStuckTimer = 0;
        }
      }
    } else {
      player.vx = 0;
      player.vz = 0;
    }
  }
}

const NPC_STATES_ORDER: NpcActivityState[] = [
  'walking',
  'studying',
  'coffee',
  'socializing',
  'admiring_fjord',
  'resting_bench',
  'waiting_bus',
  'riding_bus',
  'using_vending',
  'inside_building',
  'driving_car',
  'riding_bike',
  'exploring_entity',
];

const MOODS_ORDER: MoodType[] = [
  'Lykkelig',
  'Inspirert',
  'Stressa',
  'Kaffetørst',
  'Forelsket',
  'Yr',
  'Grumpy',
  'Koselig',
];

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

function applyDeletedEntitiesToState(state: SimulationState, ids: string[]): void {
  if (ids.length === 0) return;
  const delSet = new Set(ids);
  state.deletedEntityIds = Array.from(new Set([...state.deletedEntityIds, ...ids]));
  state.npcs = state.npcs.filter((n) => !delSet.has(n.id));
  state.buses = state.buses.filter((b) => !delSet.has(b.id));
  state.cars = state.cars.filter((c) => !delSet.has(c.id));
  state.bikes = state.bikes.filter((bk) => !delSet.has(bk.id));
  state.hitboxes = state.hitboxes.filter((h) => !delSet.has(h.id));
}

/**
 * Full real-time MMORPG state frame (36 Citizens + 3x 30-seat Buses + 8 Cars + 2 Bikes + moved/deleted props + clock/events)
 * compacted cleanly well within Firestore bounds (<= 24KB).
 */
export function serializeWorldSummary(state: SimulationState): string {
  const buses = state.buses.map((b) => [
    r1(b.x),
    r1(b.z),
    r2(b.angle),
    b.routeIndex,
    r1(b.stopWaitTimer),
    b.doorsOpen ? 1 : 0,
    b.passengerIds.map((pid) => Number(pid.replace('npc_', '')) || 0),
  ]);

  const cars = state.cars.map((c) => [
    r1(c.x),
    r1(c.z),
    r2(c.angle),
    c.routeIndex,
    c.driverId ? Number(c.driverId.replace('npc_', '')) : -1,
  ]);

  const bikes = state.bikes.map((bk) => [
    r1(bk.x),
    r1(bk.z),
    r2(bk.angle),
    bk.routeIndex,
    bk.riderId ? Number(bk.riderId.replace('npc_', '')) : -1,
  ]);

  const npcs = state.npcs.map((n) => {
    const sIdx = Math.max(0, NPC_STATES_ORDER.indexOf(n.state));
    const mIdx = Math.max(0, MOODS_ORDER.indexOf(n.mood));
    const busIdx = n.ridingBusId ? state.buses.findIndex((b) => b.id === n.ridingBusId) : -1;
    const row: unknown[] = [
      r1(n.x),
      r1(n.z),
      r1(n.vx),
      r1(n.vz),
      r2(n.facing),
      sIdx,
      r1(n.stateTimer),
      r1(n.targetX),
      r1(n.targetZ),
      mIdx,
      busIdx,
      n.busSeatIndex,
      n.thoughtNo.slice(0, 96),
      n.thoughtEn.slice(0, 96),
    ];
    if (n.speechNo && n.speechEn && n.speechTimer > 0) {
      row.push(n.speechNo.slice(0, 96), n.speechEn.slice(0, 96), r1(n.speechTimer));
    }
    return row;
  });

  const movedEntries = Object.entries(state.movedEntities);
  const frame: Record<string, unknown> = {
    v: 2,
    t: state.tickCount,
    et: r1(state.eventTimer),
    b: buses,
    c: cars,
    k: bikes,
    n: npcs,
  };
  if (movedEntries.length > 0) {
    const m: Record<string, [number, number]> = {};
    for (const [id, pos] of movedEntries.slice(0, 120)) {
      m[id] = [r1(pos.x), r1(pos.z)];
    }
    frame.m = m;
  }
  if (state.deletedEntityIds.length > 0) {
    frame.d = state.deletedEntityIds.slice(0, 160);
  }
  return JSON.stringify(frame).slice(0, 24000);
}

const REMOTE_WEATHERS = new Set<WeatherType>([
  'sun',
  'breeze',
  'overcast',
  'golden',
  'rain',
  'snow',
  'aurora',
]);
const REMOTE_EVENTS = new Set<CampusEventType>([
  'normal',
  'coffee_rush',
  'lecture_bell',
  'regatta',
  'bus_arrival',
]);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isRemoteCoord = (value: unknown): value is number =>
  isFiniteNumber(value) && Math.abs(value) <= CAMPUS_HALF_SIZE;
const clampRemoteCoord = (value: number): number =>
  Math.max(-CAMPUS_HALF_SIZE, Math.min(CAMPUS_HALF_SIZE, value));

function remoteInt(value: unknown, fallback: number, min: number, max: number): number {
  if (!isFiniteNumber(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function remoteOptionalInt(value: unknown, max: number): number | null {
  if (!isFiniteNumber(value) || value < 0) return null;
  return Math.min(max, Math.floor(value));
}

function remoteText(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback;
}

function remoteRouteIndex(value: unknown, length: number): number {
  if (!isFiniteNumber(value)) return 0;
  return ((Math.floor(value) % length) + length) % length;
}

export function applyRemoteWorldSummary(
  state: SimulationState,
  payload: {
    simMinuteOfDay?: number;
    dayCount?: number;
    weather?: WeatherType;
    activeEvent?: CampusEventType;
    npcSummary?: string;
  },
  smoothBlend = true,
): void {
  if (isFiniteNumber(payload.simMinuteOfDay)) {
    state.simMinuteOfDay = Math.max(0, Math.min(1439, Math.round(payload.simMinuteOfDay)));
  }
  if (isFiniteNumber(payload.dayCount)) {
    state.dayCount = Math.max(0, Math.min(1_000_000, Math.floor(payload.dayCount)));
  }
  if (payload.weather && REMOTE_WEATHERS.has(payload.weather)) {
    state.weather = payload.weather;
  }
  if (payload.activeEvent && REMOTE_EVENTS.has(payload.activeEvent)) {
    state.activeEvent = payload.activeEvent;
  }
  if (!payload.npcSummary) return;

  try {
    const parsed = JSON.parse(payload.npcSummary) as
      | {
          v?: number;
          t?: number;
          et?: number;
          b?: [number, number, number, number, number, number, number[]][];
          c?: [number, number, number, number, number?][];
          k?: [number, number, number, number, number?][];
          n?: unknown[][];
          m?: Record<string, [number, number]>;
          d?: string[];
        }
      | Array<{ i: string; x: number; z: number; m: MoodType }>;

    if (Array.isArray(parsed)) {
      for (const item of parsed.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const id = remoteText(item.i, '', 80);
        if (!id || !isRemoteCoord(item.x) || !isRemoteCoord(item.z)) continue;
        const npc = state.npcs.find((n) => n.id === id);
        if (npc && isOutdoorWalker(npc)) {
          npc.x = item.x;
          npc.z = item.z;
          if (typeof item.m === 'string' && (MOODS_ORDER as string[]).includes(item.m)) {
            npc.mood = item.m as MoodType;
          }
        }
      }
      return;
    }

    if (isFiniteNumber(parsed.t)) {
      state.tickCount = Math.max(0, Math.min(2_147_483_647, Math.floor(parsed.t)));
    }
    if (isFiniteNumber(parsed.et)) {
      state.eventTimer = Math.max(0, Math.min(3_600, parsed.et));
    }
    if (Array.isArray(parsed.d)) {
      const ids = parsed.d
        .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80)
        .slice(0, 160);
      if (ids.length > 0) applyDeletedEntitiesToState(state, ids);
    }
    if (parsed.m && typeof parsed.m === 'object' && !Array.isArray(parsed.m)) {
      const entries = Object.entries(parsed.m);
      const nextMoved: Record<string, { x: number; z: number }> = {};
      for (const [id, coords] of entries.slice(0, 120)) {
        if (!id || id.length > 80 || !Array.isArray(coords) || coords.length < 2) continue;
        if (!isRemoteCoord(coords[0]) || !isRemoteCoord(coords[1])) continue;
        nextMoved[id] = { x: coords[0], z: coords[1] };
      }
      // An empty map is the routine "nothing moved" payload and must clear.
      // If entries were present but none validated, treat the map as malformed
      // and keep the previous state rather than wiping it.
      if (entries.length === 0 || Object.keys(nextMoved).length > 0) {
        state.movedEntities = nextMoved;
        applyMovedOffsetsToHitboxes(state);
      }
    }

    if (Array.isArray(parsed.b)) {
      for (let i = 0; i < Math.min(parsed.b.length, state.buses.length); i++) {
        const row = parsed.b[i];
        if (!Array.isArray(row) || row.length < 7) continue;
        const [bx, bz, ba, routeIdx, waitT, doors, pIdNums] = row;
        if (
          !isRemoteCoord(bx) ||
          !isRemoteCoord(bz) ||
          !isFiniteNumber(ba) ||
          !isFiniteNumber(routeIdx) ||
          !isFiniteNumber(waitT) ||
          !Array.isArray(pIdNums)
        ) {
          continue;
        }
        const bus = state.buses[i];
        const dist = Math.hypot(bx - bus.x, bz - bus.z);
        if (!smoothBlend || dist > 6) {
          bus.x = bx;
          bus.z = bz;
          bus.angle = ba;
        } else {
          bus.x += (bx - bus.x) * 0.25;
          bus.z += (bz - bus.z) * 0.25;
          let da = ba - bus.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          bus.angle += da * 0.35;
        }
        bus.routeIndex = remoteRouteIndex(routeIdx, BUS_LANE_POINTS.length);
        bus.stopWaitTimer = Math.max(0, Math.min(120, waitT));
        bus.doorsOpen = doors === 1;
        bus.passengerIds = pIdNums
          .filter(isFiniteNumber)
          .slice(0, 30)
          .map((num) => `npc_${Math.max(0, Math.min(9999, Math.floor(num)))}`);
      }
    }

    if (Array.isArray(parsed.c)) {
      for (let i = 0; i < Math.min(parsed.c.length, state.cars.length); i++) {
        const row = parsed.c[i];
        if (!Array.isArray(row) || row.length < 4) continue;
        const [cx, cz, ca, routeIdx, driverNum] = row;
        if (!isRemoteCoord(cx) || !isRemoteCoord(cz) || !isFiniteNumber(ca) || !isFiniteNumber(routeIdx)) {
          continue;
        }
        if (driverNum !== undefined && (!isFiniteNumber(driverNum) || driverNum < 0)) continue;
        const car = state.cars[i];
        if (car.drivenByPlayerId) continue;
        const dist = Math.hypot(cx - car.x, cz - car.z);
        if (!smoothBlend || dist > 6) {
          car.x = cx;
          car.z = cz;
          car.angle = ca;
        } else {
          car.x += (cx - car.x) * 0.25;
          car.z += (cz - car.z) * 0.25;
          let da = ca - car.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          car.angle += da * 0.35;
        }
        car.routeIndex = Math.max(0, Math.floor(routeIdx));
        const driver = remoteOptionalInt(driverNum, 9999);
        car.driverId = driver === null ? null : `npc_${driver}`;
      }
    }

    if (Array.isArray(parsed.k)) {
      for (let i = 0; i < Math.min(parsed.k.length, state.bikes.length); i++) {
        const row = parsed.k[i];
        if (!Array.isArray(row) || row.length < 4) continue;
        const [bx, bz, ba, routeIdx, riderNum] = row;
        if (!isRemoteCoord(bx) || !isRemoteCoord(bz) || !isFiniteNumber(ba) || !isFiniteNumber(routeIdx)) {
          continue;
        }
        if (riderNum !== undefined && (!isFiniteNumber(riderNum) || riderNum < 0)) continue;
        const bike = state.bikes[i];
        if (bike.riddenByPlayerId) continue;
        const dist = Math.hypot(bx - bike.x, bz - bike.z);
        if (!smoothBlend || dist > 6) {
          bike.x = bx;
          bike.z = bz;
          bike.angle = ba;
        } else {
          bike.x += (bx - bike.x) * 0.25;
          bike.z += (bz - bike.z) * 0.25;
          let da = ba - bike.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          bike.angle += da * 0.35;
        }
        bike.routeIndex = remoteRouteIndex(routeIdx, BIKE_ROUTE_POINTS.length);
        const rider = remoteOptionalInt(riderNum, 9999);
        bike.riderId = rider === null ? null : `npc_${rider}`;
      }
    }

    if (Array.isArray(parsed.n)) {
      for (let i = 0; i < Math.min(parsed.n.length, state.npcs.length); i++) {
        const row = parsed.n[i];
        if (!Array.isArray(row) || row.length < 14) continue;
        const nx = row[0];
        const nz = row[1];
        const nvxRaw = row[2];
        const nvzRaw = row[3];
        const nf = row[4];
        const stRaw = row[6];
        const txRaw = row[7];
        const tzRaw = row[8];
        if (
          !isRemoteCoord(nx) ||
          !isRemoteCoord(nz) ||
          !isFiniteNumber(nvxRaw) ||
          !isFiniteNumber(nvzRaw) ||
          !isFiniteNumber(nf) ||
          !isFiniteNumber(row[5]) ||
          !isFiniteNumber(stRaw) ||
          !isFiniteNumber(txRaw) ||
          !isFiniteNumber(tzRaw) ||
          !isFiniteNumber(row[9]) ||
          !isFiniteNumber(row[10]) ||
          !isFiniteNumber(row[11])
        ) {
          continue;
        }
        const npc = state.npcs[i];
        const nvx = Math.max(-50, Math.min(50, nvxRaw));
        const nvz = Math.max(-50, Math.min(50, nvzRaw));
        const sIdx = remoteInt(row[5], NPC_STATES_ORDER.indexOf(npc.state), 0, NPC_STATES_ORDER.length - 1);
        const st = Math.max(0, Math.min(3_600, stRaw));
        const tx = clampRemoteCoord(txRaw);
        const tz = clampRemoteCoord(tzRaw);
        const mIdx = remoteInt(row[9], MOODS_ORDER.indexOf(npc.mood), 0, MOODS_ORDER.length - 1);
        const busIdx = remoteInt(row[10], -1, -1, state.buses.length - 1);
        const seatIdx = remoteInt(row[11], -1, -1, 30);
        const thNo = remoteText(row[12], npc.thoughtNo, 95);
        const thEn = remoteText(row[13], npc.thoughtEn, 95);

        const nextState = NPC_STATES_ORDER[sIdx] || 'walking';
        const dist = Math.hypot(nx - npc.x, nz - npc.z);
        if (!smoothBlend || dist > 4.5 || npc.state !== nextState) {
          npc.x = nx;
          npc.z = nz;
        } else {
          npc.x += (nx - npc.x) * 0.22;
          npc.z += (nz - npc.z) * 0.22;
        }
        npc.vx = nvx;
        npc.vz = nvz;
        npc.facing = nf;
        npc.state = nextState;
        npc.stateTimer = st;
        npc.targetX = tx;
        npc.targetZ = tz;
        npc.mood = MOODS_ORDER[mIdx] || npc.mood;
        npc.ridingBusId = busIdx >= 0 && state.buses[busIdx] ? state.buses[busIdx].id : null;
        npc.busSeatIndex = seatIdx;
        if (nextState === 'inside_building') {
          const hitBldg = state.hitboxes.find(
            (h) =>
              (h.kind === 'building' || h.kind === 'house' || h.kind === 'boathouse') &&
              resolveCircleVsOBB(npc.x, npc.z, 0.3, h.x, h.z, h.halfW, h.halfD, h.angle) !== null,
          );
          if (hitBldg) npc.insideBuildingId = hitBldg.id;
        } else {
          npc.insideBuildingId = null;
        }
        npc.thoughtNo = thNo;
        npc.thoughtEn = thEn;
        // Keep the local AI-authored narrative through world snapshots.
        restoreAiNarrative(npc);

        if (typeof row[14] === 'string' && typeof row[15] === 'string') {
          npc.speechNo = row[14].slice(0, 120);
          npc.speechEn = row[15].slice(0, 120);
          npc.speechTimer = isFiniteNumber(row[16])
            ? Math.max(0, Math.min(30, row[16]))
            : 2;
        } else {
          npc.speechNo = null;
          npc.speechEn = null;
          npc.speechTimer = 0;
        }
      }
    }
  } catch {
    // ignore malformed remote summary gracefully
  }
}

export interface GemmaConverseInput {
  replyNo: string;
  replyEn: string;
  speakerMood?: MoodType;
  memoryNote: string;
  chimeInNo?: string;
  chimeInEn?: string;
  deltaAffinity: number;
}

export function applyGemmaConversation(
  state: SimulationState,
  npcId: string,
  partnerName: string,
  result: GemmaConverseInput,
  bystanderNpcId?: string | null,
): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return false;

  const timeLabel = formatSimTime(state.simMinuteOfDay);
  npc.speechNo = result.replyNo.slice(0, 240);
  npc.speechEn = result.replyEn.slice(0, 240);
  npc.speechTimer = 8.5;
  if (result.speakerMood && MOODS_ORDER.includes(result.speakerMood)) {
    npc.mood = result.speakerMood;
  }
  npc.willSource = 'gemma4';
  npc.aiBrainUpdatedMs = Date.now();

  if (!npc.lifeMemories) npc.lifeMemories = [];
  if (result.memoryNote) {
    npc.lifeMemories.unshift(result.memoryNote.slice(0, 110));
    if (npc.lifeMemories.length > 10) npc.lifeMemories.length = 10;
  }

  npc.recentChatLog.unshift({
    speaker: npc.name.split(' ')[0],
    no: npc.speechNo,
    en: npc.speechEn,
    timeLabel,
  });
  if (npc.recentChatLog.length > 8) npc.recentChatLog.length = 8;

  if (bystanderNpcId && result.chimeInNo && result.chimeInEn) {
    const bystander = state.npcs.find((n) => n.id === bystanderNpcId);
    if (bystander) {
      bystander.speechNo = result.chimeInNo.slice(0, 85);
      bystander.speechEn = result.chimeInEn.slice(0, 85);
      bystander.speechTimer = 7.5;
      bystander.willSource = 'gemma4';
      bystander.recentChatLog.unshift({
        speaker: bystander.name.split(' ')[0],
        no: bystander.speechNo,
        en: bystander.speechEn,
        timeLabel,
      });
      if (bystander.recentChatLog.length > 8) bystander.recentChatLog.length = 8;
    }
  }

  // Record in story feed for live campus immersion
  addStory(state, {
    id: `gemma_chat_${Date.now()}_${npc.id}`,
    category: 'coffee',
    npcIds: [npc.id],
    npcNames: `${npc.name} & ${partnerName}`,
    textNo: `${npc.name.split(' ')[0]} svarte ${partnerName}: «${npc.speechNo}»`,
    textEn: `${npc.name.split(' ')[0]} told ${partnerName}: "${npc.speechEn}"`,
    simTimeLabel: timeLabel,
    worldX: npc.x,
    worldZ: npc.z,
    createdMs: Date.now(),
  });
  return true;
}
