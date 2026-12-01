import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPUS_DELIVERY_ROUTES,
  DEFAULT_CAR_TUNING,
  createInitialDrivingTelemetry,
  getGearLabel,
  shiftGear,
  stepDrivingPhysics,
} from './drivingPhysics';
import {
  addWantedHeat,
  clearWantedState,
  createInitialGtaState,
  heatToStars,
  stepGtaSystem,
} from './gtaSystem';
import {
  addNokAndXp,
  applyRomanceChange,
  computeMiniGameMedal,
  computePriceAppeal,
  createInitialGameplayState,
  getVendingDemandMultiplier,
  getVendingMaxCapacity,
  recordMiniGameResult,
  simulateVendingSaleTick,
  startDeliveryContract,
} from './gameplayStore';
import { MBTI_VOICE_HINTS, NPC_LORE_BY_INDEX, getNpcLore } from './npcBackstories';
import {
  createInitialSimulation,
  executePlayerInteraction,
  randomizePlayerStats,
  spawnHumanPlayer,
  summonPlayerPersonalCar,
} from './campusEngine';

test('drivingPhysics: automatic shifts up through gears under throttle and reverses under brake', () => {
  const tel = createInitialDrivingTelemetry('automatic');
  const tuning = { ...DEFAULT_CAR_TUNING, engineLevel: 2, turboLevel: 1 };
  let angle = 0;

  for (let i = 0; i < 120; i++) {
    const res = stepDrivingPhysics(
      tel,
      tuning,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true },
      angle,
      0.03,
    );
    angle = res.nextAngle;
  }

  assert.ok(tel.speedKmh > 40, `Expected high forward speed, got ${tel.speedKmh}`);
  assert.ok(tel.gear >= 2, `Expected automatic upshift to >=2, got ${tel.gear}`);
  assert.ok(tel.fuel < 100, 'Fuel should burn under throttle');
  assert.ok(tel.odometerMeters > 10, 'Odometer should accumulate distance');

  // Stop & reverse
  tel.speedMps = 0;
  stepDrivingPhysics(
    tel,
    tuning,
    { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false },
    angle,
    0.03,
  );
  assert.equal(tel.gear, -1);
  assert.equal(getGearLabel(tel.gear), 'R');
});

test('drivingPhysics: manual transmission respects explicit shifts and detects lugging', () => {
  const tel = createInitialDrivingTelemetry('manual');
  assert.equal(tel.gear, 1);
  shiftGear(tel, 1);
  shiftGear(tel, 1);
  shiftGear(tel, 1);
  assert.equal(tel.gear, 4);

  // Trying to launch in 4th gear from standstill should flag stalling/lugging
  stepDrivingPhysics(
    tel,
    DEFAULT_CAR_TUNING,
    { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false },
    0,
    0.03,
  );
  assert.equal(tel.stalling, true);
  assert.equal(tel.gear, 4, 'Manual mode must not auto-downshift');

  // Handbrake drift at speed produces visual driftAngle
  tel.gear = 2;
  tel.speedMps = 10;
  stepDrivingPhysics(
    tel,
    DEFAULT_CAR_TUNING,
    { throttle: 0.6, brake: 0, steer: 1, handbrake: true, boost: false },
    0,
    0.04,
  );
  assert.equal(tel.drifting, true);
  assert.ok(Math.abs(tel.driftAngle) > 0.01);
});

