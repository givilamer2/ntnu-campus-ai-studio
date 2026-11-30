import type { HumanPlayerProfile, HumanPlayerState } from './types';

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

function getSafeStorage(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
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
    const parsed = JSON.parse(raw) as Partial<SavedCampusSession>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.profile ||
      typeof parsed.profile.playerId !== 'string' ||
      !parsed.profile.playerId ||
      typeof parsed.profile.name !== 'string' ||
      !parsed.profile.name.trim() ||
      !parsed.profile.appearance ||
      !parsed.profile.personality
    ) {
      return null;
    }
    return {
      version: 1,
      profile: parsed.profile,
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : 10.5,
      z: typeof parsed.z === 'number' && Number.isFinite(parsed.z) ? parsed.z : 42.5,
      facing: typeof parsed.facing === 'number' && Number.isFinite(parsed.facing) ? parsed.facing : Math.PI,
      lastMode: parsed.lastMode === 'play' ? 'play' : 'free',
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : Date.now(),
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
