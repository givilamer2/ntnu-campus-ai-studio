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
  loadGameplayState,
  recordMiniGameResult,
  simulateVendingSaleTick,
  startDeliveryContract,
} from './gameplayStore';
import { MBTI_VOICE_HINTS, NPC_LORE_BY_INDEX, NPC_STUDENT_LIFE, getNpcLore, getNpcStudentLife } from './npcBackstories';
import { parseNpcCommand } from './npcCommands';
import {
  applyRemoteWorldSummary,
  createInitialSimulation,
  executePlayerInteraction,
  exitIndoorBuilding,
  isOutdoorWalker,
  randomizePlayerStats,
  setNpcFollowPlayer,
  spawnHumanPlayer,
  stepSimulation,
  summonPlayerPersonalCar,
} from './campusEngine';
import {
  ARRIVAL_DROP_OFF_ROUTE,
  BIKE_ROUTE_POINTS,
  BUS_LANE_POINTS,
  CAR_EAST_LANE_POINTS,
  CAMPUS_HALF_SIZE,
  CAMPUS_NAV_NODES,
  buildCampusHitboxes,
  isPointOnRoad,
} from './campusData';
import { isWaterPoint, resolveWalkerAtPoint } from './collision';
import { buildInteriorCatalog } from './interiorCatalog';

test('world summary rejects malformed and out-of-range rows without poisoning the sim', () => {
  const sim = createInitialSimulation(778);
  const before = {
    tickCount: sim.tickCount,
    buses: sim.buses.map((bus) => ({ x: bus.x, z: bus.z })),
    cars: sim.cars.map((car) => ({ x: car.x, z: car.z })),
    bikes: sim.bikes.map((bike) => ({ x: bike.x, z: bike.z })),
    npcs: sim.npcs.map((npc) => ({ x: npc.x, z: npc.z })),
    moved: JSON.stringify(sim.movedEntities),
    deleted: [...sim.deletedEntityIds],
  };

  const malformed = JSON.stringify({
    v: 2,
    t: 'NaN',
    et: 'NaN',
    b: [['NaN', 0, 0, 0, 0, 0, []]],
    c: [[0, 'NaN', 0, 0, -1]],
    k: [[0, 0, 'NaN', 0, -1]],
    n: [['NaN', 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, '', '']],
    m: { bench_plaza_1: ['NaN', 0] },
    d: [123],
  });
  applyRemoteWorldSummary(sim, { npcSummary: malformed });

  assert.equal(sim.tickCount, before.tickCount);
  assert.deepEqual(sim.buses.map((bus) => ({ x: bus.x, z: bus.z })), before.buses);
  assert.deepEqual(sim.cars.map((car) => ({ x: car.x, z: car.z })), before.cars);
  assert.deepEqual(sim.bikes.map((bike) => ({ x: bike.x, z: bike.z })), before.bikes);
  assert.deepEqual(sim.npcs.map((npc) => ({ x: npc.x, z: npc.z })), before.npcs);
  assert.equal(JSON.stringify(sim.movedEntities), before.moved);
  assert.deepEqual(sim.deletedEntityIds, before.deleted);

  const outOfRange = JSON.stringify({
    v: 2,
    b: [[10_000, 0, 0, 0, 0, 0, []]],
    c: [[0, -10_000, 0, 0, -1]],
    k: [[0, 0, 10_000, 0, -1]],
    n: [[10_000, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, '', '']],
    m: { bench_plaza_1: [10_000, 0] },
  });
  applyRemoteWorldSummary(sim, { npcSummary: outOfRange });

  for (const entity of [...sim.buses, ...sim.cars, ...sim.bikes, ...sim.npcs]) {
    assert.ok(Number.isFinite(entity.x) && Number.isFinite(entity.z), 'entity coordinates stay finite');
    assert.ok(
      Math.abs(entity.x) <= CAMPUS_HALF_SIZE && Math.abs(entity.z) <= CAMPUS_HALF_SIZE,
      'entity coordinates stay inside campus bounds',
    );
  }
  assert.equal(JSON.stringify(sim.movedEntities), before.moved);
});

test('world summary clears moved entities only for a valid empty map', () => {
  const sim = createInitialSimulation(779);
  sim.movedEntities = { bench_plaza_1: { x: 14, z: 39 } };

  applyRemoteWorldSummary(sim, { npcSummary: JSON.stringify({ v: 2, m: {} }) });
  assert.deepEqual(sim.movedEntities, {});

  const moved = { bench_plaza_1: { x: 14, z: 39 } };
  sim.movedEntities = { ...moved };
  applyRemoteWorldSummary(sim, {
    npcSummary: JSON.stringify({ v: 2, m: { bench_plaza_1: ['NaN', 0] } }),
  });
  assert.deepEqual(sim.movedEntities, moved);
});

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

