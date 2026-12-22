import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PITCH, UNO_PCB_TOP_Y } from './socketRegistry';

export type TrackFn = <T extends { dispose: () => void }>(res: T) => T;

/**
 * Safely creates a RoundedBoxGeometry whose corner radius never exceeds 44% of its smallest axis.
 */
export function roundedBox(
  w: number,
  h: number,
  d: number,
  radius?: number,
  segments = 3,
): RoundedBoxGeometry {
  const minDim = Math.min(Math.abs(w), Math.abs(h), Math.abs(d));
  const safeR = Math.min(radius ?? minDim * 0.14, minDim * 0.44);
  return new RoundedBoxGeometry(w, h, d, segments, Math.max(0.002, safeR));
}

/**
 * Builds a beveled RoundedBoxGeometry body paired with a flush inset decal plane on its
 * top (+Y) or front (+Z) face, replacing raw 6-material BoxGeometry blocks cleanly.
 */
export function createBeveledFaceGroup(
  w: number,
  h: number,
  d: number,
  bodyMat: THREE.Material,
  faceMat: THREE.Material,
  face: 'top' | 'front',
  track?: TrackFn,
  radius?: number,
): THREE.Group {
  const grp = new THREE.Group();
  const minDim = Math.min(Math.abs(w), Math.abs(h), Math.abs(d));
  const r = Math.min(radius ?? minDim * 0.12, minDim * 0.36);
  const bodyGeo = roundedBox(w, h, d, r, 3);
  if (track) track(bodyGeo);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  grp.add(bodyMesh);

  const inset = Math.min(r * 1.15, minDim * 0.16);
  if (face === 'top') {
    const planeGeo = new THREE.PlaneGeometry(Math.max(0.02, w - inset), Math.max(0.02, d - inset));
    planeGeo.rotateX(-Math.PI / 2);
    if (track) track(planeGeo);
    const faceMesh = new THREE.Mesh(planeGeo, faceMat);
    faceMesh.position.y = h / 2 + 0.002;
    faceMesh.receiveShadow = true;
    grp.add(faceMesh);
  } else {
    const planeGeo = new THREE.PlaneGeometry(Math.max(0.02, w - inset), Math.max(0.02, h - inset));
    if (track) track(planeGeo);
    const faceMesh = new THREE.Mesh(planeGeo, faceMat);
    faceMesh.position.z = d / 2 + 0.002;
    faceMesh.receiveShadow = true;
    grp.add(faceMesh);
  }
  return grp;
}

/**
 * Builds a horizontal XZ rounded-rectangle plate using beveled ExtrudeGeometry
 * centered at X=0, Z=0 with bottom at Y=0 and top at Y=thickness.
 * Top face UVs are normalized to [0..1] for crisp 1:1 PCB silkscreen mapping.
 */
export function createBeveledPcbGeometry(
  w: number,
  d: number,
  thickness: number,
  cornerR = 0.08,
  bevelSize = 0.016,
): THREE.ExtrudeGeometry {
  const hw = w / 2 - bevelSize;
  const hd = d / 2 - bevelSize;
  const r = Math.min(cornerR, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);

  const depth = Math.max(0.01, thickness - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Extrude runs along +Z; rotate -PI/2 around X so it lies flat on XZ with thickness along +Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevelSize, 0);

  // Normalize planar UVs across X (-w/2..w/2) and Z (-d/2..d/2) so top PCB maps align 1:1
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, (x + w / 2) / w, 1 - (z + d / 2) / d);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single beveled extruded square female socket collar with a recessed square pin hole.
 * Used with InstancedMesh across all female headers so every socket hole has real 3D depth.
 */
export function createFemaleSocketCollarGeometry(
  outerSize = 0.244,
  holeSize = 0.112,
  height = 0.12,
  bevel = 0.012,
): THREE.ExtrudeGeometry {
  const ho = outerSize / 2 - bevel;
  const hi = holeSize / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-ho, -ho);
  shape.lineTo(ho, -ho);
  shape.lineTo(ho, ho);
  shape.lineTo(-ho, ho);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-hi, -hi);
  hole.lineTo(hi, -hi);
  hole.lineTo(hi, hi);
  hole.lineTo(-hi, hi);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  return geo;
}

/**
 * Creates a tight, soft contoured ambient-occlusion contact shadow plane directly beneath a component.
 */
export function addGroundedContactShadow(
  group: THREE.Group,
  w: number,
  d: number,
  y: number,
  track: TrackFn,
  opacity = 0.72,
  offsetX = 0,
  offsetZ = 0,
  spread = 1.18,
): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.save();
  ctx.filter = 'blur(16px)';
  ctx.fillStyle = 'rgba(2, 12, 8, 0.48)';
  ctx.beginPath();
  ctx.roundRect(26, 26, 204, 204, 24);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.filter = 'blur(7px)';
  ctx.fillStyle = 'rgba(1, 8, 5, 0.84)';
  ctx.beginPath();
  ctx.roundRect(42, 42, 172, 172, 16);
  ctx.fill();
  ctx.restore();

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  const geo = track(new THREE.PlaneGeometry(w * spread, d * spread));
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    geo,
    track(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity,
      }),
    ),
  );
  mesh.position.set(offsetX, y, offsetZ);
  mesh.renderOrder = 1;
  group.add(mesh);
  return mesh;
}

export interface BoardPbrMaterialKit {
  brushedSteel: THREE.MeshPhysicalMaterial;
  chromeMetal: THREE.MeshStandardMaterial;
  enigGold: THREE.MeshStandardMaterial;
  copperShiny: THREE.MeshStandardMaterial;
  blackEpoxy: THREE.MeshPhysicalMaterial;
  blackPlastic: THREE.MeshStandardMaterial;
  darkCharcoal: THREE.MeshStandardMaterial;
  recessDark: THREE.MeshStandardMaterial;
  creamPlastic: THREE.MeshStandardMaterial;
  ceramicTan: THREE.MeshStandardMaterial;
  smdResistorMat: THREE.MeshStandardMaterial;
  usbBlueTongue: THREE.MeshStandardMaterial;
}

/**
 * Generates synchronized procedural Brushed Aluminum / Steel Albedo, Bump, and Roughness maps
 * so RF shield cans, USB/Ethernet cages, heatsinks, and instrument panels catch studio highlights.
 */
export function createBrushedMetalMaps(
  maxAnisotropy: number,
  track: TrackFn,
  options?: { baseHex?: string; horizontal?: boolean; contrast?: number },
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const horizontal = options?.horizontal ?? true;
  const contrast = options?.contrast ?? 1.0;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = options?.baseHex ?? '#D8E0EB';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  // High-value roughness base (~0.84) so multiplying by roughness: 0.27 yields crisp 0.22-0.28 brushed steel
  rCtx.fillStyle = '#D6D6D6';
  rCtx.fillRect(0, 0, size, size);

  // Deterministic micro-anisotropic brush streaks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const pos = Math.floor(rand() * size);
    const thick = 1 + Math.floor(rand() * 2);
    const bright = rand() > 0.5;
    const alpha = (0.05 + rand() * 0.09) * contrast;

    aCtx.fillStyle = bright
      ? `rgba(255,255,255,${alpha.toFixed(3)})`
      : `rgba(30,41,59,${(alpha * 0.85).toFixed(3)})`;
    bCtx.fillStyle = bright
      ? `rgba(235,235,235,${(alpha * 2.2).toFixed(3)})`
      : `rgba(35,35,35,${(alpha * 2.2).toFixed(3)})`;
    rCtx.fillStyle = bright
      ? `rgba(175,175,175,${(alpha * 2.0).toFixed(3)})`
      : `rgba(245,245,245,${(alpha * 2.0).toFixed(3)})`;

    if (horizontal) {
      aCtx.fillRect(0, pos, size, thick);
      bCtx.fillRect(0, pos, size, thick);
      rCtx.fillRect(0, pos, size, thick);
    } else {
      aCtx.fillRect(pos, 0, thick, size);
      bCtx.fillRect(pos, 0, thick, size);
      rCtx.fillRect(pos, 0, thick, size);
    }
  }

  const setup = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = track(new THREE.CanvasTexture(c));
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAnisotropy;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: setup(aCanvas, true),
    bumpMap: setup(bCanvas, false),
    roughnessMap: setup(rCanvas, false),
  };
}

