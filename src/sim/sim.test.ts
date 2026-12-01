import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCampusHitboxes,
  CAMPUS_HALF_SIZE,
  CAMPUS_ROADS,
  findCampusPath,
  isPointOnRoad,
  ROUNDABOUT_CENTER,
} from './campusData';
import {
  fjordShorelineX,
  isWaterPoint,
  resolveCircleVsOBB,
  resolveNpcCollisions,
} from './collision';
import {
  applyRemoteWorldSummary,
  buildFeminineCitizenAppearance,
  chooseNextGoal,
  countOutdoorWalkers,
  createInitialSimulation,
  FASHION_BY_TRAITS,
  FEMININE_HAIR_STYLES,
  formatSimTime,
  HAIR_BY_GENDER,
  isEntityMovable,
  MAX_OUTSIDE_WALKERS,
  MBTI_TYPES,
  mbtiToPersonality,
  mergeRemotePlayers,
  moveWorldEntity,
  personalityToMbti,
  placeBuiltItem,
  randomizeAppearance,
  removeBuiltItem,
  serializeWorldSummary,
  setCampusWeather,
  stepSimulation,
  syncBuiltItemsFromRemote,
  triggerCampusEvent,
  unstickAllVehicles,
} from './campusEngine';
import { BUILD_CATALOG, isValidBuildSpot } from './buildCatalog';
import { MOOD_TRANSLATIONS, presentationForGender, type NpcAiPlan } from './types';

test('OBB collision pushes circle cleanly outside rotated building footprint', () => {
  const push = resolveCircleVsOBB(1.0, 0.5, 0.5, 0, 0, 5, 3, 0.2);
  assert.ok(push !== null);
  const newX = 1.0 + push.pushX;
  const newZ = 0.5 + push.pushZ;
  const after = resolveCircleVsOBB(newX, newZ, 0.5, 0, 0, 5, 3, 0.2);
  assert.equal(after, null);
});

test('campus hitboxes cover buildings, historic houses, boathouses, boats, parked cars, vending machines, trees, benches, and bus stops', () => {
  const hitboxes = buildCampusHitboxes();
  const kinds = new Set(hitboxes.map((h) => h.kind));
  for (const required of [
    'building',
    'house',
    'boathouse',
    'boat',
    'car',
    'vending',
    'tree',
    'bench',
    'bus_stop',
    'plaza',
    'terrace',
  ] as const) {
    assert.ok(kinds.has(required), `Expected hitbox kind ${required}`);
  }
  const vendingMachines = hitboxes.filter((h) => h.kind === 'vending');
  assert.equal(vendingMachines.length, 3);
  assert.ok(hitboxes.length > 100, 'Expected rich hitbox coverage across campus');
});

test('zero buildings or historic houses clip onto any campus road', () => {
  const hitboxes = buildCampusHitboxes().filter(
    (h) => h.kind === 'building' || h.kind === 'house' || h.kind === 'vending',
  );
  for (const hb of hitboxes) {
    const cos = Math.cos(hb.angle);
    const sin = Math.sin(hb.angle);
    const sampleOffsets = [
      [0, 0],
      [hb.halfW, hb.halfD],
      [-hb.halfW, hb.halfD],
      [hb.halfW, -hb.halfD],
      [-hb.halfW, -hb.halfD],
    ];
    for (const [lx, lz] of sampleOffsets) {
      const wx = hb.x + lx * cos - lz * sin;
      const wz = hb.z + lx * sin + lz * cos;
      assert.equal(
        isPointOnRoad(wx, wz, 0),
        false,
        `Entity ${hb.id} (${hb.label}) corner (${wx.toFixed(1)}, ${wz.toFixed(1)}) must not overlap road`,
      );
    }
  }
});

test('citizens include >=35% romance, middle names, birthdays, ages, genders, Straight/diverse orientations, Yr devil mood, cyclists, and car drivers', () => {
  const sim = createInitialSimulation(20261119);
  assert.equal(sim.npcs.length, 36);

  const partnered = sim.npcs.filter((n) => n.relationshipStatus !== 'Single');
  assert.ok(
    partnered.length / sim.npcs.length >= 0.35,
    `Expected >=35% partnered citizens, got ${partnered.length}/${sim.npcs.length}`,
  );
  for (const n of partnered) {
    assert.ok(n.partnerId && n.partnerName, `Partnered citizen ${n.name} has partner info`);
    const partner = sim.npcs.find((p) => p.id === n.partnerId);
    assert.ok(partner && partner.partnerId === n.id, `Symmetric partner link for ${n.name}`);
  }

  const middleNamesCount = sim.npcs.filter((n) => n.name.split(' ').length >= 3).length;
  assert.ok(middleNamesCount >= 10, `Expected middle names on citizens, got ${middleNamesCount}`);

  const genders = new Set(sim.npcs.map((n) => n.gender));
  const orientations = new Set(sim.npcs.map((n) => n.orientation));
  assert.ok(genders.size >= 3, 'Expected diverse genders');
  assert.ok(orientations.size >= 4, 'Expected diverse orientations');
  assert.ok(orientations.has('Straight'), 'Expected Straight orientation label');
  assert.equal(
    (orientations as Set<string>).has('Heterosexual'),
    false,
    'Heterosexual must be renamed to Straight',
  );

  assert.equal(MOOD_TRANSLATIONS.Yr.shape, 'devil');
  assert.equal(MOOD_TRANSLATIONS.Inspirert.color, '#3b82f6');
  assert.equal(MOOD_TRANSLATIONS.Forelsket.color, '#f472b6');

  for (const n of sim.npcs) {
    assert.ok(n.birthday.length >= 6, `Valid birthday for ${n.name}`);
    assert.ok(n.age >= 19 && n.age <= 65, `Valid age ${n.age} for ${n.name}`);
  }

  assert.equal(sim.bikes.length, 2, 'Expected 2 active campus bicycles');
  const riders = sim.npcs.filter((n) => n.state === 'riding_bike');
  assert.equal(riders.length, 2, 'Expected 2 cyclists on campus');

  const drivers = sim.npcs.filter((n) => n.state === 'driving_car');
  assert.ok(drivers.length >= 2, 'Expected citizen car drivers');
  assert.ok(sim.cars.some((c) => c.driverId !== null), 'Cars linked to citizen drivers');

  const indoorCount = sim.npcs.filter((n) => n.state === 'inside_building').length;
  assert.ok(indoorCount >= 4, 'Expected some citizens indoors initially');
  assert.ok(
    countOutdoorWalkers(sim.npcs) <= MAX_OUTSIDE_WALKERS,
    `Outdoor walkers (${countOutdoorWalkers(sim.npcs)}) must not exceed ${MAX_OUTSIDE_WALKERS}`,
  );
});

test('buses are properly sized to 12m with 30-passenger capacity', () => {
  const sim = createInitialSimulation(42);
  assert.equal(sim.buses.length, 3);
  for (const bus of sim.buses) {
    assert.equal(bus.capacity, 30);
    assert.equal(bus.length, 12.0);
    assert.ok(bus.passengerIds.length <= 30);
  }
});

test('campus pathfinding avoids solid buildings and simulation caps outdoor walkers <= 20 across 400 ticks', () => {
  const sim = createInitialSimulation(99);
  const path = findCampusPath(-45, 55, 65, -20, sim.hitboxes);
  assert.ok(path.length >= 1, 'Expected valid walkway path across campus');

  triggerCampusEvent(sim, 'bus_arrival');

  for (let i = 0; i < 400; i++) {
    stepSimulation(sim, 0.05, 2);
  }

  assert.ok(
    countOutdoorWalkers(sim.npcs) <= MAX_OUTSIDE_WALKERS,
    `Outdoor walkers after 400 ticks (${countOutdoorWalkers(sim.npcs)}) <= ${MAX_OUTSIDE_WALKERS}`,
  );

  for (const npc of sim.npcs) {
    assert.ok(Number.isFinite(npc.x) && Number.isFinite(npc.z), `Valid coords for ${npc.id}`);
    assert.ok(Math.abs(npc.x) <= CAMPUS_HALF_SIZE, `Inside slab X for ${npc.id}`);
    assert.ok(Math.abs(npc.z) <= CAMPUS_HALF_SIZE, `Inside slab Z for ${npc.id}`);
    if (
      npc.state !== 'riding_bus' &&
      npc.state !== 'inside_building' &&
      npc.state !== 'driving_car' &&
      npc.state !== 'riding_bike'
    ) {
      assert.equal(
        isWaterPoint(npc.x, npc.z),
        false,
        `Walker ${npc.id} stayed out of fjord water (x=${npc.x}, shore=${fjordShorelineX(npc.z)})`,
      );
    }
    assert.ok(npc.thoughtNo.length > 0 && npc.thoughtEn.length > 0);
  }

  // Test collision helper keeps NPC outside Ankeret main building (33, 14)
  const testNpc = sim.npcs[15];
  testNpc.state = 'walking';
  testNpc.x = 33;
  testNpc.z = 14;
  const resolved = resolveNpcCollisions(testNpc, sim.hitboxes, sim.npcs, sim.buses);
  assert.notDeepEqual({ x: resolved.x, z: resolved.z }, { x: 33, z: 14 });
});

