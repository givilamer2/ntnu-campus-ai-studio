import * as THREE from 'three';
import type { EntityHitbox } from '../sim/types';
import {
  FLOOR_HEIGHT_M,
  getInteriorLevel,
  type BuildingInteriorSpec,
  type FurnitureKind,
  type InteriorFloorTextureKind,
  type InteriorFurnitureItem,
} from '../sim/interiorCatalog';
import type { CampusTextureSet } from './proceduralTextures';

export interface BuiltInteriorVisual {
  group: THREE.Group;
  interiorLights: THREE.PointLight[];
  setViewedFloor: (viewedFloor: number) => void;
  setCabinDoorReady?: (ready: boolean) => void;
}

function buildFurnitureMesh(item: InteriorFurnitureItem, castShadow: boolean): THREE.Group {
  const g = new THREE.Group();
  const addBox = (
    w: number,
    h: number,
    d: number,
    color: number,
    x = 0,
    y = h * 0.5,
    z = 0,
    roughness = 0.78,
    emissive = 0x000000,
    emissiveIntensity = 0,
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      envMapIntensity: 0.35,
      emissive,
      emissiveIntensity,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  const w = Math.max(0.8, item.halfW * 2);
  const d = Math.max(0.8, item.halfD * 2);
  const kind: FurnitureKind = item.kind;

  if (kind === 'stair_up' || kind === 'stair_down') {
    const stepCount = 6;
    const stepH = 1.55 / stepCount;
    const stepD = Math.max(0.28, (d * 0.88) / stepCount);
    const isUp = kind === 'stair_up';
    // Side stringers
    addBox(0.14, 1.4, d * 0.92, 0x334155, -w * 0.44, 0.7, 0, 0.65);
    addBox(0.14, 1.4, d * 0.92, 0x334155, w * 0.44, 0.7, 0, 0.65);
    for (let s = 0; s < stepCount; s++) {
      const idx = isUp ? s : stepCount - 1 - s;
      const sy = (s + 0.5) * stepH;
      const sz = -d * 0.38 + idx * stepD;
      addBox(w * 0.78, stepH, stepD * 0.96, 0x7c5839, 0, sy, sz, 0.75);
    }
    // Handrail + directional indicator bar
    addBox(0.07, 0.08, d * 0.9, 0x94a3b8, -w * 0.44, 1.48, 0, 0.4);
    addBox(0.07, 0.08, d * 0.9, 0x94a3b8, w * 0.44, 1.48, 0, 0.4);
    addBox(
      w * 0.52,
      0.08,
      0.18,
      isUp ? 0x10b981 : 0xf59e0b,
      0,
      1.58,
      isUp ? d * 0.36 : -d * 0.36,
      0.35,
      isUp ? 0x10b981 : 0xf59e0b,
      0.55,
    );
  } else if (kind === 'elevator') {
    addBox(w * 0.92, 2.2, d * 0.85, 0x1e293b, 0, 1.1, 0, 0.48);
    // Sliding steel doors
    addBox(w * 0.36, 1.9, 0.08, 0x475569, -w * 0.2, 0.96, d * 0.42, 0.35);
    addBox(w * 0.36, 1.9, 0.08, 0x475569, w * 0.2, 0.96, d * 0.42, 0.35);
    // Illuminated floor display & call panel
    addBox(0.45, 0.16, 0.1, 0x0f172a, 0, 2.02, d * 0.44, 0.25, 0x38bdf8, 0.75);
    addBox(0.14, 0.28, 0.08, 0x334155, w * 0.42, 1.12, d * 0.44, 0.3, 0x22d3ee, 0.45);
  } else if (kind === 'server_rack') {
    addBox(w * 0.88, 2.05, d * 0.82, 0x0f172a, 0, 1.025, 0, 0.45);
    for (let r = 0; r < 5; r++) {
      const ly = 0.42 + r * 0.34;
      addBox(w * 0.74, 0.16, 0.06, 0x1e293b, 0, ly, d * 0.41, 0.35);
      addBox(0.18, 0.05, 0.07, r % 2 === 0 ? 0x10b981 : 0x38bdf8, -w * 0.22, ly, d * 0.42, 0.2, r % 2 === 0 ? 0x10b981 : 0x38bdf8, 0.8);
    }
  } else if (kind === 'pool_table') {
    // Rich oak frame + dark emerald billiard felt + corner pockets
    addBox(w * 0.94, 0.76, d * 0.88, 0x3f2414, 0, 0.38, 0, 0.65);
    addBox(w * 0.82, 0.08, d * 0.76, 0x115e3b, 0, 0.78, 0, 0.82);
    // Colored billiard balls + cues
    addBox(0.1, 0.08, 0.1, 0xd4a33b, -0.22, 0.84, 0, 0.3);
    addBox(0.1, 0.08, 0.1, 0xdc2626, 0.16, 0.84, 0.12, 0.3);
    addBox(0.1, 0.08, 0.1, 0x2563eb, 0.24, 0.84, -0.1, 0.3);
    addBox(w * 0.68, 0.04, 0.04, 0xa16207, 0, 0.82, d * 0.42, 0.55);
  } else if (kind === 'band_stage') {
    // Timber performance riser + amp stacks + mic stand + warm amber stage glow
    addBox(w, 0.42, d, 0x2b1d14, 0, 0.21, 0, 0.78);
    addBox(0.68, 0.82, 0.44, 0x111827, -w * 0.34, 0.83, -d * 0.22, 0.5);
    addBox(0.68, 0.82, 0.44, 0x111827, w * 0.34, 0.83, -d * 0.22, 0.5);
    addBox(0.08, 1.35, 0.08, 0x64748b, 0, 1.1, d * 0.2, 0.35);
    addBox(w * 0.7, 0.08, 0.14, 0xf59e0b, 0, 0.44, d * 0.42, 0.3, 0xf59e0b, 0.75);
  } else if (kind === 'kantine_counter' || kind === 'atrium_desk') {
    const baseColor = kind === 'atrium_desk' ? 0x0369a1 : 0x6b4226;
    addBox(w, 0.95, d, baseColor, 0, 0.475, 0, 0.72);
    addBox(w + 0.14, 0.1, d + 0.14, 0xa8b4c2, 0, 0.98, 0, 0.52);
    if (kind === 'kantine_counter') {
      const trayColors = [0xd97706, 0xb91c1c, 0x15803d, 0xca8a04];
      const count = 4;
      for (let i = 0; i < count; i++) {
        const tx = -w * 0.34 + (i / Math.max(1, count - 1)) * w * 0.68;
        addBox(0.55, 0.1, d * 0.5, trayColors[i % trayColors.length], tx, 1.07, 0, 0.48);
      }
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.9, 0.42, 0.06),
        new THREE.MeshStandardMaterial({
          color: 0x94c5df,
          transparent: true,
          opacity: 0.42,
          roughness: 0.18,
        }),
      );
      glass.position.set(0, 1.25, d * 0.34);
      g.add(glass);
    } else {
      addBox(0.7, 0.48, 0.08, 0x1e293b, -0.5, 1.28, 0, 0.35);
      addBox(0.62, 0.38, 0.09, 0x38bdf8, -0.5, 1.28, 0.01, 0.25, 0x0284c7, 0.65);
      addBox(0.9, 0.55, 0.1, 0x0f172a, 0.7, 1.32, 0, 0.38, 0x0ea5e9, 0.25);
    }
  } else if (kind === 'dining_table') {
    addBox(w * 0.92, 0.08, d * 0.85, 0x8f6239, 0, 0.76, 0, 0.72);
    addBox(w * 0.12, 0.72, d * 0.12, 0x334155, -w * 0.32, 0.36, 0, 0.55);
    addBox(w * 0.12, 0.72, d * 0.12, 0x334155, w * 0.32, 0.36, 0, 0.55);
    for (const sx of [-w * 0.25, w * 0.25]) {
      for (const sz of [-d * 0.52, d * 0.52]) {
        addBox(0.42, 0.45, 0.42, 0x3f4a5a, sx, 0.225, sz, 0.75);
      }
    }
  } else if (kind === 'coffee_bar') {
    addBox(w, 0.95, d, 0x3b1a09, 0, 0.475, 0, 0.76);
    addBox(w + 0.1, 0.09, d + 0.1, 0xb89e78, 0, 0.98, 0, 0.54);
    addBox(0.75, 0.55, 0.52, 0x64748b, -w * 0.24, 1.28, 0, 0.35);
    addBox(0.65, 0.12, 0.45, 0x0f172a, -w * 0.24, 1.56, 0, 0.35);
    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: 0xbfe0f2, transparent: true, opacity: 0.55 }),
    );
    dome.position.set(w * 0.26, 1.14, 0);
    g.add(dome);
  } else if (kind === 'bookshelf') {
    addBox(w, 2.05, d, 0x6e4727, 0, 1.025, 0, 0.82);
    const bookColors = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xb45309, 0x6d28d9];
    for (let row = 0; row < 3; row++) {
      addBox(w * 1.02, 0.28, d * 0.86, bookColors[row % bookColors.length], 0, 0.55 + row * 0.52, 0, 0.72);
    }
  } else if (kind === 'study_desk') {
    addBox(w * 0.94, 0.08, d * 0.86, 0x9b7a53, 0, 0.76, 0, 0.68);
    addBox(0.1, 0.72, d * 0.72, 0x3f4a5a, -w * 0.38, 0.36, 0, 0.58);
    addBox(0.1, 0.72, d * 0.72, 0x3f4a5a, w * 0.38, 0.36, 0, 0.58);
    addBox(0.55, 0.36, 0.05, 0x0f172a, -w * 0.2, 0.98, -d * 0.15, 0.35, 0x38bdf8, 0.42);
    addBox(0.55, 0.36, 0.05, 0x0f172a, w * 0.2, 0.98, -d * 0.15, 0.35, 0x60a5fa, 0.42);
    addBox(0.5, 0.45, 0.5, 0x0369a1, 0, 0.225, d * 0.48, 0.75);
  } else if (kind === 'auditorium_lectern') {
    addBox(w * 0.65, 1.15, d * 0.7, 0x7a5230, 0, 0.575, 0.2, 0.72);
    addBox(w * 1.65, 1.55, 0.12, 0x0f172a, 0, 1.65, -d * 0.45, 0.28, 0x38bdf8, 0.45);
  } else if (kind === 'auditorium_row') {
    addBox(w, 0.48, d * 0.5, 0x1e3a8a, 0, 0.24, 0.15, 0.78);
    addBox(w, 0.52, 0.12, 0x172554, 0, 0.62, 0.36, 0.78);
    addBox(w, 0.08, d * 0.42, 0x937556, 0, 0.76, -0.22, 0.68);
  } else if (kind === 'bridge_sim') {
    addBox(w * 0.92, 0.95, d * 0.52, 0x1e293b, 0, 0.475, -d * 0.18, 0.45);
    for (let si = -1; si <= 1; si++) {
      addBox(w * 0.24, 0.56, 0.08, 0x0f172a, si * w * 0.28, 1.24, -d * 0.25, 0.25, 0x22d3ee, 0.72);
    }
    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.05, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.45, roughness: 0.38 }),
    );
    wheel.position.set(0, 1.08, d * 0.08);
    g.add(wheel);
    addBox(0.65, 0.55, 0.65, 0x334155, 0, 0.275, d * 0.46, 0.7);
  } else if (kind === 'rov_tank') {
    addBox(w, 0.95, d, 0x475569, 0, 0.475, 0, 0.85);
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.5, 0.7, d - 0.5),
      new THREE.MeshStandardMaterial({
        color: 0x0891b2,
        transparent: true,
        opacity: 0.7,
        roughness: 0.18,
        emissive: 0x0369a1,
        emissiveIntensity: 0.22,
      }),
    );
    water.position.y = 0.66;
    g.add(water);
    addBox(0.95, 0.42, 0.72, 0xeab308, 0.35, 0.72, 0, 0.42);
    addBox(0.32, 0.28, 0.32, 0x1e293b, 0.72, 0.72, 0, 0.35);
  } else if (kind === 'robotics_bench') {
    addBox(w, 0.88, d, 0x334155, 0, 0.44, 0, 0.62);
    addBox(w + 0.08, 0.08, d + 0.08, 0x94a3b8, 0, 0.9, 0, 0.45);
    addBox(0.65, 0.68, 0.55, 0x1e293b, -w * 0.22, 1.26, 0, 0.35);
    addBox(0.45, 0.45, 0.38, 0xea580c, -w * 0.22, 1.22, 0.04, 0.45, 0xc2410c, 0.22);
    addBox(0.24, 0.58, 0.24, 0xd97706, w * 0.24, 1.22, 0, 0.4);
  } else if (kind === 'nursing_bed') {
    addBox(w * 0.85, 0.42, d * 0.88, 0x94a3b8, 0, 0.21, 0, 0.58);
    addBox(w * 0.78, 0.22, d * 0.82, 0xcbd5e1, 0, 0.53, 0, 0.85);
    addBox(w * 0.74, 0.08, d * 0.52, 0x3b82f6, 0, 0.66, d * 0.14, 0.82);
    addBox(w * 0.5, 0.12, 0.36, 0xd8e1ea, 0, 0.68, -d * 0.28, 0.85);
    addBox(0.45, 1.25, 0.45, 0x334155, w * 0.42, 0.625, -d * 0.28, 0.45);
    addBox(0.38, 0.28, 0.08, 0x10b981, w * 0.42, 1.32, -d * 0.24, 0.25, 0x10b981, 0.55);
  } else if (kind === 'treadmill') {
    addBox(w * 0.78, 0.18, d * 0.9, 0x1e293b, 0, 0.09, 0, 0.68);
    addBox(w * 0.65, 0.04, d * 0.72, 0x334155, 0, 0.2, 0.06, 0.82);
    addBox(0.12, 1.05, 0.12, 0x64748b, -w * 0.32, 0.62, -d * 0.36, 0.45);
    addBox(0.12, 1.05, 0.12, 0x64748b, w * 0.32, 0.62, -d * 0.36, 0.45);
    addBox(w * 0.74, 0.24, 0.26, 0x0f172a, 0, 1.15, -d * 0.36, 0.35, 0x22d3ee, 0.38);
  } else if (kind === 'lounge_sofa') {
    addBox(w, 0.42, d * 0.78, 0x0369a1, 0, 0.21, 0, 0.85);
    addBox(w, 0.48, 0.22, 0x075985, 0, 0.56, -d * 0.28, 0.85);
    addBox(0.22, 0.36, d * 0.78, 0x075985, -w * 0.44, 0.48, 0, 0.85);
    addBox(0.22, 0.36, d * 0.78, 0x075985, w * 0.44, 0.48, 0, 0.85);
    addBox(w * 0.6, 0.32, 0.52, 0x9a6d42, 0, 0.16, d * 0.54, 0.68);
  } else if (kind === 'fireplace_hearth') {
    addBox(w * 0.9, 1.65, d * 0.85, 0x7c3627, 0, 0.825, 0, 0.88);
    addBox(w * 0.48, 0.55, 0.28, 0x1e293b, 0, 0.42, d * 0.34, 0.8);
    addBox(w * 0.34, 0.34, 0.2, 0xf97316, 0, 0.36, d * 0.36, 0.4, 0xf97316, 0.95);
  } else if (kind === 'kayak_rack') {
    addBox(w, 1.1, 0.18, 0x6b4226, 0, 0.55, -d * 0.25, 0.82);
    addBox(w, 1.1, 0.18, 0x6b4226, 0, 0.55, d * 0.25, 0.82);
    addBox(w * 1.05, 0.24, 0.55, 0xeab308, 0, 0.78, -d * 0.15, 0.45);
    addBox(w * 1.02, 0.24, 0.55, 0xea580c, 0, 1.15, d * 0.12, 0.45);
  } else if (kind === 'whiteboard') {
    addBox(w, 1.55, d, 0x64748b, 0, 1.1, 0, 0.45);
    addBox(w * 0.88, 0.95, d * 0.9, 0xcbd5e1, 0, 1.25, 0, 0.4, 0x94a3b8, 0.08);
  } else if (kind === 'cabin_mirror') {
    // Oak standing vanity table + tall arched silver mirror + warm glow trim
    addBox(w * 0.9, 0.72, d * 0.85, 0x5c3d24, 0, 0.36, 0, 0.76);
    addBox(w * 0.78, 1.48, 0.14, 0x452b18, 0, 1.42, -d * 0.18, 0.7);
    addBox(w * 0.64, 1.3, 0.16, 0xbae6fd, 0, 1.44, -d * 0.16, 0.1, 0x38bdf8, 0.38);
    addBox(0.14, 0.28, 0.14, 0xfef08a, -w * 0.3, 0.86, d * 0.15, 0.3, 0xf59e0b, 0.6);
    addBox(0.14, 0.24, 0.14, 0xfef08a, w * 0.3, 0.84, d * 0.15, 0.3, 0xf59e0b, 0.6);
  } else if (kind === 'cabin_diary') {
    // Oak writing desk + open leather-bound diary + brass reading lamp
    addBox(w * 0.92, 0.08, d * 0.86, 0x7c512c, 0, 0.74, 0, 0.68);
    addBox(0.1, 0.7, d * 0.72, 0x452b18, -w * 0.38, 0.35, 0, 0.75);
    addBox(0.1, 0.7, d * 0.72, 0x452b18, w * 0.38, 0.35, 0, 0.75);
    // Open leather book + cream pages + glowing pen
    addBox(0.68, 0.05, 0.48, 0x7f1d1d, -0.1, 0.8, 0.04, 0.7);
    addBox(0.6, 0.06, 0.42, 0xfef3c7, -0.1, 0.82, 0.04, 0.75, 0xfef3c7, 0.18);
    addBox(0.12, 0.45, 0.12, 0xb45309, w * 0.32, 0.98, -d * 0.18, 0.35);
    addBox(0.28, 0.22, 0.28, 0xfef08a, w * 0.32, 1.24, -d * 0.18, 0.25, 0xf59e0b, 0.72);
  } else if (kind === 'cabin_exit_door') {
    // Timber front door frame + status threshold glow strip (amber until Mirror+Diary done, then glowing green!)
    const statusMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      roughness: 0.28,
    });
    addBox(0.18, 2.2, 0.28, 0x3b2414, -w * 0.48, 1.1, 0, 0.72);
    addBox(0.18, 2.2, 0.28, 0x3b2414, w * 0.48, 1.1, 0, 0.72);
    addBox(w, 0.22, 0.32, 0x3b2414, 0, 2.15, 0, 0.72);
    const threshold = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.12, 0.56), statusMat);
    threshold.position.set(0, 0.06, 0);
    g.add(threshold);
    const archGlow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.14, 0.18), statusMat);
    archGlow.position.set(0, 1.98, -0.08);
    g.add(archGlow);
    g.userData.cabinDoorStatusMat = statusMat;
  } else {
    // plant_planter
    addBox(w * 0.7, 0.52, d * 0.7, 0x7a5230, 0, 0.26, 0, 0.85);
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(Math.min(w, d) * 0.48, 0),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.82, envMapIntensity: 0.3 }),
    );
    bush.position.y = 0.88;
    g.add(bush);
  }

  return g;
}