/**
 * Generates molded rubber/ABS micro-pebble stipple Bump + Roughness maps
 * so instruments (Multimeter holster, PSU bezel, battery cases) look physically textured.
 */
export function createStippleMaps(
  maxAnisotropy: number,
  track: TrackFn,
  repeat = 4,
): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9E9E9E';
  rCtx.fillRect(0, 0, size, size);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.6;
    const v = Math.floor(85 + rand() * 110);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    const rv = Math.floor(130 + rand() * 55);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  const setup = (c: HTMLCanvasElement) => {
    const t = track(new THREE.CanvasTexture(c));
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = maxAnisotropy;
    t.needsUpdate = true;
    return t;
  };

  return {
    bumpMap: setup(bCanvas),
    roughnessMap: setup(rCanvas),
  };
}

/**
 * Generates crisp diamond/vertical knurling Bump + Roughness maps for rotary knobs and thumbnuts.
 */
export function createKnurledMaps(
  maxAnisotropy: number,
  track: TrackFn,
  ribs = 28,
): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 128;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = W;
  bCanvas.height = H;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = W;
  rCanvas.height = H;
  const rCtx = rCanvas.getContext('2d')!;

  const ribW = W / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const g = bCtx.createLinearGradient(x, 0, x + ribW, 0);
    g.addColorStop(0.0, '#222222');
    g.addColorStop(0.35, '#F0F0F0');
    g.addColorStop(0.65, '#E4E4E4');
    g.addColorStop(1.0, '#222222');
    bCtx.fillStyle = g;
    bCtx.fillRect(x, 0, ribW + 1, H);

    const rg = rCtx.createLinearGradient(x, 0, x + ribW, 0);
    rg.addColorStop(0.0, '#999999');
    rg.addColorStop(0.5, '#383838');
    rg.addColorStop(1.0, '#999999');
    rCtx.fillStyle = rg;
    rCtx.fillRect(x, 0, ribW + 1, H);
  }

  const setup = (c: HTMLCanvasElement) => {
    const t = track(new THREE.CanvasTexture(c));
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = maxAnisotropy;
    t.needsUpdate = true;
    return t;
  };
  return {
    bumpMap: setup(bCanvas),
    roughnessMap: setup(rCanvas),
  };
}

/**
 * Shared studio-calibrated hardware PBR materials (matching landing3d/materials.ts fidelity).
 */
export function createBoardPbrMaterialKit(
  maxAnisotropy: number,
  track: TrackFn,
): BoardPbrMaterialKit {
  const brushed = createBrushedMetalMaps(maxAnisotropy, track, {
    baseHex: '#D6DEE9',
    horizontal: true,
    contrast: 1.0,
  });

  return {
    brushedSteel: track(
      new THREE.MeshPhysicalMaterial({
        map: brushed.map,
        bumpMap: brushed.bumpMap,
        bumpScale: 0.015,
        roughnessMap: brushed.roughnessMap,
        roughness: 0.27,
        metalness: 0.94,
        anisotropy: 0.78,
        clearcoat: 0.14,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.65,
      }),
    ),
    chromeMetal: track(
      new THREE.MeshStandardMaterial({
        color: 0xeef3fa,
        roughness: 0.15,
        metalness: 0.96,
        envMapIntensity: 1.8,
      }),
    ),
    enigGold: track(
      new THREE.MeshStandardMaterial({
        color: 0xeab544,
        roughness: 0.2,
        metalness: 0.94,
        envMapIntensity: 1.6,
      }),
    ),
    copperShiny: track(
      new THREE.MeshStandardMaterial({
        color: 0xe09152,
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.45,
      }),
    ),
    blackEpoxy: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x101318,
        roughness: 0.36,
        metalness: 0.06,
        clearcoat: 0.22,
        clearcoatRoughness: 0.32,
        envMapIntensity: 0.72,
      }),
    ),
    blackPlastic: track(
      new THREE.MeshStandardMaterial({
        color: 0x161a22,
        roughness: 0.52,
        metalness: 0.04,
        envMapIntensity: 0.55,
      }),
    ),
    darkCharcoal: track(
      new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        roughness: 0.62,
        metalness: 0.06,
        envMapIntensity: 0.45,
      }),
    ),
    recessDark: track(
      new THREE.MeshStandardMaterial({
        color: 0x05070a,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.1,
      }),
    ),
    creamPlastic: track(
      new THREE.MeshStandardMaterial({
        color: 0xe7e2d4,
        roughness: 0.46,
        metalness: 0.02,
        envMapIntensity: 0.48,
      }),
    ),
    ceramicTan: track(
      new THREE.MeshStandardMaterial({
        color: 0xd4a15e,
        roughness: 0.4,
        metalness: 0.08,
        envMapIntensity: 0.6,
      }),
    ),
    smdResistorMat: track(
      new THREE.MeshStandardMaterial({
        color: 0x141820,
        roughness: 0.44,
        metalness: 0.08,
        envMapIntensity: 0.5,
      }),
    ),
    usbBlueTongue: track(
      new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.38,
        metalness: 0.05,
        envMapIntensity: 0.55,
      }),
    ),
  };
}

export interface PcbSurfaceHelpers {
  px: (xCm: number) => number;
  pz: (zCm: number) => number;
  bw: (wCm: number) => number;
  bh: (hCm: number) => number;
  sc: number;
  W: number;
  H: number;
  drawCopperPour: (xCm: number, zCm: number, wCm: number, hCm: number) => void;
  drawTrace: (pts: Array<[number, number]>, widthCm?: number) => void;
  drawVia: (xCm: number, zCm: number, outerR?: number, innerR?: number) => void;
  drawContactAo: (xCm: number, zCm: number, wCm: number, hCm: number, strength?: number) => void;
  drawGoldPad: (xCm: number, zCm: number, wCm: number, hCm: number) => void;
  drawSilkText: (
    text: string,
    xCm: number,
    zCm: number,
    sizeCm: number,
    opts?: {
      color?: string;
      align?: CanvasTextAlign;
      rotate?: number;
      font?: string;
    },
  ) => void;
}

/**
 * Generates synchronized high-res Albedo, Bump, and Roughness CanvasTextures for ANY PCB board
 * matching the landing-page hero Uno R4 visual architecture:
 * - Rich solder mask gradient + subtle woven FR4 fiberglass micro-pattern
 * - Luminous copper ground-plane pours & 45-degree routed copper traces raised in bump + glossy in roughness
 * - Recessed dark perimeter routing channel
 * - Gold-ringed ENIG via holes + baked soft contact AO shadows beneath components
 * - Razor-sharp silkscreen legends
 */