test('MMORPG v2 world summary syncs NPCs, 3 buses with riders, cars, bikes, moved props, and 7 weathers under 24KB', () => {
  const sim = createInitialSimulation(777);
  setCampusWeather(sim, 'aurora');
  assert.equal(sim.weather, 'aurora');
  moveWorldEntity(sim, { type: 'hitbox', id: 'bench_plaza_1' }, 14.5, 39.5);
  for (let i = 0; i < 60; i++) {
    stepSimulation(sim, 0.05, 2);
  }
  const summary = serializeWorldSummary(sim);
  assert.ok(summary.length <= 24000, `Summary length ${summary.length} must fit Firestore 24KB bound`);

  const mirror = createInitialSimulation(123);
  applyRemoteWorldSummary(mirror, {
    simMinuteOfDay: 780,
    dayCount: 3,
    weather: 'snow',
    activeEvent: 'regatta',
    npcSummary: summary,
  });
  assert.equal(formatSimTime(mirror.simMinuteOfDay), '13:00');
  assert.equal(mirror.dayCount, 3);
  assert.equal(mirror.weather, 'snow');
  assert.equal(mirror.activeEvent, 'regatta');
  assert.equal(mirror.tickCount, sim.tickCount);
  assert.equal(Math.round(mirror.buses[0].x), Math.round(sim.buses[0].x));
  assert.equal(Math.round(mirror.cars[0].x), Math.round(sim.cars[0].x));
  assert.equal(Math.round(mirror.bikes[0].x), Math.round(sim.bikes[0].x));
  assert.equal(Math.round(mirror.npcs[0].x), Math.round(sim.npcs[0].x));
  assert.deepEqual(mirror.buses[0].passengerIds, sim.buses[0].passengerIds);
  const movedBench = mirror.hitboxes.find((h) => h.id === 'bench_plaza_1');
  assert.ok(movedBench && movedBench.x === 14.5 && movedBench.z === 39.5);
});

test('19-item build mode supports all categories and everything except buildings/terraces/roundabout is movable', () => {
  const sim = createInitialSimulation(555);
  assert.equal(BUILD_CATALOG.length, 19);
  assert.equal(isEntityMovable({ type: 'hitbox', id: 'bldg_ankeret' }, sim.hitboxes), false);
  assert.equal(isEntityMovable({ type: 'hitbox', id: 'house_fogde_red' }, sim.hitboxes), false);
  assert.equal(isEntityMovable({ type: 'hitbox', id: 'roundabout_island' }, sim.hitboxes), false);
  assert.equal(isEntityMovable({ type: 'npc', id: sim.npcs[0].id }, sim.hitboxes), true);
  assert.equal(isEntityMovable({ type: 'bus', id: sim.buses[0].id }, sim.hitboxes), true);
  assert.equal(isEntityMovable({ type: 'hitbox', id: 'bench_plaza_1' }, sim.hitboxes), true);
  assert.equal(isEntityMovable({ type: 'hitbox', id: 'boat_1' }, sim.hitboxes), true);

  const baseHitboxes = sim.hitboxes.length;

  // Reject fjord water (-115, 20), inside Ankeret (33, 14), and on coastal road (-79, 12)
  assert.equal(isValidBuildSpot(-115, 20, 'bench', sim.hitboxes), false);
  assert.equal(isValidBuildSpot(33, 14, 'gazebo', sim.hitboxes), false);
  assert.equal(isValidBuildSpot(-79, 12, 'bench', sim.hitboxes), false);
  assert.equal(placeBuiltItem(sim, 'bench', -115, 20), null);

  // Place bench closely beside Ankeret's east plaza lawn (just ~1.5m past Ankeret edge)
  const closeBench = placeBuiltItem(sim, 'bench', 58, 12, 0, 'SnugBuilder');
  assert.ok(closeBench !== null, 'Allows placing bench closely outside Ankeret hitbox');
  assert.equal(removeBuiltItem(sim, closeBench.id), true);

  // Place new food_truck on open South-East campus lawn (82, 48) and move it
  const placed = placeBuiltItem(sim, 'food_truck', 82, 48, Math.PI / 4, 'Tester');
  assert.ok(placed !== null);
  assert.equal(sim.builtItems.length, 1);
  assert.equal(sim.hitboxes.length, baseHitboxes + 1);
  assert.equal(sim.hitboxes.some((h) => h.id === placed.id), true);
  assert.equal(moveWorldEntity(sim, { type: 'hitbox', id: placed.id }, 84, 52), true);
  assert.equal(placed.x, 84);
  assert.equal(placed.z, 52);

  // Duplicate placement directly on top should be blocked by moved hitbox
  assert.equal(isValidBuildSpot(84, 52, 'bench', sim.hitboxes), false);

  // Remote sync replaces builtItems & hitboxes cleanly
  syncBuiltItemsFromRemote(sim, [
    {
      id: 'build_remote_1',
      itemType: 'fountain',
      x: 75,
      z: 35,
      rotation: 0,
      builderName: 'Remote Guest',
      createdMs: Date.now(),
    },
  ]);
  assert.equal(sim.builtItems.length, 1);
  assert.equal(sim.hitboxes.some((h) => h.id === 'build_remote_1'), true);
  assert.equal(sim.hitboxes.some((h) => h.id === placed.id), false);

  // Remove cleanly
  assert.equal(removeBuiltItem(sim, 'build_remote_1'), true);
  assert.equal(sim.builtItems.length, 0);
  assert.equal(sim.hitboxes.length, baseHitboxes);
});

import { BUS_LANE_POINTS, CAR_EAST_LANE_POINTS } from './campusData';
import {
  deleteWorldEntity,
  executePlayerInteraction,
  findNearestPlayerInteractable,
  isEntityDeletable,
  randomizePlayerStats,
  sendPlayerChat,
  setPlayerHumanControl,
  sparkNpcThought,
  spawnHumanPlayer,
  stepHumanPlayers,
} from './campusEngine';

test('vehicles follow Norwegian right-hand lanes without overlapping each other', () => {
  assert.ok(BUS_LANE_POINTS.length >= 10);
  assert.ok(CAR_EAST_LANE_POINTS.length >= 10);

  const sim = createInitialSimulation(888);
  for (let i = 0; i < 320; i++) {
    stepSimulation(sim, 0.05, 2);
  }

  // Verify no two buses overlap and no car overlaps a bus
  for (let i = 0; i < sim.buses.length; i++) {
    for (let j = i + 1; j < sim.buses.length; j++) {
      const d = Math.hypot(sim.buses[i].x - sim.buses[j].x, sim.buses[i].z - sim.buses[j].z);
      assert.ok(d > 5.0, `Buses ${i} and ${j} stayed separated (d=${d.toFixed(2)})`);
    }
    for (const car of sim.cars) {
      const d = Math.hypot(sim.buses[i].x - car.x, sim.buses[i].z - car.z);
      assert.ok(d > 3.2, `Bus ${i} and car ${car.id} did not overlap (d=${d.toFixed(2)})`);
    }
  }
});

test('all buildings, historic houses, and boathouses define valid entrance doorways', () => {
  const hitboxes = buildCampusHitboxes();
  const withDoors = hitboxes.filter(
    (h) => h.kind === 'building' || h.kind === 'house' || h.kind === 'boathouse',
  );
  assert.ok(withDoors.length >= 10);
  for (const b of withDoors) {
    assert.ok(
      Array.isArray(b.entrances) && b.entrances.length >= 1,
      `Expected entrance doorway on ${b.id}`,
    );
  }
});

