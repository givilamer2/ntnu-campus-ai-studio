import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CampusTextureSet } from './proceduralTextures';
import type { HairStyle, NpcAppearance, NpcPresentation } from '../sim/types';

/**
 * Helper to build a pitched-roof Norwegian wooden house (Fogdegården or Naust).
 */
export function buildPitchedHouse(options: {
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  wallColor: number;
  roofColor: number;
  textures: CampusTextureSet;
  withChimney?: boolean;
}): THREE.Group {
  const group = new THREE.Group();
  const { width, depth, wallHeight, roofHeight, wallColor, roofColor, textures, withChimney } = options;

  // Stone foundation plinth
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x5c5b58, roughness: 0.9 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.6, depth + 0.4), plinthMat);
  plinth.position.y = 0.3;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main clapboard walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColor,
    map: textures.facadeWood,
    emissive: 0xffc46b,
    emissiveMap: textures.facadeWoodLit,
    emissiveIntensity: 0,
    roughness: 0.78,
    metalness: 0.02,
  });
  wallMat.userData.windowGlow = true;
  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, depth), wallMat);
  walls.position.y = 0.6 + wallHeight / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // Extruded triangular gable roof
  const roofShape = new THREE.Shape();
  const hw = width / 2 + 0.6;
  roofShape.moveTo(-hw, 0);
  roofShape.lineTo(0, roofHeight);
  roofShape.lineTo(hw, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: depth + 1.1,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -(depth + 1.1) / 2);

  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColor,
    roughness: 0.65,
    metalness: 0.08,
  });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.6 + wallHeight;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // White fascia trim / front door
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfaf8f2, roughness: 0.5 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.25), trimMat);
  door.position.set(0, 0.6 + 1.15, depth / 2 + 0.05);
  group.add(door);

  if (withChimney) {
    const chimMat = new THREE.MeshStandardMaterial({ color: 0x6f4b3e, roughness: 0.88 });
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.9), chimMat);
    chimney.position.set(width * 0.25, 0.6 + wallHeight + roofHeight * 0.65, -depth * 0.15);
    chimney.castShadow = true;
    group.add(chimney);
  }

  return group;
}

/**
 * Cozy Forest Setup Cabin (Skogshytta) nestled in the north pine woods clearing.
 */
export function buildTimberCabinModel(textures: CampusTextureSet): THREE.Group {
  const group = buildPitchedHouse({
    width: 11.0,
    depth: 9.0,
    wallHeight: 3.6,
    roofHeight: 2.9,
    wallColor: 0x7c502b,
    roofColor: 0x2f3b34,
    textures,
    withChimney: true,
  });

  // Front timber porch deck + warm windowpanes
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x624024, roughness: 0.85 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 2.2), deckMat);
  deck.position.set(0, 0.42, 5.1);
  deck.receiveShadow = true;
  group.add(deck);

  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  for (const wx of [-3.1, 3.1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.35, 0.16), winMat);
    win.position.set(wx, 2.45, 4.55);
    group.add(win);
  }
  return group;
}

/**
 * Helper to build modern multi-story academic wings (NMK, Lanternen, Teknologibygget, Sundebygget).
 */
export function buildModernAcademicWing(options: {
  width: number;
  depth: number;
  height: number;
  wallTint: number;
  roofTint: number;
  textures: CampusTextureSet;
  hasPenthouse?: boolean;
}): THREE.Group {
  const group = new THREE.Group();
  const { width, depth, height, wallTint, roofTint, textures, hasPenthouse = true } = options;

  // Ground dark granite base
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85, metalness: 0.1 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 1.4, depth + 0.4), baseMat);
  base.position.y = 0.7;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Facade texture cloned with proportional repeat
  const sideTex = textures.facadeModern.clone();
  sideTex.needsUpdate = true;
  sideTex.repeat.set(Math.max(1, Math.round(width / 16)), Math.max(1, Math.round(height / 12)));

  const litTex = textures.facadeModernLit.clone();
  litTex.needsUpdate = true;
  litTex.repeat.copy(sideTex.repeat);
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallTint,
    map: sideTex,
    emissive: 0xffd08a,
    emissiveMap: litTex,
    emissiveIntensity: 0,
    roughness: 0.48,
    metalness: 0.14,
  });
  wallMat.userData.windowGlow = true;
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height - 1.4, depth), wallMat);
  body.position.y = 1.4 + (height - 1.4) / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Dark parapet roof cap
  const roofMat = new THREE.MeshStandardMaterial({ color: roofTint, roughness: 0.82, metalness: 0.15 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.55, depth + 0.5), roofMat);
  roof.position.y = height + 0.25;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  if (hasPenthouse) {
    const mechMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.42, metalness: 0.45 });
    const hvac = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(12, width * 0.42), 2.1, Math.min(7, depth * 0.45)),
      mechMat,
    );
    hvac.position.set(-width * 0.12, height + 1.5, 0);
    hvac.castShadow = true;
    group.add(hvac);
  }

  return group;
}

/**
 * Builds the iconic NTNU Ålesund Main Building ("Ankeret") with its circular glass rotunda dome!
 */
export function buildAnkeretRotundaBuilding(
  textures: CampusTextureSet,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Four surrounding courtyard wings creating the square/U-shaped perimeter (46m x 42m)
  const wingNorth = buildModernAcademicWing({
    width: 46,
    depth: 11,
    height: 12.5,
    wallTint: 0xe8eaed,
    roofTint: 0x454c57,
    textures,
    hasPenthouse: false,
  });
  wingNorth.position.set(0, 0, -15.5);
  group.add(wingNorth);

  const wingWest = buildModernAcademicWing({
    width: 12,
    depth: 38,
    height: 11.5,
    wallTint: 0xe6e8ec,
    roofTint: 0x454c57,
    textures,
    hasPenthouse: false,
  });
  wingWest.position.set(-17, 0, 1);
  group.add(wingWest);

  const wingEast = buildModernAcademicWing({
    width: 12,
    depth: 38,
    height: 12.0,
    wallTint: 0xe6e8ec,
    roofTint: 0x454c57,
    textures,
    hasPenthouse: false,
  });
  wingEast.position.set(17, 0, 1);
  group.add(wingEast);

  const wingSouthLeft = buildModernAcademicWing({
    width: 14,
    depth: 10,
    height: 11.0,
    wallTint: 0xebedf0,
    roofTint: 0x454c57,
    textures,
    hasPenthouse: false,
  });
  wingSouthLeft.position.set(-12, 0, 16);
  group.add(wingSouthLeft);

  const wingSouthRight = buildModernAcademicWing({
    width: 14,
    depth: 10,
    height: 11.0,
    wallTint: 0xebedf0,
    roofTint: 0x454c57,
    textures,
    hasPenthouse: false,
  });
  wingSouthRight.position.set(12, 0, 16);
  group.add(wingSouthRight);

  // Central Atrium Base Drum
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.5, metalness: 0.1 });
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 10.5, 32), drumMat);
  drum.position.set(0, 5.25, 0);
  drum.castShadow = true;
  drum.receiveShadow = true;
  group.add(drum);

  // Signature Circular Glass Rotunda Dome Skylight
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xaad4f0,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: isSoftwareGl ? 0.58 : 0.56,
    clearcoat: 0.85,
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10.8, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
    glassMat,
  );
  dome.position.set(0, 9.6, 0);
  group.add(dome);

  // Steel Rotunda Ring & Cross Ribs
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x4a5568, roughness: 0.35, metalness: 0.75 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(10.9, 0.38, 10, 40), ribMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 10.5, 0);
  group.add(ring);

  // Blue glass atrium skylight strips along the roof perimeter
  const skylightMat = new THREE.MeshStandardMaterial({
    color: 0x7cb5d9,
    emissive: 0xfde68a,
    emissiveIntensity: 0.05,
    roughness: 0.15,
    metalness: 0.4,
  });
  dome.userData.weatherGlowMat = skylightMat;
  const stripN = new THREE.Mesh(new THREE.BoxGeometry(36, 0.7, 3.2), skylightMat);
  stripN.position.set(0, 13.0, -15.5);
  group.add(stripN);

  const stripW = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 28), skylightMat);
  stripW.position.set(-17, 12.0, 1);
  group.add(stripW);

  const stripE = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 28), skylightMat);
  stripE.position.set(17, 12.5, 1);
  group.add(stripE);

  return group;
}

