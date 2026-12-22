import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { SharedMaterialLibrary } from './materials';

export interface CircuitExtensionUpdateParams {
  elapsedSeconds: number;
  /** 0..1: DuPont jumper pins drop vertically into Uno header sockets */
  pinDrop01: number;
  /** 0..1: Jumper wires extend outward from Uno sockets down into breadboard */
  wireGrow01: number;
  /** 0..1: Jumper wires cure from luminous silver wireframe into realistic colored PVC */
  wireCure01: number;
  /** 0..1: Breadboard, resistors, and LEDs appear as silver wireframes */
  breadboardWireframe01: number;
  /** 0..1: Breadboard, resistors, and LEDs cure from silver wireframe into realistic colors */
  breadboardCure01: number;
  /** 0..1: Live electrical signal pulses travel down wires and illuminate the 3 LEDs */
  circuitPower01: number;
  /** Normalized brightness (0..1) for the 3 breadboard LEDs [red, amber, emerald] */
  ledLevels: [number, number, number];
  /** Optional callback fired once per wire (0..4) when its DuPont pin seats into the Uno */
  onWirePinSnap?: (wireIndex: number) => void;
}

export interface LandingCircuitExtensionHandle {
  root: THREE.Group;
  breadboardCenter: THREE.Vector3;
  update: (params: CircuitExtensionUpdateParams) => void;
  dispose: () => void;
}

interface WireSpec {
  id: string;
  label: string;
  colorHex: number;
  unoPinPos: THREE.Vector3;
  bbPinPos: THREE.Vector3;
  archHeight: number;
  midXBias: number;
  /** Whether this wire carries an active signal pulse bead (0=red, 1=amber, 2=emerald, -1=power/gnd) */
  signalChannel: -1 | 0 | 1 | 2;
  pulseColorHex: number;
}

interface BuiltWireRig {
  spec: WireSpec;
  curve: THREE.CatmullRomCurve3;
  tubeMesh: THREE.Mesh;
  tubeGeo: THREE.TubeGeometry;
  totalIndexCount: number;
  wireMat: THREE.MeshPhysicalMaterial;
  cureUniform: { value: number };
  wireframeLine: Line2;
  wireframeMat: LineMaterial;
  startBootGroup: THREE.Group;
  startBootWireframe: THREE.Group;
  startBootWfMat: LineMaterial;
  endBootGroup: THREE.Group;
  endBootWireframe: THREE.Group;
  endBootWfMat: LineMaterial;
  pulseMesh: THREE.Mesh | null;
  pulseMat: THREE.MeshBasicMaterial | null;
  pulseTrailMesh: THREE.Mesh | null;
  pulseTrailMat: THREE.MeshBasicMaterial | null;
  snapped: boolean;
}

interface BuiltLedRig {
  group: THREE.Group;
  wireframeGroup: THREE.Group;
  wireframeMat: LineMaterial;
  domeMat: THREE.MeshPhysicalMaterial;
  dieMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  baseColor: THREE.Color;
  cureUniform: { value: number };
}

// Breadboard world placement directly "below" (+Z) the Arduino Uno R3
const BB_CENTER_X = 0.0;
const BB_CENTER_Z = 7.45;
const BB_LEN = 8.4; // 30 columns across X
const BB_WID = 5.15; // Classic half+ solderless breadboard across Z
const BB_H = 0.54;
const BB_TOP_Y = BB_H;
const BB_COLS = 30;
const BB_PITCH = 0.254;
const UNO_HEADER_TOP_Y = 1.016; // Matches arduinoUnoProcedural.ts: PCB_TOP_Y (0.16) + stripH (0.84) + socket (0.016)

// Reusable scratch vector (zero GC in render loop)
const _pulsePt = new THREE.Vector3();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function bbColX(colIdx: number): number {
  const startX = -((BB_COLS - 1) * BB_PITCH) / 2;
  return BB_CENTER_X + startX + colIdx * BB_PITCH;
}

// Row Z offsets on the breadboard (top power rails at -Z facing the Uno, bottom power rails at +Z)
const BB_ROW_Z = {
  topVcc: BB_CENTER_Z - 2.12,
  topGnd: BB_CENTER_Z - 1.84,
  a: BB_CENTER_Z - 1.24,
  b: BB_CENTER_Z - 0.986,
  c: BB_CENTER_Z - 0.732,
  d: BB_CENTER_Z - 0.478,
  e: BB_CENTER_Z - 0.224,
  f: BB_CENTER_Z + 0.224,
  g: BB_CENTER_Z + 0.478,
  h: BB_CENTER_Z + 0.732,
  i: BB_CENTER_Z + 0.986,
  j: BB_CENTER_Z + 1.24,
  botVcc: BB_CENTER_Z + 1.84,
  botGnd: BB_CENTER_Z + 2.12,
};

/**
 * Injects a smooth silver-wireframe-to-realistic-color cure sweep shader onto PBR materials
 * via `onBeforeCompile`, keeping full studio PBR lighting, reflections, and shadows intact.
 */
function applyCureShader(
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  cureUniform: { value: number },
  sweepAxis: 'x' | 'y' | 'z' | 'radial',
  minCoord: number,
  maxCoord: number,
  cacheKey: string,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCureProgress = cureUniform;

    shader.vertexShader =
      'varying vec3 vCureLocalPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCureLocalPos = position;`,
      );

    const axisExpr =
      sweepAxis === 'x'
        ? `clamp((vCureLocalPos.x - (${minCoord.toFixed(3)})) / (${Math.max(0.01, maxCoord - minCoord).toFixed(3)}), 0.0, 1.0)`
        : sweepAxis === 'y'
          ? `clamp((vCureLocalPos.y - (${minCoord.toFixed(3)})) / (${Math.max(0.01, maxCoord - minCoord).toFixed(3)}), 0.0, 1.0)`
          : sweepAxis === 'z'
            ? `clamp((vCureLocalPos.z - (${minCoord.toFixed(3)})) / (${Math.max(0.01, maxCoord - minCoord).toFixed(3)}), 0.0, 1.0)`
            : `clamp(length(vCureLocalPos.xz) / (${Math.max(0.01, maxCoord).toFixed(3)}), 0.0, 1.0)`;

    shader.fragmentShader =
      `uniform float uCureProgress;
       varying vec3 vCureLocalPos;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        float cureCoord = ${axisExpr};
        float sweepFront = uCureProgress * 1.28 - 0.14;
        float curedMask = smoothstep(sweepFront + 0.12, sweepFront - 0.04, cureCoord);
        float frontGlow = smoothstep(0.14, 0.0, abs(cureCoord - sweepFront)) * step(0.01, uCureProgress) * step(uCureProgress, 0.985);

        // Uncured state renders as calibrated studio silver below bloom threshold before sweeping into true color
        float luma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 silverBase = mix(vec3(0.46, 0.50, 0.57), vec3(0.65, 0.69, 0.75), clamp(luma, 0.0, 1.0));
        gl_FragColor.rgb = mix(silverBase, gl_FragColor.rgb, curedMask);
        gl_FragColor.rgb += vec3(0.62, 0.76, 0.92) * frontGlow * 0.36;
        gl_FragColor.a *= clamp(uCureProgress * 3.8, 0.0, 1.0);
        if (gl_FragColor.a < 0.01) discard;
        #include <dithering_fragment>
        `,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

