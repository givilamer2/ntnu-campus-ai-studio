import * as THREE from 'three';

export interface CampusTextureSet {
  soilCutaway: THREE.CanvasTexture;
  grassTop: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  plazaStone: THREE.CanvasTexture;
  facadeModern: THREE.CanvasTexture;
  facadeModernLit: THREE.CanvasTexture;
  facadeWood: THREE.CanvasTexture;
  facadeWoodLit: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
  woodFloor: THREE.CanvasTexture;
  slateFloor: THREE.CanvasTexture;
  basementConcrete: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createCampusTextures(maxAnisotropy: number): CampusTextureSet {
  // 1. Stratified Earthy/Rocky Diorama Cutaway Skirt Texture
  const [soilCanvas, sCtx] = makeCanvas(512, 256);
  const grad = sCtx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4a6b2f'); // turf rim
  grad.addColorStop(0.08, '#5d4732'); // topsoil
  grad.addColorStop(0.28, '#7a5c3e'); // sandy loam
  grad.addColorStop(0.62, '#4e453e'); // coastal bedrock
  grad.addColorStop(1.0, '#2c2927'); // deep slate base
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 512, 256);

  // Add sedimentary striations and gravel speckles
  for (let i = 0; i < 1800; i++) {
    const x = (i * 73) % 512;
    const y = 14 + ((i * 137) % 240);
    const w = 4 + (i % 26);
    const h = 1 + (i % 4);
    sCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 232, 200, 0.08)'
        : i % 2 === 0
          ? 'rgba(20, 16, 12, 0.18)'
          : 'rgba(130, 105, 82, 0.12)';
    sCtx.fillRect(x, y, w, h);
  }
  const soilCutaway = new THREE.CanvasTexture(soilCanvas);
  soilCutaway.colorSpace = THREE.SRGBColorSpace;
  soilCutaway.wrapS = THREE.RepeatWrapping;
  soilCutaway.wrapT = THREE.ClampToEdgeWrapping;
  soilCutaway.anisotropy = maxAnisotropy;

  // 2. Lush Sunnmøre Grass Top Texture
  const [grassCanvas, gCtx] = makeCanvas(512, 512);
  gCtx.fillStyle = '#5c8a3c';
  gCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    const r = 1 + (i % 3);
    gCtx.fillStyle = i % 2 === 0 ? 'rgba(116, 164, 72, 0.22)' : 'rgba(58, 98, 36, 0.2)';
    gCtx.fillRect(x, y, r, r);
  }
  const grassTop = new THREE.CanvasTexture(grassCanvas);
  grassTop.colorSpace = THREE.SRGBColorSpace;
  grassTop.wrapS = THREE.RepeatWrapping;
  grassTop.wrapT = THREE.RepeatWrapping;
  grassTop.repeat.set(14, 14);
  grassTop.anisotropy = maxAnisotropy;

  // 3. Asphalt Road & Parking Surface
  const [asphCanvas, aCtx] = makeCanvas(256, 256);
  aCtx.fillStyle = '#383d46';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 61) % 256;
    const y = (i * 113) % 256;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    aCtx.fillRect(x, y, 2, 2);
  }
  const asphalt = new THREE.CanvasTexture(asphCanvas);
  asphalt.colorSpace = THREE.SRGBColorSpace;
  asphalt.wrapS = THREE.RepeatWrapping;
  asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.repeat.set(8, 8);
  asphalt.anisotropy = maxAnisotropy;

  // 4. Warm Matte Nordic Granite Courtyard Paver Texture (rich mid-dark tone — zero glare!)
  const [plazaCanvas, pCtx] = makeCanvas(256, 256);
  pCtx.fillStyle = '#837c71';
  pCtx.fillRect(0, 0, 256, 256);
  for (let py = 0; py < 256; py += 32) {
    for (let px = 0; px < 256; px += 32) {
      const shade = ((px * 7 + py * 13) % 18) - 9;
      pCtx.fillStyle = `rgb(${128 + shade}, ${121 + shade}, ${110 + shade})`;
      pCtx.fillRect(px + 1, py + 1, 30, 30);
    }
  }
  pCtx.strokeStyle = 'rgba(42, 39, 34, 0.36)';
  pCtx.lineWidth = 2;
  for (let y = 0; y <= 256; y += 32) {
    pCtx.beginPath();
    pCtx.moveTo(0, y);
    pCtx.lineTo(256, y);
    pCtx.stroke();
  }
  for (let x = 0; x <= 256; x += 32) {
    pCtx.beginPath();
    pCtx.moveTo(x, 0);
    pCtx.lineTo(x, 256);
    pCtx.stroke();
  }
  const plazaStone = new THREE.CanvasTexture(plazaCanvas);
  plazaStone.colorSpace = THREE.SRGBColorSpace;
  plazaStone.wrapS = THREE.RepeatWrapping;
  plazaStone.wrapT = THREE.RepeatWrapping;
  plazaStone.repeat.set(6, 6);
  plazaStone.anisotropy = maxAnisotropy;

  // 5. Modern Nordic Academic Facade (Horizontal Window Ribbons)
  const [facCanvas, fCtx] = makeCanvas(256, 256);
  fCtx.fillStyle = '#dfe2e6';
  fCtx.fillRect(0, 0, 256, 256);
  // 4 floors of sleek dark-blue-grey ribbon windows
  for (let floor = 0; floor < 4; floor++) {
    const wy = 16 + floor * 62;
    fCtx.fillStyle = '#253547';
    fCtx.fillRect(0, wy, 256, 30);
    // Subtle sky reflection gradient & mullions
    fCtx.fillStyle = 'rgba(130, 175, 210, 0.28)';
    fCtx.fillRect(0, wy + 2, 256, 10);
    fCtx.fillStyle = '#aeb5be';
    for (let mx = 0; mx < 256; mx += 32) {
      fCtx.fillRect(mx, wy, 4, 30);
    }
  }
  const facadeModern = new THREE.CanvasTexture(facCanvas);
  facadeModern.colorSpace = THREE.SRGBColorSpace;
  facadeModern.wrapS = THREE.RepeatWrapping;
  facadeModern.wrapT = THREE.RepeatWrapping;
  facadeModern.anisotropy = maxAnisotropy;

  // 5b. Warm lit windows for the modern facade. Black outside the panes so it
  // can be used directly as an emissive map at night.
  const [litModernCanvas, lmCtx] = makeCanvas(256, 256);
  lmCtx.fillStyle = '#000000';
  lmCtx.fillRect(0, 0, 256, 256);
  for (let floor = 0; floor < 4; floor++) {
    const wy = 16 + floor * 62;
    for (let mx = 0; mx < 256; mx += 32) {
      const lit = (mx / 32 + floor * 3) % 5 !== 0;
      if (!lit) continue;
      const grad = lmCtx.createLinearGradient(0, wy, 0, wy + 30);
      grad.addColorStop(0, '#ffe2a8');
      grad.addColorStop(0.55, '#ffc46b');
      grad.addColorStop(1, '#e88e3a');
      lmCtx.fillStyle = grad;
      lmCtx.fillRect(mx + 4, wy + 2, 26, 26);
      lmCtx.fillStyle = 'rgba(255, 246, 210, 0.75)';
      lmCtx.fillRect(mx + 6, wy + 4, 22, 7);
    }
  }
  const facadeModernLit = new THREE.CanvasTexture(litModernCanvas);
  facadeModernLit.colorSpace = THREE.SRGBColorSpace;
  facadeModernLit.wrapS = THREE.RepeatWrapping;
  facadeModernLit.wrapT = THREE.RepeatWrapping;
  facadeModernLit.anisotropy = maxAnisotropy;

  // 6. Historic Norwegian Clapboard Timber Facade
  const [woodCanvas, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#f2efe6';
  wCtx.fillRect(0, 0, 256, 256);
  wCtx.fillStyle = 'rgba(120, 110, 95, 0.14)';
  for (let y = 0; y < 256; y += 12) {
    wCtx.fillRect(0, y, 256, 2);
  }
  // Traditional paned windows
  for (let wy of [44, 150]) {
    for (let wx of [34, 108, 182]) {
      wCtx.fillStyle = '#ffffff';
      wCtx.fillRect(wx - 3, wy - 3, 40, 56);
      wCtx.fillStyle = '#243442';
      wCtx.fillRect(wx, wy, 34, 50);
      wCtx.fillStyle = '#e5e7eb';
      wCtx.fillRect(wx + 16, wy, 2, 50);
      wCtx.fillRect(wx, wy + 24, 34, 2);
    }
  }
  const facadeWood = new THREE.CanvasTexture(woodCanvas);
  facadeWood.colorSpace = THREE.SRGBColorSpace;
  facadeWood.wrapS = THREE.RepeatWrapping;
  facadeWood.wrapT = THREE.ClampToEdgeWrapping;
  facadeWood.anisotropy = maxAnisotropy;

  // 6b. Lit panes for the timber facade, leaving frames and cladding black.
  const [litWoodCanvas, lwCtx] = makeCanvas(256, 256);
  lwCtx.fillStyle = '#000000';
  lwCtx.fillRect(0, 0, 256, 256);
  for (let wy of [44, 150]) {
    for (let wx of [34, 108, 182]) {
      const grad = lwCtx.createLinearGradient(0, wy, 0, wy + 50);
      grad.addColorStop(0, '#ffe9b8');
      grad.addColorStop(0.6, '#ffc46b');
      grad.addColorStop(1, '#d97c2f');
      lwCtx.fillStyle = grad;
      lwCtx.fillRect(wx, wy, 34, 50);
      lwCtx.fillStyle = '#000000';
      lwCtx.fillRect(wx + 16, wy, 2, 50);
      lwCtx.fillRect(wx, wy + 24, 34, 2);
    }
  }
  const facadeWoodLit = new THREE.CanvasTexture(litWoodCanvas);
  facadeWoodLit.colorSpace = THREE.SRGBColorSpace;
  facadeWoodLit.wrapS = THREE.RepeatWrapping;
  facadeWoodLit.wrapT = THREE.ClampToEdgeWrapping;
  facadeWoodLit.anisotropy = maxAnisotropy;

  // 7. Fjord Water Ripple Bump Map (Linear space)
  const [waterCanvas, waCtx] = makeCanvas(256, 256);
  waCtx.fillStyle = '#808080';
  waCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 16) {
      const v = Math.floor(128 + Math.sin(x * 0.15 + y * 0.25) * 45);
      waCtx.fillStyle = `rgb(${v},${v},${v})`;
      waCtx.fillRect(x, y, 16, 8);
    }
  }
  const waterBump = new THREE.CanvasTexture(waterCanvas);
  waterBump.wrapS = THREE.RepeatWrapping;
  waterBump.wrapT = THREE.RepeatWrapping;
  waterBump.repeat.set(8, 8);

  // 8. Soft Radial Contact Shadow Disc
  const [shCanvas, shCtx] = makeCanvas(64, 64);
  const shGrad = shCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  shGrad.addColorStop(0, 'rgba(10, 14, 20, 0.55)');
  shGrad.addColorStop(0.65, 'rgba(10, 14, 20, 0.22)');
  shGrad.addColorStop(1, 'rgba(10, 14, 20, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 64, 64);
  const shadowDisc = new THREE.CanvasTexture(shCanvas);
  shadowDisc.colorSpace = THREE.SRGBColorSpace;

  // 9. Matte Interior Nordic Oak Plank Floor
  const [woodFloorCanvas, wfCtx] = makeCanvas(256, 256);
  wfCtx.fillStyle = '#8b6a4b';
  wfCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const py = row * 32;
    const tone = (row % 3) * 7 - 7;
    wfCtx.fillStyle = `rgb(${139 + tone}, ${106 + tone}, ${75 + tone})`;
    wfCtx.fillRect(0, py, 256, 31);
    wfCtx.fillStyle = 'rgba(40, 24, 12, 0.22)';
    wfCtx.fillRect(0, py + 31, 256, 1);
    const seamX = (row % 2) * 64 + 64;
    wfCtx.fillRect(seamX, py, 2, 32);
    wfCtx.fillRect((seamX + 128) % 256, py, 2, 32);
  }
  const woodFloor = new THREE.CanvasTexture(woodFloorCanvas);
  woodFloor.colorSpace = THREE.SRGBColorSpace;
  woodFloor.wrapS = THREE.RepeatWrapping;
  woodFloor.wrapT = THREE.RepeatWrapping;
  woodFloor.repeat.set(4, 4);
  woodFloor.anisotropy = maxAnisotropy;

  // 10. Matte Architectural Slate Tile Floor
  const [slateCanvas, slCtx] = makeCanvas(256, 256);
  slCtx.fillStyle = '#5c6673';
  slCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      const s = ((x * 3 + y * 5) % 14) - 7;
      slCtx.fillStyle = `rgb(${92 + s}, ${102 + s}, ${115 + s})`;
      slCtx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  slCtx.strokeStyle = 'rgba(22, 28, 36, 0.42)';
  slCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    slCtx.beginPath();
    slCtx.moveTo(0, i);
    slCtx.lineTo(256, i);
    slCtx.stroke();
    slCtx.beginPath();
    slCtx.moveTo(i, 0);
    slCtx.lineTo(i, 256);
    slCtx.stroke();
  }
  const slateFloor = new THREE.CanvasTexture(slateCanvas);
  slateFloor.colorSpace = THREE.SRGBColorSpace;
  slateFloor.wrapS = THREE.RepeatWrapping;
  slateFloor.wrapT = THREE.RepeatWrapping;
  slateFloor.repeat.set(4, 4);
  slateFloor.anisotropy = maxAnisotropy;

  // 11. Matte Poured Basement Concrete Floor
  const [baseCanvas, bCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#474f5b';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 59) % 256;
    const y = (i * 107) % 256;
    bCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.1)';
    bCtx.fillRect(x, y, 2, 2);
  }
  bCtx.strokeStyle = 'rgba(20, 24, 30, 0.45)';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(1, 1, 254, 254);
  const basementConcrete = new THREE.CanvasTexture(baseCanvas);
  basementConcrete.colorSpace = THREE.SRGBColorSpace;
  basementConcrete.wrapS = THREE.RepeatWrapping;
  basementConcrete.wrapT = THREE.RepeatWrapping;
  basementConcrete.repeat.set(4, 4);
  basementConcrete.anisotropy = maxAnisotropy;

  return {
    soilCutaway,
    grassTop,
    asphalt,
    plazaStone,
    facadeModern,
    facadeModernLit,
    facadeWood,
    facadeWoodLit,
    waterBump,
    shadowDisc,
    woodFloor,
    slateFloor,
    basementConcrete,
  };
}