/**
 * Visible 3D doorway portico with granite steps, glazed double doors, awning/canopy, and warm lantern.
 * Placed at every BuildingEntrance coordinate so entrances/exits are visibly clear and usable.
 */
export function buildEntrancePortico(
  style: 'modern' | 'ankeret' | 'historic' | 'boathouse',
): {
  group: THREE.Group;
  doorGlassMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const stepMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
  const frameColor =
    style === 'ankeret' ? 0x1e293b : style === 'historic' ? 0xf8fafc : style === 'boathouse' ? 0x453226 : 0x334155;
  const frameMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.48, metalness: style === 'historic' || style === 'boathouse' ? 0.08 : 0.55 });

  const doorGlassMat = new THREE.MeshStandardMaterial({
    color: style === 'boathouse' ? 0x5c3d28 : 0xbae6fd,
    emissive: 0xfde68a,
    emissiveIntensity: 0.12,
    roughness: 0.18,
    metalness: 0.25,
  });

  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  // Entry landing + 3 multi-tread granite/timber stairs + handrails extending along +Z
  const railMat = new THREE.MeshStandardMaterial({
    color: style === 'historic' || style === 'boathouse' ? 0x5c3d24 : 0x64748b,
    roughness: 0.55,
    metalness: style === 'historic' || style === 'boathouse' ? 0.1 : 0.65,
  });
  const landing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.36, 1.15), stepMat);
  landing.position.set(0, 0.18, 0.42);
  landing.receiveShadow = true;
  group.add(landing);

  const midStep = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.24, 0.52), stepMat);
  midStep.position.set(0, 0.12, 1.24);
  midStep.receiveShadow = true;
  group.add(midStep);

  const lowerStep = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.12, 0.52), stepMat);
  lowerStep.position.set(0, 0.06, 1.76);
  lowerStep.receiveShadow = true;
  group.add(lowerStep);

  // Side stair handrails + balusters
  for (const rx of [-1.62, 1.62]) {
    const postTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), railMat);
    postTop.position.set(rx, 0.8, 0.2);
    const postBot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), railMat);
    postBot.position.set(rx, 0.52, 1.88);
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 1.85), railMat);
    handrail.position.set(rx, 1.12, 1.04);
    handrail.rotation.x = 0.2;
    group.add(postTop, postBot, handrail);
  }

  // Side jambs + lintel
  const doorW = style === 'ankeret' ? 2.6 : 1.9;
  const doorH = style === 'ankeret' ? 2.9 : 2.4;
  for (const sx of [-doorW / 2 - 0.14, doorW / 2 + 0.14]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, doorH, 0.42), frameMat);
    pillar.position.set(sx, 0.24 + doorH / 2, 0.05);
    pillar.castShadow = true;
    group.add(pillar);
  }

  // Glazed door panels
  const glass = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH - 0.12, 0.18), doorGlassMat);
  glass.position.set(0, 0.24 + doorH / 2 - 0.04, 0.02);
  group.add(glass);

  // Center mullion
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorH, 0.24), frameMat);
  mullion.position.set(0, 0.24 + doorH / 2, 0.05);
  group.add(mullion);

  // Canopy roof
  const canopyMat = new THREE.MeshStandardMaterial({
    color: style === 'ankeret' ? 0x0ea5e9 : style === 'historic' ? 0x7c2d12 : style === 'boathouse' ? 0x3b424d : 0x475569,
    roughness: 0.45,
    metalness: style === 'historic' || style === 'boathouse' ? 0.15 : 0.6,
  });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.2, 0.22, 1.5), canopyMat);
  canopy.position.set(0, 0.24 + doorH + 0.12, 0.68);
  canopy.castShadow = true;
  group.add(canopy);

  // Warm entrance lantern globe above doorway
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), lanternMat);
  lantern.position.set(0, 0.24 + doorH - 0.15, 0.85);
  group.add(lantern);

  return { group, doorGlassMat, lanternMat };
}

/**
 * Multi-part 1:1 sailboat moored in Borgundfjorden.
 */
export function buildSailboatModel(hullColor: number): THREE.Group {
  const group = new THREE.Group();

  // Tapered hull using extruded diamond/boat profile
  const shape = new THREE.Shape();
  shape.moveTo(0, 4.4);
  shape.quadraticCurveTo(1.5, 1.5, 1.35, -3.6);
  shape.lineTo(-1.35, -3.6);
  shape.quadraticCurveTo(-1.5, 1.5, 0, 4.4);

  const hullGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.25,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.2,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.3, metalness: 0.1 });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 1.05;
  hull.castShadow = true;
  group.add(hull);

  // Teak deck & cabin house
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xc29b6b, roughness: 0.78 });
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.75, 2.8), deckMat);
  cabin.position.set(0, 1.45, -0.4);
  group.add(cabin);

  // Tall aluminum mast + boom
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.85 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 10.5, 8), mastMat);
  mast.position.set(0, 6.5, 0.2);
  mast.castShadow = true;
  group.add(mast);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), mastMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 2.4, -1.6);
  group.add(boom);

  // Furled cream sail bundle along boom
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.88 });
  const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 3.4, 8), sailMat);
  sail.rotation.x = Math.PI / 2;
  sail.position.set(0, 2.6, -1.6);
  group.add(sail);

  return group;
}

/**
 * Full-Size 12m Bus (capable of holding 30 seated/standing passengers!).
 * Returns group + array of 30 passenger head slots inside the cabin windows.
 */
export function buildFullScaleBusModel(
  lineColor: number,
  isSoftwareGl: boolean,
): { group: THREE.Group; seatRiders: THREE.Group[]; doorsMesh: THREE.Mesh } {
  const group = new THREE.Group();

  // Lower body shell (12.0m long along X, 2.55m wide along Z)
  const lowerMat = new THREE.MeshStandardMaterial({
    color: lineColor,
    roughness: 0.35,
    metalness: 0.25,
  });
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(12.0, 1.25, 2.55), lowerMat);
  lowerBody.position.y = 0.95;
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // Upper roof & pillar frame
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.42, metalness: 0.15 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.45, 2.5), roofMat);
  roof.position.y = 2.88;
  roof.castShadow = true;
  group.add(roof);

  // Rooftop HVAC & battery pods
  const acMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dd, roughness: 0.55 });
  for (const ax of [-2.4, 1.8]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 1.65), acMat);
    pod.position.set(ax, 3.24, 0);
    group.add(pod);
  }

  // Clear panoramic windows so seated 30-capacity passengers are clearly visible inside
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x475569,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 0.26,
    clearcoat: 0.5,
    depthWrite: false,
  });
  const windowBand = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.15, 2.48), glassMat);
  windowBand.position.y = 2.12;
  windowBand.renderOrder = 3;
  group.add(windowBand);

  // Animated boarding door panel (right/curb side +Z)
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.5 });
  const doorsMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.0, 0.12), doorMat);
  doorsMesh.position.set(2.5, 1.5, 1.28);
  group.add(doorsMesh);

  // Front LED route board & headlights (+X is front)
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.75,
  });
  const routeSign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 1.6), ledMat);
  routeSign.position.set(5.96, 2.75, 0);
  group.add(routeSign);

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef08a,
    emissiveIntensity: 0.7,
  });
  for (const hz of [-0.85, 0.85]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.36), headMat);
    hl.position.set(5.98, 0.72, hz);
    group.add(hl);
  }

  // 4 Heavy-duty wheels
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14);
  wheelGeo.rotateX(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
  for (const wx of [-3.6, 3.6]) {
    for (const wz of [-1.22, 1.22]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, 0.52, wz);
      group.add(wheel);
    }
  }

  // 30 Interior Seated Passenger Busts (torso + skin-toned head + hair cap visible through windows!)
  const seatRiders: THREE.Group[] = [];
  const torsoGeo = new THREE.BoxGeometry(0.32, 0.44, 0.38);
  const headGeo = new THREE.SphereGeometry(0.16, 8, 8);
  const hairCapGeo = new THREE.SphereGeometry(0.175, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const riderJackets = [0xc84b31, 0x2d6a8e, 0xd49b35, 0x3e7a5e, 0x6a4c93, 0xe07a5f, 0x1d4e89];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7ae, roughness: 0.65 });
  const hairPalette = [0x3b2718, 0xd4a359, 0x18181b, 0x9c4221];

  for (let s = 0; s < 30; s++) {
    const row = Math.floor(s / 3); // 10 rows x 3 seats across = 30 seats
    const col = s % 3;
    const seatX = 4.35 - row * 0.95;
    const seatZ = (col - 1) * 0.72;
    const rider = new THREE.Group();
    rider.position.set(seatX, 1.56, seatZ);

    const torso = new THREE.Mesh(
      torsoGeo,
      new THREE.MeshStandardMaterial({ color: riderJackets[s % riderJackets.length], roughness: 0.65 }),
    );
    torso.position.y = 0.08;
    rider.add(torso);

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 0.44;
    rider.add(head);

    const cap = new THREE.Mesh(
      hairCapGeo,
      new THREE.MeshStandardMaterial({ color: hairPalette[s % hairPalette.length], roughness: 0.7 }),
    );
    cap.position.y = 0.46;
    rider.add(cap);

    rider.visible = false;
    group.add(rider);
    seatRiders.push(rider);
  }

  return { group, seatRiders, doorsMesh };
}