test('deleteWorldEntity deletes deletable entities, rejects buildings/roundabout, and syncs remotely', () => {
  const sim = createInitialSimulation(999);
  assert.equal(isEntityDeletable({ type: 'hitbox', id: 'bldg_ankeret' }, sim.hitboxes), false);
  assert.equal(isEntityDeletable({ type: 'hitbox', id: 'roundabout_island' }, sim.hitboxes), false);
  assert.equal(deleteWorldEntity(sim, { type: 'hitbox', id: 'bldg_ankeret' }), false);

  const npcId = sim.npcs[5].id;
  assert.equal(deleteWorldEntity(sim, { type: 'npc', id: npcId }), true);
  assert.equal(sim.npcs.some((n) => n.id === npcId), false);

  const benchId = 'bench_plaza_1';
  assert.equal(deleteWorldEntity(sim, { type: 'hitbox', id: benchId }), true);
  assert.equal(sim.hitboxes.some((h) => h.id === benchId), false);

  const summary = serializeWorldSummary(sim);
  const mirror = createInitialSimulation(999);
  applyRemoteWorldSummary(mirror, { npcSummary: summary });
  assert.equal(mirror.npcs.some((n) => n.id === npcId), false);
  assert.equal(mirror.hitboxes.some((h) => h.id === benchId), false);
});

test('sparkNpcThought plants thought, overrides mood, and logs a campus story', () => {
  const sim = createInitialSimulation(321);
  const npc = sim.npcs[24];
  const prevStories = sim.stories.length;

  const ok = sparkNpcThought(
    sim,
    npc.id,
    'Må ha kaffe med en gang!',
    'Need coffee immediately!',
    'Kaffetørst',
  );
  assert.equal(ok, true);
  assert.equal(npc.thoughtNo, 'Må ha kaffe med en gang!');
  assert.equal(npc.thoughtEn, 'Need coffee immediately!');
  assert.equal(npc.mood, 'Kaffetørst');
  assert.equal(sim.stories.length, prevStories + 1);
});

import {
  canExitSetupCabin,
  completeCabinLooks,
  completeCabinDiary,
  triggerCabinDeparture,
  toggleGodModeFlight,
  placeGodModeItemInFront,
  leaveMortalBody,
} from './campusEngine';

test('Play Mode supports Skogshytta cabin onboarding, car drop-off arrival, parked car commandeering, vending/door interactions, chat, and NPC takeover', () => {
  const sim = createInitialSimulation(654);
  const stats = randomizePlayerStats('Woman', 42);
  const player = spawnHumanPlayer(
    sim,
    {
      playerId: 'pl_test_1',
      name: 'Ingrid Test',
      gender: 'Woman',
      ...stats,
    },
    'guest',
    false,
  );
  // New players start inside Skogshytta woods cabin until Mirror + Diary + Green Door!
  assert.equal(player.activity, 'inside_building');
  assert.equal(player.activityTargetId, 'bldg_setup_cabin');
  assert.equal(canExitSetupCabin(player), false);

  completeCabinLooks(sim, player.playerId, { gender: 'Woman' });
  assert.equal(canExitSetupCabin(player), false);
  completeCabinDiary(sim, player.playerId, { name: 'Ingrid Test' });
  assert.equal(canExitSetupCabin(player), true);

  triggerCabinDeparture(sim, player);
  assert.equal(player.activity, 'arriving_car');

  // Step through fast arrival car drop-off from woods road to Ankeret Plaza (~3.2s)
  for (let i = 0; i < 15; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: 0, moveZ: 0, sprint: false });
  }
  assert.equal(player.activity, 'arriving_car', 'Arrival car should still be en route at 1.5 seconds');
  assert.ok(player.arrivalProgress > 0.2 && player.arrivalProgress < 0.56, 'Arrival progress should advance briskly');

  for (let i = 0; i < 40; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: 0, moveZ: 0, sprint: false });
    if (sim.players[0]?.activity !== 'arriving_car') break;
  }
  assert.equal(player.activity, 'walking');

  // Walk with manual input
  const x0 = player.x;
  const z0 = player.z;
  for (let i = 0; i < 15; i++) {
    stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 1, moveZ: 0, sprint: true });
  }
  assert.ok(Math.hypot(player.x - x0, player.z - z0) > 0.5, 'Player moved on manual input');

  // Interact with a parked car -> converts to live car and enters driving_car!
  const parkedCar = sim.hitboxes.find((h) => h.kind === 'car');
  assert.ok(parkedCar, 'Expected parked car hitbox');
  player.x = parkedCar.x;
  player.z = parkedCar.z + 1.5;
  const carPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(carPrompt && carPrompt.kind === 'drive_parked_car');
  const carRes = executePlayerInteraction(sim, player);
  assert.equal(carRes.performed, true);
  assert.equal(player.activity, 'driving_car');
  assert.ok(sim.cars.some((c) => c.id === player.activityTargetId && c.drivenByPlayerId === player.playerId));

  // Drive manually then park & exit
  const cx0 = player.x;
  for (let i = 0; i < 20; i++) {
    stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 1, sprint: false });
  }
  assert.ok(Math.hypot(player.x - cx0, player.z - player.z) >= 0);
  const exitCarPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(exitCarPrompt && exitCarPrompt.kind === 'exit_car');
  executePlayerInteraction(sim, player);
  assert.equal(player.activity, 'walking');

  // Vending interaction
  const vm = sim.hitboxes.find((h) => h.kind === 'vending');
  assert.ok(vm);
  player.x = vm.interactionSpotX;
  player.z = vm.interactionSpotZ;
  const vmPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(vmPrompt && vmPrompt.kind === 'use_vending');
  executePlayerInteraction(sim, player);
  assert.equal(player.activity, 'using_vending');

  // Building entrance interaction
  player.activity = 'walking';
  const ankeret = sim.hitboxes.find((h) => h.id === 'bldg_ankeret');
  assert.ok(ankeret && ankeret.entrances && ankeret.entrances.length > 0);
  player.x = ankeret.entrances[0].x;
  player.z = ankeret.entrances[0].z;
  const doorPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(doorPrompt && doorPrompt.kind === 'enter_building');
  executePlayerInteraction(sim, player);
  assert.equal(player.activity, 'inside_building');
  executePlayerInteraction(sim, player);
  assert.equal(player.activity, 'walking');

  // Chat
  const sent = sendPlayerChat(sim, player.playerId, 'Hei alle sammen!');
  assert.equal(sent, 'Hei alle sammen!');
  assert.equal(player.chatMessage, 'Hei alle sammen!');

  // Exit to Creator Mode -> NPC takes over; resume returns control
  setPlayerHumanControl(sim, player.playerId, false);
  assert.equal(player.isHumanControlled, false);
  assert.equal(player.activity, 'npc_takeover');

  setPlayerHumanControl(sim, player.playerId, true);
  assert.equal(player.isHumanControlled, true);
  assert.equal(player.activity, 'walking');
});

import { WARDROBE_CATEGORIES, WARDROBE_OUTFIT_CATALOG, applyOutfitToAppearance } from './wardrobeCatalog';
import { mapWmoToWeatherType, describeWmoCode } from '../services/weatherService';
import { updateHumanPlayerProfile } from './campusEngine';

test('wardrobe tent hitbox exists and 56-outfit catalog spans all 7 categories with valid styles', () => {
  const hitboxes = buildCampusHitboxes();
  const tent = hitboxes.find((h) => h.id === 'tent_wardrobe');
  assert.ok(tent && tent.kind === 'wardrobe_tent' && tent.interactable);

  assert.equal(WARDROBE_OUTFIT_CATALOG.length, 56);
  const categoriesSeen = new Set(WARDROBE_OUTFIT_CATALOG.map((o) => o.category));
  assert.equal(categoriesSeen.size, WARDROBE_CATEGORIES.length);

  const idsSeen = new Set(WARDROBE_OUTFIT_CATALOG.map((o) => o.id));
  assert.equal(idsSeen.size, 56);

  const sim = createInitialSimulation(101);
  const stats = randomizePlayerStats('Man', 11);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_wardrobe', name: 'Henrik Solberg', gender: 'Man', ...stats },
    'guest',
    true,
  );

  // Move next to wardrobe tent & interact
  player.x = tent.interactionSpotX;
  player.z = tent.interactionSpotZ;
  const prompt = findNearestPlayerInteractable(sim, player);
  assert.ok(prompt && prompt.kind === 'open_wardrobe');
  const res = executePlayerInteraction(sim, player);
  assert.equal(res.performed, true);
  assert.equal(res.action, 'open_wardrobe');

  // Equip outfit & update profile
  const outfit = WARDROBE_OUTFIT_CATALOG[20];
  const updatedApp = applyOutfitToAppearance(player.appearance, outfit);
  updateHumanPlayerProfile(sim, player.playerId, {
    name: 'Henrik Ny',
    appearance: updatedApp,
    outfitId: outfit.id,
  });
  assert.equal(player.name, 'Henrik Ny');
  assert.equal(player.outfitId, outfit.id);
  assert.equal(player.appearance.jacketColor, outfit.jacketColor);
});