export function createSynchronizedPcbMaps(params: {
  widthCm: number;
  depthCm: number;
  texWidth?: number;
  texHeight?: number;
  maxAnisotropy: number;
  track: TrackFn;
  maskColors: [string, string, string];
  traceOutlineColor: string;
  traceColor: string;
  pourColor: string;
  grooveColor: string;
  grooveHighlightColor: string;
  drawBoardDetail: (
    aCtx: CanvasRenderingContext2D,
    bCtx: CanvasRenderingContext2D,
    rCtx: CanvasRenderingContext2D,
    h: PcbSurfaceHelpers,
  ) => void;
}): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
} {
  const W = params.texWidth ?? 1792;
  const H =
    params.texHeight ?? Math.max(512, Math.round((W * params.depthCm) / params.widthCm));

  const aCanvas = document.createElement('canvas');
  aCanvas.width = W;
  aCanvas.height = H;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = W;
  bCanvas.height = H;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = W;
  rCanvas.height = H;
  const rCtx = rCanvas.getContext('2d')!;

  const mCanvas = document.createElement('canvas');
  mCanvas.width = W;
  mCanvas.height = H;
  const mCtx = mCanvas.getContext('2d')!;

  const px = (xCm: number) => ((xCm + params.widthCm / 2) / params.widthCm) * W;
  const pz = (zCm: number) => ((zCm + params.depthCm / 2) / params.depthCm) * H;
  const bw = (wCm: number) => (wCm / params.widthCm) * W;
  const bh = (hCm: number) => (hCm / params.depthCm) * H;
  const sc = W / params.widthCm;

  // 1) Base Solder Mask Gradient + Subtle FR4 Fiberglass Weave
  const grad = aCtx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, params.maskColors[0]);
  grad.addColorStop(0.5, params.maskColors[1]);
  grad.addColorStop(1, params.maskColors[2]);
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#7C7C7C';
  bCtx.fillRect(0, 0, W, H);

  // Glossy-satin PCB solder mask (~0.40 roughness) contrasted sharply against mirror-bright solder pads (~0.14)
  rCtx.fillStyle = '#666666';
  rCtx.fillRect(0, 0, W, H);

  // Dielectric solder mask base metalness (0.02)
  mCtx.fillStyle = '#060606';
  mCtx.fillRect(0, 0, W, H);

  // Subtle FR4 fiberglass cloth weave in both albedo and bump
  aCtx.fillStyle = 'rgba(255, 255, 255, 0.018)';
  bCtx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let x = 0; x < W; x += 8) {
    aCtx.fillRect(x, 0, 2, H);
    bCtx.fillRect(x, 0, 2, H);
  }
  for (let y = 0; y < H; y += 8) {
    aCtx.fillRect(0, y, W, 2);
    bCtx.fillRect(0, y, W, 2);
  }

  const drawCopperPour = (xCm: number, zCm: number, wCm: number, hCm: number) => {
    const rx = px(xCm);
    const rz = pz(zCm);
    const rw = bw(wCm);
    const rh = bh(hCm);
    aCtx.fillStyle = params.pourColor;
    aCtx.fillRect(rx, rz, rw, rh);
    bCtx.fillStyle = 'rgba(155, 155, 155, 0.28)';
    bCtx.fillRect(rx, rz, rw, rh);
    rCtx.fillStyle = 'rgba(72, 72, 72, 0.4)';
    rCtx.fillRect(rx, rz, rw, rh);
  };

  const drawTrace = (pts: Array<[number, number]>, widthCm = 0.032) => {
    if (pts.length < 2) return;
    const wPx = Math.max(2.2, widthCm * sc);
    const strokePath = (ctx: CanvasRenderingContext2D, color: string, lw: number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, z], idx) => {
        if (idx === 0) ctx.moveTo(px(x), pz(z));
        else ctx.lineTo(px(x), pz(z));
      });
      ctx.stroke();
      ctx.restore();
    };
    strokePath(aCtx, params.traceOutlineColor, wPx + 3.2);
    strokePath(aCtx, params.traceColor, wPx);
    strokePath(bCtx, '#E4E4E4', wPx + 1.4);
    strokePath(rCtx, '#404040', wPx + 1.0);
  };

  const drawVia = (xCm: number, zCm: number, outerR = 0.055, innerR = 0.024) => {
    const cx = px(xCm);
    const cz = pz(zCm);
    const oR = outerR * sc;
    const iR = innerR * sc;

    // Gold ENIG annular ring
    aCtx.beginPath();
    aCtx.arc(cx, cz, oR, 0, Math.PI * 2);
    aCtx.fillStyle = '#E5A93C';
    aCtx.fill();

    // Inner bevel highlight
    aCtx.beginPath();
    aCtx.arc(cx, cz, oR * 0.85, 0, Math.PI * 2);
    aCtx.strokeStyle = 'rgba(255, 240, 195, 0.45)';
    aCtx.lineWidth = Math.max(1, oR * 0.14);
    aCtx.stroke();

    // Dark drilled center
    aCtx.beginPath();
    aCtx.arc(cx, cz, iR, 0, Math.PI * 2);
    aCtx.fillStyle = '#080C12';
    aCtx.fill();

    // Raised gold pad, recessed drill hole in bump
    bCtx.beginPath();
    bCtx.arc(cx, cz, oR, 0, Math.PI * 2);
    bCtx.fillStyle = '#F0F0F0';
    bCtx.fill();
    bCtx.beginPath();
    bCtx.arc(cx, cz, iR, 0, Math.PI * 2);
    bCtx.fillStyle = '#181818';
    bCtx.fill();

    // Glossy exposed solder/gold metal roughness (~0.14) + high metalness (~0.95)
    rCtx.beginPath();
    rCtx.arc(cx, cz, oR, 0, Math.PI * 2);
    rCtx.fillStyle = '#222222';
    rCtx.fill();

    mCtx.beginPath();
    mCtx.arc(cx, cz, oR, 0, Math.PI * 2);
    mCtx.fillStyle = '#F2F2F2';
    mCtx.fill();
    mCtx.beginPath();
    mCtx.arc(cx, cz, iR, 0, Math.PI * 2);
    mCtx.fillStyle = '#050505';
    mCtx.fill();
  };

  const drawGoldPad = (xCm: number, zCm: number, wCm: number, hCm: number) => {
    const rx = px(xCm - wCm / 2);
    const rz = pz(zCm - hCm / 2);
    const rw = bw(wCm);
    const rh = bh(hCm);
    aCtx.fillStyle = '#E8B242';
    aCtx.fillRect(rx, rz, rw, rh);
    bCtx.fillStyle = '#EBEBEB';
    bCtx.fillRect(rx, rz, rw, rh);
    rCtx.fillStyle = '#222222';
    rCtx.fillRect(rx, rz, rw, rh);
    mCtx.fillStyle = '#F2F2F2';
    mCtx.fillRect(rx, rz, rw, rh);
  };

  const drawContactAo = (
    xCm: number,
    zCm: number,
    wCm: number,
    hCm: number,
    strength = 0.42,
  ) => {
    const cx = px(xCm);
    const cz = pz(zCm);
    const rw = bw(wCm);
    const rh = bh(hCm);
    aCtx.save();
    const rad = Math.max(rw, rh) * 0.68;
    const g = aCtx.createRadialGradient(cx, cz, Math.min(rw, rh) * 0.18, cx, cz, rad);
    g.addColorStop(0, `rgba(2, 6, 12, ${strength.toFixed(2)})`);
    g.addColorStop(0.75, `rgba(2, 6, 12, ${(strength * 0.55).toFixed(2)})`);
    g.addColorStop(1, 'rgba(2, 6, 12, 0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(cx - rw * 0.72, cz - rh * 0.72, rw * 1.44, rh * 1.44);
    aCtx.restore();
  };

  const drawSilkText = (
    text: string,
    xCm: number,
    zCm: number,
    sizeCm: number,
    opts?: {
      color?: string;
      align?: CanvasTextAlign;
      rotate?: number;
      font?: string;
    },
  ) => {
    const fontStr =
      opts?.font ?? `700 ${Math.max(10, Math.round(sizeCm * sc))}px "JetBrains Mono", monospace`;
    const color = opts?.color ?? '#F1F5F9';
    const align = opts?.align ?? 'center';
    const rot = opts?.rotate ?? 0;

    aCtx.save();
    aCtx.translate(px(xCm), pz(zCm));
    if (rot) aCtx.rotate(rot);
    aCtx.font = fontStr;
    aCtx.textAlign = align;
    aCtx.textBaseline = 'middle';
    aCtx.fillStyle = color;
    aCtx.fillText(text, 0, 0);
    aCtx.restore();

    bCtx.save();
    bCtx.translate(px(xCm), pz(zCm));
    if (rot) bCtx.rotate(rot);
    bCtx.font = fontStr;
    bCtx.textAlign = align;
    bCtx.textBaseline = 'middle';
    bCtx.fillStyle = '#D4D4D4';
    bCtx.fillText(text, 0, 0);
    bCtx.restore();

    rCtx.save();
    rCtx.translate(px(xCm), pz(zCm));
    if (rot) rCtx.rotate(rot);
    rCtx.font = fontStr;
    rCtx.textAlign = align;
    rCtx.textBaseline = 'middle';
    rCtx.fillStyle = '#A8A8A8';
    rCtx.fillText(text, 0, 0);
    rCtx.restore();
  };

  // Recessed perimeter isolation groove (0.12 cm inset)
  const inset = 0.12;
  const hx = params.widthCm / 2 - inset;
  const hz = params.depthCm / 2 - inset;
  const gX = px(-hx);
  const gZ = pz(-hz);
  const gW = bw(hx * 2);
  const gH = bh(hz * 2);
  aCtx.strokeStyle = params.grooveColor;
  aCtx.lineWidth = Math.max(3, 0.025 * sc);
  aCtx.strokeRect(gX, gZ, gW, gH);
  aCtx.strokeStyle = params.grooveHighlightColor;
  aCtx.lineWidth = 1.5;
  aCtx.strokeRect(gX + 2.5, gZ + 2.5, gW - 5, gH - 5);
  bCtx.strokeStyle = '#181818';
  bCtx.lineWidth = Math.max(4, 0.03 * sc);
  bCtx.strokeRect(gX, gZ, gW, gH);
  rCtx.strokeStyle = '#9E9E9E';
  rCtx.lineWidth = Math.max(3, 0.025 * sc);
  rCtx.strokeRect(gX, gZ, gW, gH);

  params.drawBoardDetail(aCtx, bCtx, rCtx, {
    px,
    pz,
    bw,
    bh,
    sc,
    W,
    H,
    drawCopperPour,
    drawTrace,
    drawVia,
    drawContactAo,
    drawGoldPad,
    drawSilkText,
  });

  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = params.track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = params.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: makeTex(aCanvas, true),
    bumpMap: makeTex(bCanvas, false),
    roughnessMap: makeTex(rCanvas, false),
    metalnessMap: makeTex(mCanvas, false),
  };
}