function createEdgesLine2Tracked(
  geometry: THREE.BufferGeometry,
  material: LineMaterial,
  ownedGeos: THREE.BufferGeometry[],
  thresholdAngle = 22,
): LineSegments2 {
  const edges = new THREE.EdgesGeometry(geometry, thresholdAngle);
  const segGeo = new LineSegmentsGeometry();
  segGeo.setPositions(edges.attributes.position.array as Float32Array);
  edges.dispose();
  ownedGeos.push(segGeo);
  const lines = new LineSegments2(segGeo, material);
  lines.computeLineDistances();
  return lines;
}

function createRadialGlowTexture(colorHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, '#FFFFFF');
  grad.addColorStop(0.24, colorHex);
  grad.addColorStop(0.62, `${colorHex}55`);
  grad.addColorStop(1.0, `${colorHex}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(30, 38, 52, 0.36)');
  grad.addColorStop(0.65, 'rgba(30, 38, 52, 0.14)');
  grad.addColorStop(1, 'rgba(30, 38, 52, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a razor-sharp 2048x1280 procedural top-plate texture for the 30-column solderless breadboard.
 */
function createBreadboardTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Calibrated matte studio warm-ivory ABS (reads crisp cream under 2.8 key light without triggering bloom)
  ctx.fillStyle = '#ADA89D';
  ctx.fillRect(0, 0, W, H);

  // Subtle molded perimeter seam & bevel shading
  ctx.strokeStyle = 'rgba(65, 62, 56, 0.42)';
  ctx.lineWidth = 9;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  const worldToU = (localX: number) => ((localX + BB_LEN / 2) / BB_LEN) * W;
  const worldToV = (localZ: number) => ((localZ + BB_WID / 2) / BB_WID) * H;

  // Center DIP channel recessed groove
  const grooveY0 = worldToV(-0.11);
  const grooveY1 = worldToV(0.11);
  const grooveGrad = ctx.createLinearGradient(0, grooveY0, 0, grooveY1);
  grooveGrad.addColorStop(0, '#948F84');
  grooveGrad.addColorStop(0.5, '#858075');
  grooveGrad.addColorStop(1, '#A49F94');
  ctx.fillStyle = grooveGrad;
  ctx.fillRect(28, grooveY0, W - 56, grooveY1 - grooveY0);

  // Power rail divider grooves
  for (const rz of [-1.56, 1.56]) {
    const gy = worldToV(rz);
    ctx.fillStyle = '#979286';
    ctx.fillRect(28, gy - 5, W - 56, 10);
  }

  // Red (+) and Blue (-) power rail lines
  const drawRailLine = (localZ: number, color: string, sign: string) => {
    const y = worldToV(localZ);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(worldToU(-BB_LEN / 2 + 0.42), y);
    ctx.lineTo(worldToU(BB_LEN / 2 - 0.42), y);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 30px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign, worldToU(-BB_LEN / 2 + 0.24), y);
    ctx.fillText(sign, worldToU(BB_LEN / 2 - 0.24), y);
  };

  drawRailLine(-2.31, '#C92A2E', '+');
  drawRailLine(-1.66, '#1D54B5', '−');
  drawRailLine(1.66, '#C92A2E', '+');
  drawRailLine(2.31, '#1D54B5', '−');

  // Helper to draw chamfered square tie-point socket holes
  const drawSocketHole = (localX: number, localZ: number) => {
    const cx = worldToU(localX);
    const cy = worldToV(localZ);
    const s = 23;
    ctx.fillStyle = '#918B7F';
    ctx.fillRect(cx - s / 2 - 3, cy - s / 2 - 3, s + 6, s + 6);
    ctx.fillStyle = '#141820';
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    // Subtle metallic spring clip glint inside hole
    ctx.fillStyle = '#475161';
    ctx.fillRect(cx - 4, cy - 2, 8, 4);
  };

  const startX = -((BB_COLS - 1) * BB_PITCH) / 2;
  const mainRowZs = [
    -1.24, -0.986, -0.732, -0.478, -0.224,
    0.224, 0.478, 0.732, 0.986, 1.24,
  ];

  // Draw 30 x 10 main terminal sockets
  for (let c = 0; c < BB_COLS; c++) {
    const lx = startX + c * BB_PITCH;
    for (const rz of mainRowZs) {
      drawSocketHole(lx, rz);
    }

    // Power rail holes grouped in classic 5-hole blocks
    if (c % 6 !== 5 && c < BB_COLS - 1) {
      drawSocketHole(lx, -2.12);
      drawSocketHole(lx, -1.84);
      drawSocketHole(lx, 1.84);
      drawSocketHole(lx, 2.12);
    }

    // Column numbering every 5 columns (1, 5, 10, 15, 20, 25, 30)
    const colNum = c + 1;
    if (colNum === 1 || colNum % 5 === 0) {
      ctx.fillStyle = '#374151';
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(colNum), worldToU(lx), worldToV(-1.43));
      ctx.fillText(String(colNum), worldToU(lx), worldToV(1.43));
    }
  }

  // Row letters (a..j) on both left & right margins
  const rowLabels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  ctx.fillStyle = '#334155';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  rowLabels.forEach((lbl, idx) => {
    const vy = worldToV(mainRowZs[idx]);
    ctx.fillText(lbl, worldToU(-BB_LEN / 2 + 0.22), vy);
    ctx.fillText(lbl, worldToU(BB_LEN / 2 - 0.22), vy);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp 220-Ohm color-banded axial resistor body texture (Red-Red-Brown-Gold).
 */
function createResistor220Texture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#B48D54';
  ctx.fillRect(0, 0, 256, 64);

  // Subtle ceramic shading
  const shade = ctx.createLinearGradient(0, 0, 0, 64);
  shade.addColorStop(0, 'rgba(255,255,255,0.12)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(50,30,10,0.28)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 64);

  // 220Ω ±5% bands: Red, Red, Brown, Gold
  const bands: Array<{ x: number; w: number; color: string }> = [
    { x: 46, w: 24, color: '#B81E1E' },
    { x: 86, w: 24, color: '#B81E1E' },
    { x: 126, w: 24, color: '#612E11' },
    { x: 186, w: 22, color: '#BD8E28' },
  ];
  for (const b of bands) {
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, 0, b.w, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the continuous landing-page circuit extension that physically connects to
 * the existing procedural Arduino Uno R3:
 * - 5 DuPont jumper wires pinning into Uno headers (D13, D11, D9, 5V, GND) and routing down into the breadboard
 * - 30-column solderless breadboard starting as silver wireframe and curing into realistic cream ABS
 * - 3 color-banded 220Ω axial resistors + 3 glowing 5mm dome LEDs (Ruby Red, Warm Amber, Emerald Green)
 * - Ground rail jumper bridges and live traveling electrical signal pulses
 */
export function buildLandingCircuitExtension(
  materials: SharedMaterialLibrary,
  maxAnisotropy: number,
): LandingCircuitExtensionHandle {
  const root = new THREE.Group();
  root.name = 'LandingCircuitExtension';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  // ===========================================================================
  // 1) PROCEDURAL 30-COLUMN SOLDERLESS BREADBOARD (z = +7.45)
  // ===========================================================================
  const bbGroup = new THREE.Group();
  bbGroup.position.set(BB_CENTER_X, 0, BB_CENTER_Z);
  root.add(bbGroup);

  const bbCureUniform = { value: 0.0 };

  const bbTopTex = createBreadboardTopTexture(maxAnisotropy);
  ownedTextures.push(bbTopTex);

  const bbBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ADA89D'),
      roughness: 0.86,
      metalness: 0.0,
      clearcoat: 0.0,
      envMapIntensity: 0.35,
      transparent: true,
      opacity: 1.0,
      fog: false,
    }),
  );
  applyCureShader(bbBodyMat, bbCureUniform, 'z', -BB_WID / 2, BB_WID / 2, 'landing_bb_body_cure_v2');

  const bbTopMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: bbTopTex,
      roughness: 0.84,
      metalness: 0.0,
      clearcoat: 0.0,
      envMapIntensity: 0.35,
      transparent: true,
      opacity: 1.0,
      fog: false,
    }),
  );
  applyCureShader(bbTopMat, bbCureUniform, 'z', -BB_WID / 2, BB_WID / 2, 'landing_bb_top_cure_v2');

  // Solid breadboard base + beveled top deck + side locking tabs
  const bbSolidGroup = new THREE.Group();
  bbGroup.add(bbSolidGroup);

  const bbBaseGeo = trackGeo(new THREE.BoxGeometry(BB_LEN, BB_H - 0.03, BB_WID));
  const bbBaseMesh = new THREE.Mesh(bbBaseGeo, bbBodyMat);
  bbBaseMesh.position.y = (BB_H - 0.03) / 2;
  bbBaseMesh.castShadow = true;
  bbBaseMesh.receiveShadow = true;
  bbSolidGroup.add(bbBaseMesh);

  const bbTopDeckGeo = trackGeo(new THREE.BoxGeometry(BB_LEN - 0.06, 0.035, BB_WID - 0.06));
  const bbTopDeckMats = [bbBodyMat, bbBodyMat, bbTopMat, bbBodyMat, bbBodyMat, bbBodyMat];
  const bbTopDeck = new THREE.Mesh(bbTopDeckGeo, bbTopDeckMats);
  bbTopDeck.position.y = BB_H - 0.0175;
  bbTopDeck.receiveShadow = true;
  bbSolidGroup.add(bbTopDeck);

  // Subtle side interlocking dovetail tabs (authentic solderless breadboard silhouette)
  const tabGeo = trackGeo(new THREE.BoxGeometry(0.14, BB_H * 0.72, 0.36));
  for (const tz of [-1.4, 1.4]) {
    const tab = new THREE.Mesh(tabGeo, bbBodyMat);
    tab.position.set(BB_LEN / 2 + 0.05, BB_H * 0.38, tz);
    bbSolidGroup.add(tab);
  }

  // Contact shadow grounding plane under breadboard
  const shadowTex = createContactShadowTexture();
  ownedTextures.push(shadowTex);
  const bbShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const bbShadowGeo = trackGeo(new THREE.PlaneGeometry(BB_LEN * 1.24, BB_WID * 1.32));
  const bbShadowPlane = new THREE.Mesh(bbShadowGeo, bbShadowMat);
  bbShadowPlane.rotation.x = -Math.PI / 2;
  bbShadowPlane.position.y = 0.008;
  bbGroup.add(bbShadowPlane);

  // Breadboard silver wireframe twin (LineSegments2)
  const bbWireframeMat = materials.createWireframeMaterial(0.0, 1.35, 0xe8f0ff);
  const bbWireframeGroup = new THREE.Group();
  bbGroup.add(bbWireframeGroup);

  const bbOuterLines = createEdgesLine2Tracked(bbBaseGeo, bbWireframeMat, ownedGeos, 20);
  bbOuterLines.position.y = (BB_H - 0.03) / 2;
  bbWireframeGroup.add(bbOuterLines);

  // Internal CAD grid lines on top of breadboard wireframe (center trench + rail channels)
  const bbGridPts: number[] = [];
  for (const rz of [-1.56, -0.11, 0.11, 1.56]) {
    bbGridPts.push(-BB_LEN / 2 + 0.12, BB_H + 0.01, rz, BB_LEN / 2 - 0.12, BB_H + 0.01, rz);
  }
  for (let c = 0; c < BB_COLS; c += 5) {
    const lx = -((BB_COLS - 1) * BB_PITCH) / 2 + c * BB_PITCH;
    bbGridPts.push(lx, BB_H + 0.01, -BB_WID / 2 + 0.16, lx, BB_H + 0.01, BB_WID / 2 - 0.16);
  }
  const bbGridSegGeo = trackGeo(new LineSegmentsGeometry());
  bbGridSegGeo.setPositions(bbGridPts);
  const bbGridLines = new LineSegments2(bbGridSegGeo, bbWireframeMat);
  bbGridLines.computeLineDistances();
  bbWireframeGroup.add(bbGridLines);

  // ===========================================================================
  // 2) MULTI-LED + 220Ω AXIAL RESISTORS + GROUND BRIDGES ON BREADBOARD
  // ===========================================================================
  const partsGroup = new THREE.Group();
  root.add(partsGroup);

  const resistorTex = createResistor220Texture(maxAnisotropy);
  ownedTextures.push(resistorTex);

  const resistorBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: resistorTex,
      roughness: 0.56,
      metalness: 0.02,
      clearcoat: 0.08,
      envMapIntensity: 0.45,
      transparent: true,
      opacity: 1.0,
      fog: false,
    }),
  );
  applyCureShader(resistorBodyMat, bbCureUniform, 'x', -0.45, 0.45, 'landing_resistor_cure_v2');

  const leadMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#B5BFCC'),
      roughness: 0.32,
      metalness: 0.88,
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 1.0,
      fog: false,
    }),
  );
  applyCureShader(leadMetalMat, bbCureUniform, 'y', 0, 0.9, 'landing_lead_cure_v2');

  const partsWireframeMat = materials.createWireframeMaterial(0.0, 1.2, 0xe8f0ff);

  // 3 channels evenly spaced across the 30-column breadboard: Red (col 7), Amber (col 14), Emerald (col 21)
  const ledChannels: Array<{
    col: number;
    colorHex: number;
    glowHexStr: string;
    name: string;
  }> = [
    { col: 7, colorHex: 0xff3b3b, glowHexStr: '#FF4444', name: 'Red LED (D13)' },
    { col: 14, colorHex: 0xffb020, glowHexStr: '#FFB830', name: 'Amber LED (D11)' },
    { col: 21, colorHex: 0x22e578, glowHexStr: '#22F080', name: 'Emerald LED (D9)' },
  ];

  // Shared resistor & lead geometries
  const resBodyGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.46, 18));
  resBodyGeo.rotateX(Math.PI / 2); // Aligned along Z spanning center trench (row e -> row f)
  const resCapGeo = trackGeo(new THREE.SphereGeometry(0.122, 14, 10));
  const ledFlangeGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.25, 0.09, 20));
  const ledBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.36, 20));
  const ledDomeGeo = trackGeo(new THREE.SphereGeometry(0.21, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2));
  const ledDieGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.12, 0.08));

  const ledRigs: BuiltLedRig[] = [];
  const staticBridges: THREE.Mesh[] = [];

  for (let i = 0; i < ledChannels.length; i++) {
    const ch = ledChannels[i];
    const xSig = bbColX(ch.col);
    const xGnd = bbColX(ch.col + 2);

    // --- A) 220Ω Axial Resistor bridging center ravine: (col, row d) -> (col, row f) ---
    const resGroup = new THREE.Group();
    resGroup.position.set(xSig, BB_TOP_Y, BB_CENTER_Z);
    partsGroup.add(resGroup);

    const resPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.05, BB_ROW_Z.d - BB_CENTER_Z),
      new THREE.Vector3(0, 0.22, BB_ROW_Z.d - BB_CENTER_Z),
      new THREE.Vector3(0, 0.23, BB_ROW_Z.f - BB_CENTER_Z),
      new THREE.Vector3(0, -0.05, BB_ROW_Z.f - BB_CENTER_Z),
    ]);
    const resLeadGeo = trackGeo(new THREE.TubeGeometry(resPath, 16, 0.022, 8, false));
    const resLeadMesh = new THREE.Mesh(resLeadGeo, leadMetalMat);
    resGroup.add(resLeadMesh);

    const resBody = new THREE.Mesh(resBodyGeo, resistorBodyMat);
    resBody.position.set(0, 0.23, -0.06);
    resBody.castShadow = true;
    resGroup.add(resBody);

    for (const cz of [-0.28, 0.16]) {
      const cap = new THREE.Mesh(resCapGeo, resistorBodyMat);
      cap.position.set(0, 0.23, cz);
      cap.scale.set(1, 1, 0.72);
      resGroup.add(cap);
    }

    const resWf = createEdgesLine2Tracked(resBodyGeo, partsWireframeMat, ownedGeos, 24);
    resWf.position.copy(resBody.position);
    resGroup.add(resWf);

    // --- B) 5mm Translucent Dome LED: Anode at (col, row h), Cathode at (col+2, row h) ---
    const ledGroup = new THREE.Group();
    const ledCenterX = (xSig + xGnd) * 0.5;
    ledGroup.position.set(ledCenterX, BB_TOP_Y, BB_ROW_Z.h);
    partsGroup.add(ledGroup);

    const ledCureUniform = { value: 0.0 };
    const baseColor = new THREE.Color(ch.colorHex);

    const domeMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: baseColor.clone().multiplyScalar(0.72),
        emissive: baseColor.clone(),
        emissiveIntensity: 0.04,
        roughness: 0.18,
        metalness: 0.0,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.6,
        transparent: true,
        opacity: 0.88,
        fog: false,
      }),
    );
    applyCureShader(domeMat, ledCureUniform, 'y', 0.25, 0.96, `landing_led_dome_${i}_v2`);

    const dieMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: baseColor.clone().multiplyScalar(0.15),
        fog: false,
        toneMapped: false,
      }),
    );

    // Bent metal legs entering row h sockets
    const halfSpan = (xGnd - xSig) * 0.5;
    for (const side of [-1, 1]) {
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * halfSpan, -0.05, 0),
        new THREE.Vector3(side * halfSpan, 0.14, 0),
        new THREE.Vector3(side * 0.08, 0.26, 0),
        new THREE.Vector3(side * 0.08, 0.42, 0),
      ]);
      const legTube = trackGeo(new THREE.TubeGeometry(legCurve, 12, 0.022, 8, false));
      const legMesh = new THREE.Mesh(legTube, leadMetalMat);
      ledGroup.add(legMesh);
    }

    const flange = new THREE.Mesh(ledFlangeGeo, domeMat);
    flange.position.y = 0.44;
    flange.castShadow = true;
    ledGroup.add(flange);

    const barrel = new THREE.Mesh(ledBarrelGeo, domeMat);
    barrel.position.y = 0.66;
    barrel.castShadow = true;
    ledGroup.add(barrel);

    const dome = new THREE.Mesh(ledDomeGeo, domeMat);
    dome.position.y = 0.84;
    ledGroup.add(dome);

    const die = new THREE.Mesh(ledDieGeo, dieMat);
    die.position.y = 0.62;
    ledGroup.add(die);

    // Additive bloom halo sprite around active LED dome
    const haloTex = createRadialGlowTexture(ch.glowHexStr);
    ownedTextures.push(haloTex);
    const haloMat = trackMat(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: new THREE.Color('#FFFFFF'),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.position.set(0, 0.78, 0);
    haloSprite.scale.set(1.35, 1.35, 1);
    haloSprite.renderOrder = 9;
    ledGroup.add(haloSprite);

    // Wireframe twin for LED dome
    const ledWfMat = materials.createWireframeMaterial(0.0, 1.25, 0xe8f0ff);
    const ledWfGroup = new THREE.Group();
    ledGroup.add(ledWfGroup);
    const ledBarrelWf = createEdgesLine2Tracked(ledBarrelGeo, ledWfMat, ownedGeos, 24);
    ledBarrelWf.position.y = 0.66;
    ledWfGroup.add(ledBarrelWf);
    const ledDomeWf = createEdgesLine2Tracked(ledDomeGeo, ledWfMat, ownedGeos, 22);
    ledDomeWf.position.y = 0.84;
    ledWfGroup.add(ledDomeWf);

    ledRigs.push({
      group: ledGroup,
      wireframeGroup: ledWfGroup,
      wireframeMat: ledWfMat,
      domeMat,
      dieMat,
      haloSprite,
      haloMat,
      baseColor,
      cureUniform: ledCureUniform,
    });

    // --- C) Short Charcoal GND Bridge: LED Cathode (col+2, row j) -> Bottom Blue GND Rail ---
    const gndBridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xGnd, BB_TOP_Y - 0.04, BB_ROW_Z.j),
      new THREE.Vector3(xGnd, BB_TOP_Y + 0.16, BB_ROW_Z.j + 0.12),
      new THREE.Vector3(xGnd, BB_TOP_Y + 0.16, BB_ROW_Z.botGnd - 0.12),
      new THREE.Vector3(xGnd, BB_TOP_Y - 0.04, BB_ROW_Z.botGnd),
    ]);
    const gndBridgeGeo = trackGeo(new THREE.TubeGeometry(gndBridgeCurve, 18, 0.036, 8, false));
    const gndBridgeMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#232934'),
        roughness: 0.5,
        metalness: 0.05,
        clearcoat: 0.12,
        envMapIntensity: 0.5,
        transparent: true,
        opacity: 1.0,
        fog: false,
      }),
    );
    applyCureShader(gndBridgeMat, bbCureUniform, 'z', BB_ROW_Z.j, BB_ROW_Z.botGnd, `landing_gnd_bridge_${i}_v2`);
    const gndBridgeMesh = new THREE.Mesh(gndBridgeGeo, gndBridgeMat);
    gndBridgeMesh.castShadow = true;
    partsGroup.add(gndBridgeMesh);
    staticBridges.push(gndBridgeMesh);
  }

  // Tie top blue GND rail down to bottom blue GND rail along the right edge (col 26)
  {
    const railX = bbColX(26);
    const railJumpCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(railX, BB_TOP_Y - 0.04, BB_ROW_Z.topGnd),
      new THREE.Vector3(railX + 0.15, BB_TOP_Y + 0.22, BB_ROW_Z.topGnd + 0.4),
      new THREE.Vector3(railX + 0.22, BB_TOP_Y + 0.28, BB_CENTER_Z),
      new THREE.Vector3(railX + 0.15, BB_TOP_Y + 0.22, BB_ROW_Z.botGnd - 0.4),
      new THREE.Vector3(railX, BB_TOP_Y - 0.04, BB_ROW_Z.botGnd),
    ]);
    const railJumpGeo = trackGeo(new THREE.TubeGeometry(railJumpCurve, 26, 0.038, 8, false));
    const railJumpMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#222833'),
        roughness: 0.5,
        metalness: 0.05,
        clearcoat: 0.12,
        envMapIntensity: 0.5,
        transparent: true,
        opacity: 1.0,
        fog: false,
      }),
    );
    applyCureShader(railJumpMat, bbCureUniform, 'z', BB_ROW_Z.topGnd, BB_ROW_Z.botGnd, 'landing_rail_tie_v2');
    const railJumpMesh = new THREE.Mesh(railJumpGeo, railJumpMat);
    railJumpMesh.castShadow = true;
    partsGroup.add(railJumpMesh);
    staticBridges.push(railJumpMesh);
  }

  // ===========================================================================
  // 3) 5 CONTINUOUS DUPONT JUMPER WIRES: UNO HEADERS -> BREADBOARD ROWS
  // ===========================================================================
  // Exact Uno socket coordinates derived from arduinoUnoProcedural.ts:
  // header_digital_hi (10-pin, x=-0.62, z=-2.38, startX=-1.143, pitch=0.254):
  //   D13 (i=4): x = -0.747, z = -2.38
  //   D11 (i=6): x = -0.239, z = -2.38
  //   D9  (i=8): x = +0.269, z = -2.38
  // header_power (8-pin, x=+0.06, z=+2.38, startX=-0.889, pitch=0.254):
  //   5V  (i=4): x = +0.187, z = +2.38
  //   GND (i=5): x = +0.441, z = +2.38
  const wireSpecs: WireSpec[] = [
    {
      id: 'wire_d13',
      label: 'D13 → Red LED',
      colorHex: 0xe53935,
      unoPinPos: new THREE.Vector3(-0.747, UNO_HEADER_TOP_Y, -2.38),
      bbPinPos: new THREE.Vector3(bbColX(7), BB_TOP_Y, BB_ROW_Z.b),
      archHeight: 2.35,
      midXBias: -2.4,
      signalChannel: 0,
      pulseColorHex: 0xff6b6b,
    },
    {
      id: 'wire_d11',
      label: 'D11 → Amber LED',
      colorHex: 0xf59e0b,
      unoPinPos: new THREE.Vector3(-0.239, UNO_HEADER_TOP_Y, -2.38),
      bbPinPos: new THREE.Vector3(bbColX(14), BB_TOP_Y, BB_ROW_Z.b),
      archHeight: 2.65,
      midXBias: -0.65,
      signalChannel: 1,
      pulseColorHex: 0xffd166,
    },
    {
      id: 'wire_d9',
      label: 'D9 → Emerald LED',
      colorHex: 0x16a34a,
      unoPinPos: new THREE.Vector3(0.269, UNO_HEADER_TOP_Y, -2.38),
      bbPinPos: new THREE.Vector3(bbColX(21), BB_TOP_Y, BB_ROW_Z.b),
      archHeight: 2.45,
      midXBias: 1.55,
      signalChannel: 2,
      pulseColorHex: 0x5efca1,
    },
    {
      id: 'wire_5v',
      label: '5V → Power Rail',
      colorHex: 0xdc2626,
      unoPinPos: new THREE.Vector3(0.187, UNO_HEADER_TOP_Y, 2.38),
      bbPinPos: new THREE.Vector3(bbColX(18), BB_TOP_Y, BB_ROW_Z.topVcc),
      archHeight: 1.55,
      midXBias: 0.7,
      signalChannel: -1,
      pulseColorHex: 0xff7b7b,
    },
    {
      id: 'wire_gnd',
      label: 'GND → Ground Rail',
      colorHex: 0x262d38,
      unoPinPos: new THREE.Vector3(0.441, UNO_HEADER_TOP_Y, 2.38),
      bbPinPos: new THREE.Vector3(bbColX(24), BB_TOP_Y, BB_ROW_Z.topGnd),
      archHeight: 1.75,
      midXBias: 1.85,
      signalChannel: -1,
      pulseColorHex: 0x94a3b8,
    },
  ];

  // Shared DuPont connector boot + metallic pin tip geometry
  const bootHousingGeo = trackGeo(new THREE.BoxGeometry(0.145, 0.46, 0.145));
  const bootPinGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.02, 0.22, 6));
  const pulseSphereGeo = trackGeo(new THREE.SphereGeometry(0.085, 14, 10));
  const pulseTrailGeo = trackGeo(new THREE.SphereGeometry(0.06, 10, 8));

  const bootBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#131720'),
      roughness: 0.52,
      metalness: 0.08,
      envMapIntensity: 0.5,
      fog: false,
    }),
  );

  const wireRigs: BuiltWireRig[] = [];
  const wiresGroup = new THREE.Group();
  root.add(wiresGroup);

  const buildBoot = (wfMat: LineMaterial): { solid: THREE.Group; wf: THREE.Group } => {
    const solid = new THREE.Group();
    const housing = new THREE.Mesh(bootHousingGeo, bootBlackMat);
    housing.position.y = 0.23;
    housing.castShadow = true;
    solid.add(housing);

    const pin = new THREE.Mesh(bootPinGeo, materials.tinPlate);
    pin.position.y = -0.06;
    solid.add(pin);

    const wf = new THREE.Group();
    const housingWf = createEdgesLine2Tracked(bootHousingGeo, wfMat, ownedGeos, 20);
    housingWf.position.y = 0.23;
    wf.add(housingWf);
    return { solid, wf };
  };

  for (let i = 0; i < wireSpecs.length; i++) {
    const spec = wireSpecs[i];
    const startExit = new THREE.Vector3(spec.unoPinPos.x, spec.unoPinPos.y + 0.46, spec.unoPinPos.z);
    const endEntry = new THREE.Vector3(spec.bbPinPos.x, spec.bbPinPos.y + 0.46, spec.bbPinPos.z);

    // Graceful sweeping 3D harness path: rises straight out of Uno boot, arcs cleanly around/over the board,
    // descends smoothly into the breadboard boot!
    const isTopHeader = spec.unoPinPos.z < 0;
    const controlPts: THREE.Vector3[] = isTopHeader
      ? [
          startExit.clone(),
          new THREE.Vector3(spec.unoPinPos.x, spec.unoPinPos.y + 1.05, spec.unoPinPos.z + 0.12),
          new THREE.Vector3(
            THREE.MathUtils.lerp(spec.unoPinPos.x, spec.bbPinPos.x, 0.36) + spec.midXBias * 0.65,
            spec.archHeight,
            0.35,
          ),
          new THREE.Vector3(
            THREE.MathUtils.lerp(spec.unoPinPos.x, spec.bbPinPos.x, 0.72) + spec.midXBias * 0.28,
            spec.archHeight * 0.72,
            3.75,
          ),
          new THREE.Vector3(spec.bbPinPos.x, spec.bbPinPos.y + 0.96, spec.bbPinPos.z - 0.16),
          endEntry.clone(),
        ]
      : [
          startExit.clone(),
          new THREE.Vector3(spec.unoPinPos.x, spec.unoPinPos.y + 0.95, spec.unoPinPos.z + 0.22),
          new THREE.Vector3(
            THREE.MathUtils.lerp(spec.unoPinPos.x, spec.bbPinPos.x, 0.48) + spec.midXBias * 0.35,
            spec.archHeight,
            4.15,
          ),
          new THREE.Vector3(spec.bbPinPos.x, spec.bbPinPos.y + 0.92, spec.bbPinPos.z - 0.22),
          endEntry.clone(),
        ];

    const curve = new THREE.CatmullRomCurve3(controlPts, false, 'catmullrom', 0.42);
    const tubularSegments = 76;
    const radialSegments = 10;
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, tubularSegments, 0.048, radialSegments, false));
    const totalIndexCount = tubeGeo.index ? tubeGeo.index.count : 0;
    tubeGeo.setDrawRange(0, 0);

    const cureUniform = { value: 0.0 };
    const wireMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.colorHex),
        roughness: 0.44,
        metalness: 0.04,
        clearcoat: 0.18,
        clearcoatRoughness: 0.34,
        envMapIntensity: 0.55,
        transparent: true,
        opacity: 1.0,
        fog: false,
      }),
    );
    applyCureShader(
      wireMat,
      cureUniform,
      'z',
      spec.unoPinPos.z,
      spec.bbPinPos.z,
      `landing_wire_cure_${i}_v2`,
    );

    const tubeMesh = new THREE.Mesh(tubeGeo, wireMat);
    tubeMesh.castShadow = true;
    tubeMesh.visible = false;
    wiresGroup.add(tubeMesh);

    // Matching silver-wireframe spline along the exact wire trajectory
    const samplePts = curve.getPoints(tubularSegments);
    const lineCoords: number[] = [];
    for (const pt of samplePts) {
      lineCoords.push(pt.x, pt.y, pt.z);
    }
    const lineGeo = trackGeo(new LineGeometry());
    lineGeo.setPositions(lineCoords);
    const wireframeMat = materials.createWireframeMaterial(0.0, 2.0, 0xe8f0ff);
    const wireframeLine = new Line2(lineGeo, wireframeMat);
    wireframeLine.computeLineDistances();
    wireframeLine.visible = false;
    wireframeLine.renderOrder = 7;
    wiresGroup.add(wireframeLine);

    // Start (Uno) and End (Breadboard) DuPont connector boots + wireframe twins
    const startBootWfMat = materials.createWireframeMaterial(0.0, 1.35, 0xe8f0ff);
    const startBoot = buildBoot(startBootWfMat);
    startBoot.solid.position.copy(spec.unoPinPos);
    startBoot.wf.position.copy(spec.unoPinPos);
    startBoot.solid.visible = false;
    startBoot.wf.visible = false;
    wiresGroup.add(startBoot.solid, startBoot.wf);

    const endBootWfMat = materials.createWireframeMaterial(0.0, 1.35, 0xe8f0ff);
    const endBoot = buildBoot(endBootWfMat);
    endBoot.solid.position.copy(spec.bbPinPos);
    endBoot.wf.position.copy(spec.bbPinPos);
    endBoot.solid.visible = false;
    endBoot.wf.visible = false;
    wiresGroup.add(endBoot.solid, endBoot.wf);

    // Glowing signal pulse bead + soft trailing bead for active signal wires
    let pulseMesh: THREE.Mesh | null = null;
    let pulseMat: THREE.MeshBasicMaterial | null = null;
    let pulseTrailMesh: THREE.Mesh | null = null;
    let pulseTrailMat: THREE.MeshBasicMaterial | null = null;

    if (spec.signalChannel >= 0) {
      pulseMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.pulseColorHex).multiplyScalar(1.35),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      pulseMesh = new THREE.Mesh(pulseSphereGeo, pulseMat);
      pulseMesh.visible = false;
      pulseMesh.renderOrder = 10;
      wiresGroup.add(pulseMesh);

      pulseTrailMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.pulseColorHex),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      pulseTrailMesh = new THREE.Mesh(pulseTrailGeo, pulseTrailMat);
      pulseTrailMesh.visible = false;
      pulseTrailMesh.renderOrder = 10;
      wiresGroup.add(pulseTrailMesh);
    }

    wireRigs.push({
      spec,
      curve,
      tubeMesh,
      tubeGeo,
      totalIndexCount,
      wireMat,
      cureUniform,
      wireframeLine,
      wireframeMat,
      startBootGroup: startBoot.solid,
      startBootWireframe: startBoot.wf,
      startBootWfMat,
      endBootGroup: endBoot.solid,
      endBootWireframe: endBoot.wf,
      endBootWfMat,
      pulseMesh,
      pulseMat,
      pulseTrailMesh,
      pulseTrailMat,
      snapped: false,
    });
  }

  // ===========================================================================
  // UPDATE LOOP (ZERO GC ALLOCATIONS)
  // ===========================================================================
  const update = ({
    elapsedSeconds,
    pinDrop01,
    wireGrow01,
    wireCure01,
    breadboardWireframe01,
    breadboardCure01,
    circuitPower01,
    ledLevels,
    onWirePinSnap,
  }: CircuitExtensionUpdateParams) => {
    // 1) Update Breadboard Wireframe & Cure Sweep
    const bbVis = breadboardWireframe01 > 0.005 || breadboardCure01 > 0.005;
    bbGroup.visible = bbVis;
    partsGroup.visible = bbVis;

    if (bbVis) {
      const wfFadeOut = 1 - easeInOutCubic(clamp01((breadboardCure01 - 0.35) / 0.65));
      const bbWfOp = easeOutCubic(breadboardWireframe01) * (0.14 + 0.72 * wfFadeOut);
      bbWireframeMat.opacity = bbWfOp;
      bbWireframeGroup.visible = bbWfOp > 0.008;

      const riseY = (1 - easeOutCubic(breadboardWireframe01)) * -0.85;
      bbGroup.position.y = riseY;
      partsGroup.position.y = riseY;

      bbCureUniform.value = clamp01(breadboardCure01);
      bbSolidGroup.visible = breadboardCure01 > 0.01;
      bbShadowMat.opacity = easeOutCubic(breadboardCure01) * 0.42;

      const partWfOp = easeOutCubic(breadboardWireframe01) * (0.12 + 0.68 * wfFadeOut);
      partsWireframeMat.opacity = partWfOp;

      for (const bMesh of staticBridges) {
        bMesh.visible = breadboardCure01 > 0.06;
      }

      // 2) Update 3 Dome LEDs (wireframe -> cure -> live bloom illumination)
      for (let i = 0; i < ledRigs.length; i++) {
        const rig = ledRigs[i];
        const localCure = clamp01((breadboardCure01 - i * 0.08) / 0.84);
        rig.cureUniform.value = localCure;
        rig.wireframeMat.opacity = partWfOp;
        rig.wireframeGroup.visible = partWfOp > 0.008;

        const powerLevel = clamp01(circuitPower01) * clamp01(ledLevels[i]);
        rig.domeMat.emissiveIntensity = 0.05 + powerLevel * 1.15;
        rig.domeMat.opacity = 0.78 + powerLevel * 0.18;
        rig.dieMat.color.copy(rig.baseColor).multiplyScalar(0.15 + powerLevel * 1.35);
        rig.haloMat.opacity = powerLevel * 0.68;
        const haloScale = 1.05 + powerLevel * 0.65;
        rig.haloSprite.scale.set(haloScale, haloScale, 1);
        rig.haloSprite.visible = rig.haloMat.opacity > 0.015;
      }
    }

    // 3) Update 5 Continuous DuPont Jumper Wires (Pin Drop -> Curve Extension -> Cure -> Signal Pulses)
    const wiresActive = pinDrop01 > 0.004 || wireGrow01 > 0.004;
    wiresGroup.visible = wiresActive;
    if (!wiresActive) return;

    for (let i = 0; i < wireRigs.length; i++) {
      const rig = wireRigs[i];
      const stagger = i * 0.11;

      // Stage A: Start DuPont boot hovers above Uno socket, drops straight down & seats!
      const localPin = clamp01((pinDrop01 - stagger) / (1 - stagger * 0.82));
      const easedDrop = easeOutCubic(localPin);
      const dropY = (1 - easedDrop) * 2.25;

      if (localPin > 0.01) {
        rig.startBootWireframe.visible = true;
        rig.startBootWireframe.position.set(
          rig.spec.unoPinPos.x,
          rig.spec.unoPinPos.y + dropY,
          rig.spec.unoPinPos.z,
        );
        const startWfOp =
          easeOutCubic(Math.min(1, localPin * 2.2)) * (0.2 + 0.72 * (1 - clamp01(wireCure01 * 1.2)));
        rig.startBootWfMat.opacity = startWfOp;

        const bootSolidVis = localPin > 0.35;
        rig.startBootGroup.visible = bootSolidVis;
        rig.startBootGroup.position.copy(rig.startBootWireframe.position);
        const sScale = bootSolidVis ? 0.85 + 0.15 * easedDrop : 0.01;
        rig.startBootGroup.scale.setScalar(sScale);

        if (localPin >= 0.96 && !rig.snapped) {
          rig.snapped = true;
          onWirePinSnap?.(i);
        } else if (localPin < 0.7) {
          rig.snapped = false;
        }
      } else {
        rig.startBootWireframe.visible = false;
        rig.startBootGroup.visible = false;
        rig.snapped = false;
      }

      // Stage B: Wire cable grows progressively out of the Uno socket down toward the breadboard
      const localGrow = clamp01((wireGrow01 - stagger * 0.65) / (1 - stagger * 0.55));
      const easedGrow = easeInOutCubic(localGrow);

      if (easedGrow > 0.008) {
        // Quantize drawRange cleanly to whole radial-ring slices (radialSegments * 6 indices per tubular step)
        const sliceIndices = 10 * 6;
        const maxSlices = Math.floor(rig.totalIndexCount / sliceIndices);
        const activeSlices = Math.max(1, Math.floor(easedGrow * maxSlices));
        rig.tubeGeo.setDrawRange(0, activeSlices * sliceIndices);
        rig.tubeMesh.visible = true;

        // Cure from luminous silver-wireframe -> realistic colored PVC
        const localCure = clamp01((wireCure01 - stagger * 0.5) / 0.85);
        rig.cureUniform.value = Math.max(0.08, localCure);

        // Luminous silver wireframe trace precedes/overlays the wire until cured
        const wireWfOp = (1 - easeInOutCubic(localCure)) * 0.82 * Math.min(1, easedGrow * 3.0);
        rig.wireframeMat.opacity = wireWfOp;
        rig.wireframeLine.visible = wireWfOp > 0.015 && easedGrow > 0.25;
      } else {
        rig.tubeMesh.visible = false;
        rig.wireframeLine.visible = false;
      }

      // Stage C: Breadboard destination DuPont boot seats cleanly as wire arrives
      const endDrop = clamp01((localGrow - 0.82) / 0.18);
      if (endDrop > 0.01) {
        const easedEnd = easeOutCubic(endDrop);
        const endLift = (1 - easedEnd) * 1.1;
        rig.endBootGroup.visible = true;
        rig.endBootGroup.position.set(
          rig.spec.bbPinPos.x,
          rig.spec.bbPinPos.y + endLift,
          rig.spec.bbPinPos.z,
        );
        rig.endBootWireframe.position.copy(rig.endBootGroup.position);
        const endWfOp = (1 - clamp01(wireCure01 * 1.1)) * 0.72 * easedEnd;
        rig.endBootWfMat.opacity = endWfOp;
        rig.endBootWireframe.visible = endWfOp > 0.015;
      } else {
        rig.endBootGroup.visible = false;
        rig.endBootWireframe.visible = false;
      }

      // Stage D: Animated glowing electrical signal pulses flowing down active wires -> LEDs
      if (rig.pulseMesh && rig.pulseMat && rig.pulseTrailMesh && rig.pulseTrailMat) {
        const chIdx = rig.spec.signalChannel;
        const activeStrength =
          chIdx !== -1 ? clamp01(circuitPower01) * (0.28 + 0.72 * ledLevels[chIdx]) : 0;
        const showPulse = localGrow >= 0.98 && activeStrength > 0.04;
        rig.pulseMesh.visible = showPulse;
        rig.pulseTrailMesh.visible = showPulse;

        if (showPulse) {
          const speed = 0.58 + i * 0.07;
          const u = (elapsedSeconds * speed + i * 0.33) % 1.0;
          const uTrail = (u - 0.045 + 1.0) % 1.0;
          rig.curve.getPointAt(u, _pulsePt);
          rig.pulseMesh.position.copy(_pulsePt);
          rig.pulseMat.opacity = activeStrength * 0.95;

          rig.curve.getPointAt(uTrail, _pulsePt);
          rig.pulseTrailMesh.position.copy(_pulsePt);
          rig.pulseTrailMat.opacity = activeStrength * 0.55;
        }
      }
    }
  };

  const dispose = () => {
    ownedGeos.forEach((g) => g.dispose());
    ownedMats.forEach((m) => m.dispose());
    ownedTextures.forEach((t) => t.dispose());
  };

  return {
    root,
    breadboardCenter: new THREE.Vector3(BB_CENTER_X, BB_TOP_Y, BB_CENTER_Z),
    update,
    dispose,
  };
}
