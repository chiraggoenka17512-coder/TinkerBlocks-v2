import * as THREE from 'three';
import {
  createBeveledFaceGroup,
  createBrushedMetalMaps,
  createKnurledMaps,
  createStippleMaps,
  roundedBox,
  type TrackFn,
} from './pcbDetailKit';
import { BB_TOP_Y, getSocketCoord, registerOffboardSocket } from './socketRegistry';
import type { MultimeterMode } from './studentCircuitTypes';
import { createContactShadowTexture } from './workbenchScene';

export interface Battery9V3DHandle {
  kind: 'battery9v';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (active: boolean, shorted: boolean, delta: number) => void;
  dispose: () => void;
}

export interface BatteryAA3DHandle {
  kind: 'battery_aa';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (active: boolean, shorted: boolean, delta: number) => void;
  dispose: () => void;
}

export interface DcPowerSupply3DHandle {
  kind: 'psu';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (voltage: number, powered: boolean, shorted: boolean, delta: number) => void;
  dispose: () => void;
}

export interface LightBulb3DHandle {
  kind: 'bulb';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (brightness: number, delta: number) => void;
  dispose: () => void;
}

export interface ToggleSwitch3DHandle {
  kind: 'toggleswitch';
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  update: (isOn: boolean, hovered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Multimeter3DHandle {
  kind: 'multimeter';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  dialHitMesh: THREE.Mesh;
  update: (params: {
    mode: MultimeterMode;
    voltage: number | null;
    currentMa: number;
    resistanceOhms: number | null;
    continuity: boolean;
    connected: boolean;
    hoveredDial: boolean;
    delta: number;
  }) => void;
  dispose: () => void;
}

export interface Capacitor3DHandle {
  kind: 'capacitor';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (charged: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Diode3DHandle {
  kind: 'diode';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (conducting: boolean, delta: number) => void;
  dispose: () => void;
}

export interface TransistorNpn3DHandle {
  kind: 'transistor';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (conducting: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Ic5553DHandle {
  kind: 'ic555';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (oscillating: boolean, outputHigh: boolean, delta: number) => void;
  dispose: () => void;
}

/**
 * Creates a rounded-rectangle 2D Shape centered at (0, 0) for beveled studio ExtrudeGeometry casings.
 */
function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Studio-grade knurled safety binding post / banana jack terminal with textured thumbnut,
 * chamfered hex nut, and machined ENIG brass inner ring.
 */
function makeTerminalPost(
  track: TrackFn,
  colorHex: number,
  knurlMaps?: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
): THREE.Group {
  const g = new THREE.Group();

  // Insulated knurled thumbnut collar
  const collar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.168, 0.19, 0.21, 20)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: colorHex,
        bumpMap: knurlMaps?.bumpMap,
        bumpScale: knurlMaps ? 0.028 : 0,
        roughnessMap: knurlMaps?.roughnessMap,
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.42,
        clearcoatRoughness: 0.26,
        envMapIntensity: 0.9,
      }),
    ),
  );
  collar.position.y = 0.105;
  collar.castShadow = true;
  collar.receiveShadow = true;
  g.add(collar);

  // Machined bezel ring
  const gripRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.17, 0.018, 8, 22)).rotateX(Math.PI / 2),
    track(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, metalness: 0.1 })),
  );
  gripRing.position.y = 0.175;
  g.add(gripRing);

  // Nickel-plated machined hex binding nut
  const nut = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.118, 0.118, 0.13, 6)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xe6edf6,
        roughness: 0.18,
        metalness: 0.94,
        envMapIntensity: 1.4,
      }),
    ),
  );
  nut.position.y = 0.245;
  nut.castShadow = true;
  g.add(nut);

  // ENIG brass inner contact lip + recessed dark banana socket
  const brassRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.072, 0.016, 8, 18)).rotateX(Math.PI / 2),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xdfa73a,
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.25,
      }),
    ),
  );
  brassRim.position.y = 0.312;
  g.add(brassRim);

  const socketRing = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.062, 0.062, 0.032, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.96 })),
  );
  socketRing.position.y = 0.308;
  g.add(socketRing);
  return g;
}

/**
 * 1. Classic PP3 9V Alkaline Battery with Brushed Metallic Foil Wrap, Crimped Seam & Snap Terminals
 */