/**
 * Adds a high-detail 3D Pin Header Strip (female socket header or exposed ENIG gold male pins)
 * with chamfered thermoplastic body, deep dark cavities, and gold contact pins.
 */
export function addDetailedPinHeaderStrip(params: {
  group: THREE.Group;
  startX: number;
  zPositions: number[];
  count: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
  style?: 'female' | 'male_gpio';
  height?: number;
}): void {
  const { group, startX, zPositions, count, kit, track } = params;
  const style = params.style ?? 'female';
  const headerH = params.height ?? 0.65;
  const headerW = count * PITCH + 0.09;
  const centerX = startX + ((count - 1) * PITCH) / 2;
  const totalPins = count * zPositions.length;
  const dummy = new THREE.Object3D();

  if (style === 'male_gpio') {
    // Low beveled black plastic shroud + tall gleaming ENIG gold square male pins (Raspberry Pi / Pico style)
    const baseH = 0.22;
    const stripGeo = track(
      roundedBox(headerW, baseH, zPositions.length > 1 ? 0.52 : 0.26, 0.025, 2),
    );
    const avgZ = zPositions.reduce((a, b) => a + b, 0) / zPositions.length;
    const shroud = new THREE.Mesh(stripGeo, kit.blackPlastic);
    shroud.position.set(centerX, UNO_PCB_TOP_Y + baseH / 2, avgZ);
    shroud.castShadow = true;
    shroud.receiveShadow = true;
    group.add(shroud);

    // Individual chamfered gold square posts + tapered tips + glossy PCB solder pads
    const pinGeo = track(roundedBox(0.068, 0.56, 0.068, 0.012, 2));
    const tipGeo = track(new THREE.ConeGeometry(0.048, 0.075, 4));
    const padGeo = track(new THREE.CylinderGeometry(0.095, 0.1, 0.025, 10));

    const pinInst = new THREE.InstancedMesh(pinGeo, kit.enigGold, totalPins);
    const tipInst = new THREE.InstancedMesh(tipGeo, kit.enigGold, totalPins);
    const padInst = new THREE.InstancedMesh(padGeo, kit.enigGold, totalPins);
    pinInst.castShadow = true;

    let idx = 0;
    for (const zPos of zPositions) {
      for (let i = 0; i < count; i++) {
        const sx = startX + i * PITCH;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(sx, UNO_PCB_TOP_Y + 0.36, zPos);
        dummy.updateMatrix();
        pinInst.setMatrixAt(idx, dummy.matrix);

        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.position.set(sx, UNO_PCB_TOP_Y + 0.675, zPos);
        dummy.updateMatrix();
        tipInst.setMatrixAt(idx, dummy.matrix);

        dummy.rotation.set(0, 0, 0);
        dummy.position.set(sx, UNO_PCB_TOP_Y + 0.012, zPos);
        dummy.updateMatrix();
        padInst.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    pinInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    padInst.instanceMatrix.needsUpdate = true;
    pinInst.computeBoundingSphere();
    tipInst.computeBoundingSphere();
    padInst.computeBoundingSphere();
    group.add(pinInst, tipInst, padInst);
    return;
  }

  // Female socket header strip with true 3D beveled recessed collars (InstancedMesh) + internal gold wipers
  const collarH = 0.13;
  const lowerH = Math.max(0.12, headerH - collarH);
  const collarGeo = track(createFemaleSocketCollarGeometry(0.244, 0.108, collarH, 0.012));
  const cavGeo = track(roundedBox(0.115, 0.06, 0.115, 0.008, 1));
  const jawGeo = track(roundedBox(0.022, 0.09, 0.072, 0.005, 1));
  const solderGeo = track(new THREE.CylinderGeometry(0.078, 0.085, 0.025, 10));

  const collarInst = new THREE.InstancedMesh(collarGeo, kit.blackPlastic, totalPins);
  const cavInst = new THREE.InstancedMesh(cavGeo, kit.recessDark, totalPins);
  const jawInst = new THREE.InstancedMesh(jawGeo, kit.enigGold, totalPins * 2);
  const solInst = new THREE.InstancedMesh(solderGeo, kit.enigGold, totalPins);
  collarInst.castShadow = true;
  collarInst.receiveShadow = true;

  let idx = 0;
  let jIdx = 0;
  for (const zPos of zPositions) {
    const body = new THREE.Mesh(
      track(roundedBox(headerW, lowerH, 0.252, 0.02, 2)),
      kit.blackPlastic,
    );
    body.position.set(centerX, UNO_PCB_TOP_Y + lowerH / 2, zPos);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    for (let i = 0; i < count; i++) {
      const sx = startX + i * PITCH;
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(sx, UNO_PCB_TOP_Y + lowerH - 0.004, zPos);
      dummy.updateMatrix();
      collarInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(sx, UNO_PCB_TOP_Y + lowerH + 0.022, zPos);
      dummy.updateMatrix();
      cavInst.setMatrixAt(idx, dummy.matrix);

      // Pair of metallic spring jaws nestled deep inside each recessed socket hole
      dummy.position.set(sx - 0.032, UNO_PCB_TOP_Y + lowerH + 0.055, zPos);
      dummy.updateMatrix();
      jawInst.setMatrixAt(jIdx++, dummy.matrix);
      dummy.position.set(sx + 0.032, UNO_PCB_TOP_Y + lowerH + 0.055, zPos);
      dummy.updateMatrix();
      jawInst.setMatrixAt(jIdx++, dummy.matrix);

      dummy.position.set(sx, UNO_PCB_TOP_Y + 0.012, zPos);
      dummy.updateMatrix();
      solInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  collarInst.instanceMatrix.needsUpdate = true;
  cavInst.instanceMatrix.needsUpdate = true;
  jawInst.instanceMatrix.needsUpdate = true;
  solInst.instanceMatrix.needsUpdate = true;
  collarInst.computeBoundingSphere();
  cavInst.computeBoundingSphere();
  jawInst.computeBoundingSphere();
  solInst.computeBoundingSphere();
  group.add(collarInst, cavInst, jawInst, solInst);
}

/**
 * Adds a realistic 3D recessed USB-C receptacle (brushed steel shell, dark interior cavity,
 * internal horizontal tongue with gold contacts, and PCB solder tabs).
 */
export function addDetailedUsbCPort(params: {
  group: THREE.Group;
  x: number;
  z: number;
  facing?: 'left' | 'right' | 'front' | 'back';
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, kit, track } = params;
  const facing = params.facing ?? 'left';

  const port = new THREE.Group();
  port.position.set(x, UNO_PCB_TOP_Y, z);
  if (facing === 'right') port.rotation.y = Math.PI;
  else if (facing === 'front') port.rotation.y = Math.PI / 2;
  else if (facing === 'back') port.rotation.y = -Math.PI / 2;

  // Outer folded brushed-steel shell (beveled RoundedBoxGeometry)
  const shell = new THREE.Mesh(track(roundedBox(0.74, 0.3, 0.88, 0.08, 3)), kit.brushedSteel);
  shell.position.set(0, 0.15, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  port.add(shell);

  // Rounded chrome front lip bezel
  const lip = new THREE.Mesh(track(roundedBox(0.06, 0.32, 0.92, 0.09, 3)), kit.chromeMetal);
  lip.position.set(-0.36, 0.15, 0);
  port.add(lip);

  // Deep recessed oval cavity facing -X
  const cavity = new THREE.Mesh(track(roundedBox(0.1, 0.21, 0.72, 0.075, 3)), kit.recessDark);
  cavity.position.set(-0.37, 0.15, 0);
  port.add(cavity);

  // Internal contact tongue with gold trace strip
  const tongue = new THREE.Mesh(track(roundedBox(0.16, 0.045, 0.54, 0.014, 2)), kit.blackPlastic);
  tongue.position.set(-0.35, 0.15, 0);
  port.add(tongue);
  const goldStrip = new THREE.Mesh(track(roundedBox(0.15, 0.014, 0.44, 0.005, 1)), kit.enigGold);
  goldStrip.position.set(-0.35, 0.175, 0);
  port.add(goldStrip);

  // Top seam stamp & 4 PCB side anchor solder feet
  const seam = new THREE.Mesh(track(roundedBox(0.55, 0.015, 0.04, 0.004, 1)), kit.recessDark);
  seam.position.set(0.04, 0.302, 0);
  port.add(seam);

  const footGeo = track(roundedBox(0.14, 0.05, 0.08, 0.012, 2));
  [
    [-0.18, -0.46],
    [0.18, -0.46],
    [-0.18, 0.46],
    [0.18, 0.46],
  ].forEach(([fx, fz]) => {
    const f = new THREE.Mesh(footGeo, kit.chromeMetal);
    f.position.set(fx, 0.025, fz);
    port.add(f);
  });

  group.add(port);
}

/**
 * Adds a realistic 3D recessed Micro-USB receptacle with flared lip, dark cavity, and contact tongue.
 */
export function addDetailedMicroUsbPort(params: {
  group: THREE.Group;
  x: number;
  z: number;
  facing?: 'left' | 'front' | 'back';
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, kit, track } = params;
  const facing = params.facing ?? 'left';

  const port = new THREE.Group();
  port.position.set(x, UNO_PCB_TOP_Y, z);
  if (facing === 'front') port.rotation.y = Math.PI / 2;
  else if (facing === 'back') port.rotation.y = -Math.PI / 2;

  const shell = new THREE.Mesh(track(roundedBox(0.58, 0.25, 0.78, 0.045, 3)), kit.brushedSteel);
  shell.position.set(0, 0.125, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  port.add(shell);

  const flare = new THREE.Mesh(track(roundedBox(0.06, 0.28, 0.84, 0.045, 2)), kit.chromeMetal);
  flare.position.set(-0.29, 0.13, 0);
  port.add(flare);

  const cavity = new THREE.Mesh(track(roundedBox(0.09, 0.17, 0.64, 0.03, 2)), kit.recessDark);
  cavity.position.set(-0.3, 0.125, 0);
  port.add(cavity);

  const tongue = new THREE.Mesh(track(roundedBox(0.13, 0.04, 0.46, 0.01, 2)), kit.blackPlastic);
  tongue.position.set(-0.28, 0.14, 0);
  port.add(tongue);

  // Two top retention dimples
  const dimpleGeo = track(roundedBox(0.12, 0.02, 0.1, 0.005, 1));
  [-0.18, 0.18].forEach((dz) => {
    const d = new THREE.Mesh(dimpleGeo, kit.recessDark);
    d.position.set(-0.04, 0.252, dz);
    port.add(d);
  });

  group.add(port);
}

/**
 * Adds a dual-stacked USB-A port tower (Raspberry Pi 4B & Pi 5 style) with recessed dark bays,
 * cobalt-blue USB 3.0 or black USB 2.0 contact tongues, and 4 gold pins per port.
 */
export function addDetailedUsbAStack(params: {
  group: THREE.Group;
  x: number;
  z: number;
  isUsb3: boolean;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, isUsb3, kit, track } = params;
  const tower = new THREE.Group();
  tower.position.set(x, UNO_PCB_TOP_Y, z);

  // Outer beveled brushed-steel cage
  const cage = new THREE.Mesh(track(roundedBox(1.52, 1.38, 1.18, 0.045, 3)), kit.brushedSteel);
  cage.position.set(0, 0.69, 0);
  cage.castShadow = true;
  cage.receiveShadow = true;
  tower.add(cage);

  // Front chrome bezel rim facing +X
  const frontLip = new THREE.Mesh(track(roundedBox(0.055, 1.42, 1.22, 0.025, 2)), kit.chromeMetal);
  frontLip.position.set(0.76, 0.69, 0);
  tower.add(frontLip);

  const tongueMat = isUsb3 ? kit.usbBlueTongue : kit.blackPlastic;
  const bayYs = [0.36, 1.02];
  for (const by of bayYs) {
    // Recessed dark USB-A bay
    const cav = new THREE.Mesh(track(roundedBox(0.16, 0.46, 0.98, 0.025, 2)), kit.recessDark);
    cav.position.set(0.72, by, 0);
    tower.add(cav);

    // Colored contact tongue inside bay
    const tongue = new THREE.Mesh(track(roundedBox(0.18, 0.12, 0.88, 0.02, 2)), tongueMat);
    tongue.position.set(0.73, by + 0.11, 0);
    tower.add(tongue);

    // 4 gold contact fingers underneath tongue
    for (let k = -1.5; k <= 1.5; k += 1) {
      const pin = new THREE.Mesh(track(roundedBox(0.16, 0.025, 0.09, 0.006, 1)), kit.enigGold);
      pin.position.set(0.73, by + 0.04, k * 0.21);
      tower.add(pin);
    }
  }

  // Top stamped spring-finger indent details
  const indentGeo = track(roundedBox(0.42, 0.025, 0.16, 0.008, 1));
  [-0.28, 0.28].forEach((iz) => {
    const ind = new THREE.Mesh(indentGeo, kit.recessDark);
    ind.position.set(0.18, 1.385, iz);
    tower.add(ind);
  });

  group.add(tower);
}

/**
 * Adds a Gigabit RJ45 Ethernet MagJack port with brushed steel cage, stepped T-cavity,
 * 8 gleaming gold wire spring contacts, and dual green/amber link LED lenses.
 */
export function addDetailedEthernetPort(params: {
  group: THREE.Group;
  x: number;
  z: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, kit, track } = params;
  const eth = new THREE.Group();
  eth.position.set(x, UNO_PCB_TOP_Y, z);

  const body = new THREE.Mesh(track(roundedBox(1.76, 1.28, 1.34, 0.045, 3)), kit.brushedSteel);
  body.position.set(0, 0.64, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  eth.add(body);

  const lip = new THREE.Mesh(track(roundedBox(0.055, 1.32, 1.38, 0.025, 2)), kit.chromeMetal);
  lip.position.set(0.88, 0.64, 0);
  eth.add(lip);

  // Main RJ45 cavity + latch notch
  const mainCav = new THREE.Mesh(track(roundedBox(0.18, 0.72, 0.96, 0.02, 2)), kit.recessDark);
  mainCav.position.set(0.83, 0.68, 0);
  eth.add(mainCav);
  const latchNotch = new THREE.Mesh(track(roundedBox(0.18, 0.22, 0.44, 0.015, 2)), kit.recessDark);
  latchNotch.position.set(0.83, 0.24, 0);
  eth.add(latchNotch);

  // 8 internal angled gold spring pins
  for (let i = 0; i < 8; i++) {
    const gz = -0.35 + i * 0.1;
    const pin = new THREE.Mesh(track(roundedBox(0.14, 0.025, 0.032, 0.005, 1)), kit.enigGold);
    pin.position.set(0.84, 0.94, gz);
    pin.rotation.z = -0.35;
    eth.add(pin);
  }

  // Corner Green + Amber status LED windows
  const greenLed = new THREE.Mesh(
    track(roundedBox(0.06, 0.14, 0.18, 0.015, 2)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      }),
    ),
  );
  greenLed.position.set(0.89, 0.2, -0.48);
  eth.add(greenLed);

  const amberLed = new THREE.Mesh(
    track(roundedBox(0.06, 0.14, 0.18, 0.015, 2)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      }),
    ),
  );
  amberLed.position.set(0.89, 0.2, 0.48);
  eth.add(amberLed);

  group.add(eth);
}

/**
 * Adds a high-detail QFP / BGA IC Chip with laser-etched branding texture, beveled epoxy body
 * or silver metallic heatspreader (Broadcom SoC), pin-1 orientation dimple, and gull-wing leads.
 */
export function addDetailedIcChip(params: {
  group: THREE.Group;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  title: string;
  subtitle?: string;
  metallicIhs?: boolean;
  leadsPerSide?: number;
  maxAnisotropy: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
  rotationY?: number;
}): void {
  const { group, x, z, w, d, h, title, subtitle, metallicIhs, kit, track } = params;
  const chip = new THREE.Group();
  chip.position.set(x, UNO_PCB_TOP_Y, z);
  if (params.rotationY) chip.rotation.y = params.rotationY;

  // Laser-etched top canvas
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  if (metallicIhs) {
    const g = ctx.createLinearGradient(0, 0, 512, 512);
    g.addColorStop(0, '#D4DCE6');
    g.addColorStop(0.5, '#B6C0CE');
    g.addColorStop(1, '#9AA5B5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle brushed lines
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 0; y < 512; y += 5) ctx.fillRect(0, y, 512, 1.5);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 476, 476);
  } else {
    ctx.fillStyle = '#11141B';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle epoxy bevel highlight
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 484);
  }

  // Pin-1 circle dimple in bottom-left corner
  ctx.beginPath();
  ctx.arc(64, 444, 24, 0, Math.PI * 2);
  ctx.fillStyle = metallicIhs ? 'rgba(30,41,59,0.38)' : 'rgba(226,232,240,0.22)';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = metallicIhs ? '#1E293B' : '#CBD5E1';
  ctx.font = '800 72px "JetBrains Mono", monospace';
  ctx.fillText(title, 256, subtitle ? 215 : 256);
  if (subtitle) {
    ctx.font = '700 40px "JetBrains Mono", monospace';
    ctx.fillStyle = metallicIhs ? '#334155' : '#94A3B8';
    ctx.fillText(subtitle, 256, 305);
  }

  const topTex = track(new THREE.CanvasTexture(c));
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = params.maxAnisotropy;
  topTex.needsUpdate = true;

  const topMat = track(
    metallicIhs
      ? new THREE.MeshPhysicalMaterial({
          map: topTex,
          roughness: 0.24,
          metalness: 0.93,
          clearcoat: 0.16,
          clearcoatRoughness: 0.22,
          envMapIntensity: 1.6,
        })
      : new THREE.MeshPhysicalMaterial({
          map: topTex,
          roughness: 0.44,
          metalness: 0.04,
          clearcoat: 0.16,
          clearcoatRoughness: 0.36,
          envMapIntensity: 0.62,
        }),
  );

  // Dark beveled BGA substrate base for metallic IHS chips
  if (metallicIhs) {
    const sub = new THREE.Mesh(
      track(roundedBox(w * 1.08, h * 0.42, d * 1.08, 0.025, 2)),
      kit.darkCharcoal,
    );
    sub.position.y = h * 0.21;
    sub.castShadow = true;
    chip.add(sub);
  }

  const sideMat = metallicIhs ? kit.brushedSteel : kit.blackEpoxy;
  const body = new THREE.Mesh(track(roundedBox(w, h, d, Math.min(h * 0.22, 0.035), 2)), sideMat);
  body.position.y = metallicIhs ? h * 0.62 : h * 0.52;
  body.castShadow = true;
  body.receiveShadow = true;
  chip.add(body);

  // Laser-etched top surface plate cleanly seated on the beveled package crown
  const labelGeo = track(new THREE.PlaneGeometry(w * 0.92, d * 0.92));
  labelGeo.rotateX(-Math.PI / 2);
  const labelMesh = new THREE.Mesh(labelGeo, topMat);
  labelMesh.position.y = (metallicIhs ? h * 0.62 : h * 0.52) + h / 2 + 0.002;
  chip.add(labelMesh);

  // Gull-wing metallic leads around all 4 sides for QFP packages
  const n = params.leadsPerSide ?? (metallicIhs ? 0 : 8);
  if (n > 0) {
    const leadGeo = track(roundedBox(0.032, 0.04, 0.085, 0.008, 1));
    const leadInst = new THREE.InstancedMesh(leadGeo, kit.chromeMetal, n * 4);
    const dummy = new THREE.Object3D();
    let idx = 0;
    const spanX = w * 0.78;
    const spanZ = d * 0.78;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5;
      for (const s of [-1, 1]) {
        dummy.position.set(t * spanX, 0.025, s * (d / 2 + 0.04));
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        leadInst.setMatrixAt(idx++, dummy.matrix);
      }
      for (const s of [-1, 1]) {
        dummy.position.set(s * (w / 2 + 0.04), 0.025, t * spanZ);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.updateMatrix();
        leadInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    leadInst.instanceMatrix.needsUpdate = true;
    leadInst.computeBoundingSphere();
    chip.add(leadInst);
  }

  group.add(chip);
}

/**
 * Adds a stamped brushed-aluminum RF Shield Can with laser-etched FCC/logo markings,
 * perimeter solder skirt, and beveled top edge.
 */
export function addDetailedRfShield(params: {
  group: THREE.Group;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  title: string;
  subtitle: string;
  badge?: string;
  maxAnisotropy: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
  drawEmblem?: (ctx: CanvasRenderingContext2D) => void;
}): void {
  const { group, x, z, w, d, h, title, subtitle, badge, maxAnisotropy, kit, track } = params;
  const shield = new THREE.Group();
  shield.position.set(x, UNO_PCB_TOP_Y, z);

  // Beveled solder skirt base rim
  const skirt = new THREE.Mesh(
    track(roundedBox(w + 0.06, 0.04, d + 0.06, 0.015, 2)),
    kit.chromeMetal,
  );
  skirt.position.y = 0.02;
  shield.add(skirt);

  // Brushed + Laser-etched top plate
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#DCE3ED');
  grad.addColorStop(0.5, '#BCC6D4');
  grad.addColorStop(1, '#9BA7B8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Anisotropic brush strokes
  for (let y = 0; y < 512; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.04)';
    ctx.fillRect(0, y, 512, 1.5);
  }

  // Stamped outer inset border groove
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
  ctx.lineWidth = 8;
  ctx.strokeRect(22, 22, 468, 468);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1E293B';
  ctx.font = '800 50px "Outfit", sans-serif';
  ctx.fillText(title, 256, 155);
  ctx.font = '700 30px "JetBrains Mono", monospace';
  ctx.fillStyle = '#334155';
  ctx.fillText(subtitle, 256, 225);
  if (badge) {
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.fillText(badge, 256, 285);
  }

  if (params.drawEmblem) {
    params.drawEmblem(ctx);
  } else {
    // Classic laser-etched Wi-Fi / RF arcs
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 7;
    [22, 40, 58].forEach((r) => {
      ctx.beginPath();
      ctx.arc(256, 405, r, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.stroke();
    });
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(256, 405, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const topTex = track(new THREE.CanvasTexture(c));
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = maxAnisotropy;
  topTex.needsUpdate = true;

  const topMat = track(
    new THREE.MeshPhysicalMaterial({
      map: topTex,
      bumpMap: kit.brushedSteel.bumpMap,
      bumpScale: 0.012,
      roughnessMap: kit.brushedSteel.roughnessMap,
      roughness: 0.26,
      metalness: 0.92,
      anisotropy: 0.72,
      clearcoat: 0.14,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.6,
    }),
  );

  const can = new THREE.Mesh(track(roundedBox(w, h, d, Math.min(h * 0.25, 0.045), 3)), kit.brushedSteel);
  can.position.y = h / 2 + 0.02;
  can.castShadow = true;
  can.receiveShadow = true;
  shield.add(can);

  const canTopGeo = track(new THREE.PlaneGeometry(w * 0.94, d * 0.94));
  canTopGeo.rotateX(-Math.PI / 2);
  const canTop = new THREE.Mesh(canTopGeo, topMat);
  canTop.position.y = h + 0.022;
  shield.add(canTop);

  group.add(shield);
}

/**
 * Adds a realistic miniature PCB tactile button (metallic frame, housing, 4 solder legs, colored plunger).
 */
export function addDetailedTactButton(params: {
  group: THREE.Group;
  x: number;
  z: number;
  capColorHex?: number;
  scale?: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): { plunger: THREE.Mesh; hitMesh: THREE.Mesh } {
  const { group, x, z, kit, track } = params;
  const s = params.scale ?? 1.0;

  const btn = new THREE.Group();
  btn.position.set(x, UNO_PCB_TOP_Y, z);

  // Beveled housing base
  const base = new THREE.Mesh(
    track(roundedBox(0.32 * s, 0.1 * s, 0.26 * s, 0.02 * s, 2)),
    kit.creamPlastic,
  );
  base.position.y = 0.05 * s;
  base.castShadow = true;
  btn.add(base);

  // Brushed steel retention bezel
  const topFrame = new THREE.Mesh(
    track(roundedBox(0.33 * s, 0.03 * s, 0.27 * s, 0.01 * s, 2)),
    kit.brushedSteel,
  );
  topFrame.position.y = 0.11 * s;
  btn.add(topFrame);

  // 4 gull-wing solder legs
  const legGeo = track(roundedBox(0.06 * s, 0.03 * s, 0.05 * s, 0.008 * s, 1));
  [
    [-0.18, -0.09],
    [-0.18, 0.09],
    [0.18, -0.09],
    [0.18, 0.09],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, kit.chromeMetal);
    leg.position.set(lx * s, 0.015 * s, lz * s);
    btn.add(leg);
  });

  // Colored tactile plunger
  const plungerMat = track(
    new THREE.MeshPhysicalMaterial({
      color: params.capColorHex ?? 0xef4444,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
    }),
  );
  const plunger = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.082 * s, 0.09 * s, 0.09 * s, 16)),
    plungerMat,
  );
  plunger.position.y = 0.155 * s;
  plunger.castShadow = true;
  btn.add(plunger);

  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.45 * s, 0.35 * s, 0.45 * s)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(x, UNO_PCB_TOP_Y + 0.16 * s, z);

  group.add(btn, hitMesh);
  return { plunger, hitMesh };
}