test('Open-Meteo WMO mapper covers snow, rain, overcast, breeze, and clear nights', () => {
  assert.equal(mapWmoToWeatherType(73, 10, 12), 'snow');
  assert.equal(mapWmoToWeatherType(61, 14, 12), 'rain');
  assert.equal(mapWmoToWeatherType(3, 10, 12), 'overcast');
  assert.equal(mapWmoToWeatherType(1, 30, 12), 'breeze');
  assert.equal(mapWmoToWeatherType(0, 6, 23), 'sun');
  assert.equal(mapWmoToWeatherType(0, 8, 13), 'sun');
  assert.equal(describeWmoCode(45), 'Coastal fog');
});

test('Play Mode jump physics, 5-bar Sims needs refill, proximity NPC pause, and AI-only NPC chat work together', () => {
  const sim = createInitialSimulation(2026);
  const stats = randomizePlayerStats('Woman', 9);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_jump', name: 'Astrid Strand', gender: 'Woman', ...stats },
    'guest',
    true,
  );
  player.needs = { hunger: 40, energy: 45, caffeine: 30, social: 40, fun: 40, knowledge: 70, nature: 75 };

  // Jump physics rises then lands cleanly back at y=0
  stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: true });
  assert.ok(player.jumpY > 0 && player.jumpVy > 0, 'Player launched upward on jump');
  let maxJump = player.jumpY;
  for (let i = 0; i < 30; i++) {
    stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: false });
    maxJump = Math.max(maxJump, player.jumpY);
  }
  assert.ok(
    maxJump > 0.7 && maxJump < 1.1,
    `Expected compact jump arc between 0.7m and 1.1m, got ${maxJump.toFixed(2)}`,
  );
  assert.equal(player.jumpY, 0, 'Player landed back on ground');

  // Coffee refills caffeine/hunger/energy
  const plaza = sim.hitboxes.find((h) => h.kind === 'plaza')!;
  player.x = plaza.x;
  player.z = plaza.z;
  const coffeeRes = executePlayerInteraction(sim, player);
  assert.equal(coffeeRes.performed, true);
  assert.equal(player.activity, 'drinking_coffee');
  assert.ok(player.needs.caffeine >= 59);
  stepHumanPlayers(sim, 0.5, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: false });
  assert.ok(player.needs.caffeine >= 65);

  // Proximity pauses nearby walking NPC briefly so player has time to type in chat
  player.activity = 'walking';
  player.x = 64;
  player.z = 26;
  const walkers = sim.npcs.filter((n) => n.state === 'walking');
  assert.ok(walkers.length >= 2);
  const npcA = walkers[0];
  const npcB = walkers[1];
  npcA.x = player.x + 1.8;
  npcA.z = player.z;
  npcA.pauseForPlayerTimer = 0;
  npcA.playerPauseCooldown = 0;
  npcB.x = player.x - 14.0;
  npcB.z = player.z + 1.0;

  stepSimulation(sim, 0.05, 1);
  assert.ok((npcA.pauseForPlayerTimer ?? 0) >= 15.0, 'Nearby walking NPC pauses so player has time to type');
  assert.equal(npcA.pauseTargetPlayerId, player.playerId);

  npcA.x = player.x + 0.5;
  npcA.z = player.z;
  npcA.state = 'walking';
  sendPlayerChat(sim, player.playerId, 'Hey, want some coffee?');
  assert.ok((npcA.pauseForPlayerTimer ?? 0) > 0, 'Closest NPC stays paused when player chats');
  assert.equal(npcA.pauseTargetPlayerId, player.playerId);
  assert.equal(npcA.speechEn, null, 'Campus chat does not generate scripted NPC speech');
  assert.equal(npcA.speechTimer, 0, 'Campus chat does not start a scripted speech timer');
});

test('Long trips >= 12m route through walkway navigation nodes', () => {
  const hitboxes = buildCampusHitboxes();
  const path = findCampusPath(-45, 55, 65, -20, hitboxes);
  assert.ok(path.length >= 3, `Expected multi-waypoint walkway route, got ${path.length} nodes`);
});

test('All citizens use valid 16-type MBTI and mbtiToPersonality round-trips cleanly', () => {
  const sim = createInitialSimulation(2026);
  const validSet = new Set(MBTI_TYPES);
  for (const npc of sim.npcs) {
    assert.ok(npc.personality.mbti && validSet.has(npc.personality.mbti), `Valid MBTI for ${npc.name}`);
  }
  for (const code of MBTI_TYPES) {
    const p = mbtiToPersonality(code);
    assert.equal(personalityToMbti(p), code, `Round-trip MBTI failed for ${code}`);
  }
});

test('Mystic Golden Dumpling interaction sets eating_dumpling, refills needs, and signals Creator Mode unlock', () => {
  const sim = createInitialSimulation(404);
  const dumplingHb = sim.hitboxes.find((h) => h.kind === 'creator_dumpling');
  assert.ok(dumplingHb, 'Expected creator_dumpling hitbox on campus ridge');

  const stats = randomizePlayerStats('Non-binary', 55);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_dumpling', name: 'Eirik Bakke', gender: 'Non-binary', ...stats },
    'guest',
    true,
  );
  player.needs = { hunger: 30, energy: 40, caffeine: 35, social: 40, fun: 40, knowledge: 70, nature: 75 };
  player.x = dumplingHb.interactionSpotX;
  player.z = dumplingHb.interactionSpotZ;

  const prompt = findNearestPlayerInteractable(sim, player);
  assert.ok(prompt && prompt.kind === 'eat_dumpling');
  const res = executePlayerInteraction(sim, player);
  assert.equal(res.performed, true);
  assert.equal(res.action, 'eat_dumpling');
  assert.equal(player.activity, 'eating_dumpling');
  assert.ok(player.needs.hunger > 70 && player.needs.fun > 70);
});

test('Traffic anti-deadlock keeps vehicles moving across 600 ticks and unstickAllVehicles clears blocks', () => {
  const sim = createInitialSimulation(909);
  for (let i = 0; i < 600; i++) {
    stepSimulation(sim, 0.05, 2);
  }
  const movingBuses = sim.buses.filter((b) => b.speed > 0.5).length;
  const movingCars = sim.cars.filter((c) => c.speed > 0.5).length;
  assert.ok(movingBuses >= 2, `Expected buses flowing freely, got ${movingBuses}/${sim.buses.length}`);
  assert.ok(movingCars >= 3, `Expected cars flowing freely, got ${movingCars}/${sim.cars.length}`);

  sim.buses[0].blockedTimer = 5;
  sim.cars[0].blockedTimer = 5;
  unstickAllVehicles(sim);
  assert.equal(sim.buses[0].blockedTimer, 0);
  assert.equal(sim.cars[0].blockedTimer, 0);
});

