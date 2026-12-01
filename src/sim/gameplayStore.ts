import {
  CAMPUS_DELIVERY_ROUTES,
  DEFAULT_CAR_TUNING,
  type ActiveDeliveryState,
  type CarTuningConfig,
  type DeliveryRouteSpec,
  type RimStyle,
  type RoofModStyle,
  type SpoilerStyle,
  type UnderglowColor,
} from './drivingPhysics';
import type { DateVenueId, GiftItemId } from './npcBackstories';

// =========================================================================
// GIFT & ITEM SHOP CATALOG
// =========================================================================
export interface ShopItemDef {
  id: GiftItemId;
  name: string;
  nameNo: string;
  priceNok: number;
  emoji: string;
  romanceBonus: number;
  affinityBonus: number;
  description: string;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  {
    id: 'solo_soda',
    name: 'Ice-Cold Solo Soda',
    nameNo: 'Iskald Solo',
    priceNok: 32,
    emoji: '🍊',
    romanceBonus: 6,
    affinityBonus: 10,
    description: 'Classic Norwegian orange fizz. Great icebreaker!',
  },
  {
    id: 'kvikk_lunsj',
    name: 'Kvikk Lunsj Bar',
    nameNo: 'Kvikk Lunsj',
    priceNok: 36,
    emoji: '🍫',
    romanceBonus: 7,
    affinityBonus: 12,
    description: 'Essential Sunnmøre hiking chocolate.',
  },
  {
    id: 'espresso',
    name: 'Ankeret Double Espresso',
    nameNo: 'Dobbel Espresso',
    priceNok: 48,
    emoji: '☕',
    romanceBonus: 8,
    affinityBonus: 14,
    description: 'Liquid gold for sleep-deprived NTNU brains.',
  },
  {
    id: 'kanelbolle',
    name: 'Warm Kanelbolle',
    nameNo: 'Varm Kanelbolle',
    priceNok: 55,
    emoji: '🥐',
    romanceBonus: 11,
    affinityBonus: 15,
    description: 'Fresh cardamom cinnamon swirl straight from the oven.',
  },
  {
    id: 'sushi_box',
    name: 'Fjord Salmon Sushi Box',
    nameNo: 'Laksesushi-boks',
    priceNok: 110,
    emoji: '🍣',
    romanceBonus: 16,
    affinityBonus: 20,
    description: 'Fresh Sunnmøre salmon maki & nigiri.',
  },
  {
    id: 'vinyl_record',
    name: 'Indie Synth Vinyl LP',
    nameNo: 'Indie Vinylplate',
    priceNok: 145,
    emoji: '💿',
    romanceBonus: 20,
    affinityBonus: 22,
    description: 'Rare Ålesund record-shop pressing.',
  },
  {
    id: 'roses',
    name: 'Nordic Rose Bouquet',
    nameNo: 'Rosebukett',
    priceNok: 175,
    emoji: '🌹',
    romanceBonus: 28,
    affinityBonus: 18,
    description: 'Unmistakably romantic campus gesture.',
  },
];

// =========================================================================
// VENDING MACHINE TYCOON SYSTEM
// =========================================================================
export type VendingProductId = 'solo' | 'kvikk_lunsj' | 'cold_brew' | 'energy_boost';

export interface VendingProductDef {
  id: VendingProductId;
  name: string;
  wholesaleNok: number;
  defaultPriceNok: number;
  minPriceNok: number;
  maxPriceNok: number;
  baseDemandWeight: number;
}

export const VENDING_PRODUCTS: VendingProductDef[] = [
  { id: 'solo', name: 'Solo Orange Soda', wholesaleNok: 14, defaultPriceNok: 32, minPriceNok: 18, maxPriceNok: 55, baseDemandWeight: 1.2 },
  { id: 'kvikk_lunsj', name: 'Kvikk Lunsj', wholesaleNok: 16, defaultPriceNok: 35, minPriceNok: 20, maxPriceNok: 60, baseDemandWeight: 1.15 },
  { id: 'cold_brew', name: 'Ankeret Cold Brew', wholesaleNok: 22, defaultPriceNok: 49, minPriceNok: 28, maxPriceNok: 80, baseDemandWeight: 1.35 },
  { id: 'energy_boost', name: 'Fjord Volt Energy', wholesaleNok: 24, defaultPriceNok: 54, minPriceNok: 30, maxPriceNok: 88, baseDemandWeight: 1.05 },
];

export type VendingUpgradeId = 'chiller' | 'tap_pay' | 'neon_wrap' | 'double_rack' | 'auto_restock';