/**
 * Adds instanced micro-SMD ceramic capacitors (tan body + silver end-caps),
 * SMD resistors (charcoal body + silver end-caps), and metallic crystal cans.
 */
export function addDetailedSmdPassives(params: {
  group: THREE.Group;
  capacitors: Array<[number, number, number?]>; // [x, z, rotY]
  resistors: Array<[number, number, number?]>; // [x, z, rotY]
  crystals?: Array<[number, number, number?]>;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, capacitors, resistors, crystals = [], kit, track } = params;
  const dummy = new THREE.Object3D();

  const placeSmdArray = (
    items: Array<[number, number, number?]>,
    bodyMat: THREE.Material,
    len: number,
    wid: number,
    hei: number,
  ) => {
    if (items.length === 0) return;
    const bodyGeo = track(roundedBox(len * 0.62, hei, wid, hei * 0.18, 1));
    const capGeo = track(roundedBox(len * 0.22, hei * 1.04, wid * 1.04, hei * 0.18, 1));

    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, items.length);
    const capInst = new THREE.InstancedMesh(capGeo, kit.chromeMetal, items.length * 2);

    items.forEach(([x, z, rot = 0], idx) => {
      dummy.position.set(x, UNO_PCB_TOP_Y + hei / 2, z);
      dummy.rotation.set(0, rot, 0);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(idx, dummy.matrix);

      const dx = Math.cos(rot) * (len * 0.39);
      const dz = -Math.sin(rot) * (len * 0.39);
      dummy.position.set(x - dx, UNO_PCB_TOP_Y + hei / 2, z - dz);
      dummy.updateMatrix();
      capInst.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(x + dx, UNO_PCB_TOP_Y + hei / 2, z + dz);
      dummy.updateMatrix();
      capInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });

    bodyInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    bodyInst.computeBoundingSphere();
    capInst.computeBoundingSphere();
    group.add(bodyInst, capInst);
  };

  placeSmdArray(capacitors, kit.ceramicTan, 0.16, 0.085, 0.065);
  placeSmdArray(resistors, kit.smdResistorMat, 0.15, 0.08, 0.048);

  for (const [cx, cz, rot = 0] of crystals) {
    const xtal = new THREE.Group();
    xtal.position.set(cx, UNO_PCB_TOP_Y, cz);
    xtal.rotation.y = rot;
    const base = new THREE.Mesh(track(roundedBox(0.28, 0.03, 0.2, 0.01, 1)), kit.blackPlastic);
    base.position.y = 0.015;
    const can = new THREE.Mesh(track(roundedBox(0.24, 0.075, 0.16, 0.02, 2)), kit.chromeMetal);
    can.position.y = 0.062;
    can.castShadow = true;
    xtal.add(base, can);
    group.add(xtal);
  }
}

