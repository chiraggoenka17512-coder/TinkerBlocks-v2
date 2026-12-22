import * as THREE from 'three';

export interface CrumbMaterialLibraryOptions {
  maxAnisotropy?: number;
  isSoftwareGl?: boolean;
}

export interface LedEpoxyOptions {
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  isSoftwareGl?: boolean;
  /** Optional frosted/diffused dome override (0 = crystal-clear water-clear epoxy, 1 = milky diffused) */
  diffused?: number;
}

export interface CrumbMaterialLibrary {
  /** Drawn tinned-copper / nickel-plated metallic leads (metalness 0.92, roughness 0.22) */
  tinnedMetalLeads: THREE.MeshPhysicalMaterial;
  /** Matte charcoal silica-filled IC / DIP / QFP mold-compound epoxy (#1A1B1E, roughness 0.78) */
  icEpoxy: THREE.MeshPhysicalMaterial;
  /** Off-white injection-molded ABS breadboard plastic (#EAE6DF, roughness 0.55 + micro-grain bump) */
  absPlastic: THREE.MeshPhysicalMaterial;
  /** Solder-mask PCB green with glossy protective lacquer clearcoat (clearcoat 0.5) */
  pcbSolderMaskGreen: THREE.MeshPhysicalMaterial;
  /** Solder-mask PCB blue with glossy protective lacquer clearcoat (clearcoat 0.5) */
  pcbSolderMaskBlue: THREE.MeshPhysicalMaterial;
  /** ENIG gold plated solder pads & mounting rings */
  goldSolderPad: THREE.MeshPhysicalMaterial;
  /** Reflowed HASL tinned solder pads & fillets */
  tinnedSolderPad: THREE.MeshPhysicalMaterial;
  /** Matte-satin knurled/fluted dark polymer knob & shaft plastic */
  knurledPlasticShaft: THREE.MeshPhysicalMaterial;
  /** Default clearcoat translucent LED epoxy dome (transmission 0.85, ior 1.49) */
  ledEpoxy: THREE.MeshPhysicalMaterial;
  /** Pre-configured clearcoat translucent LED dome presets by standard electronics color */
  ledEpoxyPresets: {
    red: THREE.MeshPhysicalMaterial;
    green: THREE.MeshPhysicalMaterial;
    blue: THREE.MeshPhysicalMaterial;
    yellow: THREE.MeshPhysicalMaterial;
    amber: THREE.MeshPhysicalMaterial;
    white: THREE.MeshPhysicalMaterial;
  };
  /** Creates a custom-tinted clearcoat translucent LED epoxy material tracked by this library */
  createLedEpoxy: (options?: LedEpoxyOptions) => THREE.MeshPhysicalMaterial;
  /** Creates a custom-tinted micro-grained ABS plastic material tracked by this library */
  createAbsPlastic: (color: THREE.ColorRepresentation) => THREE.MeshPhysicalMaterial;
  /** Creates a custom-colored PCB solder-mask material (clearcoat 0.5) tracked by this library */
  createPcbSolderMask: (
    color: THREE.ColorRepresentation,
    overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
  ) => THREE.MeshPhysicalMaterial;
  /** Creates a solid-core 22 AWG PVC jumper jacket material tracked by this library */
  createWireInsulation: (
    color: THREE.ColorRepresentation,
    overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
  ) => THREE.MeshPhysicalMaterial;
  /** Releases all procedural textures and materials owned by this library */
  dispose: () => void;
}

export const CRUMB_LED_COLORS = {
  red: { color: 0xe11d48, emissive: 0xff2244, attenuation: 0xb91c1c },
  green: { color: 0x16a34a, emissive: 0x22ff66, attenuation: 0x15803d },
  blue: { color: 0x2563eb, emissive: 0x3b82f6, attenuation: 0x1d4ed8 },
  yellow: { color: 0xeab308, emissive: 0xfacc15, attenuation: 0xca8a04 },
  amber: { color: 0xf97316, emissive: 0xff8c1a, attenuation: 0xc2410c },
  white: { color: 0xf1f5f9, emissive: 0xffffff, attenuation: 0xdbeafe },
} as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates linear-space procedural micro-grain bump and roughness maps for molded ABS plastic,
 * silica-filled IC mold-compound epoxy, and knurled polymer grips.
 */