export interface VendingUpgradeDef {
  id: VendingUpgradeId;
  name: string;
  costNok: number;
  description: string;
  demandBonus: number; // multiplier addition
  capacityBonus: number;
}

export const VENDING_UPGRADES: VendingUpgradeDef[] = [
  { id: 'chiller', name: 'Sub-Zero Chiller', costNok: 220, description: '+25% student demand even on warm days', demandBonus: 0.25, capacityBonus: 0 },
  { id: 'tap_pay', name: 'Vipps Instant Tap', costNok: 320, description: '+30% impulse purchases & faster queues', demandBonus: 0.3, capacityBonus: 0 },
  { id: 'double_rack', name: 'XL Double Coils', costNok: 280, description: '+12 max stock capacity per slot', demandBonus: 0.05, capacityBonus: 12 },
  { id: 'neon_wrap', name: 'NTNU Neon Marquee', costNok: 420, description: '+45% demand during evening & coffee rush', demandBonus: 0.45, capacityBonus: 0 },
  { id: 'auto_restock', name: 'Auto-Restock Drone', costNok: 650, description: 'Automatically buys wholesale restocks when low', demandBonus: 0.15, capacityBonus: 6 },
];

export interface VendingSlotState {
  productId: VendingProductId;
  stock: number;
  priceNok: number;
  soldCount: number;
}

export interface VendingMachineUnit {
  id: string;
  label: string;
  location: string;
  x: number;
  z: number;
  owned: boolean;
  purchasePriceNok: number;
  footTrafficMult: number;
  cashboxNok: number;
  totalRevenueNok: number;
  slots: VendingSlotState[];
  upgrades: VendingUpgradeId[];
  recentSales: { timeLabel: string; buyer: string; item: string; nok: number }[];
}

export function createInitialVendingMachines(): VendingMachineUnit[] {
  const mkSlots = (starterStock: number): VendingSlotState[] =>
    VENDING_PRODUCTS.map((p) => ({
      productId: p.id,
      stock: starterStock,
      priceNok: p.defaultPriceNok,
      soldCount: 0,
    }));

  return [
    {
      id: 'vending_ankeret',
      label: 'Ankeret Main Plaza',
      location: 'Outside Ankeret Rotunda',
      x: 19,
      z: 36,
      owned: true, // Starter owned machine so player jumps right into tycoon loop!
      purchasePriceNok: 0,
      footTrafficMult: 1.35,
      cashboxNok: 95,
      totalRevenueNok: 95,
      slots: mkSlots(10),
      upgrades: [],
      recentSales: [],
    },
    {
      id: 'vending_nmk',
      label: 'NMK Maritime Tower',
      location: 'NMK Courtyard',
      x: -28,
      z: 36,
      owned: false,
      purchasePriceNok: 480,
      footTrafficMult: 1.25,
      cashboxNok: 0,
      totalRevenueNok: 0,
      slots: mkSlots(8),
      upgrades: [],
      recentSales: [],
    },
    {
      id: 'vending_wedge',
      label: 'Sundebygget Robotics Hub',
      location: 'Academic Wing North',
      x: 28,
      z: -15,
      owned: false,
      purchasePriceNok: 640,
      footTrafficMult: 1.45,
      cashboxNok: 0,
      totalRevenueNok: 0,
      slots: mkSlots(8),
      upgrades: [],
      recentSales: [],
    },
    {
      id: 'vending_boathouse',
      label: 'Naustene Fjord Pier',
      location: 'Borgundfjorden Dock',
      x: -74,
      z: -8,
      owned: false,
      purchasePriceNok: 820,
      footTrafficMult: 1.6,
      cashboxNok: 0,
      totalRevenueNok: 0,
      slots: mkSlots(8),
      upgrades: [],
      recentSales: [],
    },
  ];
}

export function getVendingMaxCapacity(machine: VendingMachineUnit): number {
  let cap = 16;
  for (const upg of machine.upgrades) {
    const def = VENDING_UPGRADES.find((u) => u.id === upg);
    if (def) cap += def.capacityBonus;
  }
  return cap;
}

export function getVendingDemandMultiplier(machine: VendingMachineUnit): number {
  let mult = machine.footTrafficMult;
  for (const upg of machine.upgrades) {
    const def = VENDING_UPGRADES.find((u) => u.id === upg);
    if (def) mult += def.demandBonus;
  }
  return mult;
}