/**
 * Articulated 1.75m Campus Citizen with contact shadow, legs, torso, backpack, head, beanie/hair, arms.
 */
export interface NpcRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  heldItemSocket: THREE.Group;
  moodGroup: THREE.Group;
  moodCrystal: THREE.Mesh;
  devilGroup: THREE.Group;
  moodMat: THREE.MeshStandardMaterial;
  playerCrownGroup: THREE.Group;
  /** Small close-up details hidden automatically when the camera is far away. */
  feminineDetails: THREE.Object3D[];
}

const sharedGeo = {
  leg: new THREE.BoxGeometry(0.15, 0.68, 0.16),
  torso: new THREE.BoxGeometry(0.42, 0.58, 0.25),
  arm: new THREE.BoxGeometry(0.12, 0.5, 0.13),
  head: new THREE.SphereGeometry(0.17, 12, 10),
  hair: new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  longHair: new THREE.BoxGeometry(0.32, 0.34, 0.16),
  bobHair: new THREE.BoxGeometry(0.34, 0.22, 0.22),
  ponytail: new THREE.CylinderGeometry(0.055, 0.04, 0.26, 7),
  scarf: new THREE.TorusGeometry(0.16, 0.055, 6, 14),
  skirt: new THREE.CylinderGeometry(0.18, 0.27, 0.32, 10),
  pack: new THREE.BoxGeometry(0.28, 0.38, 0.14),
  shadow: new THREE.CircleGeometry(0.42, 14),
  ring: new THREE.RingGeometry(0.62, 0.86, 28),
  plumbob: new THREE.OctahedronGeometry(0.145, 0),
  horn: new THREE.ConeGeometry(0.048, 0.17, 6),
  tailBar: new THREE.CylinderGeometry(0.018, 0.018, 0.2, 6),
  tailTip: new THREE.ConeGeometry(0.045, 0.09, 4),
};

// ---------------------------------------------------------------------------
// Feminine presentation primitives (shared across every woman character)
// ---------------------------------------------------------------------------

const feminineBeltGeo = new THREE.BoxGeometry(0.42, 0.055, 0.27);

const FEMININE_EYE_COLOR = '#241a16';
const FEMININE_BROW_COLOR = '#4a352c';
const FEMININE_LIP_COLOR = '#b06872';

function coloredBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: string,
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function plainBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  return geo;
}

function plainCylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  return geo;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
}

/**
 * Feminine hair helmet: a short top cap opens the forehead/eyes while a rear
 * half-shell still covers the nape and sides. The legacy cap keeps men and
 * non-binary citizens byte-for-byte identical to before.
 */
const feminineCapShell = [
  new THREE.SphereGeometry(0.178, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.41),
  new THREE.SphereGeometry(0.178, 12, 6, Math.PI, Math.PI, Math.PI * 0.41, Math.PI * 0.17),
];
const feminineHairCapGeo = mergeParts([
  ...feminineCapShell,
  // Soft side-swept fringe breaks the helmet rim above the brows.
  plainBox(0.27, 0.05, 0.1, 0.03, 0.088, 0.142, -0.06),
]);
const feminineBeanieGeo = mergeParts([
  ...feminineCapShell,
  (() => {
    const brim = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12, 1, true);
    brim.translate(0, 0.075, 0);
    return brim;
  })(),
]);

/**
 * One merged sticker-decal for both eyes, brows, outer lashes and lips. Kept as
 * a single shared mesh/material per character (one extra draw call) so phone
 * GPUs stay happy, and normals/+z match the low-poly head.
 */
const feminineFaceGeo = mergeParts([
  coloredBox(0.036, 0.021, 0.014, -0.052, 0.008, 0.162, FEMININE_EYE_COLOR, 0.05),
  coloredBox(0.036, 0.021, 0.014, 0.052, 0.008, 0.162, FEMININE_EYE_COLOR, -0.05),
  coloredBox(0.046, 0.011, 0.012, -0.056, 0.046, 0.158, FEMININE_BROW_COLOR, 0.06),
  coloredBox(0.046, 0.011, 0.012, 0.056, 0.046, 0.158, FEMININE_BROW_COLOR, -0.06),
  coloredBox(0.018, 0.008, 0.012, -0.073, 0.016, 0.159, FEMININE_EYE_COLOR, 0.4),
  coloredBox(0.018, 0.008, 0.012, 0.073, 0.016, 0.159, FEMININE_EYE_COLOR, -0.4),
  coloredBox(0.044, 0.012, 0.012, 0, -0.04, 0.165, FEMININE_LIP_COLOR),
]);

const feminineFaceMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.6,
  metalness: 0,
});

const feminineHairGeo = {
  // Long layered cut: back panel, side locks, side-swept fringe and soft tips.
  layered: mergeParts([
    plainBox(0.36, 0.4, 0.18, 0, -0.15, -0.085),
    plainBox(0.08, 0.34, 0.17, -0.175, -0.13, -0.02),
    plainBox(0.08, 0.34, 0.17, 0.175, -0.13, -0.02),
    plainBox(0.24, 0.07, 0.1, 0.035, 0.09, 0.105, -0.14),
    plainBox(0.09, 0.1, 0.15, -0.13, -0.34, -0.06, 0.08),
    plainBox(0.09, 0.1, 0.15, 0.13, -0.34, -0.06, -0.08),
  ]),
  // Chin-length wavy bob with outward flicks.
  wavyBob: mergeParts([
    plainBox(0.36, 0.22, 0.24, 0, -0.06, -0.04),
    plainCylinder(0.06, 0.045, 0.2, 6, -0.175, -0.13, 0, 0.14),
    plainCylinder(0.06, 0.045, 0.2, 6, 0.175, -0.13, 0, -0.14),
    plainBox(0.16, 0.06, 0.1, -0.06, 0.085, 0.1, 0.1),
  ]),
  // Single side braid falling behind the shoulder.
  braid: mergeParts([
    plainBox(0.1, 0.1, 0.1, 0.135, -0.03, -0.1, -0.18),
    plainBox(0.085, 0.1, 0.085, 0.16, -0.1, -0.11, -0.28),
    plainBox(0.08, 0.1, 0.08, 0.18, -0.18, -0.11, -0.38),
    plainBox(0.07, 0.09, 0.07, 0.195, -0.25, -0.1, -0.46),
  ]),
  // Low bun with soft face-framing strands.
  bun: mergeParts([
    plainBox(0.12, 0.04, 0.12, 0, 0.055, -0.13),
    (() => {
      const geo = new THREE.SphereGeometry(0.095, 8, 6);
      geo.scale(1, 0.9, 1);
      geo.translate(0, 0.11, -0.14);
      return geo;
    })(),
    plainBox(0.05, 0.2, 0.06, -0.155, -0.04, 0.03, 0.05),
    plainBox(0.05, 0.2, 0.06, 0.155, -0.04, 0.03, -0.05),
  ]),
  // Loose strands for beanies, so the face still reads feminine under a hat.
  sideStrands: mergeParts([
    plainBox(0.05, 0.2, 0.06, -0.155, -0.04, 0.03, 0.05),
    plainBox(0.05, 0.2, 0.06, 0.155, -0.04, 0.03, -0.05),
  ]),
};

