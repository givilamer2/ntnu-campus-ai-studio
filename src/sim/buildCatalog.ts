import { isWaterPoint, resolveCircleVsOBB } from './collision';
import { CAMPUS_HALF_SIZE, isPointOnRoad } from './campusData';
import type {
  BuiltItemCategory,
  BuiltItemType,
  EntityHitbox,
  EntityKind,
  PlacedBuildItem,
} from './types';

export interface BuildCatalogItem {
  type: BuiltItemType;
  category: BuiltItemCategory;
  label: string;
  labelNo: string;
  emoji: string;
  description: string;
  hitboxKind: EntityKind;
  shape: 'obb' | 'circle';
  halfW: number;
  halfD: number;
  radius: number;
  height: number;
  solidForWalkers: boolean;
}

export const BUILD_CATEGORIES: { id: BuiltItemCategory; label: string; emoji: string }[] = [
  { id: 'social', label: 'Social', emoji: '☕' },
  { id: 'nature', label: 'Nature', emoji: '🌲' },
  { id: 'campus', label: 'Campus', emoji: '🏛️' },
  { id: 'fun', label: 'Fun & Cozy', emoji: '✨' },
];

export const BUILD_CATALOG: BuildCatalogItem[] = [
  // SOCIAL (5)
  {
    type: 'bench',
    category: 'social',
    label: 'Cedar Bench',
    labelNo: 'Trebenk',
    emoji: '🪑',
    description: 'Cozy timber bench where students pause to rest and chat.',
    hitboxKind: 'bench',
    shape: 'obb',
    halfW: 1.2,
    halfD: 0.55,
    radius: 1.4,
    height: 1.0,
    solidForWalkers: true,
  },
  {
    type: 'coffee_stand',
    category: 'social',
    label: 'Coffee Cart',
    labelNo: 'Kaffebod',
    emoji: '☕',
    description: 'Pop-up Norwegian espresso & kanelbolle stand that restores caffeine.',
    hitboxKind: 'plaza',
    shape: 'obb',
    halfW: 1.6,
    halfD: 1.1,
    radius: 1.9,
    height: 2.6,
    solidForWalkers: true,
  },
  {
    type: 'picnic_table',
    category: 'social',
    label: 'Picnic Table',
    labelNo: 'Piknikbord',
    emoji: '🧺',
    description: 'Outdoor wooden study and lunch table for campus groups.',
    hitboxKind: 'bench',
    shape: 'obb',
    halfW: 1.4,
    halfD: 1.1,
    radius: 1.8,
    height: 0.9,
    solidForWalkers: true,
  },
  {
    type: 'bbq_grill',
    category: 'social',
    label: 'Fjord Grill',
    labelNo: 'Grillplass',
    emoji: '🔥',
    description: 'Nordic stone barbecue pit for evening student cookouts.',
    hitboxKind: 'plaza',
    shape: 'circle',
    halfW: 1.2,
    halfD: 1.2,
    radius: 1.3,
    height: 1.2,
    solidForWalkers: true,
  },
  {
    type: 'cafe_umbrella',
    category: 'social',
    label: 'Bistro Table',
    labelNo: 'Kafébord',
    emoji: '⛱️',
    description: 'Sunny patio table with striped coastal parasol.',
    hitboxKind: 'plaza',
    shape: 'circle',
    halfW: 1.3,
    halfD: 1.3,
    radius: 1.35,
    height: 2.5,
    solidForWalkers: true,
  },

  // NATURE (5)
  {
    type: 'birch_tree',
    category: 'nature',
    label: 'Birch Tree',
    labelNo: 'Bjørketre',
    emoji: '🌳',
    description: 'Bright Nordic silver birch adding shade and nature vibes.',
    hitboxKind: 'tree',
    shape: 'circle',
    halfW: 1.2,
    halfD: 1.2,
    radius: 1.3,
    height: 7.2,
    solidForWalkers: true,
  },
  {
    type: 'pine_tree',
    category: 'nature',
    label: 'Fjord Pine',
    labelNo: 'Furutre',
    emoji: '🌲',
    description: 'Hardy coastal Sunnmøre pine tree.',
    hitboxKind: 'tree',
    shape: 'circle',
    halfW: 1.3,
    halfD: 1.3,
    radius: 1.4,
    height: 8.4,
    solidForWalkers: true,
  },
  {
    type: 'cherry_tree',
    category: 'nature',
    label: 'Blossom Tree',
    labelNo: 'Kirsebærtre',
    emoji: '🌸',
    description: 'Spring cherry blossom tree brightening the campus lawn.',
    hitboxKind: 'tree',
    shape: 'circle',
    halfW: 1.3,
    halfD: 1.3,
    radius: 1.4,
    height: 6.4,
    solidForWalkers: true,
  },
  {
    type: 'flower_bed',
    category: 'nature',
    label: 'Flower Planter',
    labelNo: 'Blomsterkasse',
    emoji: '🌼',
    description: 'Timber planter filled with Nordic summer wildflowers.',
    hitboxKind: 'build_prop',
    shape: 'obb',
    halfW: 1.5,
    halfD: 0.85,
    radius: 1.7,
    height: 0.9,
    solidForWalkers: true,
  },
  {
    type: 'boulder_garden',
    category: 'nature',
    label: 'Fjord Rocks',
    labelNo: 'Steinhage',
    emoji: '🪨',
    description: 'Sculpted Sunnmøre coastal granite boulders and heather.',
    hitboxKind: 'build_prop',
    shape: 'circle',
    halfW: 1.5,
    halfD: 1.5,
    radius: 1.55,
    height: 1.4,
    solidForWalkers: true,
  },

  // CAMPUS (5)
  {
    type: 'bus_shelter',
    category: 'campus',
    label: 'Bus Shelter',
    labelNo: 'Busskur',
    emoji: '🚏',
    description: 'Glass & steel commuter shelter for Ålesund campus travelers.',
    hitboxKind: 'bus_stop',
    shape: 'obb',
    halfW: 1.9,
    halfD: 0.95,
    radius: 2.2,
    height: 2.7,
    solidForWalkers: false,
  },
  {
    type: 'gazebo',
    category: 'campus',
    label: 'Timber Gazebo',
    labelNo: 'Paviljong',
    emoji: '⛺',
    description: 'Open-air timber study pavilion for outdoor seminars.',
    hitboxKind: 'build_prop',
    shape: 'circle',
    halfW: 2.6,
    halfD: 2.6,
    radius: 2.6,
    height: 3.6,
    solidForWalkers: true,
  },
  {
    type: 'bike_rack',
    category: 'campus',
    label: 'Bike Rack',
    labelNo: 'Sykkelstativ',
    emoji: '🚲',
    description: 'Steel campus bicycle stand with commuter bikes parked.',
    hitboxKind: 'build_prop',
    shape: 'obb',
    halfW: 1.7,
    halfD: 0.85,
    radius: 1.9,
    height: 1.2,
    solidForWalkers: true,
  },
  {
    type: 'vending_kiosk',
    category: 'campus',
    label: 'Snack Machine',
    labelNo: 'Automat',
    emoji: '🥤',
    description: '24/7 illuminated campus vending machine for snacks & sodas.',
    hitboxKind: 'vending',
    shape: 'obb',
    halfW: 0.85,
    halfD: 0.65,
    radius: 1.1,
    height: 2.1,
    solidForWalkers: true,
  },
  {
    type: 'study_pod',
    category: 'campus',
    label: 'Study Pod',
    labelNo: 'Lesepod',
    emoji: '📚',
    description: 'Cozy glass-walled outdoor quiet study booth.',
    hitboxKind: 'build_prop',
    shape: 'obb',
    halfW: 1.5,
    halfD: 1.4,
    radius: 1.85,
    height: 2.5,
    solidForWalkers: true,
  },

  // FUN & COZY (4)
  {
    type: 'lamp_post',
    category: 'fun',
    label: 'Harbor Lamp',
    labelNo: 'Havnelampe',
    emoji: '🏮',
    description: 'Warm Nordic street lantern lighting up campus walkways.',
    hitboxKind: 'build_prop',
    shape: 'circle',
    halfW: 0.55,
    halfD: 0.55,
    radius: 0.65,
    height: 4.1,
    solidForWalkers: true,
  },
  {
    type: 'fountain',
    category: 'fun',
    label: 'Stone Fountain',
    labelNo: 'Fontene',
    emoji: '⛲',
    description: 'Sparkling stone plaza fountain where students gather.',
    hitboxKind: 'plaza',
    shape: 'circle',
    halfW: 2.1,
    halfD: 2.1,
    radius: 2.2,
    height: 2.1,
    solidForWalkers: true,
  },
  {
    type: 'ping_pong',
    category: 'fun',
    label: 'Ping Pong',
    labelNo: 'Bordtennis',
    emoji: '🏓',
    description: 'Outdoor student table tennis setup for break-time matches.',
    hitboxKind: 'build_prop',
    shape: 'obb',
    halfW: 1.65,
    halfD: 1.0,
    radius: 1.9,
    height: 1.0,
    solidForWalkers: true,
  },
  {
    type: 'food_truck',
    category: 'fun',
    label: 'Waffle Truck',
    labelNo: 'Vaffelbil',
    emoji: '🚐',
    description: 'Retro pastel Norwegian waffle & hot chocolate food truck.',
    hitboxKind: 'plaza',
    shape: 'obb',
    halfW: 2.5,
    halfD: 1.3,
    radius: 2.75,
    height: 2.7,
    solidForWalkers: true,
  },
];