export function computePriceAppeal(priceNok: number, defaultPriceNok: number): number {
  const ratio = priceNok / Math.max(1, defaultPriceNok);
  if (ratio <= 0.85) return 1.45;
  if (ratio <= 1.05) return 1.1;
  if (ratio <= 1.25) return 0.78;
  if (ratio <= 1.45) return 0.42;
  return 0.14;
}

// =========================================================================
// DATING, ROMANCE & TASTEFUL SIMS-STYLE INTIMACY ("WOOHOO")
// =========================================================================
export type RomanceTier = 'Stranger' | 'Friend' | 'Crush' | 'Dating' | 'Partner' | 'Engaged';

export interface NpcRomanceRecord {
  npcId: string;
  affinity: number; // 0..100
  romance: number; // 0..100
  tier: RomanceTier;
  datesCompleted: number;
  giftsGiven: number;
  woohooCount: number;
  lastTalkAtMs: number;
}

export interface DateVenueDef {
  id: DateVenueId;
  name: string;
  nameNo: string;
  x: number;
  z: number;
  vibe: string;
  bonusRomance: number;
}

export const DATE_VENUES: DateVenueDef[] = [
  { id: 'fjord_pier', name: 'Borgundfjorden Sunset Pier', nameNo: 'Brygga ved Borgundfjorden', x: -75, z: -12, vibe: 'Sea breeze & sailboats', bonusRomance: 18 },
  { id: 'ankeret_cafe', name: 'Ankeret Cozy Coffee Plaza', nameNo: 'Ankeret Kaffetorg', x: 14, z: 34, vibe: 'Warm espresso & kanelboller', bonusRomance: 14 },
  { id: 'terraced_hill', name: 'Terraced Hill Overlook', nameNo: 'Utsiktspunktet på haugen', x: -10, z: -68, vibe: 'Panoramic Ålesund skyline', bonusRomance: 20 },
  { id: 'fogdegarden_garden', name: 'Fogdegården Villa Garden', nameNo: 'Fogdegården Hage', x: 58, z: -56, vibe: 'Secluded lantern garden', bonusRomance: 22 },
];

export interface ActiveDateSession {
  npcId: string;
  npcName: string;
  venueId: DateVenueId;
  chemistry: number; // 0..100
  step: number; // 0..3
  completed: boolean;
}

export interface WooHooCutsceneState {
  active: boolean;
  npcId: string;
  npcName: string;
  locationLabel: string;
  progress: number; // 0..100
  quip: string;
}

export function computeRomanceTier(affinity: number, romance: number, currentTier: RomanceTier): RomanceTier {
  if (currentTier === 'Engaged' && romance >= 75) return 'Engaged';
  if (romance >= 82 && (currentTier === 'Dating' || currentTier === 'Partner' || currentTier === 'Engaged')) {
    return 'Partner';
  }
  if (romance >= 52 && (currentTier === 'Dating' || currentTier === 'Partner')) {
    return 'Dating';
  }
  if (romance >= 35) return 'Crush';
  if (affinity >= 22) return 'Friend';
  return 'Stranger';
}

// =========================================================================
// CLUB PENGUIN MINI-GAMES ARCADE
// =========================================================================
export type MiniGameId = 'barista_catch' | 'fjord_surfer' | 'waffletron' | 'snowball_toss';

export interface MiniGameRecord {
  highScore: number;
  plays: number;
  totalNokEarned: number;
  medal: 'None' | 'Bronze' | 'Silver' | 'Gold';
}

export interface GeminiTokenUsageStats {
  calls: number;
  promptTokens: number;
  outputTokens: number;
  cacheHits: number;
  ecoMode: 'flash-lite' | 'hydrogen';
}

// =========================================================================
// MASTER PLAYER GAMEPLAY STATE
// =========================================================================
export interface CampusGameplayState {
  nok: number;
  totalEarnedNok: number;
  xp: number;
  level: number;
  inventory: Record<GiftItemId, number>;
  vendingMachines: VendingMachineUnit[];
  carTuning: CarTuningConfig;
  unlockedColors: string[];
  unlockedSpoilers: SpoilerStyle[];
  unlockedUnderglows: UnderglowColor[];
  unlockedRims: RimStyle[];
  unlockedRoofMods: RoofModStyle[];
  activeDelivery: ActiveDeliveryState | null;
  deliveriesCompleted: number;
  romances: Record<string, NpcRomanceRecord>;
  activeDate: ActiveDateSession | null;
  miniGames: Record<MiniGameId, MiniGameRecord>;
  geminiUsage: GeminiTokenUsageStats;
  afterglowUntilMs: number;
}