// Thin contrasting lapels for the tailored blazer look.
const feminineLapelGeo = mergeParts([
  plainBox(0.032, 0.2, 0.02, -0.05, 0.1, 0.128, 0.18),
  plainBox(0.032, 0.2, 0.02, 0.05, 0.1, 0.128, -0.18),
]);

// One accent-coloured accessory mesh replaces the separate belt + lapel meshes.
// The lapels sit 0.27 above the belt (belt mesh y=0.8, lapels at 1.07).
const feminineBeltLapelGeo = mergeParts([
  feminineBeltGeo.clone(),
  feminineLapelGeo.clone().translate(0, 0.17, 0),
]);

// Cap + style-specific hair merged into one draw call per look. The cap sits
// at +0.02 in head space to match the old mesh position.
const feminineHairFullGeo: Partial<Record<HairStyle, THREE.BufferGeometry>> = (() => {
  const cap = (y = 0.02) => feminineHairCapGeo.clone().translate(0, y, 0);
  const layered = mergeParts([cap(), feminineHairGeo.layered.clone()]);
  const bob = mergeParts([cap(), feminineHairGeo.wavyBob.clone()]);
  return {
    short: cap(),
    long: layered,
    layered_long: layered,
    bob,
    wavy_bob: bob,
    braid: mergeParts([cap(), feminineHairGeo.braid.clone()]),
    bun: mergeParts([cap(), feminineHairGeo.bun.clone()]),
    ponytail: mergeParts([
      cap(),
      sharedGeo.ponytail.clone().rotateX(0.5).translate(0, -0.04, -0.19),
    ]),
    curly: feminineHairCapGeo.clone().scale(1.18, 1.2, 1.18).translate(0, 0.02, 0),
  };
})();

export function buildNpcRig(
  appearance: NpcAppearance,
  shadowTexture: THREE.CanvasTexture,
  presentation: NpcPresentation = appearance.presentation ?? 'neutral',
): NpcRig {
  const isFeminine = presentation === 'feminine';
  const root = new THREE.Group();

  // Contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(sharedGeo.shadow, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Obvious Play Mode Indicator (cyan/gold ground halo + floating star/crown, ONLY visible when human-controlled!)
  const playerCrownGroup = new THREE.Group();
  playerCrownGroup.visible = false;
  const playerHalo = new THREE.Mesh(
    sharedGeo.ring,
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
  );
  playerHalo.rotation.x = -Math.PI / 2;
  playerHalo.position.y = 0.05;
  playerCrownGroup.add(playerHalo);

  const playerInnerHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.08, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    }),
  );
  playerInnerHalo.rotation.x = -Math.PI / 2;
  playerInnerHalo.position.y = 0.045;
  playerCrownGroup.add(playerInnerHalo);

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.75,
    roughness: 0.15,
    metalness: 0.3,
  });
  const crownStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), starMat);
  crownStar.position.y = 2.48;
  crownStar.scale.set(1.0, 1.35, 1.0);
  playerCrownGroup.add(crownStar);

  const crownRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
  );
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.y = 2.48;
  playerCrownGroup.add(crownRing);

  root.add(playerCrownGroup);

  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(appearance.heightScale);
  root.add(bodyGroup);

  const feminineDetails: THREE.Object3D[] = [];

  const pantsMat = new THREE.MeshStandardMaterial({ color: appearance.pantsColor, roughness: 0.85 });
  const leftLeg = new THREE.Mesh(sharedGeo.leg, pantsMat);
  leftLeg.position.set(-0.1, 0.34, 0);
  if (isFeminine) leftLeg.scale.x = 0.92;
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(sharedGeo.leg, pantsMat);
  rightLeg.position.set(0.1, 0.34, 0);
  if (isFeminine) rightLeg.scale.x = 0.92;
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  const jacketMat = new THREE.MeshStandardMaterial({ color: appearance.jacketColor, roughness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({ color: appearance.accentColor, roughness: 0.68 });

  if (appearance.hasSkirt) {
    const skirtMat =
      isFeminine &&
      (appearance.fashionStyle === 'classic_blazer' || appearance.fashionStyle === 'nordic_chic')
        ? jacketMat
        : appearance.fashionStyle === 'arts_alt'
          ? accentMat
          : pantsMat;
    const skirt = new THREE.Mesh(sharedGeo.skirt, skirtMat);
    skirt.position.set(0, 0.62, 0);
    if (isFeminine) skirt.scale.set(0.96, 1, 0.96);
    skirt.castShadow = true;
    bodyGroup.add(skirt);
  }

  const torso = new THREE.Mesh(sharedGeo.torso, jacketMat);
  torso.position.set(0, 0.97, 0);
  let torsoScaleX = 1;
  let torsoScaleY = 1;
  let torsoScaleZ = 1;
  if (appearance.fashionStyle === 'streetwear' || appearance.fashionStyle === 'cozy_knit') {
    torsoScaleX = 1.08;
    torsoScaleY = 1.04;
    torsoScaleZ = 1.08;
  } else if (appearance.fashionStyle === 'classic_blazer') {
    torsoScaleX = 1.04;
    torsoScaleY = 1.02;
    torsoScaleZ = 0.96;
  }
  // Subtle feminine silhouette: slightly narrower shoulders and depth, with an
  // accent belt marking the waist. Height, root scale and hitboxes are unchanged.
  torso.scale.set(
    torsoScaleX * (isFeminine ? 0.9 : 1),
    torsoScaleY,
    torsoScaleZ * (isFeminine ? 0.95 : 1),
  );
  torso.castShadow = true;
  bodyGroup.add(torso);

  if (isFeminine) {
    const accessory = new THREE.Mesh(
      appearance.fashionStyle === 'classic_blazer' ? feminineBeltLapelGeo : feminineBeltGeo,
      accentMat,
    );
    accessory.position.set(0, 0.8, 0);
    bodyGroup.add(accessory);
    feminineDetails.push(accessory);
  }

  if (appearance.hasScarf) {
    const scarf = new THREE.Mesh(sharedGeo.scarf, accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 1.26, 0.01);
    bodyGroup.add(scarf);
  }

  const armX = isFeminine ? 0.25 : 0.27;
  const leftArm = new THREE.Mesh(sharedGeo.arm, jacketMat);
  leftArm.position.set(-armX, 0.94, 0);
  if (isFeminine) leftArm.rotation.z = -0.06;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Mesh(sharedGeo.arm, jacketMat);
  rightArm.position.set(armX, 0.94, 0);
  if (isFeminine) rightArm.rotation.z = 0.06;
  bodyGroup.add(rightArm);

  const heldItemSocket = new THREE.Group();
  heldItemSocket.position.set(0, -0.25, 0.1);
  rightArm.add(heldItemSocket);

  if (appearance.hasBackpack) {
    const packMat = new THREE.MeshStandardMaterial({
      color: appearance.fashionStyle === 'sporty' ? appearance.accentColor : '#3f4756',
      roughness: 0.82,
    });
    const pack = new THREE.Mesh(sharedGeo.pack, packMat);
    pack.position.set(0, 0.98, -0.18);
    if (isFeminine) pack.scale.set(0.92, 1, 0.95);
    bodyGroup.add(pack);
  }

  const skinMat = new THREE.MeshStandardMaterial({ color: appearance.skinColor, roughness: 0.65 });
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.46, 0);
  // Tiny confident head tilt; the walk cycle only touches x-rotation on limbs.
  if (isFeminine) headGroup.rotation.z = -0.035;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(sharedGeo.head, skinMat);
  head.castShadow = true;
  headGroup.add(head);

  if (isFeminine) {
    const face = new THREE.Mesh(feminineFaceGeo, feminineFaceMat);
    // Crisp decal: skip the toon ink outline so eyes/lips stay readable.
    face.userData.skipCartoon = true;
    headGroup.add(face);
    feminineDetails.push(face);
  }

  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.78,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: appearance.accentColor,
    roughness: 0.8,
  });

  // Every hair piece hangs off one group so a tiny asymmetric set (side part)
  // never disturbs the face decal or the head tilt.
  const hairGroup = new THREE.Group();
  if (isFeminine) hairGroup.rotation.z = 0.06;
  headGroup.add(hairGroup);

  const addHairExtra = (geo: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geo, hairMat);
    hairGroup.add(mesh);
  };

  if (appearance.hasBeanie || appearance.hairStyle === 'beanie') {
    const beanie = new THREE.Mesh(isFeminine ? feminineBeanieGeo : sharedGeo.hair, capMat);
    beanie.position.set(0, isFeminine ? 0 : 0.03, 0);
    beanie.scale.set(isFeminine ? 1.02 : 1.06, isFeminine ? 1.02 : 1.15, isFeminine ? 1.02 : 1.06);
    hairGroup.add(beanie);
    if (isFeminine) addHairExtra(feminineHairGeo.sideStrands);
  } else if (isFeminine) {
    const hair = new THREE.Mesh(
      feminineHairFullGeo[appearance.hairStyle] ?? feminineHairCapGeo,
      hairMat,
    );
    hairGroup.add(hair);
  } else {
    const hair = new THREE.Mesh(sharedGeo.hair, hairMat);
    hair.position.set(0, 0.02, 0);
    hairGroup.add(hair);

    if (appearance.hairStyle === 'long' || appearance.hairStyle === 'layered_long') {
      const backLocks = new THREE.Mesh(sharedGeo.longHair, hairMat);
      backLocks.position.set(0, -0.13, -0.1);
      hairGroup.add(backLocks);
    } else if (appearance.hairStyle === 'bob' || appearance.hairStyle === 'wavy_bob') {
      const bob = new THREE.Mesh(sharedGeo.bobHair, hairMat);
      bob.position.set(0, -0.05, -0.05);
      hairGroup.add(bob);
    } else if (
      appearance.hairStyle === 'ponytail' ||
      appearance.hairStyle === 'braid' ||
      appearance.hairStyle === 'bun'
    ) {
      const tail = new THREE.Mesh(sharedGeo.ponytail, hairMat);
      tail.position.set(0, -0.08, -0.19);
      tail.rotation.x = 0.35;
      hairGroup.add(tail);
    } else if (appearance.hairStyle === 'curly') {
      hair.scale.set(1.16, 1.18, 1.16);
    }
  }

  // Floating Sims-inspired color indicator above head (crystal for general/excited/love, devil-shaped pink for horny)
  const moodMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.15,
  });
  const moodGroup = new THREE.Group();
  moodGroup.position.set(0, 2.04, 0);

  const moodCrystal = new THREE.Mesh(sharedGeo.plumbob, moodMat);
  moodCrystal.scale.set(0.84, 1.42, 0.84);
  moodGroup.add(moodCrystal);

  // Devil-shaped pink indicator for 'Yr' (Horny)
  const devilGroup = new THREE.Group();
  const devilBody = new THREE.Mesh(sharedGeo.plumbob, moodMat);
  devilBody.scale.set(0.9, 1.35, 0.9);
  devilGroup.add(devilBody);

  const hornL = new THREE.Mesh(sharedGeo.horn, moodMat);
  hornL.position.set(-0.095, 0.16, 0);
  hornL.rotation.z = 0.38;
  devilGroup.add(hornL);

  const hornR = new THREE.Mesh(sharedGeo.horn, moodMat);
  hornR.position.set(0.095, 0.16, 0);
  hornR.rotation.z = -0.38;
  devilGroup.add(hornR);

  const tailStem = new THREE.Mesh(sharedGeo.tailBar, moodMat);
  tailStem.position.set(0.12, -0.1, -0.05);
  tailStem.rotation.z = -0.95;
  devilGroup.add(tailStem);

  const tailArrow = new THREE.Mesh(sharedGeo.tailTip, moodMat);
  tailArrow.position.set(0.22, -0.16, -0.05);
  tailArrow.rotation.z = -1.35;
  devilGroup.add(tailArrow);

  devilGroup.visible = false;
  moodGroup.add(devilGroup);
  bodyGroup.add(moodGroup);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    heldItemSocket,
    moodGroup,
    moodCrystal,
    devilGroup,
    moodMat,
    playerCrownGroup,
    feminineDetails,
  };
}