test('gameplayStore: corrupt persisted state is normalised instead of crashing', () => {
  const corrupt = {
    nok: 123,
    vendingMachines: [
      null,
      {
        id: 'vending_nmk',
        owned: 'yes',
        slots: [null, { productId: 'not-a-product', stock: 'many', priceNok: -5 }],
        upgrades: ['chiller', 'not-an-upgrade'],
        recentSales: [null, { timeLabel: 5, buyer: 'Test', item: 'Solo', nok: 'free' }],
      },
    ],
    carTuning: { name: 5, spoiler: 'rocket', engineLevel: 'max', turboLevel: 99 },
    miniGames: {
      barista_catch: null,
      fjord_surfer: { highScore: 'x', plays: -2, medal: 'Diamond' },
    },
    inventory: { solo_soda: 'many', roses: 3 },
    unlockedSpoilers: ['none', 'rocket'],
    romances: { npc_1: null, npc_2: { affinity: 'x', tier: 'Best' } },
    activeDelivery: { route: null },
    activeDate: { npcId: 5 },
    geminiUsage: { calls: 'x', ecoMode: 'max' },
  };
  const storage = {
    getItem: () => JSON.stringify(corrupt),
  } as Pick<Storage, 'getItem'>;

  const loaded = loadGameplayState('corrupt-test', storage);
  assert.equal(loaded.nok, 123);
  assert.ok(loaded.vendingMachines.every((machine) => machine && machine.slots.length === 4));
  assert.equal(loaded.vendingMachines[0].id, 'vending_ankeret');
  assert.equal(loaded.vendingMachines[1].id, 'vending_nmk');
  assert.deepEqual(loaded.vendingMachines[1].upgrades, ['chiller']);
  assert.equal(loaded.carTuning.name, DEFAULT_CAR_TUNING.name);
  assert.equal(loaded.carTuning.engineLevel, DEFAULT_CAR_TUNING.engineLevel);
  assert.equal(loaded.miniGames.barista_catch.highScore, 0);
  assert.equal(loaded.miniGames.fjord_surfer.medal, 'None');
  assert.equal(loaded.inventory.solo_soda, 2);
  assert.equal(loaded.inventory.roses, 3);
  assert.deepEqual(loaded.unlockedSpoilers, ['none']);
  assert.equal(loaded.romances.npc_2.affinity, 10);
  assert.equal(loaded.romances.npc_2.tier, 'Stranger');
  assert.equal(loaded.activeDelivery, null);
  assert.equal(loaded.activeDate, null);
  assert.equal(loaded.geminiUsage.ecoMode, 'flash-lite');
  assert.doesNotThrow(() => simulateVendingSaleTick(loaded, '12:00', 'Test'));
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

test('npcStudentLife: every NPC has a unique local life detail and signature topic', () => {
  assert.equal(NPC_STUDENT_LIFE.length, 36);
  assert.equal(new Set(NPC_STUDENT_LIFE.map((l) => l.lifeDetail)).size, 36);
  assert.equal(new Set(NPC_STUDENT_LIFE.map((l) => l.signatureTopic)).size, 36);
  assert.ok(NPC_STUDENT_LIFE.every((l) => l.hometown && l.dialect && l.lifeDetail && l.signatureTopic));
  assert.ok(NPC_STUDENT_LIFE.filter((l) => l.signatureTopic === 'kaffe').length <= 2);
  const life0 = getNpcStudentLife('npc_0');
  const life35 = getNpcStudentLife('npc_35');
  assert.notEqual(life0.lifeDetail, life35.lifeDetail);
});

test('npc commands: follow/stay phrasing and the follow target round-trip cleanly', () => {
  assert.equal(parseNpcCommand('Follow me!'), 'follow');
  assert.equal(parseNpcCommand('Can you come with me?'), 'follow');
  assert.equal(parseNpcCommand('Bli med meg'), 'follow');
  assert.equal(parseNpcCommand('Wait here'), 'stay');
  assert.equal(parseNpcCommand('Stop following me'), 'stay');
  assert.equal(parseNpcCommand('What is your favourite film?'), null);

  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Woman', 42);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_follow_test', name: 'Follower', gender: 'Woman', ...stats },
    'guest',
    false,
  );
  const npc = sim.npcs.find((n) => isOutdoorWalker(n));
  assert.ok(npc, 'Expected an outdoor NPC to follow');
  player.x = 0;
  player.z = 0;
  player.activity = 'walking';
  npc.x = 12;
  npc.z = 0;
  npc.waypoints = [];
  const before = Math.hypot(player.x - npc.x, player.z - npc.z);
  assert.equal(setNpcFollowPlayer(sim, npc.id, player.playerId), true);
  assert.equal(npc.followPlayerId, player.playerId);
  for (let i = 0; i < 8; i++) stepSimulation(sim, 0.05, 1);
  const after = Math.hypot(player.x - npc.x, player.z - npc.z);
  assert.ok(after < before, `Expected ${npc.name} to move closer (${before} -> ${after})`);
  assert.equal(setNpcFollowPlayer(sim, npc.id, null), true);
  assert.equal(npc.followPlayerId, null);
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

test('layout: roads, bus/car/bike routes, and walkway nodes stay clear of solid hitboxes', () => {
  const hitboxes = buildCampusHitboxes();

  for (const tree of hitboxes.filter((h) => h.kind === 'tree')) {
    assert.equal(
      isPointOnRoad(tree.x, tree.z, 0),
      false,
      `Tree ${tree.id} must not be planted on a road`,
    );
  }

  const sampleRoute = (
    name: string,
    points: { x: number; z: number }[],
    closed: boolean,
    radius: number,
  ) => {
    const segmentCount = closed ? points.length : points.length - 1;
    for (let i = 0; i < segmentCount; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(len / 0.6));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        const resolved = resolveWalkerAtPoint(x, z, radius, 'route-audit', hitboxes, [], [], [], [], []);
        assert.equal(
          resolved.collidedWithId,
          null,
          `${name} route at (${x.toFixed(1)}, ${z.toFixed(1)}) hits ${resolved.collidedWithId}`,
        );
      }
    }
  };

  sampleRoute('bus', BUS_LANE_POINTS, true, 1.28);
  sampleRoute('car', CAR_EAST_LANE_POINTS, true, 0.98);
  sampleRoute('arrival', ARRIVAL_DROP_OFF_ROUTE, false, 1.05);
  sampleRoute('bike', BIKE_ROUTE_POINTS, true, 0.55);

  for (const node of CAMPUS_NAV_NODES) {
    const resolved = resolveWalkerAtPoint(node.x, node.z, 0.45, 'nav-audit', hitboxes, [], [], [], [], []);
    assert.equal(
      resolved.collidedWithId,
      null,
      `Walkway node (${node.x}, ${node.z}) overlaps ${resolved.collidedWithId}`,
    );
  }

  for (const stop of hitboxes.filter((h) => h.kind === 'bus_stop')) {
    const routeStop = BUS_LANE_POINTS.find((point) => point.stopId === stop.id);
    assert.ok(routeStop, `Bus route must include ${stop.id}`);
    const distance = Math.hypot(routeStop.x - stop.x, routeStop.z - stop.z);
    assert.ok(
      distance <= 8.5,
      `${stop.id} route point is ${distance.toFixed(1)}m away, beyond the 8.5m boarding reach`,
    );
  }
});