export function createInitialGameplayState(): CampusGameplayState {
  return {
    nok: 650,
    totalEarnedNok: 650,
    xp: 0,
    level: 1,
    inventory: {
      solo_soda: 2,
      kvikk_lunsj: 2,
      espresso: 1,
      kanelbolle: 1,
      sushi_box: 0,
      vinyl_record: 0,
      roses: 0,
    },
    vendingMachines: createInitialVendingMachines(),
    carTuning: { ...DEFAULT_CAR_TUNING },
    unlockedColors: ['#0284c7'],
    unlockedSpoilers: ['none'],
    unlockedUnderglows: ['none'],
    unlockedRims: ['stock'],
    unlockedRoofMods: ['none'],
    activeDelivery: null,
    deliveriesCompleted: 0,
    romances: {},
    activeDate: null,
    miniGames: {
      barista_catch: { highScore: 0, plays: 0, totalNokEarned: 0, medal: 'None' },
      fjord_surfer: { highScore: 0, plays: 0, totalNokEarned: 0, medal: 'None' },
      waffletron: { highScore: 0, plays: 0, totalNokEarned: 0, medal: 'None' },
      snowball_toss: { highScore: 0, plays: 0, totalNokEarned: 0, medal: 'None' },
    },
    geminiUsage: {
      calls: 0,
      promptTokens: 0,
      outputTokens: 0,
      cacheHits: 0,
      ecoMode: 'flash-lite',
    },
    afterglowUntilMs: 0,
  };
}

export function addNokAndXp(
  state: CampusGameplayState,
  nokDelta: number,
  xpDelta = 0,
): CampusGameplayState {
  const nextNok = Math.max(0, Math.round(state.nok + nokDelta));
  const nextEarned = nokDelta > 0 ? state.totalEarnedNok + Math.round(nokDelta) : state.totalEarnedNok;
  const nextXp = state.xp + Math.max(0, Math.round(xpDelta));
  const nextLevel = 1 + Math.floor(nextXp / 250);
  return {
    ...state,
    nok: nextNok,
    totalEarnedNok: nextEarned,
    xp: nextXp,
    level: nextLevel,
  };
}

export function getOrCreateRomance(
  state: CampusGameplayState,
  npcId: string,
): NpcRomanceRecord {
  return (
    state.romances[npcId] || {
      npcId,
      affinity: 10,
      romance: 0,
      tier: 'Stranger',
      datesCompleted: 0,
      giftsGiven: 0,
      woohooCount: 0,
      lastTalkAtMs: 0,
    }
  );
}

export function applyRomanceChange(
  state: CampusGameplayState,
  npcId: string,
  affinityDelta: number,
  romanceDelta: number,
  forceTier?: RomanceTier,
): CampusGameplayState {
  const cur = getOrCreateRomance(state, npcId);
  const nextAff = Math.max(0, Math.min(100, cur.affinity + affinityDelta));
  const nextRom = Math.max(0, Math.min(100, cur.romance + romanceDelta));
  const nextTier = forceTier || computeRomanceTier(nextAff, nextRom, cur.tier);
  return {
    ...state,
    romances: {
      ...state.romances,
      [npcId]: {
        ...cur,
        affinity: nextAff,
        romance: nextRom,
        tier: nextTier,
        lastTalkAtMs: Date.now(),
      },
    },
  };
}

