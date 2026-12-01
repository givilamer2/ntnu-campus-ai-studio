import type {
  FashionStyle,
  GenderIdentity,
  HairStyle,
  HumanPlayerProfile,
  HumanPlayerState,
  MbtiType,
  NpcAppearance,
  NpcPresentation,
  PersonalityTraits,
  SexualOrientation,
} from './types';
import { presentationForGender } from './types';

export const SESSION_STORAGE_KEY = 'ntnu_campus_session_v1';

export interface SavedCampusSession {
  version: 1;
  profile: HumanPlayerProfile;
  x: number;
  z: number;
  facing: number;
  lastMode: 'free' | 'play';
  savedAtMs: number;
}

const GENDERS: readonly GenderIdentity[] = ['Woman', 'Man', 'Non-binary'];
const ORIENTATIONS: readonly SexualOrientation[] = [
  'Straight',
  'Bisexual',
  'Gay',
  'Lesbian',
  'Pansexual',
  'Asexual',
];
const MBTI_TYPES: readonly MbtiType[] = [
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
const FASHION_STYLES: readonly FashionStyle[] = [
  'nordic_chic',
  'sporty',
  'cozy_knit',
  'streetwear',
  'arts_alt',
  'classic_blazer',
];
const HAIR_STYLES: readonly HairStyle[] = [
  'short',
  'bob',
  'long',
  'ponytail',
  'curly',
  'beanie',
  'layered_long',
  'wavy_bob',
  'braid',
  'bun',
];
const PRESENTATIONS: readonly NpcPresentation[] = ['feminine', 'neutral'];

const DEFAULT_PERSONALITY: PersonalityTraits = {
  mbti: 'ENFP',
  extraversion: 0.6,
  conscientiousness: 0.6,
  curiosity: 0.7,
  spontaneity: 0.5,
  dramaProneness: 0.3,
};

const DEFAULT_APPEARANCE: NpcAppearance = {
  jacketColor: '#2c8e99',
  pantsColor: '#1e293b',
  hairColor: '#4a3525',
  skinColor: '#f2c9ac',
  accentColor: '#f59e0b',
  hasBackpack: true,
  hasBeanie: false,
  hasScarf: false,
  hasSkirt: false,
  fashionStyle: 'nordic_chic',
  hairStyle: 'short',
  heightScale: 1,
  presentation: 'neutral',
};

function getSafeStorage(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    // Accessing localStorage itself throws in some privacy/sandbox contexts.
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

function readRequiredString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed || null;
}

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function readColor(value: unknown, fallback: string): string {
  return readString(value, fallback, 16);
}

function normalizeSavedProfile(raw: unknown): HumanPlayerProfile | null {
  if (!isRecord(raw)) return null;

  const playerId = readRequiredString(raw.playerId, 80);
  const name = readRequiredString(raw.name, 48);
  if (!playerId || !name) return null;

  const personalityRaw = isRecord(raw.personality) ? raw.personality : {};
  const appearanceRaw = isRecord(raw.appearance) ? raw.appearance : {};
  const gender = readEnum(raw.gender, GENDERS, 'Non-binary');

  return {
    playerId,
    name,
    gender,
    age: Math.round(readNumber(raw.age, 22, 18, 99)),
    birthday: readString(raw.birthday, 'May 17, 2004', 32),
    orientation: readEnum(raw.orientation, ORIENTATIONS, 'Straight'),
    role: readString(raw.role, 'Campus Student', 60),
    roleNo: readString(raw.roleNo, 'NTNU-student', 60),
    lifeGoalEn: readString(raw.lifeGoalEn, 'Explore NTNU Ålesund', 120),
    lifeGoalNo: readString(raw.lifeGoalNo, 'Utforske NTNU Ålesund', 120),
    personality: {
      mbti: readEnum(personalityRaw.mbti, MBTI_TYPES, DEFAULT_PERSONALITY.mbti),
      extraversion: readNumber(
        personalityRaw.extraversion,
        DEFAULT_PERSONALITY.extraversion,
        0,
        1,
      ),
      conscientiousness: readNumber(
        personalityRaw.conscientiousness,
        DEFAULT_PERSONALITY.conscientiousness,
        0,
        1,
      ),
      curiosity: readNumber(personalityRaw.curiosity, DEFAULT_PERSONALITY.curiosity, 0, 1),
      spontaneity: readNumber(
        personalityRaw.spontaneity,
        DEFAULT_PERSONALITY.spontaneity,
        0,
        1,
      ),
      dramaProneness: readNumber(
        personalityRaw.dramaProneness,
        DEFAULT_PERSONALITY.dramaProneness,
        0,
        1,
      ),
    },
    appearance: {
      jacketColor: readColor(appearanceRaw.jacketColor, DEFAULT_APPEARANCE.jacketColor),
      pantsColor: readColor(appearanceRaw.pantsColor, DEFAULT_APPEARANCE.pantsColor),
      hairColor: readColor(appearanceRaw.hairColor, DEFAULT_APPEARANCE.hairColor),
      skinColor: readColor(appearanceRaw.skinColor, DEFAULT_APPEARANCE.skinColor),
      accentColor: readColor(appearanceRaw.accentColor, DEFAULT_APPEARANCE.accentColor),
      hasBackpack: readBoolean(appearanceRaw.hasBackpack, DEFAULT_APPEARANCE.hasBackpack),
      hasBeanie: readBoolean(appearanceRaw.hasBeanie, DEFAULT_APPEARANCE.hasBeanie),
      hasScarf: readBoolean(appearanceRaw.hasScarf, DEFAULT_APPEARANCE.hasScarf),
      hasSkirt: readBoolean(appearanceRaw.hasSkirt, DEFAULT_APPEARANCE.hasSkirt),
      fashionStyle: readEnum(
        appearanceRaw.fashionStyle,
        FASHION_STYLES,
        DEFAULT_APPEARANCE.fashionStyle,
      ),
      hairStyle: readEnum(appearanceRaw.hairStyle, HAIR_STYLES, DEFAULT_APPEARANCE.hairStyle),
      presentation: readEnum(
        appearanceRaw.presentation,
        PRESENTATIONS,
        presentationForGender(gender),
      ),
      heightScale: readNumber(
        appearanceRaw.heightScale,
        DEFAULT_APPEARANCE.heightScale,
        0.7,
        1.3,
      ),
    },
    outfitId:
      typeof raw.outfitId === 'string' && raw.outfitId.trim()
        ? raw.outfitId.trim().slice(0, 48)
        : undefined,
    // Sessions saved before these flags existed should keep the old behaviour
    // (fully configured) instead of trapping the player in the setup cabin.
    hasConfiguredLooks: readBoolean(raw.hasConfiguredLooks, true),
    hasConfiguredDiary: readBoolean(raw.hasConfiguredDiary, true),
  };
}

export function extractProfileFromPlayer(player: HumanPlayerState): HumanPlayerProfile {
  return {
    playerId: player.playerId,
    name: player.name,
    gender: player.gender,
    age: player.age,
    birthday: player.birthday,
    orientation: player.orientation,
    role: player.role,
    roleNo: player.roleNo,
    lifeGoalEn: player.lifeGoalEn,
    lifeGoalNo: player.lifeGoalNo,
    personality: { ...player.personality },
    appearance: { ...player.appearance },
    outfitId: player.outfitId,
    hasConfiguredLooks: Boolean(player.hasConfiguredLooks),
    hasConfiguredDiary: Boolean(player.hasConfiguredDiary),
  };
}

export function savePlayerSession(
  player: HumanPlayerState,
  lastMode: 'free' | 'play',
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): SavedCampusSession | null {
  const store = getSafeStorage(storage);
  const session: SavedCampusSession = {
    version: 1,
    profile: extractProfileFromPlayer(player),
    x: Number.isFinite(player.x) ? player.x : 10.5,
    z: Number.isFinite(player.z) ? player.z : 42.5,
    facing: Number.isFinite(player.facing) ? player.facing : Math.PI,
    lastMode,
    savedAtMs: Date.now(),
  };
  if (!store) return session;
  try {
    store.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota / private browsing errors
  }
  return session;
}

export function loadPlayerSession(
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): SavedCampusSession | null {
  const store = getSafeStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      profile?: unknown;
      x?: unknown;
      z?: unknown;
      facing?: unknown;
      lastMode?: unknown;
      savedAtMs?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return null;
    }
    const profile = normalizeSavedProfile(parsed.profile);
    if (!profile) return null;
    return {
      version: 1,
      profile,
      x: readNumber(parsed.x, 10.5, -130, 130),
      z: readNumber(parsed.z, 42.5, -130, 130),
      facing: readNumber(parsed.facing, Math.PI, -7, 7),
      lastMode: parsed.lastMode === 'play' ? 'play' : 'free',
      savedAtMs:
        typeof parsed.savedAtMs === 'number' && Number.isFinite(parsed.savedAtMs)
          ? parsed.savedAtMs
          : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearPlayerSession(
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
