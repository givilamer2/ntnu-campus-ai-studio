import type { EntityHitbox, HumanPlayerState, PlayerNeeds } from './types';

export const FLOOR_HEIGHT_M = 3.6;

export type FurnitureKind =
  | 'kantine_counter'
  | 'dining_table'
  | 'coffee_bar'
  | 'bookshelf'
  | 'study_desk'
  | 'auditorium_lectern'
  | 'auditorium_row'
  | 'bridge_sim'
  | 'rov_tank'
  | 'robotics_bench'
  | 'nursing_bed'
  | 'treadmill'
  | 'lounge_sofa'
  | 'fireplace_hearth'
  | 'kayak_rack'
  | 'whiteboard'
  | 'atrium_desk'
  | 'plant_planter'
  | 'stair_up'
  | 'stair_down'
  | 'elevator'
  | 'server_rack'
  | 'pool_table'
  | 'band_stage'
  | 'cabin_mirror'
  | 'cabin_diary'
  | 'cabin_exit_door';

export type IndoorActionKind =
  | 'sitting'
  | 'studying'
  | 'eating'
  | 'coffee'
  | 'sim_bridge'
  | 'workout'
  | 'lab'
  | 'lounge'
  | 'stairs_up'
  | 'stairs_down'
  | 'mirror'
  | 'diary'
  | 'cabin_door';

export type InteriorFloorTextureKind = 'wood' | 'slate' | 'concrete';

export interface InteriorFurnitureItem {
  id: string;
  kind: FurnitureKind;
  label: string;
  actionLabel: string;
  thoughtNo: string;
  thoughtEn: string;
  actionKind: IndoorActionKind;
  lx: number; // local X relative to building center
  lz: number; // local Z relative to building center
  halfW: number;
  halfD: number;
  rotY?: number;
  solid: boolean;
  interactable: boolean;
  targetFloor?: number; // For stair_up / stair_down / elevator
  needsBoost?: Partial<PlayerNeeds>;
}

export interface InteriorZone {
  id: string;
  name: string;
  nameNo: string;
  lx: number;
  lz: number;
  w: number;
  d: number;
  floorColor: number;
}

export interface InteriorLevelSpec {
  level: number; // -1 = B1 (Basement), 0 = 1F, 1 = 2F, 2 = 3F
  code: string;
  name: string;
  nameNo: string;
  floorColor: number;
  wallColor: number;
  floorTexture: InteriorFloorTextureKind;
  zones: InteriorZone[];
  furniture: InteriorFurnitureItem[];
}

export interface BuildingInteriorSpec {
  buildingId: string;
  title: string;
  subtitleNo: string;
  floorColor: number;
  wallColor: number;
  accentColor: number;
  entryLocalX: number;
  entryLocalZ: number;
  exitDoors: { id: string; label: string; lx: number; lz: number }[];
  zones: InteriorZone[];
  furniture: InteriorFurnitureItem[];
  levels: Record<number, InteriorLevelSpec>;
  availableFloors: number[];
}

export function floorCode(level: number): string {
  if (level < 0) return `B${Math.abs(level)}`;
  return `${level + 1}F`;
}

export function floorTitle(level: number): string {
  if (level === -1) return 'B1 · Basement';
  if (level === 0) return '1F · Ground';
  return `${level + 1}F · Level ${level + 1}`;
}

export function getInteriorLevel(spec: BuildingInteriorSpec, floor = 0): InteriorLevelSpec {
  if (spec.levels[floor]) return spec.levels[floor];
  if (spec.levels[0]) return spec.levels[0];
  const firstKey = spec.availableFloors[0] ?? 0;
  return (
    spec.levels[firstKey] || {
      level: 0,
      code: '1F',
      name: spec.title,
      nameNo: spec.subtitleNo,
      floorColor: 0x4e3927,
      wallColor: spec.wallColor,
      floorTexture: 'wood',
      zones: spec.zones,
      furniture: spec.furniture,
    }
  );
}