/**
 * Adds authentic Raspberry Pi CSI / DSI / PCIe FFC ribbon connectors (cream body + hinged dark latch).
 */
export function addDetailedRibbonConnector(params: {
  group: THREE.Group;
  x: number;
  z: number;
  length: number;
  rotationY?: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, length, kit, track } = params;
  const conn = new THREE.Group();
  conn.position.set(x, UNO_PCB_TOP_Y, z);
  if (params.rotationY) conn.rotation.y = params.rotationY;

  const housing = new THREE.Mesh(
    track(roundedBox(0.22, 0.24, length, 0.025, 2)),
    kit.creamPlastic,
  );
  housing.position.y = 0.12;
  housing.castShadow = true;
  conn.add(housing);

  const slot = new THREE.Mesh(
    track(roundedBox(0.06, 0.06, length * 0.86, 0.01, 1)),
    kit.recessDark,
  );
  slot.position.set(0, 0.23, 0);
  conn.add(slot);

  // Hinged black locking bail bar
  const latch = new THREE.Mesh(
    track(roundedBox(0.11, 0.08, length * 0.92, 0.018, 2)),
    kit.blackPlastic,
  );
  latch.position.set(0.055, 0.26, 0);
  latch.castShadow = true;
  conn.add(latch);

  // Metallic end anchor clips
  const clipGeo = track(roundedBox(0.24, 0.18, 0.05, 0.01, 1));
  [-length / 2 - 0.02, length / 2 + 0.02].forEach((cz) => {
    const clip = new THREE.Mesh(clipGeo, kit.chromeMetal);
    clip.position.set(0, 0.09, cz);
    conn.add(clip);
  });

  group.add(conn);
}