/**
 * Multi-part 3D model builder for user-placed Build Mode campus structures & props.
 */
export function buildPlacedPropMesh(
  itemType: import('../sim/types').BuiltItemType,
  textures: CampusTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb67b43, roughness: 0.8 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x6e4726, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.65 });

  if (itemType === 'bench') {
    for (const lx of [-0.85, 0.85]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.56), steelMat);
      leg.position.set(lx, 0.23, 0);
      leg.castShadow = true;
      group.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.62), woodMat);
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    group.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.44, 0.12), woodMat);
    back.position.set(0, 0.78, -0.24);
    back.castShadow = true;
    group.add(back);
    return group;
  }

  if (itemType === 'coffee_stand') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.1, 1.8), darkWoodMat);
    base.position.set(0, 0.55, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.14, 2.0),
      new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 0.5 }),
    );
    counter.position.set(0, 1.14, 0);
    group.add(counter);

    for (const px of [-1.35, 1.35]) {
      for (const pz of [-0.75, 0.75]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.45, 0.12), steelMat);
        post.position.set(px, 1.85, pz);
        group.add(post);
      }
    }

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.26, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xc84b31, roughness: 0.65 }),
    );
    awning.position.set(0, 2.65, 0.08);
    awning.rotation.x = 0.08;
    awning.castShadow = true;
    group.add(awning);

    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.5), steelMat);
    espresso.position.set(-0.5, 1.42, -0.2);
    group.add(espresso);
    return group;
  }

  if (itemType === 'picnic_table') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 1.0), woodMat);
    top.position.set(0, 0.76, 0);
    top.castShadow = true;
    group.add(top);
    for (const bz of [-0.82, 0.82]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.42), woodMat);
      bench.position.set(0, 0.44, bz);
      bench.castShadow = true;
      group.add(bench);
    }
    for (const lx of [-0.85, 0.85]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.74, 1.75), darkWoodMat);
      frame.position.set(lx, 0.37, 0);
      group.add(frame);
    }
    return group;
  }

  if (itemType === 'birch_tree') {
    const birchTrunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.88 }),
    );
    birchTrunk.position.y = 1.6;
    birchTrunk.castShadow = true;
    group.add(birchTrunk);

    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x5c9442, roughness: 0.85 });
    const crown1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.85, 1), foliageMat);
    crown1.position.set(0, 4.1, 0);
    crown1.castShadow = true;
    group.add(crown1);
    const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), foliageMat);
    crown2.position.set(0.65, 5.1, -0.45);
    crown2.castShadow = true;
    group.add(crown2);
    return group;
  }

  if (itemType === 'pine_tree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.8, 7), darkWoodMat);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    group.add(trunk);

    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f5d32, roughness: 0.86 });
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.0, 3.6, 8), pineMat);
    c1.position.y = 3.4;
    c1.castShadow = true;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.2, 8), pineMat);
    c2.position.y = 5.2;
    c2.castShadow = true;
    group.add(c2);
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.4, 8), pineMat);
    c3.position.y = 6.8;
    c3.castShadow = true;
    group.add(c3);
    return group;
  }

  if (itemType === 'flower_bed') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 1.4), darkWoodMat);
    box.position.y = 0.25;
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);
    const soil = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.14, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x453226, roughness: 0.95 }),
    );
    soil.position.y = 0.48;
    group.add(soil);

    const bloomColors = [0xfacc15, 0xf472b6, 0x60a5fa, 0xfb923c, 0xa78bfa];
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7a38, roughness: 0.85 });
    for (let i = 0; i < 6; i++) {
      const fx = -1.0 + i * 0.4;
      const fz = (i % 2 === 0 ? 1 : -1) * 0.22;
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), leafMat);
      bush.position.set(fx, 0.62, fz);
      group.add(bush);
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 6, 6),
        new THREE.MeshStandardMaterial({ color: bloomColors[i % bloomColors.length], roughness: 0.6 }),
      );
      flower.position.set(fx, 0.82, fz);
      group.add(flower);
    }
    return group;
  }

  if (itemType === 'bus_shelter') {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 1.6), steelMat);
    roof.position.y = 2.55;
    roof.castShadow = true;
    group.add(roof);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 2.4, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.45, roughness: 0.15 }),
    );
    glass.position.set(0, 1.25, -0.7);
    group.add(glass);
    for (const px of [-1.65, 1.65]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.12), steelMat);
      post.position.set(px, 1.25, -0.68);
      group.add(post);
    }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.48), woodMat);
    bench.position.set(0, 0.48, -0.35);
    group.add(bench);
    return group;
  }

  if (itemType === 'gazebo') {
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.6, 0.25, 8), darkWoodMat);
    deck.position.y = 0.125;
    deck.receiveShadow = true;
    group.add(deck);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), woodMat);
      post.position.set(Math.cos(ang) * 1.9, 1.35, Math.sin(ang) * 1.9);
      post.castShadow = true;
      group.add(post);
    }

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(3.1, 1.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b424d, map: textures.facadeWood, roughness: 0.72 }),
    );
    roof.position.y = 3.2;
    roof.castShadow = true;
    group.add(roof);
    return group;
  }

  if (itemType === 'bbq_grill') {
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.32, 10),
      new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.92 }),
    );
    stone.position.y = 0.16;
    stone.receiveShadow = true;
    group.add(stone);
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.45, 0.55, 12),
      steelMat,
    );
    drum.position.y = 0.72;
    drum.castShadow = true;
    group.add(drum);
    const embers = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.7 }),
    );
    embers.position.y = 0.98;
    group.add(embers);
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.4 }),
    );
    hood.position.set(0, 1.04, -0.18);
    hood.rotation.x = -0.55;
    group.add(hood);
    return group;
  }

  if (itemType === 'cafe_umbrella') {
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16), woodMat);
    tableTop.position.y = 0.76;
    tableTop.castShadow = true;
    group.add(tableTop);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.74, 8), steelMat);
    ped.position.y = 0.38;
    group.add(ped);
    for (const cx of [-0.92, 0.92]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), darkWoodMat);
      seat.position.set(cx, 0.22, 0);
      group.add(seat);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.65, 8), woodMat);
    pole.position.y = 1.6;
    group.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.35, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.6 }),
    );
    canopy.position.y = 2.42;
    canopy.castShadow = true;
    group.add(canopy);
    return group;
  }

  if (itemType === 'cherry_tree') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2.7, 7), darkWoodMat);
    trunk.position.y = 1.35;
    trunk.castShadow = true;
    group.add(trunk);
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.8 });
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), blossomMat);
    c1.position.set(0, 3.6, 0);
    c1.castShadow = true;
    group.add(c1);
    const c2 = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.25, 1),
      new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.8 }),
    );
    c2.position.set(0.65, 4.4, -0.45);
    c2.castShadow = true;
    group.add(c2);
    return group;
  }

  if (itemType === 'boulder_garden') {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x71717a, roughness: 0.92 });
    const rocks: [number, number, number, number][] = [
      [0, 0.55, 0, 0.85],
      [-0.8, 0.38, 0.4, 0.58],
      [0.75, 0.35, -0.35, 0.52],
    ];
    for (const [rx, ry, rz, rs] of rocks) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
      rock.position.set(rx, ry, rz);
      rock.scale.set(1.2, 0.78, 1.0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    }
    const heather = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 7, 6),
      new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.85 }),
    );
    heather.position.set(0.35, 0.28, 0.62);
    group.add(heather);
    return group;
  }

  if (itemType === 'vending_kiosk') {
    return buildVendingMachineModel();
  }

  if (itemType === 'study_pod') {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 2.6), darkWoodMat);
    floor.position.y = 0.07;
    floor.receiveShadow = true;
    group.add(floor);
    const podGlass = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.2, 2.3),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42, roughness: 0.15 }),
    );
    podGlass.position.y = 1.24;
    group.add(podGlass);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.2, 2.65), steelMat);
    roof.position.y = 2.42;
    roof.castShadow = true;
    group.add(roof);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 0.75), woodMat);
    desk.position.set(0, 0.44, -0.45);
    group.add(desk);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfbbf24, emissiveIntensity: 0.7 }),
    );
    lamp.position.set(0.45, 1.0, -0.45);
    group.add(lamp);
    return group;
  }

  if (itemType === 'lamp_post') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.45, 8), steelMat);
    base.position.y = 0.22;
    group.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.4, 8), steelMat);
    pole.position.y = 1.9;
    pole.castShadow = true;
    group.add(pole);
    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 0.9 }),
    );
    lantern.position.y = 3.72;
    group.add(lantern);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.22, 8), steelMat);
    cap.position.y = 3.98;
    group.add(cap);
    return group;
  }

  if (itemType === 'fountain') {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.82 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.55, 12), stoneMat);
    basin.position.y = 0.275;
    basin.castShadow = true;
    basin.receiveShadow = true;
    group.add(basin);
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(1.82, 1.82, 0.44, 12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.15 }),
    );
    water.position.y = 0.32;
    group.add(water);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 1.55, 10), stoneMat);
    spire.position.y = 0.95;
    spire.castShadow = true;
    group.add(spire);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.35, 0.28, 10), stoneMat);
    bowl.position.y = 1.35;
    group.add(bowl);
    const splash = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x7dd3fc, emissiveIntensity: 0.35 }),
    );
    splash.position.y = 1.92;
    group.add(splash);
    return group;
  }

  if (itemType === 'ping_pong') {
    for (const lx of [-1.1, 1.1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 1.2), steelMat);
      leg.position.set(lx, 0.36, 0);
      leg.castShadow = true;
      group.add(leg);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.1, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55 }),
    );
    board.position.y = 0.78;
    board.castShadow = true;
    group.add(board);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.2, 1.65),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }),
    );
    net.position.y = 0.92;
    group.add(net);
    return group;
  }

  if (itemType === 'food_truck') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 1.95, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 }),
    );
    body.position.y = 1.32;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(4.65, 0.55, 2.24),
      new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.5 }),
    );
    stripe.position.y = 0.72;
    group.add(stripe);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.14, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.55 }),
    );
    awning.position.set(-0.3, 1.95, 1.45);
    awning.rotation.x = 0.24;
    group.add(awning);
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12);
    wheelGeo.rotateX(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
    for (const wx of [-1.45, 1.45]) {
      for (const wz of [-1.05, 1.05]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.36, wz);
        group.add(w);
      }
    }
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.45, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.35 }),
    );
    sign.position.set(0, 2.52, 0);
    group.add(sign);
    return group;
  }

  // 'bike_rack'
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.08, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 }),
  );
  pad.position.y = 0.04;
  pad.receiveShadow = true;
  group.add(pad);

  for (let i = -2; i <= 2; i++) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 12, Math.PI), steelMat);
    hoop.position.set(i * 0.62, 0.35, 0);
    hoop.castShadow = true;
    group.add(hoop);
  }
  // Two colorful bicycles parked in the rack
  const bikeColors = [0xe89a2c, 0x2f8a9e];
  for (let b = 0; b < 2; b++) {
    const bx = b === 0 ? -0.62 : 0.62;
    const frameMat = new THREE.MeshStandardMaterial({ color: bikeColors[b], roughness: 0.45 });
    const w1 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 6, 12), steelMat);
    w1.rotation.y = Math.PI / 2;
    w1.position.set(bx, 0.32, -0.35);
    group.add(w1);
    const w2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 6, 12), steelMat);
    w2.rotation.y = Math.PI / 2;
    w2.position.set(bx, 0.32, 0.35);
    group.add(w2);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.7), frameMat);
    bar.position.set(bx, 0.65, 0);
    group.add(bar);
  }
  return group;
}

