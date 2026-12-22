import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_STUDIO_PRESET_ID,
  STUDIO_LIGHTING_PRESETS,
  type StudioLightingPreset,
} from '../../sim/studioPresets';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Low-FOV (28 deg) slightly top-down photographic framing showing Uno + Breadboard + Parts on the cutting mat
export const DEFAULT_CAM_POS = new THREE.Vector3(3.6, 18.8, 15.2);
export const DEFAULT_CAM_TARGET = new THREE.Vector3(-0.35, 0.3, 0.15);

export type CameraPreset = 'iso' | 'top' | 'front' | 'closeup';

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  iso: {
    pos: DEFAULT_CAM_POS.clone(),
    target: DEFAULT_CAM_TARGET.clone(),
  },
  top: {
    pos: new THREE.Vector3(-0.2, 25.5, 2.2),
    target: new THREE.Vector3(-0.2, 0.25, 0.1),
  },
  front: {
    pos: new THREE.Vector3(0.0, 7.6, 21.8),
    target: new THREE.Vector3(0.0, 0.65, 0.0),
  },
  closeup: {
    pos: new THREE.Vector3(-2.6, 9.6, 7.2),
    target: new THREE.Vector3(-4.4, 0.45, 0.05),
  },
};

export interface WorkbenchSceneHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  composer: EffectComposer | null;
  bloomPass: UnrealBloomPass | null;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  track: <T extends { dispose: () => void }>(res: T) => T;
  setShadowBounds: (rightWorldX: number) => void;
  triggerCameraReset: () => void;
  triggerCameraPreset: (preset: CameraPreset) => void;
  setCameraResettingCancelled: () => void;
  updateCameraReset: (delta: number) => void;
  renderFrame: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Deterministic fast PRNG for consistent organic PVC micro-grain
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
 * Generates a dark studio wood tabletop texture surrounding the green cutting mat.
 */
function createStudioDeskTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const SIZE = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#202623';
  ctx.fillRect(0, 0, SIZE, SIZE);

  const rand = mulberry32(55109);
  for (let y = 0; y < SIZE; y += 2) {
    const wave = Math.sin(y * 0.045) * 5 + Math.sin(y * 0.13) * 2.5;
    const tone = Math.round(31 + wave + (rand() - 0.5) * 3.5);
    ctx.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 2})`;
    ctx.fillRect(0, y, SIZE, 2);
  }

  for (let i = 0; i < 6500; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(x, y, 16 + rand() * 46, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 2048x2048 procedural CanvasTexture for the matte green (#2E6B53)
 * self-healing cutting mat, plus a matching 2048x2048 PVC micro-grain bumpMap.
 *
 * Real-world scale: 1 Three.js unit = 1 cm = 10 mm.
 * Crisp millimeter ruler ticks and numbered centimeter grid lines match exact physical scale.
 */
function createCuttingMatTextures(
  matWidthCm: number,
  matDepthCm: number,
  maxAnisotropy: number,
): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const SIZE = 2048;

  // --- 1. Albedo Canvas (2048x2048) ---
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = SIZE;
  colorCanvas.height = SIZE;
  const ctx = colorCanvas.getContext('2d')!;

  // Deep rich matte self-healing cutting mat green (#1E5640) with subtle vignette
  const baseGrad = ctx.createRadialGradient(
    SIZE * 0.48,
    SIZE * 0.48,
    SIZE * 0.08,
    SIZE * 0.5,
    SIZE * 0.5,
    SIZE * 0.78,
  );
  baseGrad.addColorStop(0, '#226149');
  baseGrad.addColorStop(0.52, '#1E5640');
  baseGrad.addColorStop(1, '#15402F');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Organic PVC self-healing micro-speckle
  const rand = mulberry32(42071);
  for (let i = 0; i < 46000; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const bright = rand() > 0.5;
    const alpha = 0.012 + rand() * 0.02;
    ctx.fillStyle = bright
      ? `rgba(155, 212, 186, ${alpha.toFixed(3)})`
      : `rgba(6, 24, 17, ${(alpha * 1.15).toFixed(3)})`;
    const sz = rand() > 0.72 ? 2 : 1;
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle organic dappled studio-window sunlight & shadow variation (soft, no sharp leaf shapes)
  ctx.save();
  const sunPools: Array<[number, number, number, number]> = [
    [0.24, 0.34, 0.28, 0.08],
    [0.54, 0.46, 0.32, 0.095],
    [0.76, 0.28, 0.24, 0.075],
    [0.64, 0.74, 0.27, 0.07],
  ];
  for (const [fx, fy, fr, a] of sunPools) {
    const g = ctx.createRadialGradient(
      SIZE * fx,
      SIZE * fy,
      SIZE * fr * 0.1,
      SIZE * fx,
      SIZE * fy,
      SIZE * fr,
    );
    g.addColorStop(0, `rgba(218, 250, 224, ${a})`);
    g.addColorStop(0.6, `rgba(180, 232, 200, ${(a * 0.35).toFixed(3)})`);
    g.addColorStop(1, 'rgba(180, 232, 200, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  const shadePools: Array<[number, number, number, number]> = [
    [0.14, 0.18, 0.28, 0.17],
    [0.39, 0.78, 0.3, 0.16],
    [0.86, 0.62, 0.32, 0.19],
    [0.16, 0.72, 0.24, 0.15],
  ];
  for (const [fx, fy, fr, a] of shadePools) {
    const g = ctx.createRadialGradient(
      SIZE * fx,
      SIZE * fy,
      SIZE * fr * 0.08,
      SIZE * fx,
      SIZE * fy,
      SIZE * fr,
    );
    g.addColorStop(0, `rgba(4, 18, 12, ${a})`);
    g.addColorStop(0.6, `rgba(4, 18, 12, ${(a * 0.42).toFixed(3)})`);
    g.addColorStop(1, 'rgba(4, 18, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  ctx.restore();

  // Ultra-faint authentic self-healing surface micro-scratches
  ctx.save();
  ctx.strokeStyle = 'rgba(210, 240, 224, 0.02)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 28; i++) {
    const sx = SIZE * (0.14 + rand() * 0.72);
    const sy = SIZE * (0.16 + rand() * 0.68);
    const ang = (rand() - 0.5) * 0.85;
    const len = 55 + rand() * 170;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();

  // Exact metric grid mapping (1 unit = 1 cm)
  const COLS_CM = Math.floor(matWidthCm - 4); // 34 cm active width
  const ROWS_CM = Math.floor(matDepthCm - 4); // 16 cm active depth
  const marginXCm = (matWidthCm - COLS_CM) / 2;
  const marginYCm = (matDepthCm - ROWS_CM) / 2;

  const cmToPxX = (cm: number) => ((marginXCm + cm) / matWidthCm) * SIZE;
  const cmToPxY = (cm: number) => ((marginYCm + cm) / matDepthCm) * SIZE;
  const pxPerCmX = SIZE / matWidthCm;
  const pxPerCmY = SIZE / matDepthCm;

  const gx0 = cmToPxX(0);
  const gx1 = cmToPxX(COLS_CM);
  const gy0 = cmToPxY(0);
  const gy1 = cmToPxY(ROWS_CM);

  // Subtle 5mm half-centimeter interior grid lines
  ctx.strokeStyle = 'rgba(226, 242, 234, 0.095)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  for (let c = 0.5; c < COLS_CM; c += 1) {
    const x = cmToPxX(c);
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy1);
  }
  for (let r = 0.5; r < ROWS_CM; r += 1) {
    const y = cmToPxY(r);
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx1, y);
  }
  ctx.stroke();

  // Primary 1cm grid lines
  ctx.strokeStyle = 'rgba(232, 246, 239, 0.27)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let c = 0; c <= COLS_CM; c++) {
    const x = cmToPxX(c);
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy1);
  }
  for (let r = 0; r <= ROWS_CM; r++) {
    const y = cmToPxY(r);
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx1, y);
  }
  ctx.stroke();

  // Emphasized 5cm grid lines
  ctx.strokeStyle = 'rgba(238, 249, 244, 0.42)';
  ctx.lineWidth = 1.85;
  ctx.beginPath();
  for (let c = 5; c < COLS_CM; c += 5) {
    const x = cmToPxX(c);
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy1);
  }
  for (let r = 5; r < ROWS_CM; r += 5) {
    const y = cmToPxY(r);
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx1, y);
  }
  ctx.stroke();

  // Crisp outer perimeter frame
  ctx.strokeStyle = 'rgba(240, 250, 245, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);

  // Subtle 45-degree alignment guides inside bottom corners
  ctx.save();
  ctx.strokeStyle = 'rgba(232, 246, 239, 0.14)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(cmToPxX(0), cmToPxY(ROWS_CM));
  ctx.lineTo(cmToPxX(5), cmToPxY(ROWS_CM - 5));
  ctx.moveTo(cmToPxX(COLS_CM), cmToPxY(ROWS_CM));
  ctx.lineTo(cmToPxX(COLS_CM - 5), cmToPxY(ROWS_CM - 5));
  ctx.stroke();
  ctx.restore();

  // Crisp Millimeter Ruler Ticks Along All Four Edges
  ctx.strokeStyle = 'rgba(242, 251, 246, 0.75)';
  for (let mm = 0; mm <= COLS_CM * 10; mm++) {
    const x = cmToPxX(mm / 10);
    const isCm = mm % 10 === 0;
    const isHalfCm = mm % 5 === 0 && !isCm;
    const tickLen = (isCm ? 0.31 : isHalfCm ? 0.21 : 0.12) * pxPerCmY;
    ctx.lineWidth = isCm ? 2.0 : isHalfCm ? 1.45 : 1.0;

    ctx.beginPath();
    ctx.moveTo(x, gy0);
    ctx.lineTo(x, gy0 - tickLen);
    ctx.moveTo(x, gy1);
    ctx.lineTo(x, gy1 + tickLen);
    ctx.stroke();
  }

  for (let mm = 0; mm <= ROWS_CM * 10; mm++) {
    const y = cmToPxY(mm / 10);
    const isCm = mm % 10 === 0;
    const isHalfCm = mm % 5 === 0 && !isCm;
    const tickLen = (isCm ? 0.31 : isHalfCm ? 0.21 : 0.12) * pxPerCmX;
    ctx.lineWidth = isCm ? 2.0 : isHalfCm ? 1.45 : 1.0;

    ctx.beginPath();
    ctx.moveTo(gx0, y);
    ctx.lineTo(gx0 - tickLen, y);
    ctx.moveTo(gx1, y);
    ctx.lineTo(gx1 + tickLen, y);
    ctx.stroke();
  }

  // Aspect-corrected crisp numbered ruler labels (true 1:1 glyphs on rectangular mat)
  const aspectX = matDepthCm / matWidthCm;
  const drawScaledLabel = (text: string, x: number, y: number, fontSizePx: number, alpha = 0.78) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(aspectX, 1);
    ctx.fillStyle = `rgba(240, 250, 245, ${alpha})`;
    ctx.font = `600 ${fontSizePx}px "Plus Jakarta Sans", "JetBrains Mono", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  for (let c = 1; c < COLS_CM; c++) {
    const x = cmToPxX(c);
    drawScaledLabel(String(c), x, gy0 - 0.64 * pxPerCmY, 26, 0.78);
    drawScaledLabel(String(c), x, gy1 + 0.66 * pxPerCmY, 26, 0.78);
  }
  for (let r = 1; r < ROWS_CM; r++) {
    const y = cmToPxY(r);
    drawScaledLabel(String(r), gx0 - 0.66 * pxPerCmX, y, 26, 0.78);
    drawScaledLabel(String(r), gx1 + 0.66 * pxPerCmX, y, 26, 0.78);
  }

  // Subtle metric corner stamps
  ctx.save();
  ctx.translate(cmToPxX(0.1), gy1 + 1.32 * pxPerCmY);
  ctx.scale(aspectX, 1);
  ctx.fillStyle = 'rgba(232, 246, 239, 0.44)';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SELF-HEALING CUTTING MAT  ·  METRIC 10 mm', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(cmToPxX(COLS_CM - 0.1), gy1 + 1.32 * pxPerCmY);
  ctx.scale(aspectX, 1);
  ctx.fillStyle = 'rgba(232, 246, 239, 0.42)';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${COLS_CM * 10} × ${ROWS_CM * 10} mm`, 0, 0);
  ctx.restore();

  // --- 2. 2048x2048 PVC Micro-Grain Bump Map (Linear Space) ---
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = SIZE;
  bumpCanvas.height = SIZE;
  const btx = bumpCanvas.getContext('2d')!;
  const imgData = btx.createImageData(SIZE, SIZE);
  const data = imgData.data;
  const bRand = mulberry32(91823);

  for (let y = 0; y < SIZE; y++) {
    const rowOff = y * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const pebble =
        Math.sin(x * 0.42 + Math.cos(y * 0.37) * 1.4) *
        Math.cos(y * 0.44 + Math.sin(x * 0.31) * 1.3);
      const grain = (bRand() - 0.5) * 44 + pebble * 18;
      const v = Math.max(0, Math.min(255, Math.round(128 + grain)));
      const idx = (rowOff + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  btx.putImageData(imgData, 0, 0);

  // Faint screen-printed ink relief on the outer frame
  btx.strokeStyle = 'rgba(165, 165, 165, 0.25)';
  btx.lineWidth = 2.4;
  btx.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);

  const albedoMap = new THREE.CanvasTexture(colorCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.minFilter = THREE.LinearMipmapLinearFilter;
  albedoMap.magFilter = THREE.LinearFilter;
  albedoMap.anisotropy = maxAnisotropy;
  albedoMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  return { albedoMap, bumpMap };
}

/**
 * Rich multi-falloff contact ambient occlusion shadow texture so every board,
 * breadboard, and electronic component feels physically grounded on the cutting mat.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  // Soft outer ambient penumbra
  ctx.save();
  ctx.filter = 'blur(20px)';
  ctx.fillStyle = 'rgba(2, 10, 7, 0.56)';
  ctx.beginPath();
  ctx.roundRect(54, 54, 404, 404, 34);
  ctx.fill();
  ctx.restore();

  // Tight, dark inner contact occlusion core so boards & breadboard feel physically heavy
  ctx.save();
  ctx.filter = 'blur(8px)';
  ctx.fillStyle = 'rgba(1, 6, 4, 0.92)';
  ctx.beginPath();
  ctx.roundRect(72, 72, 368, 368, 22);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Initializes the photorealistic Three.js 3D simulator environment:
 * - AgXToneMapping, PCFSoftShadowMap (2048x2048), RoomEnvironment PMREM IBL
 * - Low-FOV (28 deg) angled top-down camera with damped OrbitControls
 * - Clean warm sunlit DirectionalLight casting soft shadows (no leaves) + sky/green-mat HemisphereLight
 * - 2048x2048 matte green (#2E6B53) self-healing cutting mat with PVC micro-grain bumpMap
 * - Selective LED UnrealBloomPass + OutputPass
 */
export function createWorkbenchScene(
  container: HTMLElement,
  presetId: string = DEFAULT_STUDIO_PRESET_ID,
): WorkbenchSceneHandle {
  const preset: StudioLightingPreset =
    STUDIO_LIGHTING_PRESETS[presetId] ?? STUDIO_LIGHTING_PRESETS[DEFAULT_STUDIO_PRESET_ID];
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(container.clientWidth, 240);
  const height = Math.max(container.clientHeight, 220);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(preset.backgroundHex);
  scene.fog = null;

  // High-contrast RoomEnvironment PMREM IBL so metallic USB/Ethernet cages, headers & heatsinks gleam
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmremGenerator.dispose();

  scene.environment = envRT.texture;
  scene.environmentIntensity = preset.environmentIntensity;

  const disposables: { dispose: () => void }[] = [envRT];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Low-FOV (28 deg) photographic camera angled slightly top-down
  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 110);
  camera.position.copy(DEFAULT_CAM_POS);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_CAM_TARGET);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.minDistance = 5.5;
  controls.maxDistance = 42;
  controls.minPolarAngle = 0.06;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.update();

  let isResettingCamera = false;
  const desiredCamPos = DEFAULT_CAM_POS.clone();
  const desiredCamTarget = DEFAULT_CAM_TARGET.clone();
  controls.addEventListener('start', () => {
    isResettingCamera = false;
  });

  // High-DPI WebGL2 MSAA EffectComposer Pipeline + Selective Optical LED/Filament Bloom
  // OutputPass automatically applies renderer.toneMapping (AgXToneMapping) and sRGB output.
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    const msaaSamples = Math.min(4, renderer.capabilities.maxSamples || 4);
    const renderTarget = track(
      new THREE.WebGLRenderTarget(width, height, {
        samples: msaaSamples,
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      }),
    );
    composer = new EffectComposer(renderer, renderTarget);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width * dpr, height * dpr),
      preset.bloom.strength,
      preset.bloom.radius,
      preset.bloom.threshold,
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  // Clean Studio Sunlight Lighting Rig (soft shadows without leaves + cool sky/green-mat fill)
  const matWidth = 38;
  const matDepth = 20;
  const matThickness = 0.28; // 2.8 mm realistic 3-ply PVC cutting mat
  const matCenterX = 2.6;
  const matCenterZ = 0.1;

  const hemiLight = new THREE.HemisphereLight(
    preset.hemi.skyHex,
    preset.hemi.groundHex,
    preset.hemi.intensity,
  );
  scene.add(hemiLight);

  // Crisp studio key DirectionalLight driven by preset
  const keyLight = new THREE.DirectionalLight(preset.key.colorHex, preset.key.intensity);
  keyLight.position.set(
    matCenterX + preset.key.offset[0],
    preset.key.offset[1],
    matCenterZ + preset.key.offset[2],
  );
  keyLight.target.position.set(matCenterX, 0, matCenterZ);
  scene.add(keyLight.target);
  keyLight.castShadow = true;
  const shadowSize = isSoftwareGl ? 1024 : 2048;
  keyLight.shadow.mapSize.width = shadowSize;
  keyLight.shadow.mapSize.height = shadowSize;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 56;
  keyLight.shadow.camera.left = -20;
  keyLight.shadow.camera.right = 20;
  keyLight.shadow.camera.top = 15;
  keyLight.shadow.camera.bottom = -15;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = preset.key.shadowRadius;
  scene.add(keyLight);

  // Balanced cool opposite skylight fill driven by preset
  const fillLight = new THREE.DirectionalLight(preset.fill.colorHex, preset.fill.intensity);
  fillLight.position.set(
    matCenterX + preset.fill.offset[0],
    preset.fill.offset[1],
    matCenterZ + preset.fill.offset[2],
  );
  scene.add(fillLight);

  // Metallic rim catch-light along header & USB bevel edges driven by preset
  const rimLight = new THREE.DirectionalLight(preset.rim.colorHex, preset.rim.intensity);
  rimLight.position.set(
    matCenterX + preset.rim.offset[0],
    preset.rim.offset[1],
    matCenterZ + preset.rim.offset[2],
  );
  scene.add(rimLight);

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // Outer Dark Studio Wood Workbench Tabletop

  const deskTex = track(createStudioDeskTexture(maxAnisotropy));
  const deskGeo = track(new THREE.PlaneGeometry(115, 95));
  deskGeo.rotateX(-Math.PI / 2);
  const deskMat = track(
    new THREE.MeshStandardMaterial({
      map: deskTex,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.22,
    }),
  );
  const deskMesh = new THREE.Mesh(deskGeo, deskMat);
  deskMesh.position.set(matCenterX, -matThickness - 0.04, matCenterZ);
  deskMesh.receiveShadow = true;
  scene.add(deskMesh);

  // Soft drop shadow beneath the cutting mat onto the dark studio desk (clean 0.02 separation)
  const matShadowCanvas = document.createElement('canvas');
  matShadowCanvas.width = 512;
  matShadowCanvas.height = 512;
  const sCtx = matShadowCanvas.getContext('2d')!;
  sCtx.clearRect(0, 0, 512, 512);
  sCtx.filter = 'blur(22px)';
  sCtx.fillStyle = 'rgba(0, 0, 0, 0.74)';
  sCtx.fillRect(40, 40, 432, 432);
  const matShadowTex = track(new THREE.CanvasTexture(matShadowCanvas));
  const matShadowGeo = track(new THREE.PlaneGeometry(matWidth + 1.8, matDepth + 1.8));
  matShadowGeo.rotateX(-Math.PI / 2);
  const matShadowMesh = new THREE.Mesh(
    matShadowGeo,
    track(
      new THREE.MeshBasicMaterial({
        map: matShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      }),
    ),
  );
  matShadowMesh.position.set(matCenterX, -matThickness - 0.02, matCenterZ);
  scene.add(matShadowMesh);

  // 3-Ply Self-Healing Green Cutting Mat (#2E6B53, 2048x2048 albedo + PVC micro-grain bumpMap)
  // Built as a SINGLE beveled ExtrudeGeometry mesh with [matTopMat, matEdgeMat] so there are
  // zero coplanar overlapping surfaces and zero Z-fighting at any camera angle or zoom level.
  const { albedoMap, bumpMap } = createCuttingMatTextures(matWidth, matDepth, maxAnisotropy);
  track(albedoMap);
  track(bumpMap);

  const bevelSize = 0.032;
  const hw = matWidth / 2 - bevelSize;
  const hd = matDepth / 2 - bevelSize;
  const cornerR = 0.22;
  const matShape = new THREE.Shape();
  matShape.moveTo(-hw + cornerR, -hd);
  matShape.lineTo(hw - cornerR, -hd);
  matShape.absarc(hw - cornerR, -hd + cornerR, cornerR, -Math.PI / 2, 0, false);
  matShape.lineTo(hw, hd - cornerR);
  matShape.absarc(hw - cornerR, hd - cornerR, cornerR, 0, Math.PI / 2, false);
  matShape.lineTo(-hw + cornerR, hd);
  matShape.absarc(-hw + cornerR, hd - cornerR, cornerR, Math.PI / 2, Math.PI, false);
  matShape.lineTo(-hw, -hd + cornerR);
  matShape.absarc(-hw + cornerR, -hd + cornerR, cornerR, Math.PI, Math.PI * 1.5, false);

  const matGeo = track(
    new THREE.ExtrudeGeometry(matShape, {
      depth: Math.max(0.04, matThickness - bevelSize * 2),
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize,
      bevelSegments: 2,
      curveSegments: 12,
    }),
  );
  // Rotate flat onto XZ plane and place top surface cleanly at y = -0.002
  matGeo.rotateX(-Math.PI / 2);
  matGeo.translate(0, bevelSize - matThickness - 0.002, 0);

  // Normalize 0..1 planar UVs across full mat width/depth so 2048x2048 ruler markings map 1:1
  const matPos = matGeo.attributes.position;
  const matUv = matGeo.attributes.uv;
  for (let i = 0; i < matPos.count; i++) {
    const vx = matPos.getX(i);
    const vz = matPos.getZ(i);
    matUv.setXY(i, (vx + matWidth / 2) / matWidth, 1 - (vz + matDepth / 2) / matDepth);
  }
  matUv.needsUpdate = true;

  const matTopMat = track(
    new THREE.MeshStandardMaterial({
      map: albedoMap,
      bumpMap,
      bumpScale: 0.012,
      roughness: 0.9,
      metalness: 0.01,
      envMapIntensity: 0.14,
    }),
  );
  const matEdgeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x123829,
      roughness: 0.9,
      metalness: 0.01,
      bumpMap,
      bumpScale: 0.006,
      envMapIntensity: 0.14,
    }),
  );
  const matMesh = new THREE.Mesh(matGeo, [matTopMat, matEdgeMat]);
  matMesh.position.set(matCenterX, 0, matCenterZ);
  matMesh.receiveShadow = true;
  matMesh.castShadow = true;
  scene.add(matMesh);

  const triggerCameraPreset = (preset: CameraPreset) => {
    const targetCfg = CAMERA_PRESETS[preset] ?? CAMERA_PRESETS.iso;
    desiredCamPos.copy(targetCfg.pos);
    desiredCamTarget.copy(targetCfg.target);
    isResettingCamera = true;
  };

  return {
    renderer,
    scene,
    camera,
    controls,
    composer,
    bloomPass,
    isSoftwareGl,
    maxAnisotropy,
    track,
    setShadowBounds: (rightWorldX: number) => {
      if (!keyLight.castShadow) return;
      const neededRight = Math.max(21.0, rightWorldX - matCenterX + 5.5);
      if (Math.abs(keyLight.shadow.camera.right - neededRight) > 0.25) {
        keyLight.shadow.camera.right = neededRight;
        keyLight.shadow.camera.updateProjectionMatrix();
      }
    },
    triggerCameraReset: () => triggerCameraPreset('iso'),
    triggerCameraPreset,
    setCameraResettingCancelled: () => {
      isResettingCamera = false;
    },
    updateCameraReset: (delta: number) => {
      if (!isResettingCamera) return;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, 8, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, 8, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, 8, delta);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredCamTarget.x, 8, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredCamTarget.y, 8, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredCamTarget.z, 8, delta);
      if (
        camera.position.distanceTo(desiredCamPos) < 0.025 &&
        controls.target.distanceTo(desiredCamTarget) < 0.025
      ) {
        camera.position.copy(desiredCamPos);
        controls.target.copy(desiredCamTarget);
        isResettingCamera = false;
      }
    },
    renderFrame: () => {
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    },
    resize: (w: number, h: number) => {
      const safeW = Math.max(w, 200);
      const safeH = Math.max(h, 200);
      const nextDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = safeW / safeH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(safeW, safeH);
      if (composer) {
        composer.setPixelRatio(nextDpr);
        composer.setSize(safeW, safeH);
      }
    },
    dispose: () => {
      controls.dispose();
      composer?.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