function createMicroGrainMaps(params: {
  size?: number;
  seed: number;
  contrast: number;
  baseRoughnessByte: number;
  roughnessSpreadByte: number;
  repeat: number;
  maxAnisotropy: number;
}): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = params.size ?? 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const rand = mulberry32(params.seed);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const wave =
        Math.sin(x * 0.55 + Math.cos(y * 0.49) * 1.2) *
        Math.cos(y * 0.57 + Math.sin(x * 0.43) * 1.2);
      const n = (rand() - 0.5) * 2 * params.contrast + wave * (params.contrast * 0.35);

      const bv = Math.max(0, Math.min(255, Math.round(128 + n)));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      const rv = Math.max(
        18,
        Math.min(252, Math.round(params.baseRoughnessByte + (n / 128) * params.roughnessSpreadByte)),
      );
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const configure = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(params.repeat, params.repeat);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = params.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    bumpMap: configure(bumpCanvas),
    roughnessMap: configure(roughCanvas),
  };
}

/**
 * Generates linear-space directional micro-drawn streaks for tinned-copper / nickel leads.
 */
function createTinnedMetalMaps(maxAnisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#383838'; // ~0.22 base roughness
  rCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(41203);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const width = 0.6 + rand() * 1.8;
    const delta = Math.round((rand() - 0.5) * 36);
    const bv = Math.max(85, Math.min(175, 128 + delta));
    const rv = Math.max(30, Math.min(92, 56 - Math.round(delta * 0.4)));

    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, 0, width, size);

    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, 0, width, size);
  }

  const configure = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    bumpMap: configure(bumpCanvas),
    roughnessMap: configure(roughCanvas),
  };
}

/**
 * Generates linear-space subtle fiberglass FR-4 weave micro-bump for PCB solder masks.
 */
function createPcbWeaveBumpMap(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const weave = Math.sin(x * 0.78) * Math.sin(y * 0.78) * 14;
      const v = Math.max(0, Math.min(255, Math.round(128 + weave)));
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Standalone factory: Tinned metal leads & header pins (metalness 0.92, roughness 0.22).
 */
export function createTinnedMetalMaterial(
  maps?: { bumpMap: THREE.Texture; roughnessMap?: THREE.Texture },
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: maps?.roughnessMap ? 1.0 : 0.22,
    roughnessMap: maps?.roughnessMap ?? null,
    bumpMap: maps?.bumpMap ?? null,
    bumpScale: 0.004,
    anisotropy: 0.55,
    anisotropyRotation: 0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.15,
    ...overrides,
  });
}

/**
 * Standalone factory: Matte charcoal IC epoxy package (#1A1B1E, roughness 0.78).
 */
export function createIcEpoxyMaterial(
  maps?: { bumpMap: THREE.Texture; roughnessMap?: THREE.Texture },
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x1a1b1e,
    metalness: 0.03,
    roughness: maps?.roughnessMap ? 1.0 : 0.78,
    roughnessMap: maps?.roughnessMap ?? null,
    bumpMap: maps?.bumpMap ?? null,
    bumpScale: 0.008,
    clearcoat: 0.05,
    clearcoatRoughness: 0.65,
    reflectivity: 0.3,
    envMapIntensity: 0.48,
    ...overrides,
  });
}

/**
 * Standalone factory: Off-white ABS breadboard & enclosure plastic (#EAE6DF, roughness 0.55 + micro-grain bump).
 */
export function createAbsPlasticMaterial(
  maps?: { bumpMap: THREE.Texture; roughnessMap?: THREE.Texture },
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xeae6df,
    metalness: 0.02,
    roughness: maps?.roughnessMap ? 1.0 : 0.55,
    roughnessMap: maps?.roughnessMap ?? null,
    bumpMap: maps?.bumpMap ?? null,
    bumpScale: 0.006,
    clearcoat: 0.12,
    clearcoatRoughness: 0.44,
    ior: 1.52,
    envMapIntensity: 0.6,
    ...overrides,
  });
}

/**
 * Standalone factory: PCB solder-mask resin (green, blue, red, teal, matte black) with clearcoat 0.5.
 */