test('Remote player positions smoothly interpolate instead of snapping in stepHumanPlayers', () => {
  const sim = createInitialSimulation(111);
  const stats = randomizePlayerStats('Woman', 19);
  const local = spawnHumanPlayer(
    sim,
    { playerId: 'pl_local', name: 'Local', gender: 'Woman', ...stats },
    'u1',
    true,
  );
  const remote: typeof local = {
    ...local,
    playerId: 'pl_remote',
    name: 'Remote',
    ownerUid: 'u2',
    x: 10,
    z: 10,
    netX: 10,
    netZ: 10,
    netFacing: 0,
  };
  mergeRemotePlayers(sim, [remote], local.playerId);
  assert.ok(sim.players.some((p) => p.playerId === 'pl_remote'));

  // Incoming WebSocket/RTDB update jumps target to x=16, z=10
  mergeRemotePlayers(sim, [{ ...remote, x: 16, z: 10 }], local.playerId);
  const updatedStored = sim.players.find((p) => p.playerId === 'pl_remote')!;
  assert.equal(updatedStored.netX, 16);
  assert.equal(updatedStored.x, 10, 'Display position stays smooth prior to interpolation step');

  stepHumanPlayers(sim, 0.05, local.playerId, { moveX: 0, moveZ: 0, sprint: false });
  assert.ok(updatedStored.x > 10.5 && updatedStored.x < 16, `Expected smooth lerp toward 16, got ${updatedStored.x}`);
});

test('Player character has NPC-parity fields, freezes all NPC AI while human-controlled, and resumes autonomous AI when released', () => {
  const sim = createInitialSimulation(2027);
  const stats = randomizePlayerStats('Non-binary', 33);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_ai_freeze', name: 'Maren Solvik', gender: 'Non-binary', ...stats },
    'u_ai',
    true,
  );

  // NPC-parity traits exist immediately
  assert.ok(typeof player.needs.knowledge === 'number' && typeof player.needs.nature === 'number');
  assert.ok(player.mood.length > 0 && player.relationshipStatus.length > 0);
  assert.ok(player.thoughtNo.length > 0 && player.thoughtEn.length > 0);
  assert.equal(player.isHumanControlled, true);
  assert.equal(player.activity, 'walking');
  assert.deepEqual(player.waypoints, []);

  const startX = player.x;
  const startZ = player.z;
  for (let i = 0; i < 40; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: 0, moveZ: 0, sprint: false });
  }
  // Zero autonomous wandering while human is in control
  assert.deepEqual(player.waypoints, []);
  assert.equal(player.activity, 'walking');
  assert.equal(player.x, startX);
  assert.equal(player.z, startZ);

  // Release control -> autonomous NPC takeover kicks in cleanly
  setPlayerHumanControl(sim, player.playerId, false);
  assert.equal(player.isHumanControlled, false);
  assert.equal(player.activity, 'npc_takeover');

  for (let i = 0; i < 120; i++) {
    stepHumanPlayers(sim, 0.1, null, { moveX: 0, moveZ: 0, sprint: false });
  }
  const movedDist = Math.hypot(player.x - startX, player.z - startZ);
  assert.ok(
    movedDist > 0.4 || player.waypoints.length > 0,
    `Expected autonomous NPC takeover movement after release, got movedDist=${movedDist.toFixed(2)}`,
  );
});

test('Admin-gated player moveWorldEntity and deleteWorldEntity respect allowPlayers flag', () => {
  const sim = createInitialSimulation(3030);
  const stats = randomizePlayerStats('Man', 77);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_admin_mod', name: 'Kasper Dahl', gender: 'Man', ...stats },
    'u_target',
    true,
  );
  const ref = { type: 'player' as const, id: player.playerId };

  // Non-admin cannot move or delete player entities
  assert.equal(isEntityMovable(ref, sim.hitboxes, false), false);
  assert.equal(isEntityDeletable(ref, sim.hitboxes, false), false);
  assert.equal(moveWorldEntity(sim, ref, 25, 40, false), false);
  assert.equal(deleteWorldEntity(sim, ref, false), false);

  // Admin can move and delete player entities cleanly
  assert.equal(isEntityMovable(ref, sim.hitboxes, true), true);
  assert.equal(isEntityDeletable(ref, sim.hitboxes, true), true);
  assert.equal(moveWorldEntity(sim, ref, 25, 40, true), true);
  assert.equal(player.x, 25);
  assert.equal(player.z, 40);
  assert.equal(deleteWorldEntity(sim, ref, true), true);
  assert.equal(sim.players.some((p) => p.playerId === player.playerId), false);
});

import {
  buildInteriorCatalog,
  floorCode,
  getInteriorLevel,
  localToWorld,
  pickNpcInteriorSpot,
  worldToLocal,
} from './interiorCatalog';
import {
  applyGemmaConversation,
  changeIndoorFloor,
  exitIndoorBuilding,
  filterGuestPlayersToPurge,
  getBuildingInteriorSpec,
  greetNpcFromPlayer,
  isGreetingMessage,
} from './campusEngine';

test('MazeMap interiors cover all 16 enterable buildings/houses/boathouses/cabin with B1 basements and dark matte wood floors', () => {
  const hitboxes = buildCampusHitboxes();
  const enterable = hitboxes.filter(
    (h) => h.kind === 'building' || h.kind === 'house' || h.kind === 'boathouse',
  );
  const catalog = buildInteriorCatalog(hitboxes);
  assert.equal(enterable.length, 16, 'Expected 16 enterable buildings, houses, boathouses, and Skogshytta cabin');

  const relativeLuminance = (hex: number) => {
    const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const r = toLin(((hex >> 16) & 255) / 255);
    const g = toLin(((hex >> 8) & 255) / 255);
    const b = toLin((hex & 255) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const maxChannel = (hex: number) =>
    Math.max((hex >> 16) & 255, (hex >> 8) & 255, hex & 255) / 255;

  for (const hb of enterable) {
    const spec = catalog[hb.id];
    assert.ok(spec, `Expected MazeMap interior spec for ${hb.id}`);
    assert.ok(spec.availableFloors.includes(-1), `${hb.id} must include B1 basement`);
    assert.ok(spec.availableFloors.includes(0), `${hb.id} must include 1F ground floor`);

    for (const fl of spec.availableFloors) {
      const lvl = getInteriorLevel(spec, fl);
      assert.ok(lvl.furniture.length >= 2, `Expected furnished ${floorCode(fl)} in ${hb.id}`);
      const baseLum = relativeLuminance(lvl.floorColor);
      assert.ok(
        baseLum < 0.18 && maxChannel(lvl.floorColor) < 0.55,
        `Floor ${hb.id} ${floorCode(fl)} is too bright/white (lum=${baseLum.toFixed(3)})`,
      );
      for (const z of lvl.zones) {
        const zLum = relativeLuminance(z.floorColor);
        assert.ok(
          zLum < 0.24 && maxChannel(z.floorColor) < 0.55,
          `Zone ${z.name} in ${hb.id} ${floorCode(fl)} is too bright (lum=${zLum.toFixed(3)})`,
        );
      }
    }

    // Verify local <-> world coordinate roundtrip on rotated footprints
    const w = localToWorld(hb, 3.25, -2.5);
    const l = worldToLocal(hb, w.x, w.z);
    assert.ok(Math.abs(l.lx - 3.25) < 1e-6 && Math.abs(l.lz - -2.5) < 1e-6, `Roundtrip failed for ${hb.id}`);
  }
});

test('Indoor Play Mode supports walking within wall bounds, furniture/stair interactions, B1 basement switching, and exit', () => {
  const sim = createInitialSimulation(4040);
  const ankeret = sim.hitboxes.find((h) => h.id === 'bldg_ankeret')!;
  const spec = getBuildingInteriorSpec('bldg_ankeret')!;
  assert.ok(ankeret && spec);

  const stats = randomizePlayerStats('Woman', 21);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_indoor', name: 'Nora Solberg', gender: 'Woman', ...stats },
    'u_indoor',
    true,
  );
  player.needs = { hunger: 35, energy: 45, caffeine: 30, social: 40, fun: 40, knowledge: 40, nature: 50 };

  // Walk up to Ankeret south door & enter 1F
  player.x = ankeret.entrances![0].x;
  player.z = ankeret.entrances![0].z;
  const enterPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(enterPrompt && enterPrompt.kind === 'enter_building');
  const enterRes = executePlayerInteraction(sim, player);
  assert.equal(enterRes.performed, true);
  assert.equal(player.activity, 'inside_building');
  assert.equal(player.activityTargetId, 'bldg_ankeret');
  assert.equal(player.insideFloor ?? 0, 0);

  // Walk deep north-west for 40 ticks -> stays clamped strictly within Ankeret 1F bounds
  for (let i = 0; i < 40; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: -1, moveZ: -1, sprint: true });
  }
  const loc = worldToLocal(ankeret, player.x, player.z);
  assert.ok(Math.abs(loc.lx) <= ankeret.halfW - 1.0, `Indoor X stayed inside wall: ${loc.lx}`);
  assert.ok(Math.abs(loc.lz) <= ankeret.halfD - 1.0, `Indoor Z stayed inside wall: ${loc.lz}`);

  // Stand next to Kantine Serving Line on 1F and interact with furniture
  const kantine = spec.furniture.find((f) => f.id === 'ank_kantine_counter')!;
  const spot = localToWorld(ankeret, kantine.lx, kantine.lz + kantine.halfD + 0.8);
  player.x = spot.x;
  player.z = spot.z;
  const furnPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(furnPrompt && furnPrompt.kind === 'use_furniture', `Expected furniture prompt, got ${furnPrompt?.kind}`);
  const furnRes = executePlayerInteraction(sim, player);
  assert.equal(furnRes.performed, true);
  assert.equal(player.indoorAction, 'eating');
  assert.ok(player.needs.hunger >= 70, 'Kantine furniture interaction boosted hunger');

  // Switch down to B1 Basement & interact with Basement furniture
  assert.equal(changeIndoorFloor(sim, player, -1), true);
  assert.equal(player.insideFloor, -1);
  for (let i = 0; i < 20; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: 1, moveZ: 1, sprint: false });
  }
  const b1Loc = worldToLocal(ankeret, player.x, player.z);
  assert.ok(Math.abs(b1Loc.lx) <= ankeret.halfW - 1.0, 'B1 indoor X stays inside walls');

  // Stair back up to 1F via B1 stair_up furniture
  const b1Level = getInteriorLevel(spec, -1);
  const stairUp = b1Level.furniture.find((f) => f.actionKind === 'stairs_up')!;
  const stairSpot = localToWorld(ankeret, stairUp.lx, stairUp.lz + stairUp.halfD + 0.8);
  player.x = stairSpot.x;
  player.z = stairSpot.z;
  const stairPrompt = findNearestPlayerInteractable(sim, player);
  assert.ok(stairPrompt && stairPrompt.kind === 'use_furniture');
  const stairRes = executePlayerInteraction(sim, player);
  assert.equal(stairRes.performed, true);
  assert.equal(stairRes.action, 'change_floor');
  assert.equal(player.insideFloor, 0);

  // Exit cleanly back onto campus
  const exited = exitIndoorBuilding(sim, player);
  assert.equal(exited, true);
  assert.equal(player.activity, 'walking');
  assert.equal(player.activityTargetId, null);
  assert.equal(player.insideFloor, 0);
  assert.equal(player.indoorAction, null);
});