function selectFloorTexture(
  textures: CampusTextureSet,
  kind: InteriorFloorTextureKind,
): THREE.CanvasTexture {
  if (kind === 'wood') return textures.woodFloor;
  if (kind === 'concrete') return textures.basementConcrete;
  return textures.slateFloor;
}

type InteriorArchetype =
  | 'rotunda'
  | 'maritime'
  | 'tower'
  | 'lab'
  | 'tech'
  | 'heritage'
  | 'boathouse'
  | 'cabin';

function inferInteriorArchetype(buildingId: string): InteriorArchetype {
  if (buildingId === 'bldg_ankeret') return 'rotunda';
  if (buildingId.startsWith('bldg_nmk_')) return 'maritime';
  if (buildingId === 'bldg_lanternen_tower') return 'tower';
  if (buildingId === 'bldg_lab_hall') return 'lab';
  if (buildingId === 'bldg_wedge_south' || buildingId === 'bldg_east_wing') return 'tech';
  if (buildingId.startsWith('naust_')) return 'boathouse';
  if (buildingId === 'bldg_setup_cabin') return 'cabin';
  return 'heritage';
}

function addArchetypeArchitecture(
  lvlGroup: THREE.Group,
  archetype: InteriorArchetype,
  levelNum: number,
  fullW: number,
  fullD: number,
  wallH: number,
  accentColor: number,
): void {
  const hw = fullW * 0.5;
  const hd = fullD * 0.5;
  const isBasement = levelNum < 0;

  if (archetype === 'rotunda') {
    // Ankeret circular atrium columns & mezzanine ring balustrade
    const colMat = new THREE.MeshStandardMaterial({
      color: isBasement ? 0x475569 : 0x7c5a3c,
      roughness: 0.65,
      envMapIntensity: 0.3,
    });
    const colGeo = new THREE.CylinderGeometry(0.28, 0.32, wallH + 0.15, 10);
    const ringR = Math.min(hw, hd) * 0.44;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(Math.cos(a) * ringR, 0.32 + wallH * 0.5, Math.sin(a) * ringR);
      lvlGroup.add(col);
    }
    if (levelNum >= 1) {
      const ringRail = new THREE.Mesh(
        new THREE.TorusGeometry(ringR * 0.72, 0.08, 6, 24),
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45 }),
      );
      ringRail.rotation.x = Math.PI / 2;
      ringRail.position.set(0, 1.05, 0);
      lvlGroup.add(ringRail);
    }
  } else if (archetype === 'maritime') {
    // NMK heavy naval steel structural ribs + illuminated porthole frames along hull walls
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.35,
      roughness: 0.52,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      metalness: 0.5,
      roughness: 0.38,
    });
    const portGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    const ribSpan = Math.max(8, fullW - 6);
    const count = 4;
    for (let i = 0; i < count; i++) {
      const rx = -ribSpan * 0.45 + (i / (count - 1)) * ribSpan * 0.9;
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.45, wallH, 0.36), ribMat);
        rib.position.set(rx, 0.32 + wallH * 0.5, side * (hd - 0.42));
        lvlGroup.add(rib);
      }
      const porthole = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 12), brassMat);
      porthole.position.set(rx + 2.2, 1.45, -hd + 0.36);
      const portGlass = new THREE.Mesh(new THREE.CircleGeometry(0.3, 10), portGlowMat);
      portGlass.position.set(rx + 2.2, 1.45, -hd + 0.38);
      lvlGroup.add(porthole, portGlass);
    }
  } else if (archetype === 'tower') {
    // Lanternen vertical glass elevator shaft core + Nordic oak acoustic louvers
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, wallH + 0.35, 2.4),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.24,
        roughness: 0.2,
      }),
    );
    shaft.position.set(3.8, 0.32 + wallH * 0.5, 17.0);
    lvlGroup.add(shaft);
    const louverMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.72 });
    for (let lz = -hd + 4; lz <= hd - 6; lz += 4.2) {
      const louverL = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH * 0.85, 0.32), louverMat);
      louverL.position.set(-hw + 0.38, 0.32 + wallH * 0.45, lz);
      const louverR = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH * 0.85, 0.32), louverMat);
      louverR.position.set(hw - 0.38, 0.32 + wallH * 0.45, lz);
      lvlGroup.add(louverL, louverR);
    }
  } else if (archetype === 'lab') {
    // Mechatronics & Nursing Hall yellow industrial overhead gantry crane trusses
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.48, metalness: 0.3 });
    for (const tz of [-fullD * 0.26, 0, fullD * 0.26]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(fullW - 0.8, 0.22, 0.28), steelMat);
      girder.position.set(0, 0.32 + wallH - 0.2, tz);
      lvlGroup.add(girder);
      for (const sx of [-hw + 0.45, hw - 0.45]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, wallH, 0.26), steelMat);
        post.position.set(sx, 0.32 + wallH * 0.5, tz);
        lvlGroup.add(post);
      }
    }
  } else if (archetype === 'tech') {
    // Teknologibygget & Sundebygget slatted oak acoustic wall baffles & linear LED rails
    const oakMat = new THREE.MeshStandardMaterial({ color: 0x6b4b2f, roughness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const span = Math.max(6, fullW - 4);
    for (let bx = -span * 0.42; bx <= span * 0.42; bx += 3.2) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.2, wallH * 0.88, 0.14), oakMat);
      slat.position.set(bx, 0.32 + wallH * 0.44, -hd + 0.36);
      lvlGroup.add(slat);
    }
    const lightRail = new THREE.Mesh(new THREE.BoxGeometry(fullW * 0.55, 0.08, 0.18), railMat);
    lightRail.position.set(0, 0.32 + wallH - 0.12, 0);
    lvlGroup.add(lightRail);
  } else if (archetype === 'heritage') {
    // Fogdegården wainscoting dado trim + warm ceiling timber tie-beams
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x543822, roughness: 0.82 });
    const wainscotN = new THREE.Mesh(new THREE.BoxGeometry(fullW - 0.6, 0.88, 0.08), timberMat);
    wainscotN.position.set(0, 0.76, -hd + 0.36);
    const wainscotW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, fullD - 0.6), timberMat);
    wainscotW.position.set(-hw + 0.36, 0.76, 0);
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(fullW - 0.6, 0.2, 0.22), timberMat);
    beam1.position.set(0, 0.32 + wallH - 0.12, -fullD * 0.18);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(fullW - 0.6, 0.2, 0.22), timberMat);
    beam2.position.set(0, 0.32 + wallH - 0.12, fullD * 0.18);
    lvlGroup.add(wainscotN, wainscotW, beam1, beam2);
  } else if (archetype === 'boathouse') {
    // Naustene tarred timber wall posts + recessed wet water slipway channel on B1
    const tarWoodMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1a, roughness: 0.88 });
    for (const sx of [-hw + 0.38, 0, hw - 0.38]) {
      for (const sz of [-hd + 0.38, hd - 0.38]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH, 0.24), tarWoodMat);
        post.position.set(sx, 0.32 + wallH * 0.5, sz);
        lvlGroup.add(post);
      }
    }
    if (isBasement) {
      const slipWater = new THREE.Mesh(
        new THREE.BoxGeometry(fullW * 0.55, 0.06, fullD * 0.36),
        new THREE.MeshStandardMaterial({
          color: 0x0e7490,
          emissive: 0x083344,
          emissiveIntensity: 0.25,
          roughness: 0.2,
          transparent: true,
          opacity: 0.82,
        }),
      );
      slipWater.position.set(-fullW * 0.12, 0.37, 0);
      lvlGroup.add(slipWater);
    } else {
      const buoy = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.09, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55 }),
      );
      buoy.position.set(0, 1.4, -hd + 0.38);
      lvlGroup.add(buoy);
    }
  } else if (archetype === 'cabin') {
    // Skogshytta dark horizontal log wall beams + stacked stone hearth chimney column
    const logMat = new THREE.MeshStandardMaterial({ color: 0x4f3520, roughness: 0.88 });
    for (let h = 0.65; h <= wallH; h += 0.55) {
      const logN = new THREE.Mesh(new THREE.BoxGeometry(fullW - 0.5, 0.14, 0.14), logMat);
      logN.position.set(0, 0.32 + h, -hd + 0.36);
      lvlGroup.add(logN);
    }
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, wallH + 0.45, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 }),
    );
    chimney.position.set(0, 0.32 + wallH * 0.5, -hd + 0.62);
    lvlGroup.add(chimney);
  }
}