export function simulateVendingSaleTick(
  state: CampusGameplayState,
  simTimeLabel: string,
  buyerName: string,
  eventMult = 1.0,
  targetMachineId?: string,
): { nextState: CampusGameplayState; soldNok: number; machineLabel: string | null } {
  const owned = state.vendingMachines.filter(
    (m) => m.owned && (!targetMachineId || m.id === targetMachineId),
  );
  if (owned.length === 0) {
    return { nextState: state, soldNok: 0, machineLabel: null };
  }

  let totalSoldNok = 0;
  let lastLabel: string | null = null;
  let nextNok = state.nok;

  const updatedMachines = state.vendingMachines.map((m) => {
    if (!m.owned) return m;
    if (targetMachineId && m.id !== targetMachineId) return m;

    const demand = getVendingDemandMultiplier(m) * eventMult;
    const availableSlots = m.slots.filter((s) => s.stock > 0);
    if (availableSlots.length === 0) {
      // Auto-restock drone buys 6 wholesale units if owned and player has NOK
      if (m.upgrades.includes('auto_restock') && nextNok >= 120) {
        let restockCost = 0;
        const maxCap = getVendingMaxCapacity(m);
        const autoSlots = m.slots.map((s) => {
          const def = VENDING_PRODUCTS.find((p) => p.id === s.productId)!;
          const addQty = Math.min(6, maxCap - s.stock);
          if (addQty > 0 && nextNok - restockCost >= addQty * def.wholesaleNok) {
            restockCost += addQty * def.wholesaleNok;
            return { ...s, stock: s.stock + addQty };
          }
          return s;
        });
        nextNok -= restockCost;
        return { ...m, slots: autoSlots };
      }
      return m;
    }

    // Pick a product weighted by price appeal * baseDemandWeight
    let picked = availableSlots[0];
    let bestScore = -1;
    for (let i = 0; i < availableSlots.length; i++) {
      const slot = availableSlots[i];
      const def = VENDING_PRODUCTS.find((p) => p.id === slot.productId)!;
      const appeal = computePriceAppeal(slot.priceNok, def.defaultPriceNok);
      const score = appeal * def.baseDemandWeight * demand * (0.65 + ((simTimeLabel.charCodeAt(3) + i * 17) % 10) * 0.08);
      if (score > bestScore) {
        bestScore = score;
        picked = slot;
      }
    }

    const pickedDef = VENDING_PRODUCTS.find((p) => p.id === picked.productId)!;
    const appeal = computePriceAppeal(picked.priceNok, pickedDef.defaultPriceNok);
    // If overpriced too heavily, buyer walks away!
    if (appeal < 0.25 && !targetMachineId) {
      return m;
    }

    const qty = demand >= 1.9 && picked.stock >= 2 ? 2 : 1;
    const revenue = picked.priceNok * qty;
    totalSoldNok += revenue;
    lastLabel = m.label;

    const nextSlots = m.slots.map((s) =>
      s.productId === picked.productId
        ? { ...s, stock: Math.max(0, s.stock - qty), soldCount: s.soldCount + qty }
        : s,
    );

    return {
      ...m,
      cashboxNok: m.cashboxNok + revenue,
      totalRevenueNok: m.totalRevenueNok + revenue,
      slots: nextSlots,
      recentSales: [
        {
          timeLabel: simTimeLabel,
          buyer: buyerName,
          item: qty > 1 ? `${qty}x ${pickedDef.name}` : pickedDef.name,
          nok: revenue,
        },
        ...m.recentSales,
      ].slice(0, 10),
    };
  });

  return {
    nextState: {
      ...state,
      nok: nextNok,
      vendingMachines: updatedMachines,
    },
    soldNok: totalSoldNok,
    machineLabel: lastLabel,
  };
}

export function startDeliveryContract(
  state: CampusGameplayState,
  routeId: string,
): CampusGameplayState {
  const route: DeliveryRouteSpec | undefined = CAMPUS_DELIVERY_ROUTES.find((r) => r.id === routeId);
  if (!route) return state;
  return {
    ...state,
    activeDelivery: {
      route,
      phase: 'to_pickup',
      timeRemainingSec: route.timeLimitSec,
      integrity: 100,
      startedAtMs: Date.now(),
    },
  };
}

export function computeMiniGameMedal(gameId: MiniGameId, score: number): MiniGameRecord['medal'] {
  const thresholds: Record<MiniGameId, [number, number, number]> = {
    barista_catch: [120, 280, 480],
    fjord_surfer: [150, 350, 620],
    waffletron: [100, 240, 420],
    snowball_toss: [120, 260, 450],
  };
  const [b, s, g] = thresholds[gameId];
  if (score >= g) return 'Gold';
  if (score >= s) return 'Silver';
  if (score >= b) return 'Bronze';
  return 'None';
}

export function recordMiniGameResult(
  state: CampusGameplayState,
  gameId: MiniGameId,
  score: number,
  nokEarned: number,
): CampusGameplayState {
  const prev = state.miniGames[gameId];
  const bestScore = Math.max(prev.highScore, score);
  const medal = computeMiniGameMedal(gameId, bestScore);
  const withMoney = addNokAndXp(state, nokEarned, Math.round(score * 0.25));
  return {
    ...withMoney,
    miniGames: {
      ...withMoney.miniGames,
      [gameId]: {
        highScore: bestScore,
        plays: prev.plays + 1,
        totalNokEarned: prev.totalNokEarned + nokEarned,
        medal,
      },
    },
  };
}