test('Gemma 4 live dialogue, greeting-only stay behavior, guest-only purge, interior heights, road separation, and NPC anti-stuck checks', () => {
  const sim = createInitialSimulation(5050);
  const npc = sim.npcs.find((n) => n.state === 'walking')!;
  const bystander = sim.npcs.find((n) => n.id !== npc.id && n.state === 'walking')!;
  const ankeret = sim.hitboxes.find((h) => h.id === 'bldg_ankeret')!;
  const catalog = buildInteriorCatalog(sim.hitboxes);

  // Verify NPC interior spot helper supports basements explicitly
  const b1Spot = pickNpcInteriorSpot(ankeret, catalog['bldg_ankeret'], 4, -1);
  assert.equal(b1Spot.floor, -1);
  assert.equal(b1Spot.code, 'B1');

  // Verify interior levels scale with exterior building height (Lanternen 5F, NMK North 4F, Ankeret 3F, Cottages 1F)
  assert.deepEqual(catalog['bldg_lanternen_tower'].availableFloors, [-1, 0, 1, 2, 3, 4]);
  assert.deepEqual(catalog['bldg_nmk_north'].availableFloors, [-1, 0, 1, 2, 3]);
  assert.deepEqual(catalog['bldg_ankeret'].availableFloors, [-1, 0, 1, 2]);
  assert.deepEqual(catalog['house_cottage_west'].availableFloors, [-1, 0]);
  assert.deepEqual(catalog['house_cottage_east'].availableFloors, [-1, 0]);

  // Verify Say Hi action pauses target NPC & greeting detection matches Hi/Hei/Hello
  assert.equal(isGreetingMessage('Hi there!'), true);
  assert.equal(isGreetingMessage('Hei!'), true);
  assert.equal(isGreetingMessage('Nice weather today'), false);
  const greeted = greetNpcFromPlayer(
    sim,
    npc.id,
    { playerId: 'pl_greeter', x: npc.x + 2, z: npc.z },
    'Astrid Solberg',
  );
  assert.equal(greeted, true);
  assert.ok((npc.pauseForPlayerTimer ?? 0) >= 9.0);
  assert.equal(npc.pauseTargetPlayerId, 'pl_greeter');

  // Verify Gemma 4 dialogue response + bystander chime-in
  const talked = applyGemmaConversation(
    sim,
    npc.id,
    'Astrid Solberg',
    {
      replyNo: 'Hei Astrid! Bli med ned til B1 snart.',
      replyEn: 'Hi Astrid! Come join us down in B1 soon.',
      speakerMood: 'Lykkelig',
      memoryNote: 'Chatted warmly with Astrid Solberg',
      chimeInNo: 'Jeg tar med gitaren også!',
      chimeInEn: 'I am bringing the guitar too!',
      deltaAffinity: 8,
    },
    bystander.id,
  );
  assert.equal(talked, true);
  assert.equal(npc.speechNo, 'Hei Astrid! Bli med ned til B1 snart.');
  assert.equal(bystander.speechNo, 'Jeg tar med gitaren også!');
  assert.ok(npc.recentChatLog[0]?.no.includes('B1'));

  // Verify guest-only purge preserves signed-in user accounts
  const purgeTargets = filterGuestPlayersToPurge(
    [
      { playerId: 'pl_guest_1', ownerUid: 'guest', updatedMs: 1 },
      { playerId: 'pl_guest_empty', ownerUid: '', updatedMs: 2 },
      { playerId: 'pl_user_real', ownerUid: 'uid_signed_in_123', updatedMs: 3 },
      { playerId: 'pl_local_user', ownerUid: 'guest', updatedMs: 4 },
    ],
    'pl_local_user',
  );
  assert.deepEqual(
    purgeTargets.map((p) => p.playerId).sort(),
    ['pl_guest_1', 'pl_guest_empty'],
  );

  // Verify road endpoints sit cleanly outside the roundabout ring so roads do not overlap roundabout
  for (const road of CAMPUS_ROADS) {
    for (const pt of road.points) {
      const dist = Math.hypot(pt.x - ROUNDABOUT_CENTER.x, pt.z - ROUNDABOUT_CENTER.z);
      assert.ok(
        dist >= ROUNDABOUT_CENTER.outerRadius - 0.1,
        `Road ${road.id} vertex (${pt.x}, ${pt.z}) overlaps roundabout (dist=${dist.toFixed(2)})`,
      );
    }
  }

  // Verify walking NPCs make real path progress without getting permanently stuck across 400 ticks
  const simWalk = createInitialSimulation(6060);
  const initialWalkers = simWalk.npcs
    .filter((n) => n.state === 'walking')
    .slice(0, 8)
    .map((n) => ({ id: n.id, x: n.x, z: n.z }));
  for (let i = 0; i < 400; i++) {
    stepSimulation(simWalk, 0.05, 1);
  }
  let movedCount = 0;
  for (const snap of initialWalkers) {
    const after = simWalk.npcs.find((n) => n.id === snap.id)!;
    if (Math.hypot(after.x - snap.x, after.z - snap.z) > 1.0) {
      movedCount++;
    }
  }
  assert.ok(movedCount >= 5, `Expected walking NPCs to travel smoothly, only ${movedCount}/8 moved`);
});