/**
 * Standalone single tree mesh for moved/picked-up instanced campus trees.
 */
export function buildSingleTreeMesh(scale: number, tint: string, isPine: boolean): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 3.2, 6), trunkMat);
  trunk.position.y = 1.6 * scale;
  trunk.scale.setScalar(scale);
  trunk.castShadow = true;
  group.add(trunk);

  const canopyMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.86 });
  if (isPine) {
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5.2, 7), canopyMat);
    c1.position.y = 4.0 * scale;
    c1.scale.setScalar(scale);
    c1.castShadow = true;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.0, 7), canopyMat);
    c2.position.y = 6.4 * scale;
    c2.scale.setScalar(scale);
    group.add(c2);
  } else {
    const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.35, 1), canopyMat);
    c1.position.y = 4.1 * scale;
    c1.scale.setScalar(scale);
    c1.castShadow = true;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), canopyMat);
    c2.position.set(0.85 * scale, 5.2 * scale, -0.65 * scale);
    c2.scale.setScalar(scale);
    group.add(c2);
  }
  return group;
}

/**
 * Standalone single parked car mesh for moved/picked-up instanced parked cars.
 */
export function buildSingleParkedCarMesh(colorHex: string): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4.1, 0.8, 1.8),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.3 }),
  );
  body.position.y = 0.5;
  body.castShadow = true;
  group.add(body);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.62, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.4 }),
  );
  cabin.position.y = 1.15;
  group.add(cabin);
  return group;
}