/**
 * Adds 3D gold-ringed mounting holes with dark center drills so board corners look physically machined.
 */
export function addDetailedMountingHoles(params: {
  group: THREE.Group;
  positions: Array<[number, number]>;
  outerR?: number;
  innerR?: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, positions, kit, track } = params;
  const oR = params.outerR ?? 0.2;
  const iR = params.innerR ?? 0.12;

  const ringGeo = track(new THREE.RingGeometry(iR, oR, 24));
  ringGeo.rotateX(-Math.PI / 2);
  const holeGeo = track(new THREE.CircleGeometry(iR, 20));
  holeGeo.rotateX(-Math.PI / 2);

  for (const [mx, mz] of positions) {
    const ring = new THREE.Mesh(ringGeo, kit.enigGold);
    ring.position.set(mx, UNO_PCB_TOP_Y + 0.004, mz);
    group.add(ring);

    const hole = new THREE.Mesh(holeGeo, kit.recessDark);
    hole.position.set(mx, UNO_PCB_TOP_Y + 0.005, mz);
    group.add(hole);
  }
}

/**
 * Ensures every opaque 3D mesh/InstancedMesh inside a hardware root casts & receives real shadows
 * and upgrades dull/matte metallic or PCB materials to crisp, reflective CRUMB PBR fidelity.
 * Skips invisible raycast proxies, transparent contact shadows, and unlit LED/overlay planes.
 */