export function createPcbSolderMaskMaterial(
  color: THREE.ColorRepresentation = 0x145a38,
  weaveBumpMap?: THREE.Texture | null,
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.04,
    roughness: 0.44,
    bumpMap: weaveBumpMap ?? null,
    bumpScale: 0.004,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
    ior: 1.54,
    envMapIntensity: 0.75,
    ...overrides,
  });
}

/**
 * Standalone factory: ENIG gold plated solder pads & mounting annular rings.
 */
export function createGoldSolderPadMaterial(
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xe2b857,
    metalness: 0.96,
    roughness: 0.18,
    anisotropy: 0.45,
    clearcoat: 0.18,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.25,
    ...overrides,
  });
}

/**
 * Standalone factory: Reflowed tinned HASL solder pads & joints.
 */
export function createTinnedSolderPadMaterial(
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xd5dce4,
    metalness: 0.94,
    roughness: 0.2,
    clearcoat: 0.2,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.2,
    ...overrides,
  });
}

/**
 * Standalone factory: Knurled matte-satin polymer shaft/knob plastic.
 */
export function createKnurledPlasticMaterial(
  maps?: { bumpMap: THREE.Texture; roughnessMap?: THREE.Texture },
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x232730,
    metalness: 0.04,
    roughness: maps?.roughnessMap ? 1.0 : 0.62,
    roughnessMap: maps?.roughnessMap ?? null,
    bumpMap: maps?.bumpMap ?? null,
    bumpScale: 0.01,
    clearcoat: 0.08,
    clearcoatRoughness: 0.52,
    envMapIntensity: 0.52,
    ...overrides,
  });
}

/**
 * Standalone factory: Clearcoat translucent optical LED dome epoxy (transmission 0.85, ior 1.49).
 * Automatically falls back from multi-pass transmission on software WebGL for consistent frame pacing.
 */
export function createLedEpoxyMaterial(
  options: LedEpoxyOptions = {},
): THREE.MeshPhysicalMaterial {
  const {
    color = CRUMB_LED_COLORS.red.color,
    emissive = color,
    emissiveIntensity = 0,
    isSoftwareGl = false,
    diffused = 0.08,
  } = options;

  const baseColor = new THREE.Color(color);
  const attenuationColor = baseColor.clone().multiplyScalar(0.84);

  return new THREE.MeshPhysicalMaterial({
    color: baseColor,
    emissive: new THREE.Color(emissive),
    emissiveIntensity,
    metalness: 0.0,
    roughness: THREE.MathUtils.lerp(0.08, 0.32, diffused),
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.49,
    thickness: 0.52,
    transmission: isSoftwareGl ? 0 : THREE.MathUtils.lerp(0.85, 0.42, diffused),
    attenuationColor,
    attenuationDistance: 0.65,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 0.96,
    envMapIntensity: 1.15,
  });
}

/**
 * Standalone factory: 22 AWG solid-core PVC jumper wire insulation.
 */
export function createWireInsulationMaterial(
  color: THREE.ColorRepresentation,
  overrides?: Partial<THREE.MeshPhysicalMaterialParameters>,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.02,
    roughness: 0.46,
    clearcoat: 0.18,
    clearcoatRoughness: 0.38,
    ior: 1.5,
    envMapIntensity: 0.72,
    ...overrides,
  });
}

/**
 * Creates a complete, disposable set of shared CRUMB-style PBR hardware materials.
 */