/**
 * 3D Illuminated Norwegian Campus Vending Machine (snacks & cold drinks).
 */
export function buildVendingMachineModel(): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.42, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.05, 0.95), bodyMat);
  body.position.y = 1.025;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.35,
    roughness: 0.15,
  });
  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.15, 0.08), windowMat);
  glassFront.position.set(-0.14, 1.28, 0.46);
  group.add(glassFront);

  // Colorful drink/snack shelf rows inside glass
  const rowColors = [0xef4444, 0xfbbf24, 0x22c55e, 0x3b82f6];
  for (let r = 0; r < 4; r++) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.12, 0.05),
      new THREE.MeshStandardMaterial({ color: rowColors[r], roughness: 0.45 }),
    );
    shelf.position.set(-0.14, 1.65 - r * 0.25, 0.49);
    group.add(shelf);
  }

  // Keypad + glowing accent stripe
  const keypad = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.48, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35 }),
  );
  keypad.position.set(0.45, 1.25, 0.47);
  group.add(keypad);

  // Pickup flap
  const flap = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.28, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 }),
  );
  flap.position.set(-0.14, 0.42, 0.46);
  group.add(flap);

  return group;
}

/**
 * 3D Bicycle + Cyclist Group (bike oriented with front along +X for vehicle angle convention).
 */
export function buildBicycleModel(frameHex: string): {
  group: THREE.Group;
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  riderGroup: THREE.Group;
} {
  const group = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: frameHex, roughness: 0.35, metalness: 0.4 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });

  const wheelGeo = new THREE.TorusGeometry(0.36, 0.055, 8, 18);
  const rearWheel = new THREE.Mesh(wheelGeo, tireMat);
  rearWheel.position.set(-0.58, 0.38, 0);
  rearWheel.castShadow = true;
  group.add(rearWheel);

  const frontWheel = new THREE.Mesh(wheelGeo, tireMat);
  frontWheel.position.set(0.58, 0.38, 0);
  frontWheel.castShadow = true;
  group.add(frontWheel);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.06), frameMat);
  topBar.position.set(0, 0.78, 0);
  group.add(topBar);

  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 8), frameMat);
  seatPost.position.set(-0.28, 0.68, 0);
  seatPost.rotation.z = 0.22;
  group.add(seatPost);

  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.68, 8), metalMat);
  fork.position.set(0.48, 0.72, 0);
  fork.rotation.z = -0.22;
  group.add(fork);

  const handlebars = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.56), metalMat);
  handlebars.position.set(0.4, 1.02, 0);
  group.add(handlebars);

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.14), tireMat);
  saddle.position.set(-0.32, 0.98, 0);
  group.add(saddle);

  // Rider silhouette sitting on saddle leaning slightly forward (+X)
  const riderGroup = new THREE.Group();
  const riderJacket = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.54, 0.38),
    new THREE.MeshStandardMaterial({ color: 0xe76f51, roughness: 0.7 }),
  );
  riderJacket.position.set(-0.16, 1.28, 0);
  riderJacket.rotation.z = -0.28;
  riderJacket.castShadow = true;
  riderGroup.add(riderJacket);

  const riderHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xf3cbb4, roughness: 0.65 }),
  );
  riderHead.position.set(-0.02, 1.66, 0);
  riderGroup.add(riderHead);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 }),
  );
  helmet.position.set(-0.02, 1.68, 0);
  riderGroup.add(helmet);

  group.add(riderGroup);

  return { group, frontWheel, rearWheel, riderGroup };
}

/**
 * Campus Wardrobe Tent (Klesteltet): cozy striped Nordic canopy, timber deck,
 * hanging clothes rack with colorful jackets, and standing mirror.
 */
export function buildWardrobeTentModel(): THREE.Group {
  const group = new THREE.Group();

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.24, 4.4),
    new THREE.MeshStandardMaterial({ color: 0xb47b44, roughness: 0.85 }),
  );
  deck.position.y = 0.12;
  deck.receiveShadow = true;
  group.add(deck);

  const postMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.8 });
  const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.35, 8);
  for (const px of [-2.4, 2.4]) {
    for (const pz of [-1.85, 1.85]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, 1.3, pz);
      post.castShadow = true;
      group.add(post);
    }
  }

  // Striped Nordic Teal + Cream pitched canopy panels
  const stripeMatA = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.72 });
  const stripeMatB = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.75 });
  const stripeW = 5.4 / 5;
  for (let i = 0; i < 5; i++) {
    const sx = -2.16 + i * stripeW;
    const mat = i % 2 === 0 ? stripeMatA : stripeMatB;
    const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(stripeW + 0.02, 0.12, 2.55), mat);
    leftSlope.position.set(sx, 2.86, -1.1);
    leftSlope.rotation.x = 0.42;
    leftSlope.castShadow = true;
    group.add(leftSlope);

    const rightSlope = new THREE.Mesh(new THREE.BoxGeometry(stripeW + 0.02, 0.12, 2.55), mat);
    rightSlope.position.set(sx, 2.86, 1.1);
    rightSlope.rotation.x = -0.42;
    rightSlope.castShadow = true;
    group.add(rightSlope);
  }

  // Hanging Clothes Rack & 6 Colorful Garments inside tent
  const barMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.6, 8), barMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 1.88, -0.8);
  group.add(rail);

  const garmentColors = [0xc84b31, 0x0284c7, 0xeab308, 0xbe185d, 0x166534, 0x7c3aed];
  for (let g = 0; g < garmentColors.length; g++) {
    const gar = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.85, 0.22),
      new THREE.MeshStandardMaterial({ color: garmentColors[g], roughness: 0.7 }),
    );
    gar.position.set(-1.35 + g * 0.54, 1.4, -0.8);
    group.add(gar);
  }

  // Full-length styling mirror on right side
  const mirrorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 1.85, 0.85),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }),
  );
  mirrorFrame.position.set(1.9, 1.15, 0.45);
  mirrorFrame.rotation.y = -0.45;
  group.add(mirrorFrame);

  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 1.65),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, metalness: 0.85, roughness: 0.1 }),
  );
  mirrorGlass.position.set(1.82, 1.15, 0.45);
  mirrorGlass.rotation.y = -Math.PI / 2 - 0.45;
  group.add(mirrorGlass);

  // Cute warm sign banner on front fascia
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.5, 2.2),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.25 }),
  );
  sign.position.set(-2.55, 2.22, 0);
  group.add(sign);

  return group;
}

/**
 * Instanced 1st-person street-level campus props: streetlamps, bistro tables & mugs,
 * harbor timber bollards, bus timetable totems, and planters.
 */