test('movement: exiting every interior lands dry and clear of solid geometry', () => {
  const sim = createInitialSimulation(20261201);
  const stats = randomizePlayerStats('Woman', 17);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_exit_audit', name: 'Exit Audit', gender: 'Woman', ...stats },
    'guest',
    true,
  );
  const enterable = sim.hitboxes.filter(
    (h) => h.kind === 'building' || h.kind === 'house' || h.kind === 'boathouse',
  );

  for (const hb of enterable) {
    player.activity = 'inside_building';
    player.activityTargetId = hb.id;
    player.insideFloor = 0;
    player.x = hb.x;
    player.z = hb.z;

    assert.equal(exitIndoorBuilding(sim, player), true);
    assert.equal(player.activity, 'walking');
    assert.equal(isWaterPoint(player.x, player.z), false, `${hb.id} exits onto dry land`);

    const resolved = resolveWalkerAtPoint(
      player.x,
      player.z,
      0.38,
      player.playerId,
      sim.hitboxes,
      [],
      [],
      [],
      [],
      [],
    );
    assert.ok(
      Math.hypot(resolved.x - player.x, resolved.z - player.z) < 0.05,
      `${hb.id} exits into ${resolved.collidedWithId}`,
    );

    const doorDistance = Math.min(
      ...(hb.entrances || []).map((door) => Math.hypot(door.x - player.x, door.z - player.z)),
    );
    assert.ok(doorDistance < 4.5, `${hb.id} exit should stay beside a doorway (got ${doorDistance.toFixed(1)}m)`);
  }
});