const SPOILERS: readonly SpoilerStyle[] = ['none', 'lip', 'gt_wing', 'rally'];
const UNDERGLOWS: readonly UnderglowColor[] = [
  'none',
  'cyan',
  'magenta',
  'gold',
  'emerald',
  'red',
];
const RIMS: readonly RimStyle[] = ['stock', 'alloy', 'gold_mesh', 'chrome_deep'];
const ROOF_MODS: readonly RoofModStyle[] = ['none', 'hood_scoop', 'roof_rack', 'taxi_sign'];
const MINI_GAME_IDS: readonly MiniGameId[] = [
  'barista_catch',
  'fjord_surfer',
  'waffletron',
  'snowball_toss',
];
const MEDALS: readonly MiniGameRecord['medal'][] = ['None', 'Bronze', 'Silver', 'Gold'];
const ROMANCE_TIERS: readonly RomanceTier[] = [
  'Stranger',
  'Friend',
  'Crush',
  'Dating',
  'Partner',
  'Engaged',
];
const VENDING_PRODUCT_IDS = VENDING_PRODUCTS.map((product) => product.id);
const VENDING_UPGRADE_IDS = VENDING_UPGRADES.map((upgrade) => upgrade.id);
const GIFT_IDS = SHOP_ITEMS.map((item) => item.id);
const DATE_VENUE_IDS = DATE_VENUES.map((venue) => venue.id);

function getSafeStorage(
  storage?: Pick<Storage, 'getItem'> | null,
): Pick<Storage, 'getItem'> | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return (trimmed || fallback).slice(0, maxLength);
}

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(readNumber(value, fallback, min, max));
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function readEnumArray<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: readonly T[],
): T[] {
  if (!Array.isArray(value)) return [...fallback];
  const result = Array.from(
    new Set(
      value.filter(
        (entry): entry is T =>
          typeof entry === 'string' && (allowed as readonly string[]).includes(entry),
      ),
    ),
  );
  return result.length > 0 ? result : [...fallback];
}

function readStringArray(
  value: unknown,
  fallback: readonly string[],
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const result = Array.from(
    new Set(
      value
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => entry.trim().slice(0, maxLength))
        .filter(Boolean)
        .slice(0, maxItems),
    ),
  );
  return result.length > 0 ? result : [...fallback];
}

function normalizeInventory(
  raw: unknown,
  fallback: Record<GiftItemId, number>,
): Record<GiftItemId, number> {
  const source = isRecord(raw) ? raw : {};
  const result = { ...fallback };
  for (const id of GIFT_IDS) {
    result[id] = readInt(source[id], fallback[id], 0, 9_999);
  }
  return result;
}

function normalizeVendingSlot(raw: unknown, fallback: VendingSlotState): VendingSlotState {
  const source = isRecord(raw) ? raw : {};
  return {
    productId: readEnum(source.productId, VENDING_PRODUCT_IDS, fallback.productId),
    stock: readInt(source.stock, fallback.stock, 0, 9_999),
    priceNok: readInt(source.priceNok, fallback.priceNok, 0, 99_999),
    soldCount: readInt(source.soldCount, fallback.soldCount, 0, 9_999_999),
  };
}

function normalizeVendingMachines(raw: unknown): VendingMachineUnit[] {
  const defaults = createInitialVendingMachines();
  if (!Array.isArray(raw)) return defaults;
  const byId = new Map(defaults.map((machine) => [machine.id, machine]));

  for (let i = 0; i < raw.length && i < defaults.length; i++) {
    const source = raw[i];
    if (!isRecord(source)) continue;
    const base = defaults.find((machine) => machine.id === source.id) ?? defaults[i];
    const slotSource = Array.isArray(source.slots) ? source.slots : null;
    const slots = base.slots.map((slot, index) =>
      normalizeVendingSlot(slotSource?.[index], slot),
    );
    const upgrades = Array.isArray(source.upgrades)
      ? Array.from(
          new Set(
            source.upgrades.filter(
              (upgrade): upgrade is VendingUpgradeId =>
                typeof upgrade === 'string' &&
                (VENDING_UPGRADE_IDS as readonly string[]).includes(upgrade),
            ),
          ),
        )
      : base.upgrades;
    const recentSales = Array.isArray(source.recentSales)
      ? source.recentSales
          .slice(0, 10)
          .map((sale) => {
            if (!isRecord(sale)) return null;
            return {
              timeLabel: readString(sale.timeLabel, '', 16),
              buyer: readString(sale.buyer, '', 48),
              item: readString(sale.item, '', 80),
              nok: readInt(sale.nok, 0, 0, 99_999),
            };
          })
          .filter(
            (sale): sale is { timeLabel: string; buyer: string; item: string; nok: number } =>
              Boolean(sale),
          )
      : base.recentSales;

    byId.set(base.id, {
      ...base,
      label: readString(source.label, base.label, 80),
      location: readString(source.location, base.location, 120),
      x: readNumber(source.x, base.x, -130, 130),
      z: readNumber(source.z, base.z, -130, 130),
      owned: readBoolean(source.owned, base.owned),
      purchasePriceNok: readInt(source.purchasePriceNok, base.purchasePriceNok, 0, 9_999_999),
      footTrafficMult: readNumber(source.footTrafficMult, base.footTrafficMult, 0, 10),
      cashboxNok: readInt(source.cashboxNok, base.cashboxNok, 0, 999_999_999),
      totalRevenueNok: readInt(source.totalRevenueNok, base.totalRevenueNok, 0, 999_999_999),
      slots,
      upgrades,
      recentSales,
    });
  }

  return defaults.map((machine) => byId.get(machine.id) ?? machine);
}