export function createCrumbMaterialLibrary(
  options: CrumbMaterialLibraryOptions = {},
): CrumbMaterialLibrary {
  const maxAnisotropy = options.maxAnisotropy ?? 8;
  const isSoftwareGl = options.isSoftwareGl ?? false;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(resource: T): T => {
    disposables.push(resource);
    return resource;
  };

  const metalMaps = createTinnedMetalMaps(maxAnisotropy);
  track(metalMaps.bumpMap);
  track(metalMaps.roughnessMap);

  const icMaps = createMicroGrainMaps({
    seed: 19457,
    contrast: 34,
    baseRoughnessByte: 199, // ~0.78 matte charcoal epoxy
    roughnessSpreadByte: 22,
    repeat: 4,
    maxAnisotropy,
  });
  track(icMaps.bumpMap);
  track(icMaps.roughnessMap);

  const absMaps = createMicroGrainMaps({
    seed: 88211,
    contrast: 28,
    baseRoughnessByte: 140, // ~0.55 off-white ABS breadboard plastic
    roughnessSpreadByte: 22,
    repeat: 6,
    maxAnisotropy,
  });
  track(absMaps.bumpMap);
  track(absMaps.roughnessMap);

  const knurlMaps = createMicroGrainMaps({
    seed: 61529,
    contrast: 42,
    baseRoughnessByte: 158, // ~0.62 satin-matte knurled shaft
    roughnessSpreadByte: 26,
    repeat: 5,
    maxAnisotropy,
  });
  track(knurlMaps.bumpMap);
  track(knurlMaps.roughnessMap);

  const pcbWeaveBump = track(createPcbWeaveBumpMap(maxAnisotropy));

  const tinnedMetalLeads = track(createTinnedMetalMaterial(metalMaps));
  const icEpoxy = track(createIcEpoxyMaterial(icMaps));
  const absPlastic = track(createAbsPlasticMaterial(absMaps));
  const pcbSolderMaskGreen = track(createPcbSolderMaskMaterial(0x145a38, pcbWeaveBump));
  const pcbSolderMaskBlue = track(createPcbSolderMaskMaterial(0x16446e, pcbWeaveBump));
  const goldSolderPad = track(createGoldSolderPadMaterial());
  const tinnedSolderPad = track(createTinnedSolderPadMaterial());
  const knurledPlasticShaft = track(createKnurledPlasticMaterial(knurlMaps));

  const makeLed = (opts: LedEpoxyOptions = {}) =>
    track(createLedEpoxyMaterial({ isSoftwareGl, ...opts }));

  const ledEpoxyPresets = {
    red: makeLed({ color: CRUMB_LED_COLORS.red.color, emissive: CRUMB_LED_COLORS.red.emissive }),
    green: makeLed({
      color: CRUMB_LED_COLORS.green.color,
      emissive: CRUMB_LED_COLORS.green.emissive,
    }),
    blue: makeLed({
      color: CRUMB_LED_COLORS.blue.color,
      emissive: CRUMB_LED_COLORS.blue.emissive,
    }),
    yellow: makeLed({
      color: CRUMB_LED_COLORS.yellow.color,
      emissive: CRUMB_LED_COLORS.yellow.emissive,
    }),
    amber: makeLed({
      color: CRUMB_LED_COLORS.amber.color,
      emissive: CRUMB_LED_COLORS.amber.emissive,
    }),
    white: makeLed({
      color: CRUMB_LED_COLORS.white.color,
      emissive: CRUMB_LED_COLORS.white.emissive,
    }),
  };

  return {
    tinnedMetalLeads,
    icEpoxy,
    absPlastic,
    pcbSolderMaskGreen,
    pcbSolderMaskBlue,
    goldSolderPad,
    tinnedSolderPad,
    knurledPlasticShaft,
    ledEpoxy: ledEpoxyPresets.red,
    ledEpoxyPresets,
    createLedEpoxy: (opts) => makeLed(opts),
    createAbsPlastic: (color) => track(createAbsPlasticMaterial(absMaps, { color })),
    createPcbSolderMask: (color, overrides) =>
      track(createPcbSolderMaskMaterial(color, pcbWeaveBump, overrides)),
    createWireInsulation: (color, overrides) =>
      track(createWireInsulationMaterial(color, overrides)),
    dispose: () => {
      for (const res of disposables) {
        res.dispose();
      }
      disposables.length = 0;
    },
  };
}

let sharedLibrary: CrumbMaterialLibrary | null = null;

/**
 * Returns a lazily-initialized shared CrumbMaterialLibrary singleton for quick reuse across parts.
 */
export function getSharedCrumbMaterials(
  options?: CrumbMaterialLibraryOptions,
): CrumbMaterialLibrary {
  if (!sharedLibrary) {
    sharedLibrary = createCrumbMaterialLibrary(options);
  }
  return sharedLibrary;
}

export function disposeSharedCrumbMaterials(): void {
  if (sharedLibrary) {
    sharedLibrary.dispose();
    sharedLibrary = null;
  }
}