test('gtaSystem: heat raises wanted stars, activates patrols, and handles escape & busted', () => {
  const gta = createInitialGtaState();
  assert.equal(heatToStars(0), 0);
  assert.equal(heatToStars(160), 3);
  assert.equal(heatToStars(400), 5);

  const res = addWantedHeat(gta, 170, 'Foghorn Prank', 65, -14);
  assert.equal(res.starsChanged, true);
  assert.equal(gta.wantedStars, 3);
  assert.equal(gta.streetCred, 65);

  // Step once -> 2 patrols should activate at 3 stars
  stepGtaSystem(gta, 4, 38, 10, false, 0.05);
  assert.equal(gta.patrols.filter((p) => p.active).length, 2);

  // Hiding inside Ankeret cools heat until escaped
  let escapedEvent = 'none';
  for (let i = 0; i < 400; i++) {
    const evt = stepGtaSystem(gta, 4, 38, 0, true, 0.05);
    if (evt.event !== 'none') {
      escapedEvent = evt.event;
      assert.ok(evt.bonusNok > 0);
      break;
    }
  }
  assert.equal(escapedEvent, 'escaped');
  assert.equal(gta.wantedStars, 0);

  // Test busted when patrol pins slow player
  addWantedHeat(gta, 80, 'Borrowed Ride', 40, -10);
  gta.patrols[0].active = true;
  gta.patrols[0].x = 5;
  gta.patrols[0].z = 38;
  let bustedEvent = 'none';
  for (let i = 0; i < 120; i++) {
    const evt = stepGtaSystem(gta, 4, 38, 2, false, 0.05);
    if (evt.event === 'busted') {
      bustedEvent = evt.event;
      assert.ok(evt.fineNok > 0);
      break;
    }
  }
  assert.equal(bustedEvent, 'busted');
  clearWantedState(gta, 'free');
  assert.equal(gta.status, 'free');
});

test('gameplayStore: vending sales, upgrades, romance tiers, deliveries, and arcade medals work deterministically', () => {
  let state = createInitialGameplayState();
  const starter = state.vendingMachines[0];
  assert.equal(starter.owned, true);
  assert.equal(getVendingMaxCapacity(starter), 16);
  assert.ok(computePriceAppeal(28, 32) > computePriceAppeal(54, 32));

  // Simulate a student vending sale
  const beforeCash = starter.cashboxNok;
  const { nextState, soldNok } = simulateVendingSaleTick(state, '11:20', 'Astrid', 1.2);
  state = nextState;
  assert.ok(soldNok > 0, 'Starter owned machine should sell to students');
  assert.equal(state.vendingMachines[0].cashboxNok, beforeCash + soldNok);

  // Upgrade increases demand multiplier
  const baseMult = getVendingDemandMultiplier(state.vendingMachines[0]);
  const upgradedMachine = {
    ...state.vendingMachines[0],
    upgrades: ['chiller' as const, 'double_rack' as const],
  };
  assert.ok(getVendingDemandMultiplier(upgradedMachine) > baseMult);
  assert.equal(getVendingMaxCapacity(upgradedMachine), 28);

  // Romance progression
  state = applyRomanceChange(state, 'npc_0', 30, 40);
  assert.equal(state.romances['npc_0'].tier, 'Crush');
  state = applyRomanceChange(state, 'npc_0', 20, 35, 'Dating');
  assert.equal(state.romances['npc_0'].tier, 'Dating');

  // Delivery contract creation
  state = startDeliveryContract(state, CAMPUS_DELIVERY_ROUTES[0].id);
  assert.equal(state.activeDelivery?.phase, 'to_pickup');

  // Club Penguin mini-game scoring & medal upgrade
  assert.equal(computeMiniGameMedal('barista_catch', 500), 'Gold');
  state = recordMiniGameResult(state, 'barista_catch', 500, 225);
  assert.equal(state.miniGames.barista_catch.medal, 'Gold');
  assert.ok(state.nok > 650);

  // NOK & XP leveling
  state = addNokAndXp(state, 100, 300);
  assert.ok(state.level >= 2);
});

test('npcBackstories: all 36 NPCs have unique backstories and all 16 MBTI types have voice hints', () => {
  assert.equal(NPC_LORE_BY_INDEX.length, 36);
  assert.equal(Object.keys(MBTI_VOICE_HINTS).length, 16);
  const uniqueStories = new Set(NPC_LORE_BY_INDEX.map((l) => l.backstoryEn));
  assert.equal(uniqueStories.size, 36, 'Every NPC must have a unique backstory');
  const lore0 = getNpcLore('npc_0');
  const lore35 = getNpcLore('npc_35');
  assert.notEqual(lore0.backstoryEn, lore35.backstoryEn);
});