test('Sprint jump clears higher apex than walk jump, and Golden Dumpling unlocks God Mode flight, hand-building, and leaveMortalBody', () => {
  const sim = createInitialSimulation(8080);
  const stats = randomizePlayerStats('Non-binary', 14);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_god', name: 'Odin Viken', gender: 'Non-binary', ...stats },
    'u_god',
    true,
  );

  // Compare walk jump vs sprint jump peak
  stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: true });
  let walkMax = player.jumpY;
  for (let i = 0; i < 30; i++) {
    stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: false });
    walkMax = Math.max(walkMax, player.jumpY);
  }
  assert.equal(player.jumpY, 0);

  stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 1, sprint: true, jump: true });
  let sprintMax = player.jumpY;
  for (let i = 0; i < 40; i++) {
    stepHumanPlayers(sim, 0.05, player.playerId, { moveX: 0, moveZ: 1, sprint: true, jump: false });
    sprintMax = Math.max(sprintMax, player.jumpY);
  }
  assert.ok(
    sprintMax > walkMax * 1.4 && sprintMax < 1.8,
    `Expected sprint jump (${sprintMax.toFixed(2)}) above walk jump (${walkMax.toFixed(2)}) but below 1.8m`,
  );

  // Eat Mystic Golden Dumpling -> unlocks God Mode
  const dumplingHb = sim.hitboxes.find((h) => h.kind === 'creator_dumpling')!;
  player.x = dumplingHb.interactionSpotX;
  player.z = dumplingHb.interactionSpotZ;
  player.activity = 'walking';
  const res = executePlayerInteraction(sim, player);
  assert.equal(res.performed, true);
  assert.equal(player.godModeUnlocked, true);
  assert.equal(player.godModeActive, true);

  // Flight ascends, hovers, and descends cleanly
  assert.equal(toggleGodModeFlight(player), true);
  for (let i = 0; i < 10; i++) {
    stepHumanPlayers(sim, 0.1, player.playerId, { moveX: 0, moveZ: 0, sprint: false, jump: true });
  }
  const cruiseHeight = player.jumpY;
  assert.ok(cruiseHeight > 5.0, `Expected high aerial flight altitude, got ${cruiseHeight.toFixed(2)}`);

  // Hand-place built item in front
  const prevBuilt = sim.builtItems.length;
  const placed = placeGodModeItemInFront(sim, player, 'bench', player.name);
  assert.ok(placed && sim.builtItems.length === prevBuilt + 1);
  assert.ok((player.placeSwingTimer ?? 0) > 0);

  // Leave mortal body -> releases God Mode & sets autonomous NPC takeover
  leaveMortalBody(sim, player.playerId);
  assert.equal(player.godModeActive, false);
  assert.equal(player.isFlying, false);
  assert.equal(player.isHumanControlled, false);
  assert.equal(player.activity, 'npc_takeover');
});

test('High-frequency 60Hz stepping advances player and vehicles smoothly every frame with gentle remote drift blending', () => {
  const sim = createInitialSimulation(9191);
  const stats = randomizePlayerStats('Woman', 42);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_smooth', name: 'Ingrid Vik', gender: 'Woman', ...stats },
    'u_smooth',
    true,
  );
  // Place on open plaza walkway and settle any initial overlap before measuring 60Hz steps
  player.x = 2;
  player.z = 44;
  stepHumanPlayers(sim, 1 / 60, player.playerId, { moveX: 0, moveZ: 0, sprint: false });

  const dt60 = 1 / 60;
  let zeroMoveFrames = 0;
  let prevX = player.x;
  let prevZ = player.z;
  const frameDeltas: number[] = [];

  for (let f = 0; f < 30; f++) {
    stepSimulation(sim, dt60, 1);
    stepHumanPlayers(sim, dt60, player.playerId, { moveX: 0, moveZ: 1, sprint: false });
    const d = Math.hypot(player.x - prevX, player.z - prevZ);
    frameDeltas.push(d);
    if (d < 0.005) zeroMoveFrames++;
    prevX = player.x;
    prevZ = player.z;
  }

  assert.equal(zeroMoveFrames, 0, `Expected smooth player movement on every 60Hz frame, had ${zeroMoveFrames} frozen frames`);
  const minDelta = Math.min(...frameDeltas);
  const maxDelta = Math.max(...frameDeltas);
  assert.ok(
    maxDelta - minDelta < 0.03,
    `Expected uniform per-frame step deltas at 60Hz, got min=${minDelta.toFixed(4)} max=${maxDelta.toFixed(4)}`,
  );

  // Verify gentle remote world summary blending (does not snap >30% on small drift)
  const clone = createInitialSimulation(9191);
  for (let i = 0; i < 10; i++) stepSimulation(clone, 0.05, 1);
  const summary = serializeWorldSummary(clone);
  const targetBus = sim.buses[0];
  const remoteBus = clone.buses[0];
  targetBus.x = remoteBus.x - 2.0;
  targetBus.z = remoteBus.z;
  applyRemoteWorldSummary(sim, { npcSummary: summary }, true);
  const movedFrac = (targetBus.x - (remoteBus.x - 2.0)) / 2.0;
  assert.ok(
    movedFrac > 0.15 && movedFrac <= 0.35,
    `Expected gentle remote drift correction (~0.25), got ${movedFrac.toFixed(3)}`,
  );
});

test('a bulk AI plan overrides the scripted goal and yields to live interaction', () => {
  const sim = createInitialSimulation(20261119);
  const npc = sim.npcs.find(
    (n) => n.state !== 'inside_building' && n.state !== 'riding_bus' && n.state !== 'driving_car',
  );
  assert.ok(npc, 'Expected an outdoor NPC');
  const plan: NpcAiPlan = {
    intent: 'coffee',
    targetEntityId: 'plaza_ankeret_coffee',
    willNo: 'AI-plan: kaffe ved Ankeret',
    willEn: 'AI plan: coffee at Ankeret',
    thoughtNo: 'AI-plan: trenger koffein',
    thoughtEn: 'AI plan: needs caffeine',
    mood: 'Kaffetørst',
    durationSec: 120,
    expiresAt: Date.now() + 60_000,
    generatedAt: Date.now(),
    source: 'bulk',
  };
  npc.aiPlan = plan;
  npc.pauseForPlayerTimer = 0;
  npc.aiInteractionUntil = 0;
  chooseNextGoal(npc, sim.hitboxes, sim.npcs, 'normal', () => 0.2, 7, 'sun', sim.cars, 600);
  assert.equal(npc.currentWillNo, plan.willNo);
  assert.equal(npc.thoughtNo, plan.thoughtNo);
  assert.ok(npc.thoughtTimer >= 120);
  assert.equal(npc.mood, 'Kaffetørst');
  assert.equal(npc.state, 'walking');

  // A live player conversation takes priority over the bulk plan.
  npc.aiInteractionUntil = Date.now() + 30_000;
  chooseNextGoal(npc, sim.hitboxes, sim.npcs, 'normal', () => 0.2, 8, 'sun', sim.cars, 600);
  assert.notEqual(npc.currentWillNo, plan.willNo);

  // An expired plan must not be resurrected.
  npc.aiInteractionUntil = 0;
  npc.pauseForPlayerTimer = 0;
  npc.aiPlan = {
    ...plan,
    willNo: 'EXPIRED plan will',
    willEn: 'EXPIRED plan will',
    thoughtNo: 'EXPIRED plan thought',
    thoughtEn: 'EXPIRED plan thought',
    expiresAt: Date.now() - 1,
  };
  chooseNextGoal(npc, sim.hitboxes, sim.npcs, 'normal', () => 0.2, 9, 'sun', sim.cars, 600);
  assert.notEqual(npc.currentWillNo, 'EXPIRED plan will');
});

test('weather changes keep a valid AI plan narrative instead of scripted thoughts', () => {
  const sim = createInitialSimulation(20261119);
  const idx = sim.npcs.findIndex(
    (n, i) =>
      i % 2 === 0 &&
      n.state !== 'inside_building' &&
      n.state !== 'riding_bus' &&
      n.state !== 'driving_car' &&
      n.state !== 'riding_bike',
  );
  assert.ok(idx >= 0, 'Expected an outdoor NPC at an even index');
  const npc = sim.npcs[idx];
  const plan: NpcAiPlan = {
    intent: 'fjord',
    targetEntityId: 'bench_fjord_1',
    willNo: 'AI-vil: nyte fjorden',
    willEn: 'AI will: enjoy the fjord',
    thoughtNo: 'AI-tanke: frisk luft',
    thoughtEn: 'AI thought: fresh air',
    mood: 'Koselig',
    durationSec: 120,
    expiresAt: Date.now() + 60_000,
    generatedAt: Date.now(),
    source: 'bulk',
  };
  npc.aiPlan = plan;
  npc.pauseForPlayerTimer = 0;
  npc.aiInteractionUntil = 0;
  npc.thoughtTimer = 2;
  setCampusWeather(sim, 'rain');
  assert.equal(npc.thoughtNo, plan.thoughtNo);
  assert.equal(npc.currentWillNo, plan.willNo);
  assert.ok(npc.thoughtTimer >= 120);
});