export const BUILD_CATALOG_MAP: Record<BuiltItemType, BuildCatalogItem> = BUILD_CATALOG.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<BuiltItemType, BuildCatalogItem>,
);

export const VALID_BUILT_ITEM_TYPES = new Set<string>(BUILD_CATALOG.map((c) => c.type));

export function getTerrainHeightAt(x: number, z: number): number {
  if (x > 44 && x < 110 && z < -70 && z > -118) {
    return Math.min(5.2, Math.max(0, (-70 - z) / 48) * 5.2);
  }
  if (z < -92) {
    return Math.min(4.0, Math.max(0, (-92 - z) / 38) * 4.0);
  }
  return 0.04;
}

export function isValidBuildSpot(
  x: number,
  z: number,
  itemType: BuiltItemType,
  hitboxes: EntityHitbox[],
): boolean {
  const spec = BUILD_CATALOG_MAP[itemType];
  if (!spec) return false;

  const margin = CAMPUS_HALF_SIZE - 8;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > margin || Math.abs(z) > margin) return false;
  if (isWaterPoint(x, z)) return false;
  if (isPointOnRoad(x, z, Math.max(spec.halfW, spec.halfD) * 0.55)) return false;

  // Accurate visual footprint radius (allows snug placement close to buildings & other props!)
  const footprintR =
    spec.shape === 'circle'
      ? spec.radius
      : Math.max(spec.halfW, spec.halfD) * 0.88;
  const reqBuffer = footprintR + 0.25;

  for (let i = 0; i < hitboxes.length; i++) {
    const hb = hitboxes[i];
    if (!hb.solidForWalkers) continue;
    if (hb.shape === 'obb') {
      if (resolveCircleVsOBB(x, z, reqBuffer, hb.x, hb.z, hb.halfW, hb.halfD, hb.angle)) {
        return false;
      }
    } else {
      const dist = Math.hypot(x - hb.x, z - hb.z);
      if (dist < hb.radius + reqBuffer) {
        return false;
      }
    }
  }
  return true;
}

export function buildHitboxForPlacedItem(item: PlacedBuildItem): EntityHitbox {
  const spec = BUILD_CATALOG_MAP[item.itemType] || BUILD_CATALOG_MAP.bench;
  const interactOffset = spec.radius + 1.4;
  return {
    id: item.id,
    kind: spec.hitboxKind,
    shape: spec.shape,
    x: item.x,
    z: item.z,
    halfW: spec.halfW,
    halfD: spec.halfD,
    angle: item.rotation,
    radius: spec.radius,
    height: spec.height,
    solidForWalkers: spec.solidForWalkers,
    label: spec.label,
    labelNo: spec.labelNo,
    description: `${spec.description} Built by ${item.builderName}.`,
    interactable: true,
    interactionSpotX: item.x + Math.sin(item.rotation) * interactOffset,
    interactionSpotZ: item.z + Math.cos(item.rotation) * interactOffset,
  };
}