test('campusEngine: summonPlayerPersonalCar mounts player cleanly and exiting vehicle lands safely', () => {
  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Woman', 42);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_test_driver', name: 'Test Driver', gender: 'Woman', ...stats },
    'guest',
    false,
  );
  player.x = 4;
  player.z = 36;

  const car = summonPlayerPersonalCar(sim, player, '#dc2626');
  assert.ok(car, 'Expected personal car to be summoned');
  assert.equal(player.activity, 'driving_car');
  assert.equal(player.activityTargetId, car.id);
  assert.equal(car.drivenByPlayerId, player.playerId);

  // Exit vehicle via executePlayerInteraction
  const exitRes = executePlayerInteraction(sim, player);
  assert.equal(exitRes.performed, true);
  assert.equal(player.activity, 'walking');
  assert.equal(car.drivenByPlayerId, null);
  assert.ok(Number.isFinite(player.x) && Number.isFinite(player.z));
});

test('campusEngine: Sims click-to-walk commandPlayerWalkTo moves player to target and WASD overrides it', async () => {
  const { commandPlayerWalkTo, stepHumanPlayers } = await import('./campusEngine');
  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Man', 99);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_sims_walker', name: 'Sims Walker', gender: 'Man', ...stats },
    'guest',
    false,
  );
  player.activity = 'walking';
  player.activityTargetId = null;
  player.x = 10;
  player.z = 42;
  player.netX = 10;
  player.netZ = 42;
  player.isHumanControlled = true;

  // Click ground at (16, 44) with run=true (double-click jog)
  commandPlayerWalkTo(sim, player, 16, 44, true);
  assert.ok(player.waypoints.length >= 1);
  assert.equal(player.walkRun, true);

  // Step simulation with zero WASD input -> player walks along Sims waypoints
  for (let i = 0; i < 90; i++) {
    stepHumanPlayers(
      sim,
      0.05,
      player.playerId,
      { moveX: 0, moveZ: 0, sprint: false, jump: false, descend: false },
    );
  }
  const distToTarget = Math.hypot(player.x - 16, player.z - 44);
  assert.ok(distToTarget < 1.2, `Expected player near (16, 44), got dist=${distToTarget.toFixed(2)}`);

  // Queue another walk, then press WASD -> manual input clears waypoints immediately
  commandPlayerWalkTo(sim, player, 4, 42, false);
  assert.ok(player.waypoints.length >= 1);
  stepHumanPlayers(
    sim,
    0.05,
    player.playerId,
    { moveX: 1, moveZ: 0, sprint: false, jump: false, descend: false },
  );
  assert.equal(player.waypoints.length, 0);
});

test('sessionStore: saves, reloads, and clears player character & mode cleanly', async () => {
  const {
    savePlayerSession,
    loadPlayerSession,
    clearPlayerSession,
  } = await import('./sessionStore');
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Woman', 77);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_persist_1', name: 'Nora Berg', gender: 'Woman', ...stats },
    'guest',
    false,
  );
  player.x = 18.2;
  player.z = 39.4;
  player.facing = 1.25;

  savePlayerSession(player, 'play', mockStorage);
  const loaded = loadPlayerSession(mockStorage);
  assert.ok(loaded, 'Expected saved session to load');
  assert.equal(loaded.profile.playerId, 'pl_persist_1');
  assert.equal(loaded.profile.name, 'Nora Berg');
  assert.equal(loaded.lastMode, 'play');
  assert.ok(Math.abs(loaded.x - 18.2) < 0.01);
  assert.ok(Math.abs(loaded.z - 39.4) < 0.01);

  clearPlayerSession(mockStorage);
  assert.equal(loadPlayerSession(mockStorage), null);
});

test('campusEngine: holdNearbyNpcForChat pauses nearest NPC and turns them toward player', async () => {
  const { holdNearbyNpcForChat } = await import('./campusEngine');
  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Man', 12);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_chatter', name: 'Henrik', gender: 'Man', ...stats },
    'guest',
    false,
  );
  player.activity = 'walking';
  player.isHumanControlled = true;
  const npc = sim.npcs.find((n) => n.state === 'walking')!;
  player.x = npc.x + 2.5;
  player.z = npc.z;
  npc.pauseForPlayerTimer = 0;

  const held = holdNearbyNpcForChat(sim, player.playerId, 20);
  assert.ok(held, 'Expected nearest NPC to be paused for chat');
  assert.equal(held.id, npc.id);
  assert.ok((held.pauseForPlayerTimer ?? 0) >= 20);
});