test('movement: stepping off the bus on the north-west loop keeps the player beside the bus', () => {
  const sim = createInitialSimulation(4242);
  const stats = randomizePlayerStats('Man', 23);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_bus_exit', name: 'Bus Exit', gender: 'Man', ...stats },
    'guest',
    true,
  );
  const bus = sim.buses[0];
  bus.x = -105.9;
  bus.z = -73.4;
  bus.angle = 0;
  bus.routeIndex = 0;

  player.activity = 'riding_bus';
  player.activityTargetId = bus.id;
  player.x = bus.x;
  player.z = bus.z;

  const result = executePlayerInteraction(sim, player);
  assert.equal(result.performed, true);
  assert.equal(player.activity, 'walking');
  assert.equal(isWaterPoint(player.x, player.z), false);

  const distance = Math.hypot(player.x - bus.x, player.z - bus.z);
  assert.ok(distance >= 1 && distance <= 3.5, `Expected player beside bus, got ${distance.toFixed(2)}m`);
});

test('vehicles: summoned personal car points along its road lane', () => {
  const sim = createInitialSimulation(20261202);
  const stats = randomizePlayerStats('Woman', 31);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_car_heading', name: 'Car Heading', gender: 'Woman', ...stats },
    'guest',
    true,
  );
  player.activity = 'walking';
  player.x = 4;
  player.z = 36;

  const car = summonPlayerPersonalCar(sim, player, '#dc2626');
  assert.ok(car);

  let nearestDistance = Infinity;
  let nearestAngle = 0;
  for (const route of [BUS_LANE_POINTS, CAR_EAST_LANE_POINTS]) {
    for (let i = 0; i < route.length; i++) {
      const a = route[i];
      const b = route[(i + 1) % route.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((car.x - a.x) * dx + (car.z - a.z) * dz) / lenSq)) : 0;
      const distance = Math.hypot(car.x - (a.x + dx * t), car.z - (a.z + dz * t));
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestAngle = Math.atan2(dz, dx);
      }
    }
  }

  const alignment = Math.cos(car.angle) * Math.cos(nearestAngle) + Math.sin(car.angle) * Math.sin(nearestAngle);
  assert.ok(
    alignment > 0.95,
    `Summoned car heading ${car.angle.toFixed(2)} is not aligned with its lane ${nearestAngle.toFixed(2)}`,
  );
});

test('interactions: all interaction spots are dry and parked-car spots are not inside another car', () => {
  const hitboxes = buildCampusHitboxes();
  for (const hb of hitboxes.filter((h) => h.interactable)) {
    assert.equal(
      isWaterPoint(hb.interactionSpotX, hb.interactionSpotZ),
      false,
      `${hb.id} interaction spot is in the fjord`,
    );
  }

  const carHitboxes = hitboxes.filter((h) => h.kind === 'car');
  for (const car of carHitboxes) {
    const resolved = resolveWalkerAtPoint(
      car.interactionSpotX,
      car.interactionSpotZ,
      0.38,
      'spot-audit',
      carHitboxes,
      [],
      [],
      [],
      [],
      [],
    );
    assert.equal(
      resolved.collidedWithId,
      null,
      `${car.id} interaction spot overlaps ${resolved.collidedWithId}`,
    );
  }
});

test('interiors: stair and elevator graph reaches every declared floor', () => {
  const hitboxes = buildCampusHitboxes();
  const catalog = buildInteriorCatalog(hitboxes);
  const enterable = hitboxes.filter(
    (h) => h.kind === 'building' || h.kind === 'house' || h.kind === 'boathouse',
  );

  for (const hb of enterable) {
    const spec = catalog[hb.id];
    assert.ok(spec, `Missing interior spec for ${hb.id}`);

    const reachable = new Set<number>([0]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const floor of [...reachable]) {
        for (const item of spec.levels[floor]?.furniture || []) {
          if (typeof item.targetFloor === 'number' && spec.levels[item.targetFloor] && !reachable.has(item.targetFloor)) {
            reachable.add(item.targetFloor);
            changed = true;
          }
        }
      }
    }

    assert.deepEqual(
      [...reachable].sort((a, b) => a - b),
      [...spec.availableFloors].sort((a, b) => a - b),
      `${hb.id} has an unreachable floor`,
    );
  }
});