/**
 * Builds the stacked multi-level cutaway 3D interior group in building-local coordinates
 * so (hb.x, baseY + floor * FLOOR_HEIGHT_M, hb.z, rotation.y = -hb.angle) aligns 1:1
 * with interiorCatalog.localToWorld(hb, lx, lz).
 */
export function buildBuildingInteriorGroup(
  hb: EntityHitbox,
  spec: BuildingInteriorSpec,
  textures: CampusTextureSet,
  isSoftwareGl: boolean,
): BuiltInteriorVisual {
  const group = new THREE.Group();
  const fullW = Math.max(4, hb.halfW * 2 - 0.5);
  const fullD = Math.max(4, hb.halfD * 2 - 0.5);
  const hw = fullW * 0.5;
  const hd = fullD * 0.5;
  const allowCast = !isSoftwareGl;
  const archetype = inferInteriorArchetype(hb.id);

  const floors = spec.availableFloors.length > 0 ? spec.availableFloors : [0];
  const levelGroups = new Map<number, THREE.Group>();
  const levelLights = new Map<number, THREE.PointLight>();
  const interiorLights: THREE.PointLight[] = [];

  const cabinDoorMats: THREE.MeshStandardMaterial[] = [];

  for (const levelNum of floors) {
    const lvlSpec = getInteriorLevel(spec, levelNum);
    const lvlGroup = new THREE.Group();
    lvlGroup.position.y = levelNum * FLOOR_HEIGHT_M;
    lvlGroup.visible = levelNum === 0;
    group.add(lvlGroup);
    levelGroups.set(levelNum, lvlGroup);

    const floorMap = selectFloorTexture(textures, lvlSpec.floorTexture);

    // Rich dark matte architectural base slab (zero emissive glare)
    const floorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(fullW, 0.26, fullD),
      new THREE.MeshStandardMaterial({
        color: lvlSpec.floorColor,
        map: floorMap,
        roughness: 0.92,
        metalness: 0.04,
        envMapIntensity: 0.28,
      }),
    );
    floorMesh.position.y = 0.19;
    floorMesh.receiveShadow = true;
    lvlGroup.add(floorMesh);

    // Matte colored MazeMap room zone inlays (emissiveIntensity: 0 so floors never wash out white!)
    const curbMat = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      roughness: 0.68,
      envMapIntensity: 0.3,
    });
    for (const z of lvlSpec.zones) {
      const zw = Math.min(fullW - 0.6, z.w);
      const zd = Math.min(fullD - 0.6, z.d);
      const zoneMesh = new THREE.Mesh(
        new THREE.BoxGeometry(zw, 0.05, zd),
        new THREE.MeshStandardMaterial({
          color: z.floorColor,
          map: floorMap,
          roughness: 0.9,
          metalness: 0.02,
          envMapIntensity: 0.3,
        }),
      );
      zoneMesh.position.set(z.lx, 0.34, z.lz);
      zoneMesh.receiveShadow = true;
      lvlGroup.add(zoneMesh);

      const curbH = 0.11;
      const curbT = 0.08;
      const northCurb = new THREE.Mesh(new THREE.BoxGeometry(zw, curbH, curbT), curbMat);
      northCurb.position.set(z.lx, 0.38, z.lz - zd * 0.5);
      const southCurb = new THREE.Mesh(new THREE.BoxGeometry(zw, curbH, curbT), curbMat);
      southCurb.position.set(z.lx, 0.38, z.lz + zd * 0.5);
      const westCurb = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, zd), curbMat);
      westCurb.position.set(z.lx - zw * 0.5, 0.38, z.lz);
      const eastCurb = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, zd), curbMat);
      eastCurb.position.set(z.lx + zw * 0.5, 0.38, z.lz);
      lvlGroup.add(northCurb, southCurb, westCurb, eastCurb);
    }

    // Cutaway perimeter walls (matte, non-emissive so upper floors stay crisp without white glare)
    const wallH = levelNum < 0 ? 2.45 : 2.3;
    const wallMat = new THREE.MeshStandardMaterial({
      color: lvlSpec.wallColor,
      roughness: 0.82,
      envMapIntensity: 0.28,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: levelNum < 0 ? 0x334155 : spec.accentColor,
      roughness: 0.62,
      envMapIntensity: 0.32,
    });
    const wallThick = 0.32;
    const walls: [number, number, number, number][] = [
      [0, -hd + wallThick * 0.5, fullW, wallThick],
      [0, hd - wallThick * 0.5, fullW, wallThick],
      [-hw + wallThick * 0.5, 0, wallThick, fullD],
      [hw - wallThick * 0.5, 0, wallThick, fullD],
    ];
    for (const [wx, wz, ww, wd] of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), wallMat);
      wall.position.set(wx, 0.32 + wallH * 0.5, wz);
      wall.receiveShadow = true;
      lvlGroup.add(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.02, 0.14, wd + 0.02), trimMat);
      trim.position.set(wx, 0.32 + wallH + 0.05, wz);
      lvlGroup.add(trim);
    }

    // Distinct architectural character per building archetype
    addArchetypeArchitecture(lvlGroup, archetype, levelNum, fullW, fullD, wallH, spec.accentColor);

    // Street-level Exit Door floor pads strictly on Ground Floor (1F = 0)
    if (levelNum === 0) {
      const isSetupCabin = hb.id === 'bldg_setup_cabin';
      const exitMat = new THREE.MeshStandardMaterial({
        color: isSetupCabin ? 0xf59e0b : 0x10b981,
        emissive: isSetupCabin ? 0xd97706 : 0x059669,
        emissiveIntensity: isSetupCabin ? 0.6 : 0.5,
        roughness: 0.42,
      });
      if (isSetupCabin) cabinDoorMats.push(exitMat);
      for (const door of spec.exitDoors) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.07, 1.3), exitMat);
        pad.position.set(door.lx, 0.38, door.lz);
        lvlGroup.add(pad);
      }
    }

    // All interactive & decorative furniture on this level
    for (const item of lvlSpec.furniture) {
      const fg = buildFurnitureMesh(item, allowCast);
      fg.position.set(item.lx, 0.35, item.lz);
      if (item.rotY) fg.rotation.y = item.rotY;
      const statusMat = fg.userData.cabinDoorStatusMat as THREE.MeshStandardMaterial | undefined;
      if (statusMat) cabinDoorMats.push(statusMat);
      lvlGroup.add(fg);
    }

    if (!isSoftwareGl) {
      const isBasement = levelNum < 0;
      const light = new THREE.PointLight(
        isBasement ? 0xffedd5 : 0xfff3d6,
        isBasement ? 0.44 : 0.56,
        Math.max(fullW, fullD) * 1.05,
        1.6,
      );
      light.position.set(0, 5.2, 0);
      light.visible = levelNum === 0;
      lvlGroup.add(light);
      levelLights.set(levelNum, light);
      interiorLights.push(light);
    }
  }

  const setViewedFloor = (viewedFloor: number) => {
    for (const [lvl, lvlGroup] of levelGroups.entries()) {
      const isVisible = viewedFloor < 0 ? lvl === viewedFloor : lvl >= 0 && lvl <= viewedFloor;
      lvlGroup.visible = isVisible;
      const light = levelLights.get(lvl);
      if (light) {
        light.visible = lvl === viewedFloor;
      }
    }
  };

  const setCabinDoorReady = (ready: boolean) => {
    for (const mat of cabinDoorMats) {
      if (ready) {
        mat.color.setHex(0x10b981);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = 1.05;
      } else {
        mat.color.setHex(0xf59e0b);
        mat.emissive.setHex(0xd97706);
        mat.emissiveIntensity = 0.55;
      }
    }
  };

  return { group, interiorLights, setViewedFloor, setCabinDoorReady };
}