export function upgradeHardwareGroupPbrAndShadows(root: THREE.Object3D): void {
  const upgradedMats = new Set<THREE.Material>();

  const polishMat = (mat: THREE.Material) => {
    if (upgradedMats.has(mat)) return;
    upgradedMats.add(mat);
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    if (mat.transparent && mat.opacity < 0.75) return;

    // Gleaming metallic parts (leads, cages, heatsinks, bushings, terminals, chrome, brass, gold)
    if (mat.metalness >= 0.65) {
      mat.metalness = Math.max(mat.metalness, 0.92);
      if (!mat.roughnessMap) {
        mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.14, 0.28);
      } else {
        mat.roughness = Math.min(mat.roughness, 0.32);
      }
      mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.48);
      mat.needsUpdate = true;
    } else if (mat.metalness >= 0.35) {
      // Satin anodized / brushed alloy housings
      mat.metalness = Math.max(mat.metalness, 0.55);
      mat.roughness = Math.min(mat.roughness, 0.36);
      mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.15);
      mat.needsUpdate = true;
    } else {
      // Matte plastics & PCBs: prevent overly bright/flat IBL washout on matte dielectrics
      if (mat instanceof THREE.MeshPhysicalMaterial && mat.clearcoat >= 0.4) {
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.05);
      } else if (mat.roughness >= 0.5) {
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 0.55, 0.5);
      }
    }
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isHitOrOverlay = mats.every(
      (m) =>
        !m ||
        m.visible === false ||
        (m instanceof THREE.MeshBasicMaterial && (m.transparent || m.depthWrite === false)),
    );
    if (isHitOrOverlay) return;

    const isGlassLike = mats.some((m) => m && m.transparent && m.opacity < 0.7);
    if (!isGlassLike) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    } else {
      obj.receiveShadow = true;
    }
    mats.forEach((m) => {
      if (m) polishMat(m);
    });
  });
}

