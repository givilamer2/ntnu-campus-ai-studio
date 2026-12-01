import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_STORAGE_KEY,
  clearPlayerSession,
  loadPlayerSession,
  savePlayerSession,
} from './sessionStore';
import type { HumanPlayerState } from './types';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function fakePlayer(overrides: Partial<HumanPlayerState> = {}): HumanPlayerState {
  return {
    playerId: 'pl_session_test',
    name: 'Nora Berg',
    gender: 'Woman',
    age: 22,
    birthday: 'May 17, 2004',
    orientation: 'Straight',
    role: 'Campus Student',
    roleNo: 'NTNU-student',
    lifeGoalEn: 'Explore NTNU Ålesund',
    lifeGoalNo: 'Utforske NTNU Ålesund',
    personality: {
      mbti: 'ENFP',
      extraversion: 0.6,
      conscientiousness: 0.6,
      curiosity: 0.7,
      spontaneity: 0.5,
      dramaProneness: 0.3,
    },
    appearance: {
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
    },
    hasConfiguredLooks: true,
    hasConfiguredDiary: true,
    x: 18.2,
    z: 39.4,
    facing: 1.25,
    ...overrides,
  } as HumanPlayerState;
}

test('sessionStore: blocked localStorage access never crashes boot or saving', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const blockedWindow = {};
  Object.defineProperty(blockedWindow, 'localStorage', {
    get() {
      throw new Error('localStorage access blocked');
    },
  });
  Object.defineProperty(globalThis, 'window', {
    value: blockedWindow,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(loadPlayerSession(), null);
    assert.doesNotThrow(() => clearPlayerSession());
    assert.doesNotThrow(() => savePlayerSession(fakePlayer(), 'free'));
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, 'window', originalWindow);
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
});

test('sessionStore: persists setup-cabin progress instead of forcing it complete', () => {
  const storage = memoryStorage();
  const player = fakePlayer({ hasConfiguredLooks: false, hasConfiguredDiary: false });
  savePlayerSession(player, 'play', storage);

  const loaded = loadPlayerSession(storage);
  assert.ok(loaded);
  assert.equal(loaded.profile.hasConfiguredLooks, false);
  assert.equal(loaded.profile.hasConfiguredDiary, false);
});

test('sessionStore: older sessions without setup flags stay fully configured', () => {
  const storage = memoryStorage();
  storage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      profile: {
        playerId: 'pl_old',
        name: 'Old Session',
        appearance: {},
        personality: {},
      },
      x: 0,
      z: 0,
      facing: 0,
      lastMode: 'free',
    }),
  );

  const loaded = loadPlayerSession(storage);
  assert.ok(loaded);
  assert.equal(loaded.profile.hasConfiguredLooks, true);
  assert.equal(loaded.profile.hasConfiguredDiary, true);
});

test('sessionStore: corrupt profile fields are normalised instead of reaching the renderer', () => {
  const storage = memoryStorage();
  storage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      profile: {
        playerId: 'pl_corrupt',
        name: '  Corrupt Nora  ',
        gender: 'Alien',
        age: 'old',
        birthday: 7,
        orientation: 'Unknown',
        role: 5,
        personality: {
          mbti: 'XXXX',
          extraversion: 'high',
          curiosity: Number.POSITIVE_INFINITY,
        },
        appearance: {
          jacketColor: 42,
          heightScale: 'tall',
          fashionStyle: 'nope',
          hairStyle: 'nope',
          hasBackpack: 'yes',
        },
      },
      x: Number.POSITIVE_INFINITY,
      z: -9999,
      facing: Number.NaN,
      lastMode: 'play',
      savedAtMs: 'soon',
    }),
  );

  const loaded = loadPlayerSession(storage);
  assert.ok(loaded);
  assert.equal(loaded.profile.name, 'Corrupt Nora');
  assert.equal(loaded.profile.gender, 'Non-binary');
  assert.equal(loaded.profile.age, 22);
  assert.equal(loaded.profile.orientation, 'Straight');
  assert.equal(loaded.profile.personality.mbti, 'ENFP');
  assert.equal(loaded.profile.personality.extraversion, 0.6);
  assert.ok(Number.isFinite(loaded.profile.appearance.heightScale));
  assert.ok(loaded.profile.appearance.jacketColor.startsWith('#'));
  assert.equal(loaded.profile.appearance.fashionStyle, 'nordic_chic');
  assert.equal(loaded.x, 10.5);
  assert.equal(loaded.z, -130);
  assert.ok(Number.isFinite(loaded.facing));
  assert.equal(loaded.lastMode, 'play');
  assert.ok(Number.isFinite(loaded.savedAtMs));
});

test('sessionStore: profiles without identity are rejected and cleared cleanly', () => {
  const storage = memoryStorage();
  storage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      profile: { playerId: '', name: 'No Id', appearance: {}, personality: {} },
      x: 1,
      z: 2,
      facing: 0,
      lastMode: 'play',
    }),
  );
  assert.equal(loadPlayerSession(storage), null);

  clearPlayerSession(storage);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), null);
});