export function createBattery9V3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId: string;
}): Battery9V3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const brushed = createBrushedMetalMaps(params.maxAnisotropy, track, {
    baseHex: '#D8DFE8',
    horizontal: true,
    contrast: 0.85,
  });
  const stipple = createStippleMaps(params.maxAnisotropy, track, 3);
  const knurl = createKnurledMaps(params.maxAnisotropy, track, 24);

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.5, 2.5)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.58,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // High-resolution foil wrap texture (Copper-top + Matte Obsidian + Metallic pinstripes)
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const darkGrad = ctx.createLinearGradient(0, 0, 0, 384);
  darkGrad.addColorStop(0, '#1D232E');
  darkGrad.addColorStop(0.5, '#12161E');
  darkGrad.addColorStop(1, '#1C222D');
  ctx.fillStyle = darkGrad;
  ctx.fillRect(0, 0, 768, 384);

  // Brushed copper band on left (-X) side
  const copGrad = ctx.createLinearGradient(0, 0, 0, 384);
  copGrad.addColorStop(0, '#DF9653');
  copGrad.addColorStop(0.45, '#BA6727');
  copGrad.addColorStop(0.8, '#D78A47');
  copGrad.addColorStop(1, '#8C4917');
  ctx.fillStyle = copGrad;
  ctx.fillRect(0, 0, 232, 384);

  // Fine gold foil separator stripe
  ctx.fillStyle = '#F7C97E';
  ctx.fillRect(228, 0, 12, 384);
  ctx.fillStyle = '#090C11';
  ctx.fillRect(240, 0, 6, 384);

  // Brushed streaks across copper
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < 384; y += 4) ctx.fillRect(0, y, 228, 1.5);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 132px "Outfit", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('9V', 292, 146);

  ctx.fillStyle = '#E5A158';
  ctx.font = '800 34px "JetBrains Mono", monospace';
  ctx.fillText('ALKALINE PRO', 296, 242);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('6LR61 · 9.0V DC · HIGH DRAIN', 296, 294);

  // Polarity marks on copper band
  ctx.fillStyle = '#111827';
  ctx.font = '900 56px "JetBrains Mono", monospace';
  ctx.fillText('+', 78, 108);
  ctx.fillText('−', 80, 276);

  const labelTex = track(new THREE.CanvasTexture(canvas));
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = params.maxAnisotropy;

  const sideDarkMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x161b24,
      roughness: 0.34,
      metalness: 0.35,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.95,
    }),
  );
  const copperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcf7a38,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.012,
      roughnessMap: brushed.roughnessMap,
      roughness: 0.26,
      metalness: 0.85,
      envMapIntensity: 1.35,
    }),
  );
  const topLabelMat = track(
    new THREE.MeshPhysicalMaterial({
      map: labelTex,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.008,
      roughness: 0.28,
      metalness: 0.36,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.1,
    }),
  );

  // Main rounded steel battery body + metallic copper -X end shoulder
  const body = createBeveledFaceGroup(
    2.55,
    0.9,
    1.54,
    sideDarkMat,
    topLabelMat,
    'top',
    track,
    0.075,
  );
  body.position.set(0, 0.47, 0);
  group.add(body);

  const leftCopperFace = new THREE.Mesh(track(roundedBox(0.06, 0.88, 1.52, 0.02)), copperMat);
  leftCopperFace.position.set(-1.26, 0.47, 0);
  leftCopperFace.castShadow = true;
  group.add(leftCopperFace);

  // Crimped nickel metallic end caps at both ends
  const crimpMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.012,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
  );
  const rightCap = new THREE.Mesh(track(roundedBox(0.06, 0.93, 1.57)), crimpMat);
  rightCap.position.set(1.27, 0.47, 0);
  group.add(rightCap);

  // Recessed black phenolic terminal plate on left (-X) face
  const termPlate = new THREE.Mesh(
    track(roundedBox(0.08, 0.82, 1.44)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x0f141c,
        bumpMap: stipple.bumpMap,
        bumpScale: 0.016,
        roughness: 0.72,
      }),
    ),
  );
  termPlate.position.set(-1.28, 0.47, 0);
  group.add(termPlate);

  // Authentic 9V snap connectors: male round (+) stud & flared female hex (-) cup
  const stud = new THREE.Mesh(track(new THREE.CylinderGeometry(0.135, 0.145, 0.22, 18)), crimpMat);
  stud.rotation.z = Math.PI / 2;
  stud.position.set(-1.38, 0.47, -0.34);
  stud.castShadow = true;
  group.add(stud);

  const hexOuter = new THREE.Mesh(track(new THREE.CylinderGeometry(0.195, 0.195, 0.22, 6)), crimpMat);
  hexOuter.rotation.z = Math.PI / 2;
  hexOuter.position.set(-1.38, 0.47, 0.34);
  hexOuter.castShadow = true;
  group.add(hexOuter);
  const hexCavity = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 6)),
    track(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.95 })),
  );
  hexCavity.rotation.z = Math.PI / 2;
  hexCavity.position.set(-1.47, 0.47, 0.34);
  group.add(hexCavity);

  // Stippled ABS Wire Terminal Block mounted neatly on front edge (+Z)
  const dock = new THREE.Mesh(
    track(roundedBox(1.4, 0.24, 0.52)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x1a2230,
        bumpMap: stipple.bumpMap,
        bumpScale: 0.018,
        roughnessMap: stipple.roughnessMap,
        roughness: 0.68,
      }),
    ),
  );
  dock.position.set(-0.55, 0.12, 1.02);
  dock.castShadow = true;
  dock.receiveShadow = true;
  group.add(dock);

  const posPost = makeTerminalPost(track, 0xdc2626, knurl);
  posPost.position.set(-0.9, 0.22, 1.02);
  group.add(posPost);

  const negPost = makeTerminalPost(track, 0x111827, knurl);
  negPost.position.set(-0.2, 0.22, 1.02);
  group.add(negPost);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:pos`,
    new THREE.Vector3(params.worldPos.x - 0.9, 0.54, params.worldPos.z + 1.02),
  );
  registerOffboardSocket(
    `${prefix}:neg`,
    new THREE.Vector3(params.worldPos.x - 0.2, 0.54, params.worldPos.z + 1.02),
  );

  const statusMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 0.4,
      roughness: 0.24,
      toneMapped: false,
    }),
  );
  const statusDot = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 12, 12)), statusMat);
  statusDot.position.set(0.04, 0.26, 1.02);
  group.add(statusDot);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.8, 1.05, 2.2)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.5, 0.2);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: '9V Alkaline Battery (+9V / GND)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.2, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'battery9v',
    group,
    labelHitMesh,
    update: (active, shorted) => {
      if (shorted) {
        statusMat.color.setHex(0xef4444);
        statusMat.emissive.setHex(0xef4444);
        statusMat.emissiveIntensity = 1.9;
      } else {
        statusMat.color.setHex(0x22c55e);
        statusMat.emissive.setHex(0x22c55e);
        statusMat.emissiveIntensity = active ? 1.1 : 0.18;
      }
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 2. 2×AA 3V Battery Holder Pack with Textured Cradle, Metallic AA Cell Wraps & Coiled Springs
 */
export function createBatteryAA3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId: string;
}): BatteryAA3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const stipple = createStippleMaps(params.maxAnisotropy, track, 4);
  const knurl = createKnurledMaps(params.maxAnisotropy, track, 24);
  const brushed = createBrushedMetalMaps(params.maxAnisotropy, track, { baseHex: '#DCE3ED' });

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.7, 2.6)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // Stippled matte-black ABS battery cradle with central divider wall
  const holderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a202a,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.02,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  const base = new THREE.Mesh(track(roundedBox(2.88, 0.2, 1.66)), holderMat);
  base.position.y = 0.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const wallGeo = track(roundedBox(0.14, 0.74, 1.66));
  [-1.37, 1.37].forEach((wx) => {
    const w = new THREE.Mesh(wallGeo, holderMat);
    w.position.set(wx, 0.42, 0);
    w.castShadow = true;
    group.add(w);
  });
  // Side & center molded cradle rails
  const divider = new THREE.Mesh(track(roundedBox(2.74, 0.44, 0.08)), holderMat);
  divider.position.set(0, 0.34, 0);
  group.add(divider);
  [-0.8, 0.8].forEach((sz) => {
    const rail = new THREE.Mesh(track(roundedBox(2.88, 0.5, 0.07)), holderMat);
    rail.position.set(0, 0.36, sz);
    group.add(rail);
  });

  // High-res AA Cell Cylindrical Foil Wrap Texture
  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = 512;
  cellCanvas.height = 512;
  const cctx = cellCanvas.getContext('2d')!;
  cctx.fillStyle = '#12161F';
  cctx.fillRect(0, 0, 512, 512);
  // Copper top band (at top of cylinder Y)
  const cg = cctx.createLinearGradient(0, 0, 512, 0);
  cg.addColorStop(0, '#C5702B');
  cg.addColorStop(0.5, '#E49B57');
  cg.addColorStop(1, '#B4601E');
  cctx.fillStyle = cg;
  cctx.fillRect(0, 0, 512, 152);
  cctx.fillStyle = '#FCD38D';
  cctx.fillRect(0, 148, 512, 10);
  cctx.fillStyle = '#FFFFFF';
  cctx.font = '900 58px "Outfit", sans-serif';
  cctx.textAlign = 'center';
  cctx.fillText('AA · 1.5V', 256, 275);
  cctx.fillStyle = '#E5A158';
  cctx.font = '700 28px "JetBrains Mono", monospace';
  cctx.fillText('ALKALINE', 256, 338);
  cctx.fillStyle = '#111827';
  cctx.font = '900 44px "JetBrains Mono", monospace';
  cctx.fillText('+   +   +', 256, 86);

  const cellTex = track(new THREE.CanvasTexture(cellCanvas));
  cellTex.colorSpace = THREE.SRGBColorSpace;
  cellTex.anisotropy = params.maxAnisotropy;

  const cellMat = track(
    new THREE.MeshPhysicalMaterial({
      map: cellTex,
      roughness: 0.28,
      metalness: 0.42,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.15,
    }),
  );
  const metalMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      roughness: 0.2,
      metalness: 0.94,
      envMapIntensity: 1.4,
    }),
  );

  // Two AA cells with reversed polarities + coiled nickel negative springs
  [-0.38, 0.38].forEach((cz, idx) => {
    const cellGroup = new THREE.Group();
    cellGroup.position.set(0, 0.53, cz);

    const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 2.32, 28)), cellMat);
    cyl.rotation.z = idx === 0 ? Math.PI / 2 : -Math.PI / 2;
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    cellGroup.add(cyl);

    const nub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.12, 0.12, 18)), metalMat);
    nub.rotation.z = Math.PI / 2;
    nub.position.x = idx === 0 ? -1.2 : 1.2;
    cellGroup.add(nub);

    // Coiled negative spring on opposite end
    const springSign = idx === 0 ? 1 : -1;
    for (let s = 0; s < 3; s++) {
      const coil = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.14 - s * 0.025, 0.018, 8, 18)).rotateY(Math.PI / 2),
        metalMat,
      );
      coil.position.x = springSign * (1.28 - s * 0.045);
      cellGroup.add(coil);
    }

    group.add(cellGroup);
  });

  // Wire Terminal Dock (+3V / GND)
  const dock = new THREE.Mesh(track(roundedBox(1.4, 0.24, 0.5)), holderMat);
  dock.position.set(-0.55, 0.12, 1.06);
  dock.castShadow = true;
  group.add(dock);

  const posPost = makeTerminalPost(track, 0xdc2626, knurl);
  posPost.position.set(-0.9, 0.22, 1.06);
  group.add(posPost);

  const negPost = makeTerminalPost(track, 0x111827, knurl);
  negPost.position.set(-0.2, 0.22, 1.06);
  group.add(negPost);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:pos`,
    new THREE.Vector3(params.worldPos.x - 0.9, 0.54, params.worldPos.z + 1.06),
  );
  registerOffboardSocket(
    `${prefix}:neg`,
    new THREE.Vector3(params.worldPos.x - 0.2, 0.54, params.worldPos.z + 1.06),
  );

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.0, 0.95, 2.25)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.48, 0.18);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: '2×AA Battery Pack (+3V / GND)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.15, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'battery_aa',
    group,
    labelHitMesh,
    update: () => {},
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 3. Studio Benchtop Variable DC Power Supply (Brushed Aluminum Enclosure, Dual OLED Telemetry,
 * Knurled Aluminum Voltage & Current Knobs, Illuminated Power Rocker, Shrouded Binding Posts)
 */