test('sparkNpcThought clears a bulk plan and starts a live-interaction window', () => {
  const sim = createInitialSimulation(654);
  const npc = sim.npcs[24];
  const plan: NpcAiPlan = {
    intent: 'study',
    targetEntityId: 'bldg_ankeret',
    willNo: 'AI-vil: studere',
    willEn: 'AI will: study',
    thoughtNo: 'AI-tanke: lese',
    thoughtEn: 'AI thought: read',
    durationSec: 120,
    expiresAt: Date.now() + 60_000,
    generatedAt: Date.now(),
    source: 'bulk',
  };
  npc.aiPlan = plan;
  npc.aiInteractionUntil = 0;
  const before = Date.now();
  const ok = sparkNpcThought(sim, npc.id, 'Spillerens tanke', 'Player thought', 'Inspirert');
  assert.equal(ok, true);
  assert.equal(npc.aiPlan, null);
  assert.ok((npc.aiInteractionUntil ?? 0) >= before + 29_000);
});

test('initial campus has no scripted NPC speech at load', () => {
  const sim = createInitialSimulation(20261119);
  assert.ok(sim.npcs.every((npc) => npc.speechNo === null && npc.speechTimer === 0));
});

test('greet_npc interaction returns the NPC action used by the AI greeting', () => {
  const sim = createInitialSimulation(20261119);
  const stats = randomizePlayerStats('Woman', 11);
  const player = spawnHumanPlayer(
    sim,
    { playerId: 'pl_greet', name: 'Greet Tester', gender: 'Woman', ...stats },
    'guest',
    true,
  );
  const npc = sim.npcs[22];
  player.activity = 'walking';
  player.x = npc.x;
  player.z = npc.z;
  const prompt = findNearestPlayerInteractable(sim, player);
  assert.equal(prompt?.kind, 'greet_npc');
  const res = executePlayerInteraction(sim, player);
  assert.equal(res.performed, true);
  assert.equal(res.action, 'greet_npc');
  assert.equal(res.npcId, npc.id);
});

test('night sleep plans enter a house and clear when morning comes', () => {
  const sim = createInitialSimulation(20261119);
  const npc = sim.npcs.find(
    (n) => n.state !== 'inside_building' && n.state !== 'riding_bus' && n.state !== 'driving_car',
  );
  assert.ok(npc);
  const plan: NpcAiPlan = {
    intent: 'sleep',
    targetEntityId: 'house_fogde_red',
    willNo: 'AI-vil: sove i Fogdegården',
    willEn: 'AI will: sleep at Fogdegården',
    thoughtNo: 'AI-tanke: god natt',
    thoughtEn: 'AI thought: good night',
    mood: 'Koselig',
    durationSec: 120,
    expiresAt: Date.now() + 60_000,
    generatedAt: Date.now(),
    source: 'bulk',
  };
  npc.aiPlan = plan;
  npc.pauseForPlayerTimer = 0;
  npc.aiInteractionUntil = 0;
  sim.simMinuteOfDay = 23 * 60;
  chooseNextGoal(npc, sim.hitboxes, sim.npcs, 'normal', () => 0.2, 7, 'sun', sim.cars, sim.simMinuteOfDay);
  assert.equal(npc.targetEntityId, 'house_fogde_red');
  assert.equal(npc.state, 'walking');

  npc.x = npc.targetX;
  npc.z = npc.targetZ;
  npc.waypoints = [];
  npc.state = 'walking';
  stepSimulation(sim, 0.05, 1);
  assert.equal(npc.state, 'inside_building');
  assert.ok(npc.stateTimer > 60 * 60, 'Sleep should hold for hours, not a short activity');

  sim.simMinuteOfDay = 7 * 60;
  chooseNextGoal(npc, sim.hitboxes, sim.npcs, 'normal', () => 0.2, 8, 'sun', sim.cars, sim.simMinuteOfDay);
  assert.equal(npc.aiPlan, null);
});

test('feminine citizen appearance is deterministic and every woman is an adult', () => {
  const first = createInitialSimulation(20261119);
  const second = createInitialSimulation(20261119);
  const womenFirst = first.npcs.filter((npc) => npc.gender === 'Woman');
  const womenSecond = second.npcs.filter((npc) => npc.gender === 'Woman');

  assert.equal(womenFirst.length, 17);
  assert.deepEqual(
    womenFirst.map((npc) => npc.appearance),
    womenSecond.map((npc) => npc.appearance),
  );

  for (const npc of womenFirst) {
    assert.ok(npc.age >= 21, `${npc.name} must stay an adult`);
    assert.equal(npc.appearance.presentation, 'feminine');
    assert.ok(FASHION_BY_TRAITS.Woman.includes(npc.appearance.fashionStyle));
    assert.ok(FEMININE_HAIR_STYLES.includes(npc.appearance.hairStyle));
    assert.equal(npc.radius, 0.36);
  }
});

test('feminine citizens get varied hair, hair colours and outfit colourways across seeds', () => {
  const hairStyles = new Set<string>();
  const hairColors = new Set<string>();
  const outfits = new Set<string>();

  for (let seed = 1; seed <= 40; seed++) {
    for (let idx = 0; idx < 36; idx++) {
      const appearance = buildFeminineCitizenAppearance(seed, idx);
      hairStyles.add(appearance.hairStyle);
      hairColors.add(appearance.hairColor);
      outfits.add(`${appearance.jacketColor}|${appearance.pantsColor}|${appearance.accentColor}`);

      assert.equal(appearance.presentation, 'feminine');
      assert.ok(FEMININE_HAIR_STYLES.includes(appearance.hairStyle));
      assert.ok(FASHION_BY_TRAITS.Woman.includes(appearance.fashionStyle));
      if (appearance.fashionStyle === 'sporty' || appearance.fashionStyle === 'streetwear') {
        assert.equal(appearance.hasSkirt, false, 'sporty/streetwear looks stay in trousers');
      }
    }
  }

  assert.ok(hairStyles.size >= 4, `expected 4+ feminine hair styles, got ${hairStyles.size}`);
  assert.ok(hairColors.size >= 4, `expected 4+ feminine hair colours, got ${hairColors.size}`);
  assert.ok(outfits.size >= 4, `expected 4+ outfit colourways, got ${outfits.size}`);
});

test('randomized player appearance stays deterministic and valid for every gender', () => {
  for (const gender of ['Woman', 'Man', 'Non-binary'] as const) {
    const first = randomizeAppearance(gender, 12345);
    const second = randomizeAppearance(gender, 12345);
    assert.deepEqual(first, second);
    assert.equal(first.presentation, presentationForGender(gender));
    assert.ok(FASHION_BY_TRAITS[gender].includes(first.fashionStyle));
    assert.ok(HAIR_BY_GENDER[gender].includes(first.hairStyle));
  }
});

test('male and non-binary citizens keep their legacy looks with neutral presentation', () => {
  const sim = createInitialSimulation(20261119);
  const men = sim.npcs.filter((npc) => npc.gender === 'Man');
  const nonBinary = sim.npcs.filter((npc) => npc.gender === 'Non-binary');

  for (const npc of [...men, ...nonBinary]) {
    assert.equal(npc.appearance.presentation, 'neutral');
    assert.ok(FASHION_BY_TRAITS[npc.gender].includes(npc.appearance.fashionStyle));
    assert.ok(HAIR_BY_GENDER[npc.gender].includes(npc.appearance.hairStyle));
  }

  // Exact legacy values for Mikkel (index 1): no accidental male restyle.
  const mikkel = sim.npcs[1];
  assert.equal(mikkel.gender, 'Man');
  assert.equal(mikkel.appearance.fashionStyle, 'nordic_chic');
  assert.equal(mikkel.appearance.hairStyle, 'beanie');
  assert.equal(mikkel.appearance.jacketColor, '#2d6a8e');
  assert.equal(mikkel.appearance.pantsColor, '#334155');
  assert.equal(mikkel.appearance.hairColor, '#9c4221');
  assert.equal(mikkel.appearance.skinColor, '#d9a180');
  assert.equal(mikkel.appearance.accentColor, '#ec4899');
  assert.equal(mikkel.appearance.presentation, 'neutral');
});