export function worldToLocal(
  hb: Pick<EntityHitbox, 'x' | 'z' | 'angle'>,
  wx: number,
  wz: number,
): { lx: number; lz: number } {
  const cos = Math.cos(-hb.angle);
  const sin = Math.sin(-hb.angle);
  const dx = wx - hb.x;
  const dz = wz - hb.z;
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

export function localToWorld(
  hb: Pick<EntityHitbox, 'x' | 'z' | 'angle'>,
  lx: number,
  lz: number,
): { x: number; z: number } {
  const cos = Math.cos(hb.angle);
  const sin = Math.sin(hb.angle);
  return {
    x: hb.x + lx * cos - lz * sin,
    z: hb.z + lx * sin + lz * cos,
  };
}

function buildExitDoors(hb: EntityHitbox): { id: string; label: string; lx: number; lz: number }[] {
  const doors: { id: string; label: string; lx: number; lz: number }[] = [];
  const list = hb.entrances || [];
  for (let i = 0; i < list.length; i++) {
    const ent = list[i];
    const loc = worldToLocal(hb, ent.x, ent.z);
    const inwardX = Math.max(-hb.halfW + 1.6, Math.min(hb.halfW - 1.6, loc.lx * 0.86));
    const inwardZ = Math.max(-hb.halfD + 1.6, Math.min(hb.halfD - 1.6, loc.lz * 0.86));
    doors.push({
      id: `exit_${hb.id}_${i}`,
      label: ent.label ? `Exit via ${ent.label}` : `Exit ${hb.labelNo}`,
      lx: Math.round(inwardX * 10) / 10,
      lz: Math.round(inwardZ * 10) / 10,
    });
  }
  if (doors.length === 0) {
    doors.push({
      id: `exit_${hb.id}_0`,
      label: `Exit ${hb.labelNo}`,
      lx: 0,
      lz: Math.max(1, hb.halfD - 2.0),
    });
  }
  return doors;
}

function stairItem(
  id: string,
  direction: 'up' | 'down',
  targetFloor: number,
  lx: number,
  lz: number,
  useElevator = false,
): InteriorFurnitureItem {
  const code = floorCode(targetFloor);
  if (direction === 'up') {
    return {
      id,
      kind: useElevator ? 'elevator' : 'stair_up',
      label: useElevator ? `Glass Elevator → ${code}` : `Stairwell Up → ${code}`,
      actionLabel: `Go Up to ${code}`,
      thoughtNo: `Tar trappa opp til ${code}!`,
      thoughtEn: `Heading up to ${code}!`,
      actionKind: 'stairs_up',
      targetFloor,
      lx,
      lz,
      halfW: useElevator ? 1.15 : 1.35,
      halfD: useElevator ? 1.15 : 1.6,
      solid: false,
      interactable: true,
    };
  }
  return {
    id,
    kind: useElevator ? 'elevator' : 'stair_down',
    label: useElevator ? `Glass Elevator → ${code}` : `Stairwell Down → ${code}`,
    actionLabel: targetFloor < 0 ? `Go Down to Basement (${code})` : `Go Down to ${code}`,
    thoughtNo: targetFloor < 0 ? `Går ned i kjelleren (${code})!` : `Går ned til ${code}!`,
    thoughtEn: targetFloor < 0 ? `Heading down into Basement (${code})!` : `Going down to ${code}!`,
    actionKind: 'stairs_down',
    targetFloor,
    lx,
    lz,
    halfW: useElevator ? 1.15 : 1.35,
    halfD: useElevator ? 1.15 : 1.6,
    solid: false,
    interactable: true,
  };
}

/**
 * Generates multi-level MazeMap-inspired NTNU Ålesund interiors (including Basements B1, 1F, 2F, 3F)
 * with low-glare, matte Nordic stone, oak, and concrete floors.
 */
export function buildInteriorCatalog(hitboxes: EntityHitbox[]): Record<string, BuildingInteriorSpec> {
  const map: Record<string, BuildingInteriorSpec> = {};
  const byId = new Map(hitboxes.map((h) => [h.id, h]));

  const mk = (
    id: string,
    opts: {
      title: string;
      subtitleNo: string;
      accentColor: number;
      entryLocalX?: number;
      entryLocalZ?: number;
      levels: InteriorLevelSpec[];
    },
  ) => {
    const hb = byId.get(id);
    if (!hb) return;
    const exitDoors = buildExitDoors(hb);
    const primaryDoor = exitDoors[0];
    const spawnX = opts.entryLocalX ?? primaryDoor.lx * 0.82;
    const spawnZ = opts.entryLocalZ ?? primaryDoor.lz * 0.82;

    const levelsRecord: Record<number, InteriorLevelSpec> = {};
    for (const lvl of opts.levels) {
      levelsRecord[lvl.level] = lvl;
    }
    const availableFloors = opts.levels.map((l) => l.level).sort((a, b) => a - b);
    const ground = levelsRecord[0] || opts.levels[0];

    map[id] = {
      buildingId: id,
      title: opts.title,
      subtitleNo: opts.subtitleNo,
      floorColor: ground.floorColor,
      wallColor: ground.wallColor,
      accentColor: opts.accentColor,
      entryLocalX: spawnX,
      entryLocalZ: spawnZ,
      exitDoors,
      zones: ground.zones,
      furniture: ground.furniture,
      levels: levelsRecord,
      availableFloors,
    };
  };

  // =========================================================================
  // 1. ANKERET HOVEDBYGG (B1 Bunker'n Pub + Makerspace, 1F Vrimla/Kantine/Bib, 2F Lesesal, 3F Sky Gallery)
  // =========================================================================
  mk('bldg_ankeret', {
    title: 'Ankeret · Bunker’n, Vrimla, Bibliotek & Sky Gallery',
    subtitleNo: 'B1 Bunker’n · 1F Vrimla · 2F Lesesal · 3F Utsikt',
    accentColor: 0x0284c7,
    entryLocalX: 0,
    entryLocalZ: 15.5,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: "Bunker'n Student Pub & Makerspace",
        nameNo: 'U1 Bunker’n & Skaperverksted',
        floorColor: 0x2c333d,
        wallColor: 0x5c6673,
        floorTexture: 'concrete',
        zones: [
          { id: 'bunkern', name: "Bunker'n Studentbar", nameNo: 'Bunker’n Bar', lx: -9, lz: 4, w: 22, d: 28, floorColor: 0x3b2c2a },
          { id: 'makerspace', name: 'Student Makerspace', nameNo: 'Skaperverksted', lx: 11, lz: 2, w: 18, d: 28, floorColor: 0x2d3744 },
          { id: 'vault_archive', name: 'Basement Book Archive', nameNo: 'Magasin', lx: 0, lz: -14, w: 36, d: 9, floorColor: 0x343c47 },
        ],
        furniture: [
          stairItem('ank_b1_up', 'up', 0, 5.2, 13.5, true),
          {
            id: 'ank_b1_bar',
            kind: 'coffee_bar',
            label: "Bunker'n Tap & Toast Counter",
            actionLabel: 'Order Studentbar Burger & Soda',
            thoughtNo: 'Fredagsstemning nede i Bunker’n kjellerpub!',
            thoughtEn: "Friday vibes down in Bunker'n basement pub!",
            actionKind: 'eating',
            lx: -14.5,
            lz: -4.0,
            halfW: 2.3,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { hunger: 32, fun: 24, social: 20 },
          },
          {
            id: 'ank_b1_pool',
            kind: 'pool_table',
            label: "Bunker'n Billiards Table",
            actionLabel: 'Play Basement Pool',
            thoughtNo: 'Setter sort 8-ball i kjelleren!',
            thoughtEn: "Sinking an 8-ball shot in Bunker'n!",
            actionKind: 'lounge',
            lx: -9.0,
            lz: 6.5,
            halfW: 2.1,
            halfD: 1.2,
            solid: true,
            interactable: true,
            needsBoost: { fun: 28, social: 20 },
          },
          {
            id: 'ank_b1_sofa',
            kind: 'lounge_sofa',
            label: 'Underground Chesterfield Lounge',
            actionLabel: 'Hang Out in Bunker Lounge',
            thoughtNo: 'Koselig kjellerprat i Bunker’n.',
            thoughtEn: "Cozy late-afternoon hangout in Bunker'n.",
            actionKind: 'lounge',
            lx: -14.5,
            lz: 12.5,
            halfW: 2.0,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { energy: 22, social: 18 },
          },
          {
            id: 'ank_b1_maker',
            kind: 'robotics_bench',
            label: 'Hackerspace Soldering & Laser Bench',
            actionLabel: 'Tinker in Basement Makerspace',
            thoughtNo: 'Laser-kutter modellbåt i kjellerverkstedet!',
            thoughtEn: 'Laser-cutting prototype parts in the basement shop!',
            actionKind: 'lab',
            lx: 12.5,
            lz: 2.0,
            halfW: 2.3,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26, fun: 22 },
          },
          {
            id: 'ank_b1_archive',
            kind: 'bookshelf',
            label: 'Basement Rare Maritime Archive',
            actionLabel: 'Inspect Archive Blueprints',
            thoughtNo: 'Blir imponert av gamle skipstegninger fra Sunnmøre.',
            thoughtEn: 'Inspecting historic Sunnmøre hull blueprints in the vault!',
            actionKind: 'studying',
            lx: 0,
            lz: -14.2,
            halfW: 4.0,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: 'Vrimla Atrium, SiT Kantine & Biblioteket',
        nameNo: '1F Vrimla · Kantine · Bibliotek · B116',
        floorColor: 0x4c4237,
        wallColor: 0x9aa3af,
        floorTexture: 'wood',
        zones: [
          { id: 'vrimla', name: 'Vrimla Atrium', nameNo: 'Vrimla', lx: 0, lz: 4, w: 18, d: 18, floorColor: 0x614b37 },
          { id: 'kantine', name: 'Ankeret Kantine', nameNo: 'Kantine', lx: -13.5, lz: 5, w: 14, d: 22, floorColor: 0x6b533b },
          { id: 'bib', name: 'NTNU Biblioteket', nameNo: 'Biblioteket', lx: 13.5, lz: 3, w: 14, d: 24, floorColor: 0x3b4856 },
          { id: 'brosundet', name: 'Brosundet / B116 Auditorium', nameNo: 'B116 Brosundet', lx: 0, lz: -12.5, w: 34, d: 13, floorColor: 0x363d4a },
        ],
        furniture: [
          stairItem('ank_1f_down', 'down', -1, 5.2, 13.5, true),
          stairItem('ank_1f_up', 'up', 1, -5.2, 14.5, false),
          {
            id: 'ank_atrium_desk',
            kind: 'atrium_desk',
            label: 'Vrimla Service Desk',
            actionLabel: 'Check Campus Events Info',
            thoughtNo: 'Sjekker dagens timeplan i Vrimla!',
            thoughtEn: 'Checking MazeMap & today’s campus events in Vrimla!',
            actionKind: 'lounge',
            lx: 0,
            lz: 7.5,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { social: 14, knowledge: 10 },
          },
          {
            id: 'ank_coffee',
            kind: 'coffee_bar',
            label: 'Ankeret Kaffebaren',
            actionLabel: 'Brew Fresh Espresso & Bun',
            thoughtNo: 'Barista-espresso i Ankeret smaker himmelsk!',
            thoughtEn: 'Fresh barista espresso at Ankeret hits the spot!',
            actionKind: 'coffee',
            lx: -5.2,
            lz: 9.0,
            halfW: 1.8,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 32, hunger: 14, energy: 10 },
          },
          {
            id: 'ank_kantine_counter',
            kind: 'kantine_counter',
            label: 'SiT Kantine Serving Line',
            actionLabel: 'Grab Warm Kantine Lunch',
            thoughtNo: 'Varm lunsj og suppe i kantina!',
            thoughtEn: 'Enjoying warm lunch from the SiT Kantine buffet!',
            actionKind: 'eating',
            lx: -16.5,
            lz: -1.5,
            halfW: 2.4,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { hunger: 36, energy: 14, fun: 8 },
          },
          {
            id: 'ank_dining_1',
            kind: 'dining_table',
            label: 'Kantine Dining Table',
            actionLabel: 'Sit & Eat at Kantine',
            thoughtNo: 'Spiser lunsj med medstudenter i kantina.',
            thoughtEn: 'Sharing lunch at the Ankeret Kantine table.',
            actionKind: 'sitting',
            lx: -13.5,
            lz: 5.5,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 14, social: 14, hunger: 10 },
          },
          {
            id: 'ank_dining_2',
            kind: 'dining_table',
            label: 'Kantine Window Table',
            actionLabel: 'Sit at Kantine Window',
            thoughtNo: 'Fint lys inn gjennom glassrotunden.',
            thoughtEn: 'Great daylight through the Ankeret glass rotunda.',
            actionKind: 'sitting',
            lx: -13.5,
            lz: 12.0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 14, social: 12 },
          },
          {
            id: 'ank_lounge_1',
            kind: 'lounge_sofa',
            label: 'Vrimla Rotunda Lounge',
            actionLabel: 'Chill on Rotunda Sofa',
            thoughtNo: 'Slapper av under glasskuppelen i Vrimla.',
            thoughtEn: 'Relaxing under the iconic Vrimla glass dome.',
            actionKind: 'lounge',
            lx: 0,
            lz: 1.0,
            halfW: 1.8,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 18, fun: 12, social: 10 },
          },
          {
            id: 'ank_bib_shelf_1',
            kind: 'bookshelf',
            label: 'NTNU Biblioteket Stacks',
            actionLabel: 'Browse Library Books',
            thoughtNo: 'Finner fagbøker om marin teknikk på biblioteket!',
            thoughtEn: 'Finding engineering books in NTNU Biblioteket!',
            actionKind: 'studying',
            lx: 16.8,
            lz: -2.0,
            halfW: 1.0,
            halfD: 2.6,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 6 },
          },
          {
            id: 'ank_bib_desk_1',
            kind: 'study_desk',
            label: 'Biblioteket Quiet Desk',
            actionLabel: 'Study at Library Desk',
            thoughtNo: 'Full konsentrasjon ved lesesalsplassen!',
            thoughtEn: 'Deep focus at the NTNU Biblioteket study desk!',
            actionKind: 'studying',
            lx: 10.5,
            lz: 1.5,
            halfW: 1.5,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, energy: 6 },
          },
          {
            id: 'ank_b116_lectern',
            kind: 'auditorium_lectern',
            label: 'B116 Brosundet Podium',
            actionLabel: 'Present at Brosundet Lectern',
            thoughtNo: 'Holder innlegg i auditorium B116 Brosundet!',
            thoughtEn: 'Delivering a talk at B116 Brosundet auditorium!',
            actionKind: 'studying',
            lx: 0,
            lz: -16.8,
            halfW: 1.8,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 24, social: 18, fun: 10 },
          },
          {
            id: 'ank_b116_row_1',
            kind: 'auditorium_row',
            label: 'Brosundet Lecture Seats',
            actionLabel: 'Attend Lecture in B116',
            thoughtNo: 'Følger spennende forelesning i B116!',
            thoughtEn: 'Attending a lively lecture in B116 Brosundet!',
            actionKind: 'sitting',
            lx: -6.5,
            lz: -11.5,
            halfW: 3.4,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 25, energy: 8 },
          },
          {
            id: 'ank_b116_row_2',
            kind: 'auditorium_row',
            label: 'Åse Seminar Seating',
            actionLabel: 'Take Auditorium Seat',
            thoughtNo: 'Tar notater fra fremste rad!',
            thoughtEn: 'Taking crisp notes from the front row!',
            actionKind: 'sitting',
            lx: 6.5,
            lz: -11.5,
            halfW: 3.4,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 25, energy: 8 },
          },
          {
            id: 'ank_plant_1',
            kind: 'plant_planter',
            label: 'Atrium Birch Planter',
            actionLabel: 'Admire Indoor Greenery',
            thoughtNo: 'Friske grønne planter midt i Vrimla.',
            thoughtEn: 'Lush Nordic birch planters brighten Vrimla.',
            actionKind: 'lounge',
            lx: 9.8,
            lz: 13.0,
            halfW: 0.9,
            halfD: 0.9,
            solid: true,
            interactable: false,
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Lesesal & Group Study Mezzanine',
        nameNo: '2F Lesesal & Kollokvierom',
        floorColor: 0x4c3726,
        wallColor: 0x8f9aa6,
        floorTexture: 'wood',
        zones: [
          { id: 'lesesal', name: 'Silent Reading Hall (Lesesal)', nameNo: 'Stille Lesesal', lx: -10, lz: 0, w: 20, d: 34, floorColor: 0x463323 },
          { id: 'kollokvie', name: 'Group Project Pods', nameNo: 'Grupperom', lx: 11, lz: 0, w: 18, d: 34, floorColor: 0x574230 },
        ],
        furniture: [
          stairItem('ank_2f_down', 'down', 0, -5.2, 14.5, false),
          stairItem('ank_2f_up', 'up', 2, 5.2, 13.5, true),
          {
            id: 'ank_2f_desk_1',
            kind: 'study_desk',
            label: '2F Quiet Exam Desk',
            actionLabel: 'Study in Silent Lesesal',
            thoughtNo: 'Dyp fokus på stille lesesal i 2. etasje!',
            thoughtEn: 'Laser-focused up in the 2F quiet reading hall!',
            actionKind: 'studying',
            lx: -12,
            lz: -6,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 34, energy: 6 },
          },
          {
            id: 'ank_2f_desk_2',
            kind: 'study_desk',
            label: 'Group Thesis Table',
            actionLabel: 'Work with Study Group',
            thoughtNo: 'Jobber med bacheloroppgaven i kollokvierommet.',
            thoughtEn: 'Collaborating on our thesis in the 2F study pod.',
            actionKind: 'studying',
            lx: 11,
            lz: -4,
            halfW: 2.2,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26, social: 18 },
          },
          {
            id: 'ank_2f_whiteboard',
            kind: 'whiteboard',
            label: 'Sprint Planning Whiteboard',
            actionLabel: 'Diagram Architecture',
            thoughtNo: 'Skisserer systemkart på 2F-tavla.',
            thoughtEn: 'Diagramming architecture on the 2F whiteboard.',
            actionKind: 'studying',
            lx: 16.5,
            lz: -9,
            halfW: 0.7,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22, social: 12 },
          },
          {
            id: 'ank_2f_coffee',
            kind: 'coffee_bar',
            label: '2F Study Break Kettle',
            actionLabel: 'Pour Quick Filter Coffee',
            thoughtNo: 'En rask kaffekopp mellom leseøktene.',
            thoughtEn: 'Quick coffee refill between 2F study sessions.',
            actionKind: 'coffee',
            lx: 12.5,
            lz: 6.5,
            halfW: 1.7,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 28, energy: 10 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Sky Rotunda Gallery & Rooftop Lounge',
        nameNo: '3F Galleri & Taklounge',
        floorColor: 0x524234,
        wallColor: 0x8994a2,
        floorTexture: 'wood',
        zones: [
          { id: 'gallery', name: 'Rotunda Sky Gallery', nameNo: 'Glassgalleri', lx: 0, lz: 0, w: 36, d: 34, floorColor: 0x564334 },
        ],
        furniture: [
          stairItem('ank_3f_down', 'down', 1, 5.2, 13.5, true),
          {
            id: 'ank_3f_sofa',
            kind: 'lounge_sofa',
            label: 'Sunnmøre Alps Sky Sofa',
            actionLabel: 'Admire Fjord Panorama',
            thoughtNo: 'Fantastisk utsikt over Sunnmørsalpene fra 3. etasje!',
            thoughtEn: 'Incredible Sunnmøre Alps panorama from the 3F lounge!',
            actionKind: 'lounge',
            lx: -7.5,
            lz: -4.0,
            halfW: 2.2,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 24, nature: 28, fun: 16 },
          },
          {
            id: 'ank_3f_desk',
            kind: 'study_desk',
            label: 'Executive Innovation Desk',
            actionLabel: 'Draft Research Proposal',
            thoughtNo: 'Skriver søknad i den rolige toppetasjen.',
            thoughtEn: 'Drafting research notes in the quiet 3F loft.',
            actionKind: 'studying',
            lx: 8.5,
            lz: -5.0,
            halfW: 2.0,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 2. NMK SOUTH WING (B1 Subsea Towing Tank & Engine Vault, 1F 360 Bridge, 2F Maritime Briefing Gallery)
  // =========================================================================
  mk('bldg_nmk_south', {
    title: 'NMK Sørfløyen · Bridge Sim & Engine Basement',
    subtitleNo: 'B1 Maskinrom · 1F Brosimulator · 2F Operasjonssenter',
    accentColor: 0x0ea5e9,
    entryLocalX: 3.5,
    entryLocalZ: 6.2,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'Subsea Hydrodynamics Tank & Engine Plant',
        nameNo: 'U1 Slepetank & Skipsmaskin',
        floorColor: 0x252d38,
        wallColor: 0x525d6b,
        floorTexture: 'concrete',
        zones: [
          { id: 'engine_b1', name: 'Marine Engine Vault', nameNo: 'Maskinrom', lx: -16, lz: 0, w: 26, d: 15, floorColor: 0x28313d },
          { id: 'towing_b1', name: 'Wave Towing Basin', nameNo: 'Bølgebasseng', lx: 15, lz: 0, w: 28, d: 15, floorColor: 0x203242 },
        ],
        furniture: [
          stairItem('nmk_s_b1_up', 'up', 0, 26.0, 4.5, false),
          {
            id: 'nmk_s_b1_tank',
            kind: 'rov_tank',
            label: 'Basement Wave & Current Flume',
            actionLabel: 'Run Wave Basin Test',
            thoughtNo: 'Tester bølgemotstand i kjellerbassenget på NMK!',
            thoughtEn: 'Running wave resistance tests in the NMK basement flume!',
            actionKind: 'lab',
            lx: 12.0,
            lz: 0,
            halfW: 4.5,
            halfD: 2.4,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 24 },
          },
          {
            id: 'nmk_s_b1_engine',
            kind: 'robotics_bench',
            label: 'Hydrogen Marine Engine Testbed',
            actionLabel: 'Inspect Hybrid Propulsion',
            thoughtNo: 'Sjekker grønn hydrogenfremdrift i kjelleren.',
            thoughtEn: 'Tuning green marine propulsion in the basement plant.',
            actionKind: 'lab',
            lx: -16.0,
            lz: -1.5,
            halfW: 3.0,
            halfD: 1.3,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 18 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '360° Offshore Bridge Simulator & Lobby',
        nameNo: '1F Brosimulator & Briefing',
        floorColor: 0x463324,
        wallColor: 0x8996a6,
        floorTexture: 'wood',
        zones: [
          { id: 'bridge', name: '360° Bridge Simulator Dome', nameNo: 'Brosimulator', lx: -16, lz: 0, w: 26, d: 15, floorColor: 0x3b2b1f },
          { id: 'brief', name: 'Maritime Briefing Lobby', nameNo: 'Briefingrom', lx: 15, lz: 0, w: 28, d: 15, floorColor: 0x523c2a },
        ],
        furniture: [
          stairItem('nmk_s_1f_down', 'down', -1, 26.0, 4.5, false),
          stairItem('nmk_s_1f_up', 'up', 1, 26.0, -4.5, false),
          {
            id: 'nmk_s_bridge_1',
            kind: 'bridge_sim',
            label: 'Offshore Vessel Bridge Helm',
            actionLabel: 'Pilot Ship Bridge Simulator',
            thoughtNo: 'Navigerer PSV-skip gjennom Borgundfjorden!',
            thoughtEn: 'Piloting an offshore vessel in the 360° bridge simulator!',
            actionKind: 'sim_bridge',
            lx: -18,
            lz: -2.0,
            halfW: 3.6,
            halfD: 1.5,
            solid: true,
            interactable: true,
            needsBoost: { fun: 32, knowledge: 24 },
          },
          {
            id: 'nmk_s_bridge_2',
            kind: 'bridge_sim',
            label: 'Dynamic Positioning Console',
            actionLabel: 'Operate DP Radar Console',
            thoughtNo: 'Tester dynamisk posisjonering i høy sjø!',
            thoughtEn: 'Calibrating dynamic positioning in heavy swells!',
            actionKind: 'sim_bridge',
            lx: -8.5,
            lz: -2.5,
            halfW: 2.8,
            halfD: 1.3,
            solid: true,
            interactable: true,
            needsBoost: { fun: 26, knowledge: 26 },
          },
          {
            id: 'nmk_s_coffee',
            kind: 'coffee_bar',
            label: 'Skipper Coffee Counter',
            actionLabel: 'Pour Skipper Filter Coffee',
            thoughtNo: 'Sterk brovakt-kaffe på NMK!',
            thoughtEn: 'Strong maritime watch coffee at NMK!',
            actionKind: 'coffee',
            lx: 12.0,
            lz: -5.5,
            halfW: 2.0,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 30, energy: 12 },
          },
          {
            id: 'nmk_s_desk_1',
            kind: 'study_desk',
            label: 'Nautical Chart Table',
            actionLabel: 'Plot Fjord Course',
            thoughtNo: 'Planlegger seilingsrute langs Sunnmørskysten.',
            thoughtEn: 'Charting Sunnmøre coastal passages.',
            actionKind: 'studying',
            lx: 16.0,
            lz: 2.0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Offshore Operations Control Center',
        nameNo: '2F Operasjonssenter',
        floorColor: 0x4a3626,
        wallColor: 0x8d99a6,
        floorTexture: 'wood',
        zones: [
          { id: 'ops_2f', name: 'Fleet Operations Mezzanine', nameNo: 'Flåtekontroll', lx: 0, lz: 0, w: 56, d: 15, floorColor: 0x443223 },
        ],
        furniture: [
          stairItem('nmk_s_2f_down', 'down', 0, 26.0, -4.5, false),
          stairItem('nmk_s_2f_up', 'up', 2, 26.0, 4.5, true),
          {
            id: 'nmk_s_2f_desk',
            kind: 'study_desk',
            label: 'Remote Vessel Command Desk',
            actionLabel: 'Monitor Coastal Traffic',
            thoughtNo: 'Overvåker autonome fartøy langs kysten!',
            thoughtEn: 'Monitoring autonomous vessels from the 2F operations deck!',
            actionKind: 'studying',
            lx: -10,
            lz: 0,
            halfW: 2.5,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 16 },
          },
          {
            id: 'nmk_s_2f_sofa',
            kind: 'lounge_sofa',
            label: 'Captains Debrief Sofa',
            actionLabel: 'Relax After Sim Drill',
            thoughtNo: 'Oppsummerer bro-øvelsen i 2. etasje.',
            thoughtEn: 'Debriefing the simulator exercise on 2F.',
            actionKind: 'lounge',
            lx: 12,
            lz: 0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 22, social: 14 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Maritime Bridge Executive Gallery',
        nameNo: '3F Maritimt Strategidekk',
        floorColor: 0x4b3828,
        wallColor: 0x8a96a3,
        floorTexture: 'wood',
        zones: [
          { id: 'nmk_s_3f', name: '3F Harbor Panorama Deck', nameNo: 'Strategidekk', lx: 0, lz: 0, w: 56, d: 15, floorColor: 0x453324 },
        ],
        furniture: [
          stairItem('nmk_s_3f_down', 'down', 1, 26.0, 4.5, true),
          {
            id: 'nmk_s_3f_table',
            kind: 'dining_table',
            label: 'Fleet Strategy Chart Table',
            actionLabel: 'Review Sea Corridor Map',
            thoughtNo: 'Flott utsikt over innseilingen fra NMK 3F!',
            thoughtEn: 'Wide harbor view from NMK South 3F strategy deck!',
            actionKind: 'studying',
            lx: -8,
            lz: 0,
            halfW: 2.3,
            halfD: 1.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26, nature: 14 },
          },
          {
            id: 'nmk_s_3f_coffee',
            kind: 'coffee_bar',
            label: '3F Admirals Espresso Counter',
            actionLabel: 'Pour Harbor Watch Coffee',
            thoughtNo: 'Tar en kaffe med utsikt mot Borgundfjorden.',
            thoughtEn: 'Enjoying 3F espresso overlooking Borgundfjorden.',
            actionKind: 'coffee',
            lx: 12,
            lz: -3.5,
            halfW: 1.8,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 30, energy: 12 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 3. NMK MID WING (B1 Maritime Cold Storage & Pipe Lab, 1F Byssa & Hustadvika, 2F Design Studio)
  // =========================================================================
  mk('bldg_nmk_mid', {
    title: 'NMK Midtfløyen · Byssa, Hustadvika & Design Loft',
    subtitleNo: 'B1 Rørlab · 1F Byssa & Hustadvika · 2F Designstudio',
    accentColor: 0x0284c7,
    entryLocalX: 0,
    entryLocalZ: 6.2,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Subsea Pipe & Acoustics Bunker',
        nameNo: 'U1 Akustikk & Rørlab',
        floorColor: 0x28303b,
        wallColor: 0x566270,
        floorTexture: 'concrete',
        zones: [
          { id: 'b1_pipe', name: 'Acoustics & Hydraulics Vault', nameNo: 'Akustikkbunker', lx: 0, lz: 0, w: 56, d: 15, floorColor: 0x2e3744 },
        ],
        furniture: [
          stairItem('nmk_m_b1_up', 'up', 0, -25.0, 4.5, false),
          {
            id: 'nmk_m_b1_bench',
            kind: 'robotics_bench',
            label: 'Sonar Calibration Bench',
            actionLabel: 'Test Deep-Sea Sonar',
            thoughtNo: 'Tester ekkolodd i det lydisolerte kjellerrommet.',
            thoughtEn: 'Testing multibeam sonar in the soundproof basement.',
            actionKind: 'lab',
            lx: -6.0,
            lz: -1.5,
            halfW: 2.4,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 16 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Byssa Lounge & Hustadvika Lecture Hall',
        nameNo: '1F Byssa & Hustadvika',
        floorColor: 0x4b4238,
        wallColor: 0x949fa9,
        floorTexture: 'wood',
        zones: [
          { id: 'byssa', name: 'Byssa Lounge', nameNo: 'Byssa', lx: -16, lz: 0, w: 28, d: 15, floorColor: 0x624d39 },
          { id: 'hustadvika', name: 'Hustadvika Lecture Hall', nameNo: 'Hustadvika', lx: 16, lz: 0, w: 28, d: 15, floorColor: 0x374351 },
        ],
        furniture: [
          stairItem('nmk_m_1f_down', 'down', -1, -25.0, 4.5, false),
          stairItem('nmk_m_1f_up', 'up', 1, 2.0, -5.0, false),
          {
            id: 'nmk_m_byssa',
            kind: 'kantine_counter',
            label: 'Byssa Galley Counter',
            actionLabel: 'Grab Byssa Waffle & Coffee',
            thoughtNo: 'Nystekt vaffel i Byssa på NMK!',
            thoughtEn: 'Fresh waffle & coffee from Byssa galley!',
            actionKind: 'eating',
            lx: -22,
            lz: -4.5,
            halfW: 2.4,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { hunger: 28, caffeine: 22, fun: 10 },
          },
          {
            id: 'nmk_m_table',
            kind: 'dining_table',
            label: 'Byssa Booth Table',
            actionLabel: 'Sit in Byssa Lounge',
            thoughtNo: 'Diskuterer skipsdesign i Byssa.',
            thoughtEn: 'Chatting naval architecture at Byssa.',
            actionKind: 'sitting',
            lx: -14,
            lz: 2.0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 15, social: 15 },
          },
          {
            id: 'nmk_m_lectern',
            kind: 'auditorium_lectern',
            label: 'Hustadvika Podium',
            actionLabel: 'Speak at Hustadvika Hall',
            thoughtNo: 'Presenterer maritimt prosjekt i Hustadvika!',
            thoughtEn: 'Presenting in Hustadvika lecture hall!',
            actionKind: 'studying',
            lx: 25,
            lz: 0,
            halfW: 1.2,
            halfD: 2.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 24, social: 16 },
          },
          {
            id: 'nmk_m_row1',
            kind: 'auditorium_row',
            label: 'Hustadvika Seats',
            actionLabel: 'Listen to Marine Lecture',
            thoughtNo: 'Lærer om hydrodynamikk i Hustadvika.',
            thoughtEn: 'Learning ship hydrodynamics in Hustadvika.',
            actionKind: 'sitting',
            lx: 15,
            lz: -2.2,
            halfW: 3.0,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26, energy: 10 },
          },
          {
            id: 'nmk_m_desk',
            kind: 'study_desk',
            label: 'CAD Hull Design Station',
            actionLabel: 'Sketch Ship Hull CAD',
            thoughtNo: 'Optimaliserer baugform i CAD!',
            thoughtEn: 'Refining vessel hull curves on CAD.',
            actionKind: 'studying',
            lx: 7.5,
            lz: 3.8,
            halfW: 1.8,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Naval Architecture CAD Loft',
        nameNo: '2F Skipsdesign-loft',
        floorColor: 0x4d3928,
        wallColor: 0x8b96a3,
        floorTexture: 'wood',
        zones: [
          { id: 'cad_2f', name: 'Naval CAD & Simulation Studio', nameNo: 'CAD-studio', lx: 0, lz: 0, w: 56, d: 15, floorColor: 0x483525 },
        ],
        furniture: [
          stairItem('nmk_m_2f_down', 'down', 0, 2.0, -5.0, false),
          stairItem('nmk_m_2f_up', 'up', 2, -25.0, 4.5, true),
          {
            id: 'nmk_m_2f_desk',
            kind: 'study_desk',
            label: '3D Hull Modeling Pod',
            actionLabel: 'Simulate Ship Stability',
            thoughtNo: 'Beregner stabilitet på 2. etasje CAD-studio.',
            thoughtEn: 'Running 3D hull stability sims in the 2F studio.',
            actionKind: 'studying',
            lx: -12,
            lz: 0,
            halfW: 2.3,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 12 },
          },
          {
            id: 'nmk_m_2f_board',
            kind: 'whiteboard',
            label: 'Wind-Assisted Vessel Sketches',
            actionLabel: 'Sketch Rotor Sail Specs',
            thoughtNo: 'Skisserer rotorsel for grønn skipsfart!',
            thoughtEn: 'Sketching green wind-rotor sails on 2F!',
            actionKind: 'studying',
            lx: 16,
            lz: -2.0,
            halfW: 0.8,
            halfD: 2.4,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 24, social: 12 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Offshore Innovation & Patent Studio',
        nameNo: '3F Innovasjonsloft',
        floorColor: 0x4a3626,
        wallColor: 0x8994a2,
        floorTexture: 'wood',
        zones: [
          { id: 'nmk_m_3f', name: '3F Maritime Prototyping Mezzanine', nameNo: 'Innovasjonsloft', lx: 0, lz: 0, w: 56, d: 15, floorColor: 0x453324 },
        ],
        furniture: [
          stairItem('nmk_m_3f_down', 'down', 1, -25.0, 4.5, true),
          {
            id: 'nmk_m_3f_bench',
            kind: 'robotics_bench',
            label: '3F Composite Wing Foil Bench',
            actionLabel: 'Test Hydrofoil Wing Model',
            thoughtNo: 'Tester hydrofoil-vinger i 3. etasje!',
            thoughtEn: 'Tuning composite hydrofoil wings up on 3F!',
            actionKind: 'lab',
            lx: -8,
            lz: 0,
            halfW: 2.4,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 18 },
          },
          {
            id: 'nmk_m_3f_sofa',
            kind: 'lounge_sofa',
            label: '3F Design Review Sofa',
            actionLabel: 'Relax with Fjord View',
            thoughtNo: 'Pause oppe i tredje etasje på NMK Midt.',
            thoughtEn: 'Taking a breather on NMK Mid 3F.',
            actionKind: 'lounge',
            lx: 14,
            lz: 1.0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 22, social: 14 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 4. NMK NORTH WING (B1 Dive Locker, 1F ROV Basin & Hekken, 2F Autonomy Lab)
  // =========================================================================
  mk('bldg_nmk_north', {
    title: 'NMK Nordfløyen · Hekken, ROV Bay & Dive Vault',
    subtitleNo: 'B1 Dykkebunker · 1F ROV-basseng · 2F Autonomilab',
    accentColor: 0x06b6d4,
    entryLocalX: 4.5,
    entryLocalZ: -6.0,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Subsea Pump Vault & Dive Locker',
        nameNo: 'U1 Pumperom & Dykkergarderobe',
        floorColor: 0x262f3b,
        wallColor: 0x525d6b,
        floorTexture: 'concrete',
        zones: [
          { id: 'dive_b1', name: 'ROV Filtration & Dive Vault', nameNo: 'Dykkebunker', lx: 0, lz: 0, w: 58, d: 15, floorColor: 0x243240 },
        ],
        furniture: [
          stairItem('nmk_n_b1_up', 'up', 0, 26.0, 4.5, false),
          {
            id: 'nmk_n_b1_rack',
            kind: 'kayak_rack',
            label: 'Subsea Drysuit & Buoyancy Rack',
            actionLabel: 'Inspect Dive & ROV Thrusters',
            thoughtNo: 'Sjekker dykkerutstyr og ROV-kabler under bassenget.',
            thoughtEn: 'Checking dive rigs & ROV tether cables below the tank.',
            actionKind: 'lab',
            lx: -14.0,
            lz: 0,
            halfW: 2.4,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22, fun: 20 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F ROV Subsea Tank & Hekken Robotics',
        nameNo: '1F ROV-basseng & Hekken',
        floorColor: 0x4b3828,
        wallColor: 0x8996a6,
        floorTexture: 'wood',
        zones: [
          { id: 'rov_bay', name: 'ROV Subsea Test Tank', nameNo: 'ROV-basseng', lx: -12, lz: 0, w: 30, d: 15, floorColor: 0x403022 },
          { id: 'hekken', name: 'Hekken Robotics Studio', nameNo: 'Hekken', lx: 18, lz: 0, w: 26, d: 15, floorColor: 0x523d2b },
        ],
        furniture: [
          stairItem('nmk_n_1f_down', 'down', -1, 26.0, 4.5, false),
          stairItem('nmk_n_1f_up', 'up', 1, 2.0, -5.0, false),
          {
            id: 'nmk_n_rov_tank',
            kind: 'rov_tank',
            label: 'Subsea ROV Test Basin',
            actionLabel: 'Dive & Test Subsea ROV',
            thoughtNo: 'Tester gul undervannsdrone i bassenget!',
            thoughtEn: 'Piloting yellow subsea ROV in the test basin!',
            actionKind: 'lab',
            lx: -12,
            lz: 0.5,
            halfW: 4.2,
            halfD: 2.6,
            solid: true,
            interactable: true,
            needsBoost: { fun: 30, knowledge: 26 },
          },
          {
            id: 'nmk_n_bench_1',
            kind: 'robotics_bench',
            label: 'Autonomous Vessel Workbench',
            actionLabel: 'Calibrate Thruster Electronics',
            thoughtNo: 'Lodder sensorer til autonom ferge.',
            thoughtEn: 'Soldering LiDAR & thruster boards!',
            actionKind: 'lab',
            lx: -24,
            lz: -3.5,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 16 },
          },
          {
            id: 'nmk_n_desk_1',
            kind: 'study_desk',
            label: 'Hekken Telemetry Desk',
            actionLabel: 'Inspect Ocean Sensor Data',
            thoughtNo: 'Analyserer strømdata fra Borgundfjorden.',
            thoughtEn: 'Analyzing live fjord telemetry in Hekken!',
            actionKind: 'studying',
            lx: 16,
            lz: 2.5,
            halfW: 2.0,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26 },
          },
          {
            id: 'nmk_n_whiteboard',
            kind: 'whiteboard',
            label: 'Autonomous Control Board',
            actionLabel: 'Sketch Control Loop',
            thoughtNo: 'Tegner PID-regulator på tavla.',
            thoughtEn: 'Mapping autonomous pathing equations.',
            actionKind: 'studying',
            lx: 26,
            lz: -2.0,
            halfW: 0.7,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22, social: 10 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Autonomy AI & Mission Control',
        nameNo: '2F Autonomi-lab',
        floorColor: 0x483525,
        wallColor: 0x8692a1,
        floorTexture: 'wood',
        zones: [
          { id: 'autonomy_2f', name: 'Ocean AI Mission Deck', nameNo: 'Autonomi-dekk', lx: 0, lz: 0, w: 58, d: 15, floorColor: 0x433122 },
        ],
        furniture: [
          stairItem('nmk_n_2f_down', 'down', 0, 2.0, -5.0, false),
          stairItem('nmk_n_2f_up', 'up', 2, 26.0, -4.5, true),
          {
            id: 'nmk_n_2f_server',
            kind: 'server_rack',
            label: 'Marine Telemetry Cluster',
            actionLabel: 'Check Fjord Sensor Cluster',
            thoughtNo: 'Sjekker sensorstrømmen på 2F-serverne.',
            thoughtEn: 'Checking live fjord telemetry racks on 2F.',
            actionKind: 'lab',
            lx: -14,
            lz: -2.0,
            halfW: 1.6,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26 },
          },
          {
            id: 'nmk_n_2f_desk',
            kind: 'study_desk',
            label: 'Swarm Robotics Console',
            actionLabel: 'Simulate ASV Fleet',
            thoughtNo: 'Simulerer autonome flåter over fjorden!',
            thoughtEn: 'Simulating autonomous surface vessel swarms!',
            actionKind: 'studying',
            lx: 10,
            lz: 0,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 16 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Autonomous Drone & Radar Suite',
        nameNo: '3F Radar & Drone-lab',
        floorColor: 0x4b3726,
        wallColor: 0x8994a2,
        floorTexture: 'wood',
        zones: [
          { id: 'nmk_n_3f', name: '3F Maritime Drone Hangar', nameNo: 'Drone-lab', lx: 0, lz: 0, w: 58, d: 15, floorColor: 0x443223 },
        ],
        furniture: [
          stairItem('nmk_n_3f_down', 'down', 1, 26.0, -4.5, true),
          stairItem('nmk_n_3f_up', 'up', 3, 2.0, -5.0, false),
          {
            id: 'nmk_n_3f_bench',
            kind: 'robotics_bench',
            label: 'Maritime UAV Assembly Rig',
            actionLabel: 'Calibrate Coastal Drone',
            thoughtNo: 'Bygger sjøredningsdrone i 3. etasje!',
            thoughtEn: 'Calibrating coastal rescue UAVs on 3F!',
            actionKind: 'lab',
            lx: -12,
            lz: 0,
            halfW: 2.3,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 20 },
          },
          {
            id: 'nmk_n_3f_desk',
            kind: 'study_desk',
            label: '3F Radar Flight Desk',
            actionLabel: 'Inspect Coastal Radar Sweep',
            thoughtNo: 'Analyserer radardata i 3F-laben.',
            thoughtEn: 'Inspecting live coastal radar tracks on 3F.',
            actionKind: 'studying',
            lx: 12,
            lz: 0,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
        ],
      },
      {
        level: 3,
        code: '4F',
        name: '4F Ocean Research Directorate & Sky Deck',
        nameNo: '4F Havforskning & Utsikt',
        floorColor: 0x4f3b2a,
        wallColor: 0x8a96a3,
        floorTexture: 'wood',
        zones: [
          { id: 'nmk_n_4f', name: '4F Top Research Observatory', nameNo: 'Toppobservatorium', lx: 0, lz: 0, w: 58, d: 15, floorColor: 0x473525 },
        ],
        furniture: [
          stairItem('nmk_n_4f_down', 'down', 2, 2.0, -5.0, false),
          {
            id: 'nmk_n_4f_sofa',
            kind: 'lounge_sofa',
            label: '4F Sunnmøre Ridge Lounge',
            actionLabel: 'Take in 4F Forest & Fjord View',
            thoughtNo: 'Nydelig utsikt fra 4. etasje på NMK Nord!',
            thoughtEn: 'Sweeping forest & fjord panorama from NMK North 4F!',
            actionKind: 'lounge',
            lx: -10,
            lz: 0,
            halfW: 2.2,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { nature: 28, energy: 22 },
          },
          {
            id: 'nmk_n_4f_board',
            kind: 'whiteboard',
            label: '4F Horizon Expedition Board',
            actionLabel: 'Plan Arctic Research Cruise',
            thoughtNo: 'Planlegger tokt med forskningsfartøy fra 4F!',
            thoughtEn: 'Mapping North Sea research cruise routes on 4F!',
            actionKind: 'studying',
            lx: 14,
            lz: -2.0,
            halfW: 0.8,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, social: 14 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 5. LANTERNEN TOWER (B1 Strength Vault, 1F Gym/Kompasset, 2F Faculty Espresso Loft, 3F Sky Observatory)
  // =========================================================================
  mk('bldg_lanternen_tower', {
    title: 'Lanternen · 6-Level Research Beacon (B1–5F)',
    subtitleNo: 'B1 Styrkerom · 1F Trening · 2F–4F Fakultet · 5F Topprom',
    accentColor: 0x10b981,
    entryLocalX: -4.2,
    entryLocalZ: 0,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Underground Strength & Rowing Vault',
        nameNo: 'U1 Styrke & Romaskin',
        floorColor: 0x252b34,
        wallColor: 0x525b68,
        floorTexture: 'concrete',
        zones: [
          { id: 'lan_b1_gym', name: 'Subterranean Lifting & Ergo Vault', nameNo: 'Styrkekjeller', lx: 0, lz: 0, w: 12, d: 38, floorColor: 0x29323d },
        ],
        furniture: [
          stairItem('lan_b1_up', 'up', 0, 3.8, 17.0, true),
          {
            id: 'lan_b1_ergo',
            kind: 'treadmill',
            label: 'Basement Ergometer & Sprint Track',
            actionLabel: 'Row & Lift in Basement Vault',
            thoughtNo: 'Kjører hard styrke- og romaskinøkt i kjelleren!',
            thoughtEn: 'Hitting a heavy strength & rowing session in B1!',
            actionKind: 'workout',
            lx: -1.5,
            lz: -8.0,
            halfW: 1.4,
            halfD: 1.6,
            solid: true,
            interactable: true,
            needsBoost: { fun: 28, energy: 16 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F SiT Trening & Kompasset',
        nameNo: '1F Trening & Kompasset',
        floorColor: 0x4d3927,
        wallColor: 0x8f99a6,
        floorTexture: 'wood',
        zones: [
          { id: 'gym', name: 'SiT Campus Fitness', nameNo: 'SiT Trening', lx: 0, lz: -11, w: 12, d: 18, floorColor: 0x423022 },
          { id: 'kompasset', name: 'Kompasset & Miljørommet', nameNo: 'Kompasset', lx: 0, lz: 11, w: 12, d: 18, floorColor: 0x56412f },
        ],
        furniture: [
          stairItem('lan_1f_down', 'down', -1, 3.8, 17.0, true),
          stairItem('lan_1f_up', 'up', 1, -3.5, 17.0, false),
          {
            id: 'lan_treadmill_1',
            kind: 'treadmill',
            label: 'Fjord-View Treadmill',
            actionLabel: 'Run on Gym Treadmill',
            thoughtNo: 'Løper motbakke med utsikt mot fjorden!',
            thoughtEn: 'Cardio sprint overlooking Borgundfjorden!',
            actionKind: 'workout',
            lx: 3.2,
            lz: -14.5,
            halfW: 1.1,
            halfD: 1.5,
            solid: true,
            interactable: true,
            needsBoost: { fun: 26, energy: 14 },
          },
          {
            id: 'lan_treadmill_2',
            kind: 'treadmill',
            label: 'Campus Cardio Runner',
            actionLabel: 'Quick Gym Workout',
            thoughtNo: 'Deilig treningsøkt på Lanternen!',
            thoughtEn: 'Getting a great workout in Lanternen!',
            actionKind: 'workout',
            lx: -2.6,
            lz: -14.5,
            halfW: 1.1,
            halfD: 1.5,
            solid: true,
            interactable: true,
            needsBoost: { fun: 24, energy: 14 },
          },
          {
            id: 'lan_table',
            kind: 'dining_table',
            label: 'Kompasset Meeting Table',
            actionLabel: 'Join Miljørommet Meeting',
            thoughtNo: 'Planlegger campusuke på Kompasset.',
            thoughtEn: 'Collaborating around the Kompasset table.',
            actionKind: 'sitting',
            lx: 1.2,
            lz: 9.0,
            halfW: 1.8,
            halfD: 2.6,
            solid: true,
            interactable: true,
            needsBoost: { social: 22, knowledge: 16 },
          },
          {
            id: 'lan_coffee',
            kind: 'coffee_bar',
            label: 'Faculty Espresso Station',
            actionLabel: 'Brew Faculty Espresso',
            thoughtNo: 'En dobbel espresso i Lanternen!',
            thoughtEn: 'Double espresso in Lanternen!',
            actionKind: 'coffee',
            lx: 3.5,
            lz: 2.5,
            halfW: 1.6,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 32, energy: 10 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Faculty Research & Espresso Loft',
        nameNo: '2F Forskningsloft',
        floorColor: 0x524234,
        wallColor: 0x8f99a6,
        floorTexture: 'wood',
        zones: [
          { id: 'lan_2f', name: 'Faculty & Thesis Loft', nameNo: 'Forskningsloft', lx: 0, lz: 0, w: 12, d: 38, floorColor: 0x594737 },
        ],
        furniture: [
          stairItem('lan_2f_down', 'down', 0, -3.5, 17.0, false),
          stairItem('lan_2f_up', 'up', 2, 3.8, 17.0, true),
          {
            id: 'lan_2f_desk',
            kind: 'study_desk',
            label: '2F Quiet Faculty Desk',
            actionLabel: 'Review Thesis Chapters',
            thoughtNo: 'Leser korrektur i den rolige 2. etasjen.',
            thoughtEn: 'Editing research chapters in the 2F Lanternen loft.',
            actionKind: 'studying',
            lx: 0,
            lz: -6.0,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Doctoral Fellows & Archive Wing',
        nameNo: '3F Stipendiatfløy',
        floorColor: 0x4f3b29,
        wallColor: 0x8896a6,
        floorTexture: 'wood',
        zones: [
          { id: 'lan_3f', name: 'Doctoral Quiet Reading Wing', nameNo: 'Stipendiatfløy', lx: 0, lz: 0, w: 12, d: 38, floorColor: 0x473424 },
        ],
        furniture: [
          stairItem('lan_3f_down', 'down', 1, 3.8, 17.0, true),
          stairItem('lan_3f_up', 'up', 3, -3.5, 17.0, false),
          {
            id: 'lan_3f_books',
            kind: 'bookshelf',
            label: '3F Nordic Marine Monographs',
            actionLabel: 'Browse Doctoral Volumes',
            thoughtNo: 'Fordyper meg i maritim litteratur i 3F!',
            thoughtEn: 'Studying doctoral volumes on Lanternen 3F!',
            actionKind: 'studying',
            lx: 2.8,
            lz: -12.0,
            halfW: 1.0,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30 },
          },
          {
            id: 'lan_3f_desk',
            kind: 'study_desk',
            label: '3F Fellow Research Desk',
            actionLabel: 'Analyze Journal Drafts',
            thoughtNo: 'Skriver artikkelutkast i 3. etasje.',
            thoughtEn: 'Drafting a peer-reviewed manuscript on 3F.',
            actionKind: 'studying',
            lx: -1.5,
            lz: 2.0,
            halfW: 1.9,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
        ],
      },
      {
        level: 3,
        code: '4F',
        name: '4F Coastal Weather & Fjord Observation Deck',
        nameNo: '4F Vær- & Fjordstasjon',
        floorColor: 0x4b3828,
        wallColor: 0x8795a6,
        floorTexture: 'wood',
        zones: [
          { id: 'lan_4f', name: 'Fjord Weather & Optics Station', nameNo: 'Fjordstasjon', lx: 0, lz: 0, w: 12, d: 38, floorColor: 0x433223 },
        ],
        furniture: [
          stairItem('lan_4f_down', 'down', 2, -3.5, 17.0, false),
          stairItem('lan_4f_up', 'up', 4, 3.8, 17.0, true),
          {
            id: 'lan_4f_bench',
            kind: 'study_desk',
            label: '4F Sunnmøre Meteorological Console',
            actionLabel: 'Log Ålesund Wind & Tide',
            thoughtNo: 'Avleser vindstyrken over Borgundfjorden fra 4F!',
            thoughtEn: 'Logging live Ålesund fjord wind readings from 4F!',
            actionKind: 'studying',
            lx: 0,
            lz: -8.0,
            halfW: 2.1,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, nature: 18 },
          },
          {
            id: 'lan_4f_coffee',
            kind: 'coffee_bar',
            label: '4F Tower Tea & Espresso Nook',
            actionLabel: 'Pour Warm Tower Tea',
            thoughtNo: 'Deilig varm te høyt over campus.',
            thoughtEn: 'Warming up with tea on the 4F Lanternen deck.',
            actionKind: 'coffee',
            lx: -2.8,
            lz: 6.0,
            halfW: 1.6,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 26, energy: 14 },
          },
        ],
      },
      {
        level: 4,
        code: '5F',
        name: '5F Lanternen Penthouse Beacon Observatory',
        nameNo: '5F Toppetasje Observatorium',
        floorColor: 0x4d3927,
        wallColor: 0x8c9aa8,
        floorTexture: 'wood',
        zones: [
          { id: 'lan_5f', name: '5F Beacon Glass Sky Room', nameNo: 'Lanternetoppen', lx: 0, lz: 0, w: 12, d: 38, floorColor: 0x453324 },
        ],
        furniture: [
          stairItem('lan_5f_down', 'down', 3, 3.8, 17.0, true),
          {
            id: 'lan_5f_sofa',
            kind: 'lounge_sofa',
            label: '5F Beacon Panorama Sofa',
            actionLabel: 'Watch Fjord Sunset from 5F',
            thoughtNo: 'Solnedgang over hele Ålesund fra Lanternen 5F!',
            thoughtEn: '360° Ålesund fjord & alpine panorama from Lanternen 5F!',
            actionKind: 'lounge',
            lx: 0,
            lz: -10.0,
            halfW: 2.1,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { nature: 32, energy: 22, fun: 18 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 6. MECHATRONICS & NURSING LAB HALL (B1 CNC/Metallurgy Bunker, 1F Nursing & Mecha, 2F OSCE Debrief)
  // =========================================================================
  mk('bldg_lab_hall', {
    title: 'Lab- og Verkstedhall · CNC Basement, Nursing & Mechatronics',
    subtitleNo: 'B1 CNC-bunker · 1F Sykepleie & Mekatronikk · 2F Sim-debrif',
    accentColor: 0x0d9488,
    entryLocalX: 0,
    entryLocalZ: 14.5,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Heavy CNC & Metallurgy Bunker',
        nameNo: 'U1 CNC- & Materialbunker',
        floorColor: 0x262d36,
        wallColor: 0x55606e,
        floorTexture: 'concrete',
        zones: [
          { id: 'cnc_b1', name: 'Heavy CNC Milling & Welding Vault', nameNo: 'CNC-verksted', lx: 0, lz: -2, w: 26, d: 30, floorColor: 0x29313b },
        ],
        furniture: [
          stairItem('lab_b1_up', 'up', 0, 9.5, 13.5, true),
          {
            id: 'lab_b1_cnc',
            kind: 'robotics_bench',
            label: '5-Axis CNC Milling Machine',
            actionLabel: 'Mill Titanium Thruster Hub',
            thoughtNo: 'Freser propellnav i tungmetallbunkeren!',
            thoughtEn: 'Milling a precision thruster hub in the CNC basement!',
            actionKind: 'lab',
            lx: -4.0,
            lz: -5.0,
            halfW: 2.6,
            halfD: 1.3,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 20 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Nursing Sim Ward & Mechatronics Shop',
        nameNo: '1F Sykepleielab & Mekatronikk',
        floorColor: 0x4c3827,
        wallColor: 0x919ba6,
        floorTexture: 'wood',
        zones: [
          { id: 'nursing', name: 'Clinical Nursing Sim Ward', nameNo: 'Sykepleielab', lx: -7.5, lz: -2, w: 14, d: 30, floorColor: 0x493727 },
          { id: 'mecha', name: 'Mechatronics & 3D Print Shop', nameNo: 'Mekatronikklab', lx: 7.5, lz: -2, w: 14, d: 30, floorColor: 0x3f2e20 },
        ],
        furniture: [
          stairItem('lab_1f_down', 'down', -1, 9.5, 13.5, true),
          stairItem('lab_1f_up', 'up', 1, -9.5, 13.5, false),
          {
            id: 'lab_nursing_1',
            kind: 'nursing_bed',
            label: 'Clinical Sim Bed A',
            actionLabel: 'Practice Nursing Simulation',
            thoughtNo: 'Øver på pasientomsorg på sykepleielaben!',
            thoughtEn: 'Practicing clinical vitals & care in Nursing Sim!',
            actionKind: 'lab',
            lx: -9.5,
            lz: -7.0,
            halfW: 1.5,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, social: 12 },
          },
          {
            id: 'lab_nursing_2',
            kind: 'nursing_bed',
            label: 'Emergency Triage Station',
            actionLabel: 'Check Patient Vitals Monitor',
            thoughtNo: 'Sjekker EKG og puls på simuleringsdukke.',
            thoughtEn: 'Monitoring simulated vitals & diagnostics!',
            actionKind: 'lab',
            lx: -9.5,
            lz: 3.5,
            halfW: 1.5,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
          {
            id: 'lab_mecha_1',
            kind: 'robotics_bench',
            label: '3D Printer & CNC Bench',
            actionLabel: '3D-Print Prototype Part',
            thoughtNo: 'Printer ny dronebrakett i verkstedet!',
            thoughtEn: '3D printing a custom mechatronics bracket!',
            actionKind: 'lab',
            lx: 9.0,
            lz: -6.5,
            halfW: 2.2,
            halfD: 1.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 22 },
          },
          {
            id: 'lab_mecha_2',
            kind: 'robotics_bench',
            label: 'Robotic Arm Assembly Bench',
            actionLabel: 'Program Robotic Arm',
            thoughtNo: 'Kalibrerer robotarmen med ny kode!',
            thoughtEn: 'Programming the 6-axis mechatronics arm!',
            actionKind: 'lab',
            lx: 9.0,
            lz: 4.0,
            halfW: 2.2,
            halfD: 1.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 20 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F OSCE Clinical Debrief & CAD Loft',
        nameNo: '2F Debrifing & CAD-loft',
        floorColor: 0x4b3828,
        wallColor: 0x8f99a6,
        floorTexture: 'wood',
        zones: [
          { id: 'osce_2f', name: 'OSCE Simulation Debrief Wing', nameNo: 'Sim-debrifing', lx: 0, lz: -2, w: 26, d: 30, floorColor: 0x473525 },
        ],
        furniture: [
          stairItem('lab_2f_down', 'down', 0, -9.5, 13.5, false),
          {
            id: 'lab_2f_desk',
            kind: 'study_desk',
            label: 'Clinical Video Debrief Station',
            actionLabel: 'Review OSCE Recording',
            thoughtNo: 'Analyserer klinisk øvelse oppe i 2F debrifrom!',
            thoughtEn: 'Reviewing clinical simulation video upstairs in 2F!',
            actionKind: 'studying',
            lx: 0,
            lz: -4.0,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, social: 14 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 7. TEKNOLOGIBYGGET (B1 Server Vault & VR Lab, 1F CS Datalab & Biz Lounge, 2F Gemma AI Studio)
  // =========================================================================
  mk('bldg_wedge_south', {
    title: 'Teknologibygget · Server Vault, CS Lab & Gemma AI Studio',
    subtitleNo: 'B1 Serverhall · 1F Datalab · 2F AI-studio',
    accentColor: 0x2563eb,
    entryLocalX: -14.0,
    entryLocalZ: 0,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Server Rack Vault & VR Compute Bunker',
        nameNo: 'U1 Serverhall & VR-bunker',
        floorColor: 0x222934,
        wallColor: 0x4f5a68,
        floorTexture: 'concrete',
        zones: [
          { id: 'server_b1', name: 'High-Density Compute Vault', nameNo: 'Serverhall', lx: 2, lz: 0, w: 26, d: 20, floorColor: 0x212c3b },
        ],
        furniture: [
          stairItem('tek_b1_up', 'up', 0, -12.5, -7.5, true),
          {
            id: 'tek_b1_rack_1',
            kind: 'server_rack',
            label: 'Campus Compute Rack A',
            actionLabel: 'Inspect Gemma Compute Nodes',
            thoughtNo: 'Sjekker GPU-serverne i kjelleren på Teknologibygget!',
            thoughtEn: 'Inspecting campus compute nodes down in the B1 vault!',
            actionKind: 'lab',
            lx: 2.0,
            lz: -4.5,
            halfW: 2.0,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 14 },
          },
          {
            id: 'tek_b1_rack_2',
            kind: 'server_rack',
            label: 'Campus Compute Rack B',
            actionLabel: 'Deploy Microservice Patch',
            thoughtNo: 'Overvåker kjøling og oppetid i serverhallen.',
            thoughtEn: 'Checking liquid cooling & cluster uptime in B1.',
            actionKind: 'lab',
            lx: 9.0,
            lz: 4.0,
            halfW: 2.0,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Computer Science Lab & Startup Lounge',
        nameNo: '1F Datalab & Gründerlounge',
        floorColor: 0x4a3625,
        wallColor: 0x8d97a4,
        floorTexture: 'wood',
        zones: [
          { id: 'cslab', name: 'Computer Science Lab', nameNo: 'Datalab', lx: 4, lz: -5.5, w: 22, d: 11, floorColor: 0x423021 },
          { id: 'biz', name: 'Startup Pitch Lounge', nameNo: 'Gründerlounge', lx: 4, lz: 6.0, w: 22, d: 10, floorColor: 0x5c442e },
        ],
        furniture: [
          stairItem('tek_1f_down', 'down', -1, -12.5, -7.5, true),
          stairItem('tek_1f_up', 'up', 1, -12.5, 7.5, false),
          {
            id: 'tek_desk_1',
            kind: 'study_desk',
            label: 'Dual-Monitor Dev Desk',
            actionLabel: 'Code & Ship Feature',
            thoughtNo: 'Koder TypeScript og Three.js på datalab!',
            thoughtEn: 'Building 3D apps at Teknologibygget PC lab!',
            actionKind: 'studying',
            lx: 2.0,
            lz: -6.0,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 16 },
          },
          {
            id: 'tek_desk_2',
            kind: 'study_desk',
            label: 'AI & Data Science Pod',
            actionLabel: 'Train Campus Model',
            thoughtNo: 'Analyserer datasett fra Ålesund!',
            thoughtEn: 'Crunching models at the Data Science pod!',
            actionKind: 'studying',
            lx: 10.5,
            lz: -6.0,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
          {
            id: 'tek_sofa',
            kind: 'lounge_sofa',
            label: 'Startup Pitch Sofa',
            actionLabel: 'Brainstorm Startup Idea',
            thoughtNo: 'Idémyldring i grunderloungen!',
            thoughtEn: 'Brainstorming startup pitches on the lounge sofa!',
            actionKind: 'lounge',
            lx: 3.5,
            lz: 6.0,
            halfW: 2.1,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { social: 22, fun: 16, energy: 14 },
          },
          {
            id: 'tek_coffee',
            kind: 'coffee_bar',
            label: 'Tech Fuel Espresso Bar',
            actionLabel: 'Pour Coding Coffee',
            thoughtNo: 'Kaffe + kode = sant!',
            thoughtEn: 'Fueling up on hot coffee in Teknologibygget!',
            actionKind: 'coffee',
            lx: -5.5,
            lz: 7.5,
            halfW: 1.8,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { caffeine: 32, energy: 10 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F AI & Game Dev Studio',
        nameNo: '2F AI & Spillutvikling',
        floorColor: 0x4c3827,
        wallColor: 0x8994a2,
        floorTexture: 'wood',
        zones: [
          { id: 'ai_2f', name: 'Open-Source AI Studio', nameNo: 'AI-studio', lx: 2, lz: 0, w: 26, d: 20, floorColor: 0x473424 },
        ],
        furniture: [
          stairItem('tek_2f_down', 'down', 0, -12.5, 7.5, false),
          stairItem('tek_2f_up', 'up', 2, -12.5, -7.5, true),
          {
            id: 'tek_2f_board',
            kind: 'whiteboard',
            label: 'Agent Architecture Board',
            actionLabel: 'Design Autonomous Agents',
            thoughtNo: 'Skisserer intelligente agenter på 2F AI-studio!',
            thoughtEn: 'Sketching autonomous agent minds on the 2F board!',
            actionKind: 'studying',
            lx: 8.5,
            lz: -4.0,
            halfW: 0.8,
            halfD: 2.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 30, fun: 16 },
          },
          {
            id: 'tek_2f_desk',
            kind: 'study_desk',
            label: '2F Graphics Workstation',
            actionLabel: 'Benchmark Shaders',
            thoughtNo: 'Finpusser lyssetting og skygger i 2. etasje!',
            thoughtEn: 'Tuning WebGL shaders up on 2F!',
            actionKind: 'studying',
            lx: 0,
            lz: 3.5,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, fun: 16 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F Startup Boardroom & Demo Sky Loft',
        nameNo: '3F Demoloft & Styrerom',
        floorColor: 0x4e3a29,
        wallColor: 0x8994a2,
        floorTexture: 'wood',
        zones: [
          { id: 'tek_3f', name: '3F Investor Pitch & Demo Loft', nameNo: 'Demoloft', lx: 2, lz: 0, w: 26, d: 20, floorColor: 0x483525 },
        ],
        furniture: [
          stairItem('tek_3f_down', 'down', 1, -12.5, -7.5, true),
          {
            id: 'tek_3f_table',
            kind: 'dining_table',
            label: '3F Venture Pitch Table',
            actionLabel: 'Pitch Startup Deck',
            thoughtNo: 'Presenterer tech-startup i 3. etasje!',
            thoughtEn: 'Pitching Ålesund tech startups up on 3F!',
            actionKind: 'sitting',
            lx: 4,
            lz: -2.0,
            halfW: 2.3,
            halfD: 1.2,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22, social: 22 },
          },
          {
            id: 'tek_3f_sofa',
            kind: 'lounge_sofa',
            label: '3F Skyline Demo Lounge',
            actionLabel: 'Relax After Demo Day',
            thoughtNo: 'Slapper av etter pitch i toppetasjen.',
            thoughtEn: 'Unwinding in the 3F Teknologibygget demo loft.',
            actionKind: 'lounge',
            lx: 5,
            lz: 5.5,
            halfW: 2.0,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 22, fun: 16 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 8. SUNDEBYGGET (B1 Band Bunker & Exam Archive, 1F Lecture Hall & Seminar, 2F Thesis Gallery)
  // =========================================================================
  mk('bldg_east_wing', {
    title: 'Sundebygget Øst · Band Bunker, Lecture & Thesis Wing',
    subtitleNo: 'B1 Bandbunker · 1F Forelesning · 2F Masterlesesal',
    accentColor: 0x059669,
    entryLocalX: -6.5,
    entryLocalZ: 24.0,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Student Band Rehearsal Bunker & Archives',
        nameNo: 'U1 Øvingsrom & Eksamensarkiv',
        floorColor: 0x2c3038,
        wallColor: 0x565e6b,
        floorTexture: 'concrete',
        zones: [
          { id: 'band_b1', name: 'Acoustic Band Bunker', nameNo: 'Bandrom', lx: 0, lz: -14, w: 16, d: 28, floorColor: 0x3b2d34 },
          { id: 'arch_b1', name: 'Thesis Print Archive', nameNo: 'Arkiv', lx: 0, lz: 16, w: 16, d: 26, floorColor: 0x2b3640 },
        ],
        furniture: [
          stairItem('sun_b1_up', 'up', 0, -5.5, 29.0, false),
          {
            id: 'sun_b1_band',
            kind: 'band_stage',
            label: 'Student Band Jam Stage',
            actionLabel: 'Jam on Basement Synths & Amps',
            thoughtNo: 'Øver med studentbandet nede i Sundebygget-bunkeren!',
            thoughtEn: 'Jamming with the campus indie band down in B1!',
            actionKind: 'lounge',
            lx: 0,
            lz: -18.0,
            halfW: 3.2,
            halfD: 1.8,
            solid: true,
            interactable: true,
            needsBoost: { fun: 34, social: 24 },
          },
          {
            id: 'sun_b1_books',
            kind: 'bookshelf',
            label: 'Historic Thesis Binding Archive',
            actionLabel: 'Browse Past Master Theses',
            thoughtNo: 'Finner inspirasjon i gamle masteroppgaver!',
            thoughtEn: 'Browsing past NTNU Ålesund master theses in B1.',
            actionKind: 'studying',
            lx: 4.5,
            lz: 16.0,
            halfW: 1.0,
            halfD: 3.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Lecture Hall & East Seminar Wing',
        nameNo: '1F Forelesningssal & Grupperom',
        floorColor: 0x4e3927,
        wallColor: 0x8e99a4,
        floorTexture: 'wood',
        zones: [
          { id: 'lec', name: 'Sundebygget Lecture Hall', nameNo: 'Forelesningssal', lx: 0, lz: -14, w: 16, d: 30, floorColor: 0x453222 },
          { id: 'sem', name: 'East Seminar Study Wing', nameNo: 'Grupperom', lx: 0, lz: 16, w: 16, d: 28, floorColor: 0x533d2a },
        ],
        furniture: [
          stairItem('sun_1f_down', 'down', -1, -5.5, 29.0, false),
          stairItem('sun_1f_up', 'up', 1, 5.5, 29.0, true),
          {
            id: 'sun_lectern',
            kind: 'auditorium_lectern',
            label: 'Sundebygget Lectern',
            actionLabel: 'Review Lecture Slides',
            thoughtNo: 'Går gjennom forelesningsfoilene i Sundebygget.',
            thoughtEn: 'Previewing lecture slides in Sundebygget!',
            actionKind: 'studying',
            lx: 0,
            lz: -26,
            halfW: 2.0,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 26, social: 14 },
          },
          {
            id: 'sun_row_1',
            kind: 'auditorium_row',
            label: 'Sunlit Lecture Rows',
            actionLabel: 'Sit in Lecture Hall',
            thoughtNo: 'Følger morgenforelesning i Sundebygget.',
            thoughtEn: 'Attending morning lecture in Sundebygget.',
            actionKind: 'sitting',
            lx: 0,
            lz: -16,
            halfW: 4.5,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 24, energy: 12 },
          },
          {
            id: 'sun_desk_1',
            kind: 'study_desk',
            label: 'East Terrace Study Desk',
            actionLabel: 'Study by East Window',
            thoughtNo: 'Rolig lesestund med utsikt mot amfiet.',
            thoughtEn: 'Quiet studying overlooking the green terraces.',
            actionKind: 'studying',
            lx: 3.5,
            lz: 10.0,
            halfW: 1.8,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28 },
          },
          {
            id: 'sun_books',
            kind: 'bookshelf',
            label: 'Course Archive Shelves',
            actionLabel: 'Check Reference Books',
            thoughtNo: 'Leter opp pensumlitteratur.',
            thoughtEn: 'Pulling course reference volumes.',
            actionKind: 'studying',
            lx: 6.5,
            lz: 20.0,
            halfW: 0.9,
            halfD: 2.4,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22 },
          },
        ],
      },
      {
        level: 1,
        code: '2F',
        name: '2F Quiet Master Lesesal Gallery',
        nameNo: '2F Masterlesesal',
        floorColor: 0x4b4238,
        wallColor: 0x8c97a3,
        floorTexture: 'wood',
        zones: [
          { id: 'sun_2f', name: 'Quiet Master Reading Gallery', nameNo: 'Masterlesesal', lx: 0, lz: 0, w: 16, d: 58, floorColor: 0x4f4336 },
        ],
        furniture: [
          stairItem('sun_2f_down', 'down', 0, 5.5, 29.0, true),
          stairItem('sun_2f_up', 'up', 2, -5.5, 29.0, false),
          {
            id: 'sun_2f_desk_1',
            kind: 'study_desk',
            label: '2F Window Thesis Desk',
            actionLabel: 'Write Thesis on 2F',
            thoughtNo: 'Skriver konsentrert i 2. etasje på Sundebygget!',
            thoughtEn: 'Deep thesis writing up in Sundebygget 2F!',
            actionKind: 'studying',
            lx: 0,
            lz: -10,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 34 },
          },
        ],
      },
      {
        level: 2,
        code: '3F',
        name: '3F East Ridge Seminar & Thesis Penthouse',
        nameNo: '3F Toppseminar & Utsikt',
        floorColor: 0x4d3928,
        wallColor: 0x8a95a2,
        floorTexture: 'wood',
        zones: [
          { id: 'sun_3f', name: '3F Amphitheater Overlook Lounge', nameNo: 'Amfiutsikt', lx: 0, lz: 0, w: 16, d: 58, floorColor: 0x493727 },
        ],
        furniture: [
          stairItem('sun_3f_down', 'down', 1, -5.5, 29.0, false),
          {
            id: 'sun_3f_desk',
            kind: 'study_desk',
            label: '3F Quiet Ridge Study Table',
            actionLabel: 'Study Overlooking Forest Ridge',
            thoughtNo: 'Deilig ro i 3. etasje på Sundebygget!',
            thoughtEn: 'Peaceful focus up on Sundebygget 3F overlooking the ridge!',
            actionKind: 'studying',
            lx: 0,
            lz: -12,
            halfW: 2.2,
            halfD: 1.0,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 34, nature: 14 },
          },
          {
            id: 'sun_3f_sofa',
            kind: 'lounge_sofa',
            label: '3F Birch Overlook Sofa',
            actionLabel: 'Rest on 3F Terrace Overlook',
            thoughtNo: 'Tar en pause med utsikt over amfiet.',
            thoughtEn: 'Resting up in the 3F Sundebygget lounge.',
            actionKind: 'lounge',
            lx: 0,
            lz: 8,
            halfW: 2.1,
            halfD: 1.1,
            solid: true,
            interactable: true,
            needsBoost: { energy: 24, nature: 18 },
          },
        ],
      },
    ],
  });

  // =========================================================================
  // 9. FOGDEGÅRDEN HISTORIC HOUSES (2F villas: B1..2F; 1-story cottages: B1..1F matching 6.2-6.5m height)
  // =========================================================================
  const historicHouses = [
    { id: 'house_fogde_red', title: 'Fogdegården Rødtak · Student Villa', sub: 'B1 Steinkjeller · 1F Peisestue · 2F Loft' },
    { id: 'house_fogde_white', title: 'Fogdegården Hovedhus · Club House', sub: 'B1 Kjellerstue · 1F Foreningsstue · 2F Leseloft' },
    { id: 'house_cottage_west', title: 'Vesthuset · Garden Study Cottage', sub: 'B1 Kjeller · 1F Stillehytte' },
    { id: 'house_cottage_east', title: 'Østhuset · Historic Reading Annex', sub: 'B1 Kjeller · 1F Trehytte' },
  ];
  for (const hh of historicHouses) {
    const hb = byId.get(hh.id);
    if (!hb) continue;
    const isSmall = hb.halfW < 5.5;
    const stairX = Math.max(1.4, hb.halfW * 0.56);
    const stairZ = Math.max(1.2, hb.halfD * 0.45);
    const houseLevels: InteriorLevelSpec[] = [
      {
        level: -1,
        code: 'B1',
        name: 'Historic Stone Cellar & Cozy Cocoa Den',
        nameNo: 'U1 Steinkjeller & Kakaokrok',
        floorColor: 0x33373d,
        wallColor: 0x62676e,
        floorTexture: 'concrete',
        zones: [
          { id: 'cellar', name: '19th-Century Stone Cellar', nameNo: 'Steinkjeller', lx: 0, lz: 0, w: hb.halfW * 1.7, d: hb.halfD * 1.6, floorColor: 0x363b42 },
        ],
        furniture: [
          stairItem(`${hh.id}_b1_up`, 'up', 0, stairX, stairZ),
          {
            id: `${hh.id}_b1_sofa`,
            kind: 'lounge_sofa',
            label: 'Stone Cellar Rug & Sofa',
            actionLabel: 'Cozy Up in Stone Cellar',
            thoughtNo: 'Utrolig koselig nede i den gamle steinkjelleren!',
            thoughtEn: 'Super cozy down in the historic stone cellar!',
            actionKind: 'lounge',
            lx: -hb.halfW * 0.28,
            lz: -hb.halfD * 0.15,
            halfW: isSmall ? 1.1 : 1.6,
            halfD: 0.85,
            solid: true,
            interactable: true,
            needsBoost: { energy: 26, fun: 16 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Timber Parlor & Fireplace',
        nameNo: '1F Peisestue',
        floorColor: 0x543e2b,
        wallColor: 0x9b9284,
        floorTexture: 'wood',
        zones: [
          { id: 'hearth', name: 'Timber Parlor', nameNo: 'Peisestue', lx: 0, lz: 0, w: hb.halfW * 1.7, d: hb.halfD * 1.6, floorColor: 0x5c4430 },
        ],
        furniture: [
          stairItem(`${hh.id}_1f_down`, 'down', -1, stairX, stairZ),
          ...(!isSmall ? [stairItem(`${hh.id}_1f_up`, 'up', 1, -stairX, stairZ)] : []),
          {
            id: `${hh.id}_hearth`,
            kind: 'fireplace_hearth',
            label: 'Norwegian Brick Fireplace',
            actionLabel: 'Warm Up by Hearth',
            thoughtNo: 'Varmer hendene foran peisen på Fogdegården!',
            thoughtEn: 'Warming up by the cozy Fogdegården fireplace!',
            actionKind: 'lounge',
            lx: -hb.halfW * 0.42,
            lz: -hb.halfD * 0.42,
            halfW: 1.1,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { energy: 24, fun: 16 },
          },
          {
            id: `${hh.id}_sofa`,
            kind: 'lounge_sofa',
            label: 'Heritage Club Sofa',
            actionLabel: 'Relax in Timber Lounge',
            thoughtNo: 'Ekte sunnmørsk hyttekos på campus!',
            thoughtEn: 'Cozy Norwegian cabin vibes right on campus!',
            actionKind: 'lounge',
            lx: hb.halfW * 0.35,
            lz: -hb.halfD * 0.25,
            halfW: isSmall ? 1.2 : 1.7,
            halfD: 0.85,
            solid: true,
            interactable: true,
            needsBoost: { energy: 20, social: 14 },
          },
          {
            id: `${hh.id}_table`,
            kind: 'study_desk',
            label: 'Pine Reading Table',
            actionLabel: 'Study & Sip Cocoa',
            thoughtNo: 'Drikker varm kakao ved furubordet.',
            thoughtEn: 'Reading peacefully at the heritage pine table.',
            actionKind: 'studying',
            lx: 0,
            lz: isSmall ? 0.2 : 0.4,
            halfW: isSmall ? 1.0 : 1.4,
            halfD: 0.75,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 22, caffeine: 12 },
          },
        ],
      },
    ];
    if (!isSmall) {
      houseLevels.push({
        level: 1,
        code: '2F',
        name: '2F Timber Attic Study Loft',
        nameNo: '2F Skråtakloft',
        floorColor: 0x574230,
        wallColor: 0x948c7e,
        floorTexture: 'wood',
        zones: [
          { id: 'attic', name: 'Timber Attic Loft', nameNo: 'Leseloft', lx: 0, lz: 0, w: hb.halfW * 1.65, d: hb.halfD * 1.55, floorColor: 0x5c4633 },
        ],
        furniture: [
          stairItem(`${hh.id}_2f_down`, 'down', 0, -stairX, stairZ),
          {
            id: `${hh.id}_2f_desk`,
            kind: 'study_desk',
            label: 'Attic Gable Study Desk',
            actionLabel: 'Read in Attic Loft',
            thoughtNo: 'Stille lesekrok oppe under takbjelkene.',
            thoughtEn: 'Quiet reading nook under the 2F timber rafters.',
            actionKind: 'studying',
            lx: 0,
            lz: -hb.halfD * 0.22,
            halfW: 1.4,
            halfD: 0.75,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 28, energy: 8 },
          },
        ],
      });
    }
    mk(hh.id, {
      title: hh.title,
      subtitleNo: hh.sub,
      accentColor: 0xb45309,
      entryLocalX: 0,
      entryLocalZ: Math.max(1.2, hb.halfD - 1.7),
      levels: houseLevels,
    });
  }

  // =========================================================================
  // 10. FJORD BOATHOUSES (B1 Tidal Boat Slipway, 1F Timber Boat Bay)
  // =========================================================================
  const naustList = [
    { id: 'naust_1', title: 'Gult Naust · Fjord Kayak Shed', sub: 'B1 Stø & Båtslip · 1F Kajakkloft' },
    { id: 'naust_2', title: 'Ronaustet · NTNU Rowing Club', sub: 'B1 Våtdokk · 1F Regattaloft' },
    { id: 'naust_3', title: 'Sørnaustet · Coastal Boat Shed', sub: 'B1 Båtslip · 1F Bryggebod' },
  ];
  for (const nn of naustList) {
    mk(nn.id, {
      title: nn.title,
      subtitleNo: nn.sub,
      accentColor: 0x0284c7,
      entryLocalX: 2.2,
      entryLocalZ: 0,
      levels: [
        {
          level: -1,
          code: 'B1',
          name: 'B1 Wet Tidal Slipway & Boat Ramp',
          nameNo: 'U1 Båtstø & Fjordslip',
          floorColor: 0x263442,
          wallColor: 0x525e6b,
          floorTexture: 'concrete',
          zones: [
            { id: 'slip_b1', name: 'Tidal Boat Slipway', nameNo: 'Båtstø', lx: 0, lz: 0, w: 7.4, d: 5.2, floorColor: 0x233344 },
          ],
          furniture: [
            stairItem(`${nn.id}_b1_up`, 'up', 0, 2.3, 1.4),
            {
              id: `${nn.id}_b1_kayak`,
              kind: 'kayak_rack',
              label: 'Lower Slipway Sea Kayaks',
              actionLabel: 'Launch Kayak onto Fjord Slip',
              thoughtNo: 'Sjørampen rett ut i Borgundfjorden!',
              thoughtEn: 'Slipway opening straight out onto Borgundfjorden!',
              actionKind: 'lounge',
              lx: -1.4,
              lz: -0.6,
              halfW: 1.7,
              halfD: 0.85,
              solid: true,
              interactable: true,
              needsBoost: { fun: 28, nature: 30 },
            },
          ],
        },
        {
          level: 0,
          code: '1F',
          name: '1F Timber Boat Bay & Tide Charts',
          nameNo: '1F Naustgulv',
          floorColor: 0x59422c,
          wallColor: 0x7c6044,
          floorTexture: 'wood',
          zones: [
            { id: 'dock_bay', name: 'Timber Boat Bay', nameNo: 'Naustgulv', lx: 0, lz: 0, w: 7.4, d: 5.2, floorColor: 0x5c442d },
          ],
          furniture: [
            stairItem(`${nn.id}_1f_down`, 'down', -1, 2.3, 1.4),
            {
              id: `${nn.id}_kayak`,
              kind: 'kayak_rack',
              label: 'Fjord Kayak & Oar Rack',
              actionLabel: 'Prep Fjord Kayak Gear',
              thoughtNo: 'Gjør klar kajakken til tur på Borgundfjorden!',
              thoughtEn: 'Prepping sea kayak gear for Borgundfjorden!',
              actionKind: 'lounge',
              lx: -1.8,
              lz: -1.4,
              halfW: 1.7,
              halfD: 0.8,
              solid: true,
              interactable: true,
              needsBoost: { fun: 26, nature: 28 },
            },
            {
              id: `${nn.id}_bench`,
              kind: 'robotics_bench',
              label: 'Nautical Rope & Chart Bench',
              actionLabel: 'Check Tide & Wind Log',
              thoughtNo: 'Sjekker tidevann og vindretning ved naustet.',
              thoughtEn: 'Checking Borgundfjorden tide & wind charts!',
              actionKind: 'studying',
              lx: -1.4,
              lz: 1.5,
              halfW: 1.4,
              halfD: 0.7,
              solid: true,
              interactable: true,
              needsBoost: { knowledge: 18, nature: 20 },
            },
          ],
        },
      ],
    });
  }

  // =========================================================================
  // 11. CABIN IN THE WOODS · NEW PLAYER SETUP CABIN (B1 Cozy Wood Cellar, 1F Mirror + Diary + Green Door)
  // =========================================================================
  mk('bldg_setup_cabin', {
    title: 'Skogshytta · Forest Setup Cabin',
    subtitleNo: 'B1 Vedkjeller · 1F Speil, Dagbok & Grønn Dør',
    accentColor: 0x10b981,
    entryLocalX: 0,
    entryLocalZ: 2.5,
    levels: [
      {
        level: -1,
        code: 'B1',
        name: 'B1 Timber Cellar & Hearth Reserve',
        nameNo: 'U1 Vedkjeller',
        floorColor: 0x3a2a1d,
        wallColor: 0x5c4634,
        floorTexture: 'wood',
        zones: [
          { id: 'cabin_b1', name: 'Timber Root Cellar', nameNo: 'Kjellerstue', lx: 0, lz: 0, w: 9.6, d: 7.6, floorColor: 0x423021 },
        ],
        furniture: [
          stairItem('cabin_b1_up', 'up', 0, -3.6, 2.2),
          {
            id: 'cabin_b1_sofa',
            kind: 'lounge_sofa',
            label: 'Wool Rug & Timber Bench',
            actionLabel: 'Relax in Timber Cellar',
            thoughtNo: 'Varmt og koselig nede i hyttekjelleren.',
            thoughtEn: 'Warm & quiet down in the cabin timber cellar.',
            actionKind: 'lounge',
            lx: 1.5,
            lz: -0.8,
            halfW: 1.6,
            halfD: 0.9,
            solid: true,
            interactable: true,
            needsBoost: { energy: 24, fun: 12 },
          },
          {
            id: 'cabin_b1_rack',
            kind: 'kayak_rack',
            label: 'Nordic Skis & Trail Gear',
            actionLabel: 'Inspect Sunnmøre Mountain Skis',
            thoughtNo: 'Ski og tursekk klare for Sunnmørsalpene!',
            thoughtEn: 'Mountain skis & gear ready for Ålesund adventures!',
            actionKind: 'lounge',
            lx: 1.8,
            lz: 2.0,
            halfW: 1.6,
            halfD: 0.75,
            solid: true,
            interactable: true,
            needsBoost: { nature: 20, fun: 14 },
          },
        ],
      },
      {
        level: 0,
        code: '1F',
        name: '1F Pine Cabin · Mirror, Diary & Ride Out',
        nameNo: '1F Hyttestue · Speil & Dagbok',
        floorColor: 0x543c28,
        wallColor: 0x8d6e4c,
        floorTexture: 'wood',
        zones: [
          { id: 'cabin_main', name: 'Timber Cabin Living Room', nameNo: 'Hyttestue', lx: 0, lz: 0, w: 9.6, d: 7.6, floorColor: 0x5c432d },
        ],
        furniture: [
          stairItem('cabin_1f_down', 'down', -1, -3.6, 2.2),
          {
            id: 'cabin_mirror',
            kind: 'cabin_mirror',
            label: 'Vanity Mirror (Looks & Outfits)',
            actionLabel: 'Look in Mirror · Set Looks',
            thoughtNo: 'Tester antrekk og stil i hyttespeilet!',
            thoughtEn: 'Checking my style & outfits in the cabin mirror!',
            actionKind: 'mirror',
            lx: -2.8,
            lz: -2.4,
            halfW: 1.0,
            halfD: 0.65,
            solid: true,
            interactable: true,
            needsBoost: { fun: 16 },
          },
          {
            id: 'cabin_diary',
            kind: 'cabin_diary',
            label: 'Student Setup Diary (Paper Info)',
            actionLabel: 'Write in Diary · Set Info & MBTI',
            thoughtNo: 'Skriver inn studieprogram, MBTI og mål i dagboka!',
            thoughtEn: 'Filling out my campus role, MBTI & bio in the diary!',
            actionKind: 'diary',
            lx: 2.8,
            lz: -2.2,
            halfW: 1.1,
            halfD: 0.75,
            solid: true,
            interactable: true,
            needsBoost: { knowledge: 14 },
          },
          {
            id: 'cabin_hearth',
            kind: 'fireplace_hearth',
            label: 'Crackling Birch Fireplace',
            actionLabel: 'Warm Hands by Hearth',
            thoughtNo: 'Deilig peiskos før første skoledag på NTNU!',
            thoughtEn: 'Cozy birch fire before heading to NTNU Ålesund!',
            actionKind: 'lounge',
            lx: 0,
            lz: -3.2,
            halfW: 1.0,
            halfD: 0.7,
            solid: true,
            interactable: true,
            needsBoost: { energy: 18, fun: 10 },
          },
          {
            id: 'cabin_exit_door',
            kind: 'cabin_exit_door',
            label: 'Cabin Front Door (To Campus Ride)',
            actionLabel: 'Step Out to Campus Car',
            thoughtNo: 'Klar for bilen til NTNU Ålesund!',
            thoughtEn: 'Ready to hop in the car to NTNU Ålesund!',
            actionKind: 'cabin_door',
            lx: 0,
            lz: 3.4,
            halfW: 1.0,
            halfD: 0.5,
            solid: false,
            interactable: true,
          },
        ],
      },
    ],
  });

  return map;
}

export function resolveIndoorPlayerPosition(
  hb: EntityHitbox,
  spec: BuildingInteriorSpec,
  wx: number,
  wz: number,
  playerRadius = 0.38,
  floor = 0,
): { x: number; z: number } {
  const lvl = getInteriorLevel(spec, floor);
  const loc = worldToLocal(hb, wx, wz);
  const wallMargin = 0.75 + playerRadius;
  let lx = Math.max(-hb.halfW + wallMargin, Math.min(hb.halfW - wallMargin, loc.lx));
  let lz = Math.max(-hb.halfD + wallMargin, Math.min(hb.halfD - wallMargin, loc.lz));

  for (const item of lvl.furniture) {
    if (!item.solid) continue;
    const dx = lx - item.lx;
    const dz = lz - item.lz;
    const px = item.halfW + playerRadius - Math.abs(dx);
    const pz = item.halfD + playerRadius - Math.abs(dz);
    if (px > 0 && pz > 0) {
      if (px < pz) {
        lx += dx >= 0 ? px : -px;
      } else {
        lz += dz >= 0 ? pz : -pz;
      }
    }
  }

  lx = Math.max(-hb.halfW + wallMargin, Math.min(hb.halfW - wallMargin, lx));
  lz = Math.max(-hb.halfD + wallMargin, Math.min(hb.halfD - wallMargin, lz));
  return localToWorld(hb, lx, lz);
}

export function findNearestInteriorTarget(
  hb: EntityHitbox,
  spec: BuildingInteriorSpec,
  playerX: number,
  playerZ: number,
  floor = 0,
):
  | { kind: 'furniture'; item: InteriorFurnitureItem; dist: number; worldX: number; worldZ: number }
  | { kind: 'exit_door'; door: { id: string; label: string; lx: number; lz: number }; dist: number; worldX: number; worldZ: number } {
  const lvl = getInteriorLevel(spec, floor);
  const loc = worldToLocal(hb, playerX, playerZ);
  let bestFurn: { item: InteriorFurnitureItem; dist: number } | null = null;

  for (const item of lvl.furniture) {
    if (!item.interactable) continue;
    const dx = Math.max(0, Math.abs(loc.lx - item.lx) - item.halfW);
    const dz = Math.max(0, Math.abs(loc.lz - item.lz) - item.halfD);
    const edgeDist = Math.hypot(dx, dz);
    if (edgeDist <= 2.35 && (!bestFurn || edgeDist < bestFurn.dist)) {
      bestFurn = { item, dist: edgeDist };
    }
  }

  let bestDoor = spec.exitDoors[0];
  let bestDoorDist = Infinity;
  for (const d of spec.exitDoors) {
    const dist = Math.hypot(loc.lx - d.lx, loc.lz - d.lz);
    if (dist < bestDoorDist) {
      bestDoorDist = dist;
      bestDoor = d;
    }
  }

  // Only prioritize street-level exit doors on Ground Floor (1F = 0)
  if (floor === 0 && bestDoorDist < 2.4 && (!bestFurn || bestDoorDist < bestFurn.dist + 0.45)) {
    const w = localToWorld(hb, bestDoor.lx, bestDoor.lz);
    return { kind: 'exit_door', door: bestDoor, dist: bestDoorDist, worldX: w.x, worldZ: w.z };
  }
  if (bestFurn) {
    const w = localToWorld(hb, bestFurn.item.lx, bestFurn.item.lz);
    return { kind: 'furniture', item: bestFurn.item, dist: bestFurn.dist, worldX: w.x, worldZ: w.z };
  }
  if (floor === 0) {
    const w = localToWorld(hb, bestDoor.lx, bestDoor.lz);
    return { kind: 'exit_door', door: bestDoor, dist: bestDoorDist, worldX: w.x, worldZ: w.z };
  }
  // On B1/2F/3F when away from furniture, nudge user to nearest staircase on that level
  const stairs = lvl.furniture.find((f) => f.kind === 'stair_up' || f.kind === 'stair_down' || f.kind === 'elevator');
  if (stairs) {
    const w = localToWorld(hb, stairs.lx, stairs.lz);
    return { kind: 'furniture', item: stairs, dist: Math.hypot(loc.lx - stairs.lx, loc.lz - stairs.lz), worldX: w.x, worldZ: w.z };
  }
  const w = localToWorld(hb, bestDoor.lx, bestDoor.lz);
  return { kind: 'exit_door', door: bestDoor, dist: bestDoorDist, worldX: w.x, worldZ: w.z };
}

export function applyFurnitureBoost(player: HumanPlayerState, item: InteriorFurnitureItem): void {
  if (!item.needsBoost) return;
  for (const [k, delta] of Object.entries(item.needsBoost)) {
    const key = k as keyof PlayerNeeds;
    if (typeof delta === 'number' && typeof player.needs[key] === 'number') {
      player.needs[key] = Math.min(100, Math.max(0, player.needs[key] + delta));
    }
  }
}

export function pickNpcInteriorSpot(
  hb: EntityHitbox,
  spec: BuildingInteriorSpec,
  seedIndex: number,
  forcedFloor?: number,
): { x: number; z: number; floor: number; facing: number; label: string; code: string } {
  const safeIdx = Math.floor(Math.abs(Number.isFinite(seedIndex) ? seedIndex : 0));
  const floors = spec.availableFloors.length > 0 ? spec.availableFloors : [0];
  const floor =
    typeof forcedFloor === 'number' && spec.levels[forcedFloor]
      ? forcedFloor
      : floors[safeIdx % floors.length];
  const lvl = getInteriorLevel(spec, floor);
  const candidates = lvl.furniture.filter(
    (f) => f.interactable && f.kind !== 'stair_up' && f.kind !== 'stair_down' && f.kind !== 'elevator',
  );
  if (candidates.length === 0) {
    return { x: hb.x, z: hb.z, floor, facing: 0, label: lvl.name, code: lvl.code };
  }
  const chosen = candidates[safeIdx % candidates.length];
  const standLz = chosen.lz + (chosen.lz > 0 ? -chosen.halfD - 0.65 : chosen.halfD + 0.65);
  const clampedLz = Math.max(-hb.halfD + 1.2, Math.min(hb.halfD - 1.2, standLz));
  const w = localToWorld(hb, chosen.lx, clampedLz);
  const fw = localToWorld(hb, chosen.lx, chosen.lz);
  return {
    x: w.x,
    z: w.z,
    floor,
    facing: Math.atan2(fw.x - w.x, fw.z - w.z),
    label: chosen.label,
    code: lvl.code,
  };
}