export function createDcPowerSupply3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId: string;
}): DcPowerSupply3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const brushed = createBrushedMetalMaps(params.maxAnisotropy, track, {
    baseHex: '#D5DEE8',
    horizontal: true,
    contrast: 1.05,
  });
  const stipple = createStippleMaps(params.maxAnisotropy, track, 4);
  const knurl = createKnurledMaps(params.maxAnisotropy, track, 30);

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.9, 2.9)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // 4 black anti-vibration rubber instrument feet
  const footMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.88 }));
  const footGeo = track(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 16));
  [
    [-1.25, -0.75],
    [1.25, -0.75],
    [-1.25, 0.75],
    [1.25, 0.75],
  ].forEach(([fx, fz]) => {
    const f = new THREE.Mesh(footGeo, footMat);
    f.position.set(fx, 0.04, fz);
    group.add(f);
  });

  // Brushed aluminum enclosure with beveled front/back wraparound shroud
  const chassisMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.016,
      roughnessMap: brushed.roughnessMap,
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 1.25,
    }),
  );
  const body = new THREE.Mesh(track(roundedBox(3.12, 1.5, 2.02)), chassisMat);
  body.position.y = 0.82;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Dark powder-coated stippled front faceplate + recessed top control bay
  const darkPanelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.018,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.62,
      metalness: 0.14,
    }),
  );
  const bezel = new THREE.Mesh(track(roundedBox(2.92, 1.32, 0.1)), darkPanelMat);
  bezel.position.set(0, 0.82, 1.0);
  group.add(bezel);

  const topPanel = new THREE.Mesh(track(roundedBox(2.86, 0.08, 1.82)), darkPanelMat);
  topPanel.position.set(0, 1.59, 0);
  topPanel.receiveShadow = true;
  group.add(topPanel);

  // Raised anodized aluminum rim framing the top OLED display
  const dispFrame = new THREE.Mesh(track(roundedBox(2.6, 0.09, 1.08)), chassisMat);
  dispFrame.position.set(0, 1.62, -0.22);
  group.add(dispFrame);

  // High-res Live OLED Telemetry Screen
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 208;
  const ctx = canvas.getContext('2d')!;
  const screenTex = track(new THREE.CanvasTexture(canvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = params.maxAnisotropy;

  const screenMat = track(
    new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color(0x34d399),
      emissiveIntensity: 0.9,
      roughness: 0.18,
    }),
  );
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(2.44, 0.94)), screenMat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(0, 1.672, -0.22);
  group.add(screen);

  // Glossy clearcoat protective acrylic lens over OLED
  const glassCover = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.48, 0.98)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        roughness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        depthWrite: false,
      }),
    ),
  );
  glassCover.rotation.x = -Math.PI / 2;
  glassCover.position.set(0, 1.68, -0.22);
  group.add(glassCover);

  // Illuminated red power rocker switch on top-left deck
  const rockerHousing = new THREE.Mesh(
    track(roundedBox(0.42, 0.08, 0.28)),
    track(new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.7 })),
  );
  rockerHousing.position.set(-1.02, 1.66, 0.62);
  group.add(rockerHousing);

  const rockerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.9,
      roughness: 0.26,
      toneMapped: false,
    }),
  );
  const rockerKey = new THREE.Mesh(track(roundedBox(0.32, 0.1, 0.19)), rockerMat);
  rockerKey.position.set(-1.02, 1.71, 0.62);
  rockerKey.rotation.z = -0.14;
  group.add(rockerKey);

  // Dual knurled machined-aluminum Voltage & Current rotary knobs with cyan pointer ticks
  const knobBodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x263142,
      bumpMap: knurl.bumpMap,
      bumpScale: 0.032,
      roughnessMap: knurl.roughnessMap,
      roughness: 0.34,
      metalness: 0.76,
      envMapIntensity: 1.25,
    }),
  );
  const knobCapMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.4,
    }),
  );
  const tickMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.6,
      roughness: 0.25,
    }),
  );
  [
    { x: 0.98, z: 0.62, rot: -0.45 },
    { x: 0.38, z: 0.62, rot: 0.38 },
  ].forEach((k) => {
    const kGroup = new THREE.Group();
    kGroup.position.set(k.x, 1.72, k.z);
    kGroup.rotation.y = k.rot;
    const skirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.25, 0.27, 0.04, 24)), knobCapMat);
    skirt.position.y = -0.08;
    kGroup.add(skirt);
    const kBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.21, 0.23, 0.21, 24)), knobBodyMat);
    kBase.castShadow = true;
    kGroup.add(kBase);
    const kCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 24)), knobCapMat);
    kCap.position.y = 0.115;
    kGroup.add(kCap);
    const kTick = new THREE.Mesh(track(roundedBox(0.036, 0.04, 0.15)), tickMat);
    kTick.position.set(0, 0.135, -0.055);
    kGroup.add(kTick);
    group.add(kGroup);
  });

  // Stamped dark side cooling louver vents
  const ventMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 }));
  const ventGeo = track(roundedBox(0.05, 0.075, 1.15));
  [-1.56, 1.56].forEach((vx) => {
    for (let i = 0; i < 5; i++) {
      const vent = new THREE.Mesh(ventGeo, ventMat);
      vent.position.set(vx, 0.42 + i * 0.2, -0.1);
      group.add(vent);
    }
  });

  // Front Red (+V) and Black (GND) knurled binding posts
  const posPost = makeTerminalPost(track, 0xdc2626, knurl);
  posPost.position.set(-0.68, 0.04, 1.24);
  group.add(posPost);

  const negPost = makeTerminalPost(track, 0x111827, knurl);
  negPost.position.set(0.18, 0.04, 1.24);
  group.add(negPost);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:pos`,
    new THREE.Vector3(params.worldPos.x - 0.68, 0.36, params.worldPos.z + 1.24),
  );
  registerOffboardSocket(
    `${prefix}:neg`,
    new THREE.Vector3(params.worldPos.x + 0.18, 0.36, params.worldPos.z + 1.24),
  );

  let lastKey = '';
  const redraw = (volts: number, powered: boolean, shorted: boolean) => {
    const key = `${volts}|${powered ? 1 : 0}|${shorted ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;
    ctx.fillStyle = '#050C14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle OLED instrument frame + header strip
    ctx.strokeStyle = shorted ? 'rgba(239, 68, 68, 0.5)' : 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    // Mode pill badge
    ctx.fillStyle = shorted ? '#DC2626' : powered ? '#059669' : '#334155';
    ctx.fillRect(24, 24, 88, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shorted ? 'OCP' : powered ? 'CV' : 'OFF', 68, 41);

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText('LAB PSU · 0-12V 2A', canvas.width - 26, 41);

    // Main voltage readout
    ctx.fillStyle = shorted ? '#F87171' : powered ? '#34D399' : '#475569';
    ctx.font = '800 92px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(shorted ? 'SHORT!' : `${volts.toFixed(2)} V`, canvas.width / 2, 118);

    ctx.fillStyle = shorted ? '#FCA5A5' : powered ? '#38BDF8' : '#64748B';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(
      shorted ? 'OVERCURRENT PROTECTION TRIPPED' : powered ? 'OUTPUT REGULATED · ACTIVE' : 'OUTPUT STANDBY',
      canvas.width / 2,
      178,
    );
    screenTex.needsUpdate = true;
  };
  redraw(5, true, false);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.2, 1.78, 2.6)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.85, 0.15);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: 'Bench DC Power Supply (+V / GND)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.92, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'psu',
    group,
    labelHitMesh,
    update: (voltage, powered, shorted) => {
      redraw(voltage, powered, shorted);
      screenMat.emissive.setHex(shorted ? 0xef4444 : 0x34d399);
      screenMat.emissiveIntensity = powered || shorted ? 0.92 : 0.15;
      rockerMat.emissiveIntensity = powered ? 1.0 : 0.08;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 4. Incandescent Miniature Light Bulb (Stippled Bakelite Base, Porcelain Insulator,
 * Machined Threaded Brass E10 Socket, Coiled Tungsten Filament & Blown Glass Globe)
 */
export function createLightBulb3D(params: {
  worldPos: THREE.Vector3;
  customId: string;
}): LightBulb3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const stipple = createStippleMaps(4, track, 3);
  const knurl = createKnurledMaps(4, track, 22);
  const brushed = createBrushedMetalMaps(4, track, { baseHex: '#E5B94C', contrast: 0.85 });

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.35, 2.35)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // Stippled phenolic Bakelite lamp base + glazed porcelain collar
  const base = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.84, 0.95, 0.24, 32)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0x161d28,
        bumpMap: stipple.bumpMap,
        bumpScale: 0.016,
        roughnessMap: stipple.roughnessMap,
        roughness: 0.42,
        metalness: 0.1,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      }),
    ),
  );
  base.position.y = 0.12;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const ceramicCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.46, 0.52, 0.11, 28)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        roughness: 0.18,
        metalness: 0.02,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
      }),
    ),
  );
  ceramicCollar.position.y = 0.275;
  group.add(ceramicCollar);

  // Machined brushed brass E10 screw socket with helical thread rings
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.012,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
  );
  const brass = new THREE.Mesh(track(new THREE.CylinderGeometry(0.35, 0.37, 0.44, 28)), brassMat);
  brass.position.y = 0.52;
  brass.castShadow = true;
  group.add(brass);

  const threadGeo = track(new THREE.TorusGeometry(0.362, 0.024, 8, 28)).rotateX(Math.PI / 2);
  [0.37, 0.46, 0.55, 0.64].forEach((ty) => {
    const ring = new THREE.Mesh(threadGeo, brassMat);
    ring.position.y = ty;
    group.add(ring);
  });

  // Internal glass stem pinch + tungsten lead-in support wires
  const stemGlass = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.15, 0.32, 16)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.52,
        roughness: 0.1,
      }),
    ),
  );
  stemGlass.position.y = 0.86;
  group.add(stemGlass);

  const wireMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb0bac8, roughness: 0.22, metalness: 0.92 }),
  );
  [-0.14, 0.14].forEach((px) => {
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 10)), wireMat);
    post.position.set(px, 1.06, 0);
    post.rotation.z = px > 0 ? -0.14 : 0.14;
    group.add(post);
  });

  // Coiled tungsten filament arc
  const filamentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: new THREE.Color(0xffc324),
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.6,
      toneMapped: false,
    }),
  );
  const filamentPts: THREE.Vector3[] = [];
  const coilSteps = 32;
  for (let i = 0; i <= coilSteps; i++) {
    const t = i / coilSteps;
    const theta = Math.PI * (1 - t);
    const baseR = 0.17;
    const ripple = Math.sin(t * Math.PI * 14) * 0.022;
    filamentPts.push(
      new THREE.Vector3(
        Math.cos(theta) * (baseR + ripple),
        1.24 + Math.sin(theta) * (baseR + ripple),
        Math.cos(t * Math.PI * 14) * 0.022,
      ),
    );
  }
  const filamentCurve = new THREE.CatmullRomCurve3(filamentPts);
  const filament = new THREE.Mesh(
    track(new THREE.TubeGeometry(filamentCurve, 44, 0.018, 8, false)),
    filamentMat,
  );
  group.add(filament);

  const innerCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const innerCore = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 16, 14)), innerCoreMat);
  innerCore.position.y = 1.32;
  group.add(innerCore);

  // Pear-shaped LatheGeometry clearcoat glass bulb
  const bulbProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.32, 0.72),
    new THREE.Vector2(0.33, 0.84),
    new THREE.Vector2(0.41, 0.98),
    new THREE.Vector2(0.55, 1.18),
    new THREE.Vector2(0.61, 1.36),
    new THREE.Vector2(0.58, 1.56),
    new THREE.Vector2(0.46, 1.74),
    new THREE.Vector2(0.28, 1.87),
    new THREE.Vector2(0.001, 1.92),
  ];
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xfffaf0,
      emissive: new THREE.Color(0xffaa1d),
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.36,
      roughness: 0.05,
      metalness: 0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const globe = new THREE.Mesh(track(new THREE.LatheGeometry(bulbProfile, 32)), glassMat);
  globe.renderOrder = 4;
  group.add(globe);

  const bulbLight = new THREE.PointLight(0xffbe3b, 0, 8.2, 1.7);
  bulbLight.position.set(0, 1.36, 0);
  group.add(bulbLight);

  // Two knurled brass binding posts
  const termA = makeTerminalPost(track, 0xd97706, knurl);
  termA.position.set(-0.62, 0.12, 0.56);
  group.add(termA);

  const termB = makeTerminalPost(track, 0x334155, knurl);
  termB.position.set(0.62, 0.12, 0.56);
  group.add(termB);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:a`,
    new THREE.Vector3(params.worldPos.x - 0.62, 0.44, params.worldPos.z + 0.56),
  );
  registerOffboardSocket(
    `${prefix}:b`,
    new THREE.Vector3(params.worldPos.x + 0.62, 0.44, params.worldPos.z + 0.56),
  );

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.95, 0.95, 1.95, 16)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.y = 0.98;
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: 'Incandescent Light Bulb (Terminal A / B)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 2.1, params.worldPos.z),
  };
  group.add(labelHitMesh);

  let currentBright = 0;

  return {
    kind: 'bulb',
    group,
    labelHitMesh,
    update: (brightness, delta) => {
      currentBright = THREE.MathUtils.damp(currentBright, brightness, 12, delta);
      filamentMat.emissiveIntensity = currentBright * 5.2;
      innerCoreMat.opacity = currentBright * 0.42;
      glassMat.emissiveIntensity = currentBright * 1.25;
      glassMat.opacity = 0.34 + currentBright * 0.32;
      bulbLight.intensity = currentBright * 4.8;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 5. Industrial SPDT Toggle Switch (Phenolic Blue Body, Brushed Engraved Steel Faceplate,
 * Corner Screws, Threaded Hex Lock Nut & Chrome Teardrop Bat Handle)
 */
export function createToggleSwitch3D(params: {
  worldPos: THREE.Vector3;
  customId: string;
}): ToggleSwitch3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const brushed = createBrushedMetalMaps(4, track, { baseHex: '#D8E0EA', contrast: 1.0 });
  const knurl = createKnurledMaps(4, track, 22);

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.15, 1.85)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.5,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // Phenolic blue switch housing
  const body = new THREE.Mesh(
    track(roundedBox(1.5, 0.54, 1.12)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0369a1,
        roughness: 0.34,
        metalness: 0.08,
        clearcoat: 0.48,
        clearcoatRoughness: 0.22,
      }),
    ),
  );
  body.position.y = 0.27;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Laser-engraved brushed stainless top faceplate ("OFF   ON")
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 256;
  plateCanvas.height = 192;
  const pctx = plateCanvas.getContext('2d')!;
  const pg = pctx.createLinearGradient(0, 0, 256, 192);
  pg.addColorStop(0, '#DCE4EE');
  pg.addColorStop(0.5, '#C0CAD8');
  pg.addColorStop(1, '#9EABB9');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 256, 192);
  pctx.strokeStyle = '#334155';
  pctx.lineWidth = 4;
  pctx.strokeRect(10, 10, 236, 172);
  pctx.fillStyle = '#0F172A';
  pctx.font = '800 30px "JetBrains Mono", monospace';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  pctx.fillText('OFF', 48, 96);
  pctx.fillText('ON', 208, 96);
  const plateTex = track(new THREE.CanvasTexture(plateCanvas));
  plateTex.colorSpace = THREE.SRGBColorSpace;

  const steelMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.012,
      roughness: 0.24,
      metalness: 0.9,
      envMapIntensity: 1.4,
    }),
  );
  const plateTopMat = track(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.01,
      roughness: 0.26,
      metalness: 0.85,
      envMapIntensity: 1.35,
    }),
  );
  const topPlate = createBeveledFaceGroup(
    1.4,
    0.055,
    1.04,
    steelMat,
    plateTopMat,
    'top',
    track,
    0.018,
  );
  topPlate.position.y = 0.562;
  group.add(topPlate);

  // 4 miniature corner rivets on top faceplate
  const rivetGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12));
  [
    [-0.58, -0.4],
    [0.58, -0.4],
    [-0.58, 0.4],
    [0.58, 0.4],
  ].forEach(([rx, rz]) => {
    const r = new THREE.Mesh(rivetGeo, steelMat);
    r.position.set(rx, 0.598, rz);
    group.add(r);
  });

  // Threaded bushing + hex lock nut + washer
  const washer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 20)), steelMat);
  washer.position.y = 0.6;
  group.add(washer);

  const hexNut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.25, 0.25, 0.14, 6)), steelMat);
  hexNut.position.y = 0.67;
  hexNut.castShadow = true;
  group.add(hexNut);

  const threadNeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 18)),
    steelMat,
  );
  threadNeck.position.y = 0.78;
  group.add(threadNeck);

  // Pivoting conical chrome teardrop bat handle
  const leverPivot = new THREE.Group();
  leverPivot.position.y = 0.76;
  group.add(leverPivot);

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.1,
      metalness: 0.96,
      envMapIntensity: 1.65,
    }),
  );
  const batProfile = [
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.068, 0.22),
    new THREE.Vector2(0.095, 0.48),
    new THREE.Vector2(0.125, 0.68),
    new THREE.Vector2(0.105, 0.77),
    new THREE.Vector2(0.001, 0.82),
  ];
  const batHandle = new THREE.Mesh(track(new THREE.LatheGeometry(batProfile, 22)), chromeMat);
  batHandle.castShadow = true;
  leverPivot.add(batHandle);

  // 3 terminals along front edge: [NC (OFF), COM, NO (ON)]
  const ncPost = makeTerminalPost(track, 0x64748b, knurl);
  ncPost.position.set(-0.56, 0.04, 0.78);
  group.add(ncPost);

  const comPost = makeTerminalPost(track, 0x0284c7, knurl);
  comPost.position.set(0, 0.04, 0.78);
  group.add(comPost);

  const noPost = makeTerminalPost(track, 0x16a34a, knurl);
  noPost.position.set(0.56, 0.04, 0.78);
  group.add(noPost);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:nc`,
    new THREE.Vector3(params.worldPos.x - 0.56, 0.36, params.worldPos.z + 0.78),
  );
  registerOffboardSocket(
    `${prefix}:com`,
    new THREE.Vector3(params.worldPos.x, 0.36, params.worldPos.z + 0.78),
  );
  registerOffboardSocket(
    `${prefix}:no`,
    new THREE.Vector3(params.worldPos.x + 0.56, 0.36, params.worldPos.z + 0.78),
  );

  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.65, 1.5, 1.85)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(0, 0.72, 0.2);
  hitMesh.userData = {
    interactiveType: 'slide_switch',
    slideSwitchId: params.customId,
    customId: params.customId,
    partLabel: 'SPDT Toggle Switch (Click to Flip)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.65, params.worldPos.z),
  };
  group.add(hitMesh);

  let angle = -0.45;

  return {
    kind: 'toggleswitch',
    group,
    hitMesh,
    update: (isOn, hovered, delta) => {
      const target = isOn ? 0.45 : -0.45;
      angle = THREE.MathUtils.damp(angle, target, 18, delta);
      leverPivot.rotation.z = -angle;
      chromeMat.emissive.setHex(hovered ? 0x38bdf8 : 0x000000);
      chromeMat.emissiveIntensity = hovered ? 0.25 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * Dial angular mapping for the 5 interactive Multimeter modes (clockwise phi from 12-o'clock -Z).
 */
const MULTIMETER_DIAL_PHI: Record<MultimeterMode, number> = {
  OFF: -Math.PI * 0.48,
  DCV: -Math.PI * 0.24,
  DCA: 0,
  OHM: Math.PI * 0.24,
  CONT: Math.PI * 0.48,
};

function formatResistance(ohms: number | null): { value: string; unit: string } {
  if (ohms === null || !Number.isFinite(ohms)) return { value: 'OL', unit: 'Ω' };
  if (ohms >= 1_000_000) return { value: (ohms / 1_000_000).toFixed(2), unit: 'MΩ' };
  if (ohms >= 1_000) return { value: (ohms / 1_000).toFixed(2), unit: 'kΩ' };
  if (ohms >= 100) return { value: ohms.toFixed(0), unit: 'Ω' };
  return { value: ohms.toFixed(1), unit: 'Ω' };
}

/**
 * 6. Studio Industrial Digital Multimeter (Fluke-class Molded Stippled Yellow Rubber Holster,
 * Recessed Glossy Live LCD with Analog Bargraph, Clickable 3D Knurled Rotary Mode Dial
 * for V⎓ / mA / Ω / 🔊 Cont / OFF, Tactile HOLD/RANGE Keys & Shrouded Safety Banana Jacks)
 */
export function createMultimeter3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId: string;
}): Multimeter3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const stipple = createStippleMaps(params.maxAnisotropy, track, 5);
  const knurl = createKnurledMaps(params.maxAnisotropy, track, 32);
  const brushed = createBrushedMetalMaps(params.maxAnisotropy, track, { baseHex: '#CFD8E4' });

  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.85, 3.85)),
    track(
      new THREE.MeshBasicMaterial({
        map: track(createContactShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // 1) Molded Beveled Yellow Rubber Protective Holster (ExtrudeGeometry + micro-pebble stipple!)
  const holsterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.024,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }),
  );
  const holsterShape = createRoundedRectShape(2.14, 3.04, 0.24);
  const holsterGeo = track(
    new THREE.ExtrudeGeometry(holsterShape, {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 4,
    }),
  );
  holsterGeo.rotateX(Math.PI / 2);
  const holster = new THREE.Mesh(holsterGeo, holsterMat);
  holster.position.y = 0.52;
  holster.castShadow = true;
  holster.receiveShadow = true;
  group.add(holster);

  // Contoured side bumper grip ribs along left & right rubber edges
  const gripRibGeo = track(roundedBox(0.11, 0.34, 0.12));
  for (let i = -3; i <= 3; i++) {
    for (const sx of [-1.14, 1.14]) {
      const rib = new THREE.Mesh(gripRibGeo, holsterMat);
      rib.position.set(sx, 0.34, i * 0.26);
      rib.castShadow = true;
      group.add(rib);
    }
  }

  // Protective top visor lip above LCD
  const visor = new THREE.Mesh(track(roundedBox(2.12, 0.14, 0.16)), holsterMat);
  visor.position.set(0, 0.65, -1.46);
  visor.castShadow = true;
  group.add(visor);

  // 2) Recessed Textured Charcoal-Slate Instrument Faceplate
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x17202e,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.018,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.58,
      metalness: 0.12,
      envMapIntensity: 0.72,
    }),
  );
  const faceShape = createRoundedRectShape(1.94, 2.82, 0.16);
  const faceGeo = track(
    new THREE.ExtrudeGeometry(faceShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
  );
  faceGeo.rotateX(Math.PI / 2);
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.y = 0.63;
  face.receiveShadow = true;
  group.add(face);

  // Recessed chamfered dark LCD frame + gold model nameplate
  const lcdBezel = new THREE.Mesh(
    track(roundedBox(1.82, 0.06, 1.02)),
    track(new THREE.MeshStandardMaterial({ color: 0x0a1019, roughness: 0.55, metalness: 0.18 })),
  );
  lcdBezel.position.set(0, 0.65, -0.8);
  group.add(lcdBezel);

  // High-Resolution Live LCD Display (512×256)
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const lcdTex = track(new THREE.CanvasTexture(canvas));
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  lcdTex.anisotropy = params.maxAnisotropy;

  const lcdMat = track(
    new THREE.MeshStandardMaterial({
      map: lcdTex,
      emissiveMap: lcdTex,
      emissive: new THREE.Color(0xcbdcc2),
      emissiveIntensity: 0.34,
      roughness: 0.2,
    }),
  );
  const lcdScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(1.68, 0.88)), lcdMat);
  lcdScreen.rotation.x = -Math.PI / 2;
  lcdScreen.position.set(0, 0.684, -0.8);
  group.add(lcdScreen);

  // Glossy clearcoat acrylic glass lens over LCD
  const lcdGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.72, 0.92)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16,
        roughness: 0.04,
        metalness: 0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        depthWrite: false,
      }),
    ),
  );
  lcdGlass.rotation.x = -Math.PI / 2;
  lcdGlass.position.set(0, 0.692, -0.8);
  group.add(lcdGlass);

  // 3) 3 Molded Tactile Function Keys (HOLD / RANGE / MIN-MAX)
  const yellowKeyMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.05 }),
  );
  const slateKeyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.46, metalness: 0.12 }),
  );
  [
    { x: -0.56, mat: yellowKeyMat },
    { x: 0.0, mat: slateKeyMat },
    { x: 0.56, mat: slateKeyMat },
  ].forEach((b) => {
    const key = new THREE.Mesh(track(roundedBox(0.36, 0.065, 0.14)), b.mat);
    key.position.set(b.x, 0.67, -0.2);
    key.castShadow = true;
    group.add(key);
  });

  // 4) High-Resolution 512×512 Silkscreened Range Dial Legend Plate
  const dialCenterZ = 0.34;
  const dialLegendCanvas = document.createElement('canvas');
  dialLegendCanvas.width = 512;
  dialLegendCanvas.height = 512;
  const dctx = dialLegendCanvas.getContext('2d')!;
  dctx.fillStyle = '#17202E';
  dctx.fillRect(0, 0, 512, 512);

  // Subtle metallic circular track + radial tick marks
  dctx.strokeStyle = '#334155';
  dctx.lineWidth = 6;
  dctx.beginPath();
  dctx.arc(256, 256, 174, 0, Math.PI * 2);
  dctx.stroke();

  dctx.strokeStyle = 'rgba(234, 179, 8, 0.45)';
  dctx.lineWidth = 4;
  dctx.beginPath();
  dctx.arc(256, 256, 162, -Math.PI * 0.98, -Math.PI * 0.02);
  dctx.stroke();

  const dialTicks: Array<{ mode: MultimeterMode; label: string; color: string }> = [
    { mode: 'OFF', label: 'OFF', color: '#E2E8F0' },
    { mode: 'DCV', label: 'V⎓', color: '#38BDF8' },
    { mode: 'DCA', label: 'mA', color: '#F87171' },
    { mode: 'OHM', label: 'Ω', color: '#4ADE80' },
    { mode: 'CONT', label: '🔊', color: '#FACC15' },
  ];

  dctx.textAlign = 'center';
  dctx.textBaseline = 'middle';
  dialTicks.forEach(({ mode, label, color }) => {
    const a = -Math.PI / 2 + MULTIMETER_DIAL_PHI[mode];
    // Radial detent tick mark
    dctx.strokeStyle = color;
    dctx.lineWidth = 7;
    dctx.beginPath();
    dctx.moveTo(256 + Math.cos(a) * 144, 256 + Math.sin(a) * 144);
    dctx.lineTo(256 + Math.cos(a) * 176, 256 + Math.sin(a) * 176);
    dctx.stroke();

    // Crisp mode legend outside track
    dctx.fillStyle = color;
    dctx.font = '800 38px "JetBrains Mono", monospace';
    dctx.fillText(label, 256 + Math.cos(a) * 214, 256 + Math.sin(a) * 214);
  });

  // Model silkscreen along bottom of dial plate
  dctx.fillStyle = '#EAB308';
  dctx.font = '800 22px "Outfit", sans-serif';
  dctx.fillText('TRUE RMS · AUTO RANGE', 256, 466);

  const dialLegendTex = track(new THREE.CanvasTexture(dialLegendCanvas));
  dialLegendTex.colorSpace = THREE.SRGBColorSpace;
  dialLegendTex.anisotropy = params.maxAnisotropy;

  const dialPlate = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.72, 1.72)),
    track(new THREE.MeshStandardMaterial({ map: dialLegendTex, roughness: 0.52, metalness: 0.08 })),
  );
  dialPlate.rotation.x = -Math.PI / 2;
  dialPlate.position.set(0, 0.654, dialCenterZ);
  group.add(dialPlate);

  // Hover highlight halo ring around rotary selector dial
  const hoverRingMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const hoverRing = new THREE.Mesh(
    track(new THREE.RingGeometry(0.49, 0.56, 36)).rotateX(-Math.PI / 2),
    hoverRingMat,
  );
  hoverRing.position.set(0, 0.66, dialCenterZ);
  group.add(hoverRing);

  // 5) Interactive 3D Knurled Rotary Selector Dial (Pivoting Group!)
  const dialPivot = new THREE.Group();
  dialPivot.position.set(0, 0.72, dialCenterZ);
  group.add(dialPivot);

  const dialKnurlMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x263244,
      bumpMap: knurl.bumpMap,
      bumpScale: 0.036,
      roughnessMap: knurl.roughnessMap,
      roughness: 0.42,
      metalness: 0.35,
      envMapIntensity: 1.0,
    }),
  );
  const dialBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.45, 0.48, 0.14, 32)),
    dialKnurlMat,
  );
  dialBase.castShadow = true;
  dialBase.receiveShadow = true;
  dialPivot.add(dialBase);

  // Machined brushed-aluminum chamfered collar ring
  const dialBezelRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.445, 0.022, 10, 32)).rotateX(Math.PI / 2),
    track(
      new THREE.MeshStandardMaterial({
        map: brushed.map,
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.4,
      }),
    ),
  );
  dialBezelRing.position.y = 0.068;
  dialPivot.add(dialBezelRing);

  // Ergonomic contoured raised finger-grip bar (pointer points along local -Z!)
  const gripMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.42,
    }),
  );
  const dialBar = new THREE.Mesh(track(roundedBox(0.16, 0.13, 0.84)), gripMat);
  dialBar.position.set(0, 0.11, 0);
  dialBar.castShadow = true;
  dialPivot.add(dialBar);

  // Bright cyan-white indicator tip arrow at the -Z pointing end of the bar
  const pointerTip = new THREE.Mesh(
    track(roundedBox(0.08, 0.04, 0.24)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.5,
        roughness: 0.2,
      }),
    ),
  );
  pointerTip.position.set(0, 0.175, -0.28);
  dialPivot.add(pointerTip);

  // Dedicated raycast hit mesh for clicking the physical rotary dial
  const dialHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.58, 0.58, 0.36, 20)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  dialHitMesh.position.set(0, 0.78, dialCenterZ);
  dialHitMesh.userData = {
    interactiveType: 'multimeter_dial',
    customId: params.customId,
    partLabel: 'Click Dial to Switch Mode (V⎓ · mA · Ω · 🔊 · OFF)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.38, params.worldPos.z + dialCenterZ),
  };
  group.add(dialHitMesh);

  // 6) Shrouded Red VΩmA (+) & Black COM (-) Safety Banana Jacks (EXACT socket offsets preserved!)
  const posJack = makeTerminalPost(track, 0xdc2626, knurl);
  posJack.position.set(0.48, 0.58, 1.12);
  group.add(posJack);

  const negJack = makeTerminalPost(track, 0x0f172a, knurl);
  negJack.position.set(-0.48, 0.58, 1.12);
  group.add(negJack);

  const prefix = `offboard:${params.customId}`;
  registerOffboardSocket(
    `${prefix}:pos`,
    new THREE.Vector3(params.worldPos.x + 0.48, 0.9, params.worldPos.z + 1.12),
  );
  registerOffboardSocket(
    `${prefix}:neg`,
    new THREE.Vector3(params.worldPos.x - 0.48, 0.9, params.worldPos.z + 1.12),
  );

  // Live LCD renderer supporting all 5 modes + analog bar graph
  let lastKey = '';
  const redraw = (
    mode: MultimeterMode,
    voltage: number | null,
    currentMa: number,
    resistanceOhms: number | null,
    continuity: boolean,
    connected: boolean,
  ) => {
    let mainText = '0.00';
    let unitText = 'V';
    let headerText = 'DC VOLTS';
    let barFrac = 0;

    if (mode === 'OFF') {
      mainText = '----';
      unitText = '';
      headerText = 'METER OFF · CLICK DIAL';
      barFrac = 0;
    } else if (mode === 'DCV') {
      const v = voltage ?? 0;
      mainText = connected ? v.toFixed(2) : '0.00';
      unitText = 'V';
      headerText = connected ? 'AUTO  DC VOLTS' : 'OPEN PROBE · V⎓';
      barFrac = connected ? Math.min(1, Math.abs(v) / 12) : 0;
    } else if (mode === 'DCA') {
      mainText = connected ? currentMa.toFixed(1) : '0.0';
      unitText = 'mA';
      headerText = connected ? 'AUTO  DC CURRENT' : 'OPEN PROBE · mA';
      barFrac = connected ? Math.min(1, Math.abs(currentMa) / 100) : 0;
    } else if (mode === 'OHM') {
      const fmt = formatResistance(connected ? resistanceOhms : null);
      mainText = fmt.value;
      unitText = fmt.unit;
      headerText = connected ? 'AUTO  RESISTANCE' : 'OPEN PROBE · Ω';
      barFrac =
        connected && resistanceOhms !== null
          ? Math.min(1, Math.log10(Math.max(1, resistanceOhms + 1)) / 6)
          : 0;
    } else if (mode === 'CONT') {
      const fmt = formatResistance(connected ? resistanceOhms : null);
      mainText = connected && continuity ? 'BEEP' : fmt.value;
      unitText = connected && continuity ? '🔊' : fmt.unit;
      headerText =
        connected && continuity ? '🔊 CONTINUITY (<50Ω)' : 'CONTINUITY TEST';
      barFrac = connected && continuity ? 1 : 0;
    }

    const key = `${mode}|${mainText}|${unitText}|${headerText}|${Math.round(barFrac * 24)}`;
    if (key === lastKey) return;
    lastKey = key;

    // Reflective LCD background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    if (mode === 'OFF') {
      bgGrad.addColorStop(0, '#7F8E7B');
      bgGrad.addColorStop(1, '#6C7A68');
    } else {
      bgGrad.addColorStop(0, '#C5D9BA');
      bgGrad.addColorStop(1, '#AEC4A2');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle recessed inner LCD bezel shadow
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // Top status bar
    ctx.fillStyle = mode === 'OFF' ? 'rgba(15, 23, 42, 0.45)' : '#0F172A';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerText, 24, 38);

    if (mode !== 'OFF') {
      ctx.textAlign = 'right';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText('RMS', 488, 38);
    }

    // Main digital readout
    ctx.fillStyle = mode === 'OFF' ? 'rgba(15, 23, 42, 0.25)' : '#090F1A';
    ctx.font = '800 108px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(mainText, unitText ? 386 : 478, 134);

    if (unitText) {
      ctx.font = '800 50px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(unitText, 398, 148);
    }

    // 24-segment bottom analog bargraph meter
    const segCount = 24;
    const filled = Math.round(barFrac * segCount);
    for (let i = 0; i < segCount; i++) {
      ctx.fillStyle =
        mode !== 'OFF' && i < filled ? '#0F172A' : 'rgba(15, 23, 42, 0.14)';
      ctx.fillRect(26 + i * 19.2, 212, 13, 22);
    }

    lcdTex.needsUpdate = true;
  };
  redraw('DCV', 0, 0, null, false, false);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.38, 0.95, 3.3)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.y = 0.48;
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: 'Digital Multimeter (Click Dial to Switch Modes)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.32, params.worldPos.z),
  };
  group.add(labelHitMesh);

  let currentDialRotY = -MULTIMETER_DIAL_PHI.DCV;
  dialPivot.rotation.y = currentDialRotY;

  return {
    kind: 'multimeter',
    group,
    labelHitMesh,
    dialHitMesh,
    update: ({
      mode,
      voltage,
      currentMa,
      resistanceOhms,
      continuity,
      connected,
      hoveredDial,
      delta,
    }) => {
      redraw(mode, voltage, currentMa, resistanceOhms, continuity, connected);
      const targetRotY = -MULTIMETER_DIAL_PHI[mode];
      currentDialRotY = THREE.MathUtils.damp(currentDialRotY, targetRotY, 16, delta);
      dialPivot.rotation.y = currentDialRotY;
      hoverRingMat.opacity = THREE.MathUtils.damp(
        hoverRingMat.opacity,
        hoveredDial ? 0.72 : 0,
        14,
        delta,
      );
      lcdMat.emissiveIntensity = mode === 'OFF' ? 0.04 : 0.34;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 7. Electrolytic Capacitor (100µF 25V Radial Cylinder with Glossy Printed Sleeve & Cross-Scored Vent)
 */
export function createCapacitor3D(params: {
  posSocketId: string;
  negSocketId: string;
  customId: string;
}): Capacitor3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const p0 = getSocketCoord(params.posSocketId).pos;
  const p1 = getSocketCoord(params.negSocketId).pos;
  const midX = (p0.x + p1.x) / 2;
  const midZ = (p0.z + p1.z) / 2;

  const group = new THREE.Group();
  const brushed = createBrushedMetalMaps(4, track, { baseHex: '#DCE3ED' });

  const leadMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.94 }),
  );
  [p0, p1].forEach((pt) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 10)), leadMat);
    leg.position.set(pt.x, BB_TOP_Y + 0.14, pt.z);
    group.add(leg);
  });

  // High-res printed blue vinyl capacitor sleeve texture with silver negative (-) stripe
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 512;
  sCanvas.height = 256;
  const sctx = sCanvas.getContext('2d')!;
  sctx.fillStyle = '#1D4ED8';
  sctx.fillRect(0, 0, 512, 256);
  // Metallic negative (-) polarity band
  sctx.fillStyle = '#CBD5E1';
  sctx.fillRect(0, 0, 86, 256);
  sctx.fillStyle = '#1E293B';
  sctx.font = '900 44px "JetBrains Mono", monospace';
  sctx.textAlign = 'center';
  for (let y = 44; y < 240; y += 64) sctx.fillText('−', 43, y);
  // Capacitance spec legend
  sctx.fillStyle = '#E2E8F0';
  sctx.font = '800 38px "JetBrains Mono", monospace';
  sctx.fillText('100µF', 292, 104);
  sctx.font = '700 30px "JetBrains Mono", monospace';
  sctx.fillText('25V  105°C', 292, 166);
  const sleeveTex = track(new THREE.CanvasTexture(sCanvas));
  sleeveTex.colorSpace = THREE.SRGBColorSpace;

  const sleeveMat = track(
    new THREE.MeshPhysicalMaterial({
      map: sleeveTex,
      roughness: 0.28,
      metalness: 0.18,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.0,
    }),
  );
  const can = new THREE.Mesh(track(new THREE.CylinderGeometry(0.245, 0.245, 0.68, 28)), sleeveMat);
  can.position.set(midX, BB_TOP_Y + 0.56, midZ);
  can.rotation.y = p1.x >= p0.x ? -Math.PI / 2 : Math.PI / 2;
  can.castShadow = true;
  group.add(can);

  // Lower crimp groove ring
  const crimp = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.242, 0.015, 8, 24)).rotateX(Math.PI / 2),
    track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 })),
  );
  crimp.position.set(midX, BB_TOP_Y + 0.25, midZ);
  group.add(crimp);

  // Brushed aluminum top vent cap with cross-scored (+) pressure relief grooves
  const topCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.225, 0.225, 0.04, 28)),
    track(
      new THREE.MeshStandardMaterial({
        map: brushed.map,
        bumpMap: brushed.bumpMap,
        bumpScale: 0.01,
        roughness: 0.18,
        metalness: 0.94,
        envMapIntensity: 1.45,
      }),
    ),
  );
  topCap.position.set(midX, BB_TOP_Y + 0.91, midZ);
  group.add(topCap);

  const scoreMat = track(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.6 }),
  );
  const scoreA = new THREE.Mesh(track(roundedBox(0.32, 0.014, 0.022)), scoreMat);
  scoreA.position.set(midX, BB_TOP_Y + 0.932, midZ);
  const scoreB = new THREE.Mesh(track(roundedBox(0.022, 0.014, 0.32)), scoreMat);
  scoreB.position.set(midX, BB_TOP_Y + 0.932, midZ);
  group.add(scoreA, scoreB);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.3, 0.3, 0.96, 12)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(midX, BB_TOP_Y + 0.48, midZ);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: '100µF Electrolytic Capacitor (+/-)',
    labelWorldPos: new THREE.Vector3(midX, BB_TOP_Y + 1.05, midZ),
  };
  group.add(labelHitMesh);

  return {
    kind: 'capacitor',
    group,
    labelHitMesh,
    update: (charged) => {
      sleeveMat.emissive.setHex(charged ? 0x38bdf8 : 0x000000);
      sleeveMat.emissiveIntensity = charged ? 0.25 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 8. 1N4007 Rectifier Diode (Axial Molded Epoxy Cylinder with Printed Markings & Silver Cathode Band)
 */
export function createDiode3D(params: {
  anodeSocketId: string;
  cathodeSocketId: string;
  customId: string;
}): Diode3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const p0 = getSocketCoord(params.anodeSocketId).pos;
  const p1 = getSocketCoord(params.cathodeSocketId).pos;
  const midX = (p0.x + p1.x) / 2;
  const midZ = (p0.z + p1.z) / 2;
  const span = p0.distanceTo(p1);
  const angle = Math.atan2(p1.z - p0.z, p1.x - p0.x);

  const group = new THREE.Group();
  const leadMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.94 }),
  );
  [p0, p1].forEach((pt) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 10)), leadMat);
    leg.position.set(pt.x, BB_TOP_Y + 0.12, pt.z);
    group.add(leg);
  });

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(midX, BB_TOP_Y + 0.25, midZ);
  bodyPivot.rotation.y = -angle;
  group.add(bodyPivot);

  const wireSpan = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.022, 0.022, span, 10)),
    leadMat,
  );
  wireSpan.rotation.z = Math.PI / 2;
  bodyPivot.add(wireSpan);

  // Printed axial epoxy texture with silver cathode band & "1N4007" silkscreen
  const dCanvas = document.createElement('canvas');
  dCanvas.width = 256;
  dCanvas.height = 128;
  const dctx = dCanvas.getContext('2d')!;
  dctx.fillStyle = '#12161E';
  dctx.fillRect(0, 0, 256, 128);
  dctx.fillStyle = '#D8E0EA';
  dctx.fillRect(0, 18, 256, 26); // silver cathode band near +X end (top of cylinder)
  dctx.fillStyle = '#CBD5E1';
  dctx.font = '700 28px "JetBrains Mono", monospace';
  dctx.textAlign = 'center';
  dctx.textBaseline = 'middle';
  dctx.fillText('1N4007', 128, 86);
  const diodeTex = track(new THREE.CanvasTexture(dCanvas));
  diodeTex.colorSpace = THREE.SRGBColorSpace;

  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      map: diodeTex,
      roughness: 0.36,
      metalness: 0.12,
      clearcoat: 0.3,
    }),
  );
  const bodyMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.115, 0.56, 22)), bodyMat);
  bodyMesh.rotation.z = -Math.PI / 2;
  bodyMesh.castShadow = true;
  bodyPivot.add(bodyMesh);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(Math.max(0.85, span), 0.42, 0.34)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(midX, BB_TOP_Y + 0.25, midZ);
  labelHitMesh.rotation.y = -angle;
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: '1N4007 Diode (Anode → Cathode Band)',
    labelWorldPos: new THREE.Vector3(midX, BB_TOP_Y + 0.55, midZ),
  };
  group.add(labelHitMesh);

  return {
    kind: 'diode',
    group,
    labelHitMesh,
    update: (conducting) => {
      bodyMat.emissive.setHex(conducting ? 0x22c55e : 0x000000);
      bodyMat.emissiveIntensity = conducting ? 0.35 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 9. 2N2222 NPN Transistor (TO-92 Matte Stippled Epoxy Package with Laser-Etched Face & C, B, E Leads)
 */
export function createTransistorNpn3D(params: {
  legSocketIds: [string, string, string];
  customId: string;
}): TransistorNpn3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const pC = getSocketCoord(params.legSocketIds[0]).pos;
  const pB = getSocketCoord(params.legSocketIds[1]).pos;
  const pE = getSocketCoord(params.legSocketIds[2]).pos;

  const group = new THREE.Group();
  const stipple = createStippleMaps(4, track, 2);

  const leadMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.94 }),
  );
  [pC, pB, pE].forEach((pt) => {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 10)), leadMat);
    leg.position.set(pt.x, BB_TOP_Y + 0.16, pt.z);
    group.add(leg);
  });

  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x131720,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.012,
      roughness: 0.42,
      metalness: 0.08,
      clearcoat: 0.25,
    }),
  );
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const fctx = faceCanvas.getContext('2d')!;
  fctx.fillStyle = '#131720';
  fctx.fillRect(0, 0, 256, 256);
  fctx.fillStyle = '#E2E8F0';
  fctx.font = '800 42px "JetBrains Mono", monospace';
  fctx.textAlign = 'center';
  fctx.textBaseline = 'middle';
  fctx.fillText('2N2222A', 128, 86);
  fctx.fillStyle = '#94A3B8';
  fctx.font = '700 30px "JetBrains Mono", monospace';
  fctx.fillText('C   B   E', 128, 176);
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceFrontMat = track(
    new THREE.MeshPhysicalMaterial({
      map: faceTex,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.008,
      roughness: 0.4,
      metalness: 0.08,
      clearcoat: 0.25,
    }),
  );

  const halfCyl = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, 0.44, 22, 1, false, 0, Math.PI)),
    bodyMat,
  );
  halfCyl.rotation.y = Math.PI;
  halfCyl.position.set(pB.x, BB_TOP_Y + 0.52, pB.z);
  halfCyl.castShadow = true;
  group.add(halfCyl);

  const flatFront = createBeveledFaceGroup(
    0.48,
    0.44,
    0.12,
    bodyMat,
    faceFrontMat,
    'front',
    track,
    0.02,
  );
  flatFront.position.set(pB.x, BB_TOP_Y + 0.52, pB.z + 0.04);
  group.add(flatFront);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.68, 0.85, 0.48)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(pB.x, BB_TOP_Y + 0.42, pB.z);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: '2N2222 NPN Transistor (C · B · E)',
    labelWorldPos: new THREE.Vector3(pB.x, BB_TOP_Y + 0.94, pB.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'transistor',
    group,
    labelHitMesh,
    update: (conducting) => {
      bodyMat.emissive.setHex(conducting ? 0x0ea5e9 : 0x000000);
      bodyMat.emissiveIntensity = conducting ? 0.4 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 10. NE555 Timer IC (DIP-8 Dual-Inline Chip with Stippled Matte Epoxy Body, Pin-1 Notch & Shouldered Pins)
 */
export function createIc5553D(params: {
  socketIds: string[];
  maxAnisotropy: number;
  customId: string;
}): Ic5553DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track: TrackFn = (res) => {
    disposables.push(res);
    return res;
  };

  const positions = params.socketIds.map((id) => getSocketCoord(id).pos);
  const cx = positions.reduce((acc, p) => acc + p.x, 0) / Math.max(1, positions.length);
  const cz = positions.reduce((acc, p) => acc + p.z, 0) / Math.max(1, positions.length);

  const group = new THREE.Group();
  const stipple = createStippleMaps(params.maxAnisotropy, track, 2);

  // 8 shouldered metallic DIP-8 IC pins
  const legMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf6,
      roughness: 0.16,
      metalness: 0.95,
      envMapIntensity: 1.45,
    }),
  );
  const shoulderGeo = track(roundedBox(0.092, 0.12, 0.056));
  const pinTipGeo = track(roundedBox(0.046, 0.2, 0.036));
  positions.forEach((pt) => {
    const shoulder = new THREE.Mesh(shoulderGeo, legMat);
    shoulder.position.set(pt.x, BB_TOP_Y + 0.24, pt.z);
    group.add(shoulder);
    const tip = new THREE.Mesh(pinTipGeo, legMat);
    tip.position.set(pt.x, BB_TOP_Y + 0.09, pt.z);
    group.add(tip);
  });

  // High-res laser-etched DIP-8 top silkscreen
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#151921';
  ctx.fillRect(0, 0, 384, 256);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 368, 240);
  // Half-moon Pin-1 orientation notch
  ctx.fillStyle = '#090C11';
  ctx.beginPath();
  ctx.arc(0, 128, 34, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  // Pin-1 recessed dimple dot
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.arc(52, 200, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 62px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NE555P', 208, 108);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText('TIMER IC · DIP-8', 208, 174);

  const topTex = track(new THREE.CanvasTexture(canvas));
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = params.maxAnisotropy;

  const sideMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x13171f,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.012,
      roughness: 0.48,
      metalness: 0.08,
      clearcoat: 0.22,
    }),
  );
  const topMat = track(
    new THREE.MeshPhysicalMaterial({
      map: topTex,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.01,
      roughness: 0.42,
      metalness: 0.08,
      clearcoat: 0.24,
    }),
  );

  const chip = createBeveledFaceGroup(
    1.08,
    0.34,
    0.72,
    sideMat,
    topMat,
    'top',
    track,
    0.032,
  );
  chip.position.set(cx, BB_TOP_Y + 0.34, cz);
  group.add(chip);

  const pulseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const pulseDot = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 10, 10)), pulseMat);
  pulseDot.position.set(cx + 0.36, BB_TOP_Y + 0.53, cz + 0.2);
  group.add(pulseDot);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.16, 0.62, 0.96)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, BB_TOP_Y + 0.34, cz);
  labelHitMesh.userData = {
    interactiveType: 'student_part',
    customId: params.customId,
    partLabel: 'NE555 Timer IC (Pin 1 GND · Pin 3 OUT · Pin 8 VCC)',
    labelWorldPos: new THREE.Vector3(cx, BB_TOP_Y + 0.78, cz),
  };
  group.add(labelHitMesh);

  return {
    kind: 'ic555',
    group,
    labelHitMesh,
    update: (oscillating, outputHigh) => {
      pulseMat.emissiveIntensity = oscillating && outputHigh ? 2.2 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