function normalizeCarTuning(raw: unknown): CarTuningConfig {
  const source = isRecord(raw) ? raw : {};
  return {
    name: readString(source.name, DEFAULT_CAR_TUNING.name, 60),
    paintColor: readString(source.paintColor, DEFAULT_CAR_TUNING.paintColor, 24),
    spoiler: readEnum(source.spoiler, SPOILERS, DEFAULT_CAR_TUNING.spoiler),
    underglow: readEnum(source.underglow, UNDERGLOWS, DEFAULT_CAR_TUNING.underglow),
    rims: readEnum(source.rims, RIMS, DEFAULT_CAR_TUNING.rims),
    roofMod: readEnum(source.roofMod, ROOF_MODS, DEFAULT_CAR_TUNING.roofMod),
    engineLevel: readInt(source.engineLevel, DEFAULT_CAR_TUNING.engineLevel, 1, 4),
    turboLevel: readInt(source.turboLevel, DEFAULT_CAR_TUNING.turboLevel, 0, 3),
    tiresLevel: readInt(source.tiresLevel, DEFAULT_CAR_TUNING.tiresLevel, 1, 3),
    brakesLevel: readInt(source.brakesLevel, DEFAULT_CAR_TUNING.brakesLevel, 1, 3),
    nitrousLevel: readInt(source.nitrousLevel, DEFAULT_CAR_TUNING.nitrousLevel, 0, 3),
  };
}

function normalizeMiniGames(
  raw: unknown,
  fallback: Record<MiniGameId, MiniGameRecord>,
): Record<MiniGameId, MiniGameRecord> {
  const source = isRecord(raw) ? raw : {};
  const result = {} as Record<MiniGameId, MiniGameRecord>;
  for (const id of MINI_GAME_IDS) {
    const entry = isRecord(source[id]) ? source[id] : {};
    result[id] = {
      highScore: readInt(entry.highScore, fallback[id].highScore, 0, 9_999_999),
      plays: readInt(entry.plays, fallback[id].plays, 0, 9_999_999),
      totalNokEarned: readInt(entry.totalNokEarned, fallback[id].totalNokEarned, 0, 999_999_999),
      medal: readEnum(entry.medal, MEDALS, fallback[id].medal),
    };
  }
  return result;
}

function normalizeGeminiUsage(
  raw: unknown,
  fallback: GeminiTokenUsageStats,
): GeminiTokenUsageStats {
  const source = isRecord(raw) ? raw : {};
  return {
    calls: readInt(source.calls, fallback.calls, 0, 9_999_999),
    promptTokens: readInt(source.promptTokens, fallback.promptTokens, 0, 999_999_999),
    outputTokens: readInt(source.outputTokens, fallback.outputTokens, 0, 999_999_999),
    cacheHits: readInt(source.cacheHits, fallback.cacheHits, 0, 9_999_999),
    ecoMode: readEnum(source.ecoMode, ['flash-lite', 'hydrogen'] as const, fallback.ecoMode),
  };
}

function normalizeRomances(raw: unknown): Record<string, NpcRomanceRecord> {
  if (!isRecord(raw)) return {};
  const result: Record<string, NpcRomanceRecord> = {};
  for (const [key, value] of Object.entries(raw).slice(0, 200)) {
    if (!key || key.length > 80 || !isRecord(value)) continue;
    const npcId = readString(value.npcId, key, 80);
    if (!npcId) continue;
    result[npcId] = {
      npcId,
      affinity: readInt(value.affinity, 10, 0, 100),
      romance: readInt(value.romance, 0, 0, 100),
      tier: readEnum(value.tier, ROMANCE_TIERS, 'Stranger'),
      datesCompleted: readInt(value.datesCompleted, 0, 0, 9_999),
      giftsGiven: readInt(value.giftsGiven, 0, 0, 9_999),
      woohooCount: readInt(value.woohooCount, 0, 0, 9_999),
      lastTalkAtMs: readNumber(value.lastTalkAtMs, 0, 0, Number.MAX_SAFE_INTEGER),
    };
  }
  return result;
}