export function buildStreetDetailsGroup(): THREE.Group {
  const group = new THREE.Group();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);

  // 1. Campus Boulevard & Coastal Streetlamps
  const lampSpots: [number, number][] = [
    [-68, 22], [-66, 48], [-58, 78], [-38, 86], [-8, 76],
    [-6, 44], [2, 12], [6, -24], [14, -62], [-22, -104],
    [26, 46], [46, 52],
  ];
  const lampPoleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 }),
    lampSpots.length,
  );
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde047,
    emissiveIntensity: 0.9,
  });
  const lampBulbInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.24, 8, 8),
    lampBulbMat,
    lampSpots.length,
  );
  const lampPoolCanvas = document.createElement('canvas');
  lampPoolCanvas.width = 128;
  lampPoolCanvas.height = 128;
  const lampPoolCtx = lampPoolCanvas.getContext('2d')!;
  const lampPoolGrad = lampPoolCtx.createRadialGradient(64, 64, 2, 64, 64, 64);
  lampPoolGrad.addColorStop(0, 'rgba(255, 228, 170, 0.85)');
  lampPoolGrad.addColorStop(0.35, 'rgba(255, 194, 105, 0.55)');
  lampPoolGrad.addColorStop(0.72, 'rgba(255, 160, 60, 0.16)');
  lampPoolGrad.addColorStop(1, 'rgba(255, 140, 40, 0)');
  lampPoolCtx.fillStyle = lampPoolGrad;
  lampPoolCtx.fillRect(0, 0, 128, 128);
  const lampPoolTex = new THREE.CanvasTexture(lampPoolCanvas);
  lampPoolTex.colorSpace = THREE.SRGBColorSpace;
  const lampGlowMat = new THREE.MeshBasicMaterial({
    map: lampPoolTex,
    color: 0xffd39a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lampHaloCanvas = document.createElement('canvas');
  lampHaloCanvas.width = 64;
  lampHaloCanvas.height = 64;
  const lampHaloCtx = lampHaloCanvas.getContext('2d')!;
  const lampHaloGrad = lampHaloCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  lampHaloGrad.addColorStop(0, 'rgba(255, 240, 190, 1)');
  lampHaloGrad.addColorStop(0.25, 'rgba(255, 196, 105, 0.72)');
  lampHaloGrad.addColorStop(0.6, 'rgba(255, 160, 60, 0.2)');
  lampHaloGrad.addColorStop(1, 'rgba(255, 140, 40, 0)');
  lampHaloCtx.fillStyle = lampHaloGrad;
  lampHaloCtx.fillRect(0, 0, 64, 64);
  const lampHaloTex = new THREE.CanvasTexture(lampHaloCanvas);
  lampHaloTex.colorSpace = THREE.SRGBColorSpace;
  const lampHaloMat = new THREE.SpriteMaterial({
    map: lampHaloTex,
    color: 0xffc46b,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lampPoolGeo = new THREE.CircleGeometry(2.35, 20);
  lampSpots.forEach(([lx, lz], i) => {
    pos.set(lx, 2.2, lz);
    mat4.compose(pos, quat, scale);
    lampPoleInst.setMatrixAt(i, mat4);
    pos.set(lx, 4.45, lz);
    mat4.compose(pos, quat, scale);
    lampBulbInst.setMatrixAt(i, mat4);

    const pool = new THREE.Mesh(lampPoolGeo, lampGlowMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lx, 0.055, lz);
    group.add(pool);

    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(lx, 4.45, lz);
    halo.scale.set(2.4, 2.4, 1);
    group.add(halo);
  });
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampBulbInst.instanceMatrix.needsUpdate = true;
  group.add(lampPoleInst, lampBulbInst);
  group.userData.lampGlowMaterial = lampGlowMat;
  group.userData.lampHaloMaterial = lampHaloMat;
  group.userData.lampBulbMaterial = lampBulbMat;

  // 2. Ankeret Plaza Bistro Tables + Coffee Mugs
  const tableSpots: [number, number][] = [
    [16, 44], [24, 44], [27, 39], [14, 48],
  ];
  const tableTopInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0xc28a52, roughness: 0.78 }),
    tableSpots.length,
  );
  const tableLegInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.12, 0.76, 8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
    tableSpots.length,
  );
  const mugInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.07, 0.14, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
    tableSpots.length,
  );
  tableSpots.forEach(([tx, tz], i) => {
    pos.set(tx, 0.76, tz);
    mat4.compose(pos, quat, scale);
    tableTopInst.setMatrixAt(i, mat4);
    pos.set(tx, 0.38, tz);
    mat4.compose(pos, quat, scale);
    tableLegInst.setMatrixAt(i, mat4);
    pos.set(tx + 0.18, 0.87, tz - 0.1);
    mat4.compose(pos, quat, scale);
    mugInst.setMatrixAt(i, mat4);
  });
  tableTopInst.instanceMatrix.needsUpdate = true;
  tableLegInst.instanceMatrix.needsUpdate = true;
  mugInst.instanceMatrix.needsUpdate = true;
  group.add(tableTopInst, tableLegInst, mugInst);

  // 3. Harbor Timber Bollards along Fjord Shoreline & Piers
  const bollardSpots: [number, number][] = [
    [-90, 10], [-90, 20], [-91, 32], [-92, 46], [-102, 13], [-104, 28],
  ];
  const bollardInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.85, 8),
    new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.88 }),
    bollardSpots.length,
  );
  bollardSpots.forEach(([bx, bz], i) => {
    pos.set(bx, 0.2, bz);
    mat4.compose(pos, quat, scale);
    bollardInst.setMatrixAt(i, mat4);
  });
  bollardInst.instanceMatrix.needsUpdate = true;
  group.add(bollardInst);

  // 4. Fram Bus Stop Timetable Totem Signs
  const signSpots: [number, number][] = [
    [-72.2, 18.2], [6.2, 26.5], [-15.8, -104],
  ];
  const signPostInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.35 }),
    signSpots.length,
  );
  const signBoardInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.42, 0.56, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }),
    signSpots.length,
  );
  signSpots.forEach(([sx, sz], i) => {
    pos.set(sx, 1.15, sz);
    mat4.compose(pos, quat, scale);
    signPostInst.setMatrixAt(i, mat4);
    pos.set(sx, 2.15, sz);
    mat4.compose(pos, quat, scale);
    signBoardInst.setMatrixAt(i, mat4);
  });
  signPostInst.instanceMatrix.needsUpdate = true;
  signBoardInst.instanceMatrix.needsUpdate = true;
  group.add(signPostInst, signBoardInst);

  return group;
}

export interface CreatorDumplingVisual {
  group: THREE.Group;
  dumplingBody: THREE.Group;
  auraRing: THREE.Mesh;
  steamWisps: { mesh: THREE.Mesh; phase: number; baseX: number; baseZ: number }[];
}

export function buildCreatorDumplingModel(): CreatorDumplingVisual {
  const group = new THREE.Group();

  // Mossy stone shrine pedestal
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82 });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    metalness: 0.55,
    roughness: 0.3,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.36, 16), stoneMat);
  base.position.y = 0.18;
  group.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 0.65, 14), stoneMat);
  pillar.position.y = 0.68;
  group.add(pillar);

  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.82, 0.14, 18), goldTrimMat);
  tray.position.y = 1.06;
  group.add(tray);

  // Glowing ground & hover aura ring
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const auraRing = new THREE.Mesh(new THREE.RingGeometry(0.76, 1.04, 28), auraMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 1.18;
  group.add(auraRing);

  // Golden pleated Mystic Dumpling mesh
  const dumplingBody = new THREE.Group();
  dumplingBody.position.y = 1.56;

  const doughMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.42,
    roughness: 0.32,
  });
  const pleatMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.36,
  });

  const mainBun = new THREE.Mesh(new THREE.SphereGeometry(0.54, 20, 16), doughMat);
  mainBun.scale.set(1.12, 0.78, 1.12);
  dumplingBody.add(mainBun);

  // Sculpted radial pleats + top knot
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const pleat = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.28, 4, 8), pleatMat);
    pleat.position.set(Math.cos(a) * 0.24, 0.24, Math.sin(a) * 0.24);
    pleat.rotation.z = -Math.cos(a) * 0.72;
    pleat.rotation.x = Math.sin(a) * 0.72;
    dumplingBody.add(pleat);
  }
  const topKnot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), goldTrimMat);
  topKnot.position.y = 0.42;
  dumplingBody.add(topKnot);

  group.add(dumplingBody);

  // Floating translucent steam wisps
  const steamWisps: { mesh: THREE.Mesh; phase: number; baseX: number; baseZ: number }[] = [];
  const steamGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.55,
  });
  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(steamGeo, steamMat);
    const baseX = Math.cos(i * 1.4) * 0.22;
    const baseZ = Math.sin(i * 1.4) * 0.22;
    mesh.position.set(baseX, 2.0 + i * 0.24, baseZ);
    group.add(mesh);
    steamWisps.push({ mesh, phase: i * 1.15, baseX, baseZ });
  }

  return { group, dumplingBody, auraRing, steamWisps };
}