function normalizeActiveDelivery(raw: unknown): ActiveDeliveryState | null {
  if (!isRecord(raw)) return null;
  const routeRaw = isRecord(raw.route) ? raw.route : null;
  if (!routeRaw) return null;
  const route = CAMPUS_DELIVERY_ROUTES.find((candidate) => candidate.id === routeRaw.id);
  if (!route) return null;
  return {
    route,
    phase: readEnum(raw.phase, ['to_pickup', 'to_dropoff'] as const, 'to_pickup'),
    timeRemainingSec: readNumber(raw.timeRemainingSec, route.timeLimitSec, 0, 3_600),
    integrity: readNumber(raw.integrity, 100, 0, 100),
    startedAtMs: readNumber(raw.startedAtMs, Date.now(), 0, Number.MAX_SAFE_INTEGER),
  };
}

function normalizeActiveDate(raw: unknown): ActiveDateSession | null {
  if (!isRecord(raw)) return null;
  const npcId = readString(raw.npcId, '', 80);
  if (!npcId) return null;
  return {
    npcId,
    npcName: readString(raw.npcName, 'Campus Crush', 48),
    venueId: readEnum(raw.venueId, DATE_VENUE_IDS, DATE_VENUE_IDS[0]),
    chemistry: readInt(raw.chemistry, 50, 0, 100),
    step: readInt(raw.step, 0, 0, 3),
    completed: readBoolean(raw.completed, false),
  };
}

export function loadGameplayState(
  storageKey: string,
  storage?: Pick<Storage, 'getItem'> | null,
): CampusGameplayState {
  const fallback = createInitialGameplayState();
  const store = getSafeStorage(storage);
  if (!store) return fallback;
  try {
    const raw = store.getItem(`ntnu_campus_gameplay_v2_${storageKey}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return fallback;
    return {
      nok: readInt(parsed.nok, fallback.nok, 0, 999_999_999),
      totalEarnedNok: readInt(parsed.totalEarnedNok, fallback.totalEarnedNok, 0, 999_999_999),
      xp: readInt(parsed.xp, fallback.xp, 0, 999_999_999),
      level: readInt(parsed.level, fallback.level, 1, 99_999),
      inventory: normalizeInventory(parsed.inventory, fallback.inventory),
      vendingMachines: normalizeVendingMachines(parsed.vendingMachines),
      carTuning: normalizeCarTuning(parsed.carTuning),
      unlockedColors: readStringArray(parsed.unlockedColors, fallback.unlockedColors, 60, 24),
      unlockedSpoilers: readEnumArray(
        parsed.unlockedSpoilers,
        SPOILERS,
        fallback.unlockedSpoilers,
      ),
      unlockedUnderglows: readEnumArray(
        parsed.unlockedUnderglows,
        UNDERGLOWS,
        fallback.unlockedUnderglows,
      ),
      unlockedRims: readEnumArray(parsed.unlockedRims, RIMS, fallback.unlockedRims),
      unlockedRoofMods: readEnumArray(
        parsed.unlockedRoofMods,
        ROOF_MODS,
        fallback.unlockedRoofMods,
      ),
      activeDelivery: normalizeActiveDelivery(parsed.activeDelivery),
      deliveriesCompleted: readInt(
        parsed.deliveriesCompleted,
        fallback.deliveriesCompleted,
        0,
        999_999,
      ),
      romances: normalizeRomances(parsed.romances),
      activeDate: normalizeActiveDate(parsed.activeDate),
      miniGames: normalizeMiniGames(parsed.miniGames, fallback.miniGames),
      geminiUsage: normalizeGeminiUsage(parsed.geminiUsage, fallback.geminiUsage),
      afterglowUntilMs: readNumber(
        parsed.afterglowUntilMs,
        fallback.afterglowUntilMs,
        0,
        Number.MAX_SAFE_INTEGER,
      ),
    };
  } catch {
    return fallback;
  }
}

export function saveGameplayState(storageKey: string, state: CampusGameplayState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`ntnu_campus_gameplay_v2_${storageKey}`, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}
