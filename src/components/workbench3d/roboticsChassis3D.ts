import * as THREE from 'three';
import type { BoardId } from '../../arduino/types';
import { createBoardModel3D } from './boardModels3D';
import { getCompatibleChassisSockets } from './componentBlueprints';
import {
  addGroundedContactShadow,
  createBrushedMetalMaps,
  createStippleMaps,
  roundedBox,
  upgradeHardwareGroupPbrAndShadows,
} from './pcbDetailKit';
import { PITCH, UNO_SOCKET_TOP_Y } from './socketRegistry';
import type {
  ChassisSocketId,
  StudentPart,
  StudentPartKind,
  StudentWire,
} from './studentCircuitTypes';
import {
  createBoGearedMotor3D,
  createL298N3D,
  createLipoBatteryPack3D,
  createUpgradedUltrasonic3D,
} from './upgradedParts3D';
import { buildChassisLocalWireMesh } from './wireMeshes3D';

export interface ChassisSocketSpec {
  id: ChassisSocketId;
  label: string;
  acceptedKinds: StudentPartKind[];
  localPos: THREE.Vector3;
  localRotY: number;
  ringRadius: number;
}

export interface ChassisPinEndpoint {
  socketId: string;
  label: string;
  localPos: THREE.Vector3;
  accentHex: number;
}

export const CHASSIS_WHEEL_RADIUS = 0.88;
export const CHASSIS_WHEEL_HALF_WIDTH = 0.25;
export const CHASSIS_HALF_TRACK = 1.84; // distance from chassis center to wheel center along X
export const CHASSIS_AXLE_Z = 0.72;     // rear motorized axle Z in chassis local coords (-Z = forward, +Z = rear)
export const CHASSIS_DECK_Y = 0.86;     // lower deck height above floor

/**
 * Six named snap-sockets mounted on the 2WD Smart Rover Chassis.
 * Local coordinate convention: -Z is forward (ultrasonic nose), +Z is rear (motor axle).
 */
export const CHASSIS_SOCKET_SPECS: Record<ChassisSocketId, ChassisSocketSpec> = {
  mount_arduino_top: {
    id: 'mount_arduino_top',
    label: 'Bottom Cutout Controller Bay',
    acceptedKinds: ['arduino'],
    localPos: new THREE.Vector3(0, CHASSIS_DECK_Y - 0.02, 0.72),
    localRotY: Math.PI / 2,
    ringRadius: 1.32,
  },
  mount_driver: {
    id: 'mount_driver',
    label: 'L298N Driver Bay',
    acceptedKinds: ['l298n'],
    localPos: new THREE.Vector3(0, CHASSIS_DECK_Y + 0.07, -1.46),
    localRotY: 0,
    ringRadius: 0.96,
  },
  mount_battery: {
    id: 'mount_battery',
    label: 'Rear Battery Bay (7.4V / 9V / AA)',
    acceptedKinds: ['lipo_battery', 'battery9v', 'battery_aa'],
    localPos: new THREE.Vector3(0, CHASSIS_DECK_Y + 0.07, 2.74),
    localRotY: Math.PI,
    ringRadius: 0.96,
  },
  mount_motor_left: {
    id: 'mount_motor_left',
    label: 'Left BO Geared Motor',
    acceptedKinds: ['dcmotor'],
    localPos: new THREE.Vector3(-1.3, CHASSIS_DECK_Y - 0.34, CHASSIS_AXLE_Z),
    localRotY: 0,
    ringRadius: 0.76,
  },
  mount_motor_right: {
    id: 'mount_motor_right',
    label: 'Right BO Geared Motor',
    acceptedKinds: ['dcmotor'],
    localPos: new THREE.Vector3(1.3, CHASSIS_DECK_Y - 0.34, CHASSIS_AXLE_Z),
    localRotY: Math.PI,
    ringRadius: 0.76,
  },
  mount_front_ultrasonic: {
    id: 'mount_front_ultrasonic',
    label: 'Front Ultrasonic Bracket',
    acceptedKinds: ['ultrasonic'],
    localPos: new THREE.Vector3(0, CHASSIS_DECK_Y + 0.14, -2.46),
    localRotY: Math.PI, // transducers face straight forward (-Z)
    ringRadius: 0.85,
  },
};

export const ALL_CHASSIS_SOCKET_IDS: ChassisSocketId[] = [
  'mount_arduino_top',
  'mount_driver',
  'mount_battery',
  'mount_motor_left',
  'mount_motor_right',
  'mount_front_ultrasonic',
];

export interface RobotChassisAssemblyHandle {
  root: THREE.Group;
  leftWheelGroup: THREE.Group;
  rightWheelGroup: THREE.Group;
  mountedPartsGroup: THREE.Group;
  localWiresGroup: THREE.Group;
  sonarConeMesh: THREE.Mesh;
  sonarConeMat: THREE.MeshBasicMaterial;
  socketRingMeshes: Record<ChassisSocketId, THREE.Mesh>;
  highlightCompatibleSockets: (kind: StudentPartKind | null, occupied: Set<ChassisSocketId>) => void;
  setSonarVisual: (visible: boolean, hitDistanceCm: number, detected: boolean) => void;
  setHeadlightsPowered: (powered: boolean) => void;
  getPinEndpoints: () => ChassisPinEndpoint[];
  getLocalWireHitMeshes: () => THREE.Mesh[];
  syncMountedParts: (params: {
    parts: StudentPart[];
    wires: StudentWire[];
    boardId: BoardId;
    maxAnisotropy: number;
    xrayMode: boolean;
    showPinLabels?: boolean;
  }) => void;
  setXRayMode: (enabled: boolean) => void;
  dispose: () => void;
}

function createChassisDeckSilkscreenTexture(
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(res: T) => T,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Deep brushed carbon-acrylic base
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#16212D');
  grad.addColorStop(0.5, '#0F1822');
  grad.addColorStop(1, '#15202C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle woven carbon-fiber diagonal micro-pattern
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < H; y += 16) {
    for (let x = (y % 32 === 0 ? 0 : 8); x < W; x += 16) {
      ctx.fillRect(x, y, 7, 7);
    }
  }

  // Technical laser-etched grid lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 64; i < W; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 40);
    ctx.lineTo(i, H - 40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(40, i);
    ctx.lineTo(W - 40, i);
    ctx.stroke();
  }

  // Silkscreen border & front arrow
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  // Center alignment line & bay outlines
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2, 90);
  ctx.lineTo(W / 2, H - 90);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp silkscreen lettering
  ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.font = '800 32px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('▲ FRONT · SONAR BAY ▲', W / 2, 118);

  ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('L298N DRIVER ZONE', W / 2, 310);
  ctx.fillText('2WD SMART ROVER · MK-II', W / 2, 520);
  ctx.fillText('7.4V / 9V BATTERY BAY', W / 2, 835);

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to transform a component-local pin coordinate into chassis-local space.
 */
function toChassisLocal(
  spec: ChassisSocketSpec,
  partScale: number,
  localPin: [number, number, number],
): THREE.Vector3 {
  const v = new THREE.Vector3(localPin[0] * partScale, localPin[1] * partScale, localPin[2] * partScale);
  v.applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.localRotY);
  v.add(spec.localPos);
  return v;
}

/**
 * Builds the upgraded industrial-grade 2WD Smart Rover Chassis assembly:
 * - Chamfered dual-deck smoked-acrylic + laser-etched carbon-grid silkscreen
 * - 6 knurled brass hex M3 standoffs with stainless steel Phillips-head screws
 * - Front brushed-aluminum bumper guard with twin LED headlights + CNC HC-SR04 bracket
 * - Detailed swivel ball-caster assembly with mounting flange & chrome roller ball
 * - 24-lug molded rubber RC grip tires + 5-spoke yellow machined rims + silver hub caps
 * - Rear rocker power switch + cable pass-through grommet
 * - Exact chassis-local pin-endpoint registry for full manual 3D wiring on the robot!
 */
export function createRobotChassisAssembly3D(): RobotChassisAssemblyHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const root = new THREE.Group();
  const mountedPartsGroup = new THREE.Group();
  const localWiresGroup = new THREE.Group();
  root.add(mountedPartsGroup, localWiresGroup);

  const brushed = createBrushedMetalMaps(8, track, { baseHex: '#D8E2EE', contrast: 1.05 });
  const rubberStipple = createStippleMaps(8, track, 5);
  const deckTex = createChassisDeckSilkscreenTexture(8, track);

  // Smoked translucent acrylic + laser-etched top carbon finish
  const acrylicEdgeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      envMapIntensity: 0.85,
    }),
  );
  const deckTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: deckTex,
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.15,
    }),
  );
  const anodizedTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d5b7c,
      roughness: 0.3,
      metalness: 0.82,
      envMapIntensity: 1.35,
    }),
  );
  const brushedAlumMat = track(
    new THREE.MeshPhysicalMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.014,
      roughnessMap: brushed.roughnessMap,
      roughness: 0.26,
      metalness: 0.94,
      anisotropy: 0.76,
      clearcoat: 0.14,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.6,
    }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab544,
      metalness: 0.94,
      roughness: 0.2,
      envMapIntensity: 1.6,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.96,
      roughness: 0.12,
      envMapIntensity: 1.75,
    }),
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x131720,
      bumpMap: rubberStipple.bumpMap,
      bumpScale: 0.02,
      roughnessMap: rubberStipple.roughnessMap,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.35,
    }),
  );
  const yellowRimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4ad3c,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.48,
    }),
  );
  const graphiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      roughness: 0.42,
      metalness: 0.45,
      envMapIntensity: 0.85,
    }),
  );

  // 1. Open-frame sculpted rover deck with a REAL CNC bottom cutout for the controller board
  //    so the board mounts flush at the bottom with unobstructed pin access and zero deck overlap.
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-1.18, -2.54);
  deckShape.quadraticCurveTo(0, -2.74, 1.18, -2.54);
  deckShape.lineTo(1.74, -1.8);
  deckShape.lineTo(1.74, -0.22);
  deckShape.lineTo(1.34, -0.22); // right wheel well cutout
  deckShape.lineTo(1.34, 1.66);
  deckShape.lineTo(1.62, 1.9);
  deckShape.lineTo(1.56, 3.1);
  deckShape.quadraticCurveTo(0, 3.3, -1.56, 3.1);
  deckShape.lineTo(-1.62, 1.9);
  deckShape.lineTo(-1.34, 1.66); // left wheel well cutout
  deckShape.lineTo(-1.34, -0.22);
  deckShape.lineTo(-1.74, -0.22);
  deckShape.lineTo(-1.74, -1.8);
  deckShape.closePath();

  // CNC bottom cutout window (x: -0.96..+0.96, z: -0.50..+1.94) so the controller sits inside
  // the bottom chassis plane and wires attach cleanly from above or below!
  const cutoutHole = new THREE.Path();
  const cxW = 0.96;
  const czFront = -0.5;
  const czRear = 1.94;
  const cr = 0.12;
  cutoutHole.moveTo(-cxW + cr, czFront);
  cutoutHole.lineTo(cxW - cr, czFront);
  cutoutHole.quadraticCurveTo(cxW, czFront, cxW, czFront + cr);
  cutoutHole.lineTo(cxW, czRear - cr);
  cutoutHole.quadraticCurveTo(cxW, czRear, cxW - cr, czRear);
  cutoutHole.lineTo(-cxW + cr, czRear);
  cutoutHole.quadraticCurveTo(-cxW, czRear, -cxW, czRear - cr);
  cutoutHole.lineTo(-cxW, czFront + cr);
  cutoutHole.quadraticCurveTo(-cxW, czFront, -cxW + cr, czFront);
  deckShape.holes.push(cutoutHole);

  const deckGeo = track(
    new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 2,
    }),
  );
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, acrylicEdgeMat);
  deckMesh.position.set(0, CHASSIS_DECK_Y + 0.06, 0);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  // Separate laser-etched silkscreen plates ONLY on front L298N bay & rear battery bay
  // (never covering the open bottom controller cutout!)
  const frontDeckGraphic = new THREE.Mesh(track(new THREE.PlaneGeometry(2.38, 1.48)), deckTopMat);
  frontDeckGraphic.rotation.x = -Math.PI / 2;
  frontDeckGraphic.position.set(0, CHASSIS_DECK_Y + 0.09, -1.44);
  frontDeckGraphic.receiveShadow = true;
  const rearDeckGraphic = new THREE.Mesh(track(new THREE.PlaneGeometry(2.34, 0.96)), deckTopMat);
  rearDeckGraphic.rotation.x = -Math.PI / 2;
  rearDeckGraphic.position.set(0, CHASSIS_DECK_Y + 0.09, 2.66);
  rearDeckGraphic.receiveShadow = true;
  root.add(frontDeckGraphic, rearDeckGraphic);

  // Side anodized aluminum chassis guard & wire-routing rails along left & right flanks
  const railGeo = track(roundedBox(0.075, 0.13, 1.56, 0.018));
  [-1.74, 1.74].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, anodizedTrimMat);
    rail.position.set(rx, CHASSIS_DECK_Y + 0.01, -1.0);
    rail.castShadow = true;
    root.add(rail);
  });

  // 2. Cutout Rim Bezel + 4 Anodized Corner Board-Mounting Brackets & Brass M3 Screws
  //    (No obstructing upper deck — full open access to every GPIO/power pin!)
  const trimSideGeo = track(roundedBox(0.06, 0.04, czRear - czFront, 0.012));
  const trimEndGeo = track(roundedBox(cxW * 2 + 0.06, 0.04, 0.06, 0.012));
  [-cxW - 0.03, cxW + 0.03].forEach((tx) => {
    const trim = new THREE.Mesh(trimSideGeo, anodizedTrimMat);
    trim.position.set(tx, CHASSIS_DECK_Y + 0.07, (czFront + czRear) * 0.5);
    root.add(trim);
  });
  [czFront - 0.03, czRear + 0.03].forEach((tz) => {
    const trim = new THREE.Mesh(trimEndGeo, anodizedTrimMat);
    trim.position.set(0, CHASSIS_DECK_Y + 0.07, tz);
    root.add(trim);
  });

  const tabGeo = track(roundedBox(0.3, 0.055, 0.3, 0.014));
  const standoffGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.09, 6));
  const screwHeadGeo = track(new THREE.CylinderGeometry(0.075, 0.075, 0.035, 14));
  const screwSlotGeo = track(roundedBox(0.088, 0.016, 0.016, 0.004));
  [
    [-0.96, czFront + 0.14],
    [0.96, czFront + 0.14],
    [-0.96, czRear - 0.14],
    [0.96, czRear - 0.14],
  ].forEach(([sx, sz]) => {
    const tab = new THREE.Mesh(tabGeo, brushedAlumMat);
    tab.position.set(sx * 0.96, CHASSIS_DECK_Y - 0.055, sz);
    const st = new THREE.Mesh(standoffGeo, brassMat);
    st.position.set(sx * 0.92, CHASSIS_DECK_Y - 0.01, sz);
    const head = new THREE.Mesh(screwHeadGeo, chromeMat);
    head.position.set(sx * 0.92, CHASSIS_DECK_Y + 0.05, sz);
    const slot1 = new THREE.Mesh(screwSlotGeo, graphiteMat);
    slot1.position.set(sx * 0.92, CHASSIS_DECK_Y + 0.07, sz);
    const slot2 = new THREE.Mesh(screwSlotGeo, graphiteMat);
    slot2.rotation.y = Math.PI / 2;
    slot2.position.set(sx * 0.92, CHASSIS_DECK_Y + 0.07, sz);
    root.add(tab, st, head, slot1, slot2);
  });

  // 3. Front Brushed-Aluminum Bumper Guard + Twin Status Headlights
  const bumperBar = new THREE.Mesh(track(roundedBox(2.34, 0.14, 0.12, 0.025)), brushedAlumMat);
  bumperBar.position.set(0, CHASSIS_DECK_Y + 0.02, -2.66);
  bumperBar.castShadow = true;
  const bumperRubber = new THREE.Mesh(track(roundedBox(2.2, 0.09, 0.06, 0.016)), rubberMat);
  bumperRubber.position.set(0, CHASSIS_DECK_Y + 0.02, -2.74);
  root.add(bumperBar, bumperRubber);

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.4,
      roughness: 0.15,
      toneMapped: false,
    }),
  );
  [-0.95, 0.95].forEach((hx) => {
    const bezel = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.12, 0.1, 16)).rotateX(Math.PI / 2),
      graphiteMat,
    );
    bezel.position.set(hx, CHASSIS_DECK_Y + 0.08, -2.56);
    const lens = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 14, 12)), headlightMat);
    lens.position.set(hx, CHASSIS_DECK_Y + 0.08, -2.61);
    root.add(bezel, lens);
  });

  // 4. Detailed CNC Front Ultrasonic Mounting Bracket with Side Gussets & M3 Bolts
  const bracketBase = new THREE.Mesh(track(roundedBox(2.05, 0.1, 0.52, 0.02)), anodizedTrimMat);
  bracketBase.position.set(0, CHASSIS_DECK_Y + 0.12, -2.28);
  const bracketWall = new THREE.Mesh(track(roundedBox(2.05, 0.84, 0.1, 0.02)), anodizedTrimMat);
  bracketWall.position.set(0, CHASSIS_DECK_Y + 0.52, -2.48);
  bracketWall.castShadow = true;
  root.add(bracketBase, bracketWall);

  // Side gusset brackets + twin front transducer rings
  const gussetGeo = track(roundedBox(0.08, 0.58, 0.42, 0.016));
  [-0.96, 0.96].forEach((gx) => {
    const g = new THREE.Mesh(gussetGeo, anodizedTrimMat);
    g.position.set(gx, CHASSIS_DECK_Y + 0.38, -2.28);
    const bolt = new THREE.Mesh(screwHeadGeo, chromeMat);
    bolt.position.set(gx * 0.82, CHASSIS_DECK_Y + 0.18, -2.14);
    root.add(g, bolt);
  });

  // Rear 4-pin sonar breakout shroud behind the ultrasonic bracket so wires connect cleanly
  // on the inboard side without ever crossing over the transducers
  const sonarBreakout = new THREE.Mesh(track(roundedBox(0.92, 0.14, 0.2, 0.022)), graphiteMat);
  sonarBreakout.position.set(0, CHASSIS_DECK_Y + 0.2, -2.18);
  root.add(sonarBreakout);

  // 5. Rear Rocker Power Switch & Status Strip (on extended rear battery shelf)
  const swHousing = new THREE.Mesh(track(roundedBox(0.44, 0.16, 0.26, 0.024)), graphiteMat);
  swHousing.position.set(1.12, CHASSIS_DECK_Y + 0.14, 2.94);
  const swRocker = new THREE.Mesh(
    track(roundedBox(0.3, 0.13, 0.16, 0.022)),
    track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38 })),
  );
  swRocker.position.set(1.12, CHASSIS_DECK_Y + 0.22, 2.94);
  swRocker.rotation.z = 0.22;
  root.add(swHousing, swRocker);

  // 6. Detailed Front Swivel Ball-Caster Assembly (Mounting Flange + 4 Bolts + U-Housing + Chrome Ball)
  const casterPlate = new THREE.Mesh(track(roundedBox(0.76, 0.08, 0.76, 0.02)), brushedAlumMat);
  casterPlate.position.set(0, CHASSIS_DECK_Y - 0.12, -1.88);
  const casterCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.36, 0.38, 20)),
    brushedAlumMat,
  );
  casterCollar.position.set(0, CHASSIS_DECK_Y - 0.32, -1.88);
  const casterRetainer = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.32, 0.04, 10, 22)).rotateX(Math.PI / 2),
    graphiteMat,
  );
  casterRetainer.position.set(0, CHASSIS_DECK_Y - 0.5, -1.88);
  const casterBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 22, 18)), chromeMat);
  casterBall.position.set(0, CHASSIS_DECK_Y - 0.58, -1.88);
  casterBall.castShadow = true;
  root.add(casterPlate, casterCollar, casterRetainer, casterBall);

  [
    [-0.28, -2.16],
    [0.28, -2.16],
    [-0.28, -1.6],
    [0.28, -1.6],
  ].forEach(([bx, bz]) => {
    const b = new THREE.Mesh(screwHeadGeo, chromeMat);
    b.scale.setScalar(0.72);
    b.position.set(bx, CHASSIS_DECK_Y + 0.09, bz);
    root.add(b);
  });

  // 7. Procedural Multi-Part RC Grip Tires & 5-Spoke Alloy/Yellow Rims
  const createWheelMesh = (isLeft: boolean): THREE.Group => {
    const wg = new THREE.Group();
    const outSign = isLeft ? -1 : 1;

    // Main rubber tire carcass
    const tire = new THREE.Mesh(
      track(
        new THREE.CylinderGeometry(
          CHASSIS_WHEEL_RADIUS,
          CHASSIS_WHEEL_RADIUS,
          CHASSIS_WHEEL_HALF_WIDTH * 2,
          32,
        ),
      ).rotateZ(Math.PI / 2),
      rubberMat,
    );
    tire.castShadow = true;
    tire.receiveShadow = true;
    wg.add(tire);

    // Molded tire sidewall shoulders (left & right bevel rings)
    const sidewallGeo = track(
      new THREE.TorusGeometry(CHASSIS_WHEEL_RADIUS * 0.88, 0.085, 12, 32),
    ).rotateY(Math.PI / 2);
    for (const sx of [-CHASSIS_WHEEL_HALF_WIDTH * 0.86, CHASSIS_WHEEL_HALF_WIDTH * 0.86]) {
      const sw = new THREE.Mesh(sidewallGeo, rubberMat);
      sw.position.x = sx;
      wg.add(sw);
    }

    // 24 staggered chevron rubber tread blocks around tire circumference
    const lugGeo = track(roundedBox(CHASSIS_WHEEL_HALF_WIDTH * 0.92, 0.075, 0.11, 0.016, 2));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, rubberMat);
      const staggerX = (i % 2 === 0 ? -1 : 1) * CHASSIS_WHEEL_HALF_WIDTH * 0.44;
      lug.position.set(
        staggerX,
        Math.cos(a) * (CHASSIS_WHEEL_RADIUS + 0.01),
        Math.sin(a) * (CHASSIS_WHEEL_RADIUS + 0.01),
      );
      lug.rotation.x = a;
      lug.rotation.y = i % 2 === 0 ? 0.24 : -0.24;
      wg.add(lug);
    }

    // Yellow outer rim barrel + dark graphite inner dish
    const rimOuter = new THREE.Mesh(
      track(
        new THREE.TorusGeometry(CHASSIS_WHEEL_RADIUS * 0.67, 0.068, 12, 28),
      ).rotateY(Math.PI / 2),
      yellowRimMat,
    );
    rimOuter.position.x = outSign * CHASSIS_WHEEL_HALF_WIDTH * 0.92;
    wg.add(rimOuter);

    const rimCore = new THREE.Mesh(
      track(
        new THREE.CylinderGeometry(
          CHASSIS_WHEEL_RADIUS * 0.65,
          CHASSIS_WHEEL_RADIUS * 0.65,
          CHASSIS_WHEEL_HALF_WIDTH * 1.72,
          24,
        ),
      ).rotateZ(Math.PI / 2),
      graphiteMat,
    );
    wg.add(rimCore);

    // 5 sculpted yellow alloy spokes radiating from hub
    const spokeGeo = track(roundedBox(0.11, CHASSIS_WHEEL_RADIUS * 0.58, 0.14, 0.022));
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const sp = new THREE.Mesh(spokeGeo, yellowRimMat);
      sp.position.set(
        outSign * CHASSIS_WHEEL_HALF_WIDTH * 0.88,
        Math.cos(ang) * CHASSIS_WHEEL_RADIUS * 0.36,
        Math.sin(ang) * CHASSIS_WHEEL_RADIUS * 0.36,
      );
      sp.rotation.x = ang;
      wg.add(sp);
    }

    // Brushed aluminum center hub cap + brass hex axle locknut
    const hubCap = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.22, 0.25, CHASSIS_WHEEL_HALF_WIDTH * 2.08, 18)).rotateZ(
        Math.PI / 2,
      ),
      brushedAlumMat,
    );
    const axleNut = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.11, CHASSIS_WHEEL_HALF_WIDTH * 2.26, 6)).rotateZ(
        Math.PI / 2,
      ),
      brassMat,
    );
    wg.add(hubCap, axleNut);
    return wg;
  };

  const leftWheelGroup = createWheelMesh(true);
  leftWheelGroup.position.set(-CHASSIS_HALF_TRACK, CHASSIS_WHEEL_RADIUS, CHASSIS_AXLE_Z);
  const rightWheelGroup = createWheelMesh(false);
  rightWheelGroup.position.set(CHASSIS_HALF_TRACK, CHASSIS_WHEEL_RADIUS, CHASSIS_AXLE_Z);

  // Tight grounded ambient-occlusion contact shadows under rover deck, caster, and both tires
  addGroundedContactShadow(root, 3.6, 5.8, 0.008, track, 0.54, 0, 0.22, 1.15);
  addGroundedContactShadow(root, 0.72, 1.28, 0.011, track, 0.72, -CHASSIS_HALF_TRACK, CHASSIS_AXLE_Z, 1.08);
  addGroundedContactShadow(root, 0.72, 1.28, 0.011, track, 0.72, CHASSIS_HALF_TRACK, CHASSIS_AXLE_Z, 1.08);
  addGroundedContactShadow(root, 0.62, 0.62, 0.011, track, 0.65, 0, -1.88, 1.05);

  // Ensure every chassis part and both wheels cast & receive crisp shadows with calibrated PBR sheen
  upgradeHardwareGroupPbrAndShadows(root);
  upgradeHardwareGroupPbrAndShadows(leftWheelGroup);
  upgradeHardwareGroupPbrAndShadows(rightWheelGroup);

  // 8. Glowing Cyan Snap-Socket Highlight Rings
  const socketRingMeshes = {} as Record<ChassisSocketId, THREE.Mesh>;
  const socketRingMats = {} as Record<ChassisSocketId, THREE.MeshBasicMaterial>;
  for (const sid of ALL_CHASSIS_SOCKET_IDS) {
    const spec = CHASSIS_SOCKET_SPECS[sid];
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(
      track(new THREE.RingGeometry(spec.ringRadius * 0.78, spec.ringRadius, 36)).rotateX(
        -Math.PI / 2,
      ),
      mat,
    );
    ring.position.set(spec.localPos.x, spec.localPos.y + 0.04, spec.localPos.z);
    ring.visible = false;
    ring.renderOrder = 8;
    root.add(ring);
    socketRingMeshes[sid] = ring;
    socketRingMats[sid] = mat;
  }

  // 9. Toggleable Translucent Green/Red Ultrasonic Sonar Cone extending forward (-Z)
  const sonarConeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const sonarGeo = track(new THREE.ConeGeometry(1.0, 1.0, 28, 1, true));
  sonarGeo.translate(0, -0.5, 0);
  sonarGeo.rotateX(Math.PI / 2);
  const sonarConeMesh = new THREE.Mesh(sonarGeo, sonarConeMat);
  sonarConeMesh.position.set(0, CHASSIS_DECK_Y + 0.62, -2.72);
  sonarConeMesh.scale.set(1.1, 0.78, 5.5);
  sonarConeMesh.visible = true;
  sonarConeMesh.renderOrder = 7;
  root.add(sonarConeMesh);

  let mountedDisposables: Array<() => void> = [];
  let localWireHandles: Array<{
    wireId: string;
    hitMesh: THREE.Mesh;
    setXRayMode: (e: boolean) => void;
    dispose: () => void;
  }> = [];
  let activePinEndpoints: ChassisPinEndpoint[] = [];

  const clearMounted = () => {
    mountedDisposables.forEach((fn) => fn());
    mountedDisposables = [];
    localWireHandles.forEach((w) => w.dispose());
    localWireHandles = [];
    activePinEndpoints = [];
    while (mountedPartsGroup.children.length > 0) {
      mountedPartsGroup.remove(mountedPartsGroup.children[0]);
    }
    while (localWiresGroup.children.length > 0) {
      localWiresGroup.remove(localWiresGroup.children[0]);
    }
  };

  return {
    root,
    leftWheelGroup,
    rightWheelGroup,
    mountedPartsGroup,
    localWiresGroup,
    sonarConeMesh,
    sonarConeMat,
    socketRingMeshes,
    highlightCompatibleSockets: (kind, occupied) => {
      const compat = kind ? new Set(getCompatibleChassisSockets(kind)) : null;
      for (const sid of ALL_CHASSIS_SOCKET_IDS) {
        const ring = socketRingMeshes[sid];
        if (!compat || !compat.has(sid)) {
          ring.visible = false;
        } else {
          ring.visible = true;
          socketRingMats[sid].color.setHex(occupied.has(sid) ? 0xf59e0b : 0x22d3ee);
        }
      }
    },
    setSonarVisual: (visible, hitDistanceCm, detected) => {
      sonarConeMesh.visible = visible;
      if (!visible) return;
      // Clamp cone cleanly right before obstacle surface so it never clips inside blocks
      const worldDist = Math.max(0.24, Math.min(8.2, hitDistanceCm * 0.1 - 0.18));
      const spread = Math.max(0.22, worldDist * 0.21);
      sonarConeMesh.scale.set(spread, spread * 0.68, worldDist);
      sonarConeMat.color.setHex(detected ? 0xdc4a3d : 0x2d9c6c);
      sonarConeMat.opacity = detected ? 0.28 : 0.18;
    },
    setHeadlightsPowered: (powered) => {
      headlightMat.emissiveIntensity = powered ? 2.8 : 0.35;
    },
    getPinEndpoints: () => activePinEndpoints,
    getLocalWireHitMeshes: () => localWireHandles.map((w) => w.hitMesh),
    syncMountedParts: ({ parts, wires, boardId, maxAnisotropy, xrayMode, showPinLabels = true }) => {
      clearMounted();

      const endpointMap = new Map<string, THREE.Vector3>();

      const registerPin = (
        socketId: string,
        label: string,
        localPos: THREE.Vector3,
        accentHex: number,
      ) => {
        endpointMap.set(socketId, localPos);
        activePinEndpoints.push({ socketId, label, localPos, accentHex });
      };

      for (const part of parts) {
        if (!part.chassisSocketId) continue;
        const spec = CHASSIS_SOCKET_SPECS[part.chassisSocketId];
        if (!spec) continue;

        const holder = new THREE.Group();
        holder.position.copy(spec.localPos);
        holder.rotation.y = spec.localRotY;

        if (part.kind === 'arduino') {
          const boardScale = 0.44;
          const boardRes: { dispose: () => void }[] = [];
          const boardTrack = <T extends { dispose: () => void }>(r: T): T => {
            boardRes.push(r);
            return r;
          };
          const board = createBoardModel3D(boardId, maxAnisotropy, boardTrack);
          board.group.position.set(0, 0, 0);
          board.group.scale.setScalar(boardScale);
          if (board.group.userData.pinLabelsGroup) {
            (board.group.userData.pinLabelsGroup as THREE.Group).visible = showPinLabels;
          }
          holder.add(board.group);
          mountedDisposables.push(() => boardRes.forEach((d) => d.dispose()));

          // Register exact board header pin coordinates inside the open bottom cutout!
          const topLeft = ['GND_TOP', '13', '12', '11', '10', '9', '8'] as const;
          topLeft.forEach((pin, idx) => {
            const lx = -1.651 + (idx + 3) * PITCH;
            registerPin(
              `uno:${pin}`,
              pin === 'GND_TOP' ? 'Board GND (Top)' : `Board D${pin}`,
              toChassisLocal(spec, boardScale, [lx, UNO_SOCKET_TOP_Y, -2.28]),
              pin === 'GND_TOP' ? 0x94a3b8 : 0x38bdf8,
            );
          });
          const topRight = ['7', '6', '5', '4', '3', '2'] as const;
          topRight.forEach((pin, idx) => {
            const lx = 1.04 + idx * PITCH;
            registerPin(
              `uno:${pin}`,
              `Board D${pin}`,
              toChassisLocal(spec, boardScale, [lx, UNO_SOCKET_TOP_Y, -2.28]),
              0x38bdf8,
            );
          });
          const pwrPins: Array<[string, number, string, number]> = [
            ['3.3V', -0.88 + 3 * PITCH, 'Board 3.3V', 0xf97316],
            ['5V', -0.88 + 4 * PITCH, 'Board 5V', 0xef4444],
            ['GND_BOT', -0.88 + 5 * PITCH, 'Board GND', 0x94a3b8],
            ['VIN', -0.88 + 7 * PITCH, 'Board VIN', 0xef4444],
          ];
          pwrPins.forEach(([pin, lx, lbl, col]) => {
            registerPin(
              `uno:${pin}`,
              lbl,
              toChassisLocal(spec, boardScale, [lx, UNO_SOCKET_TOP_Y, 2.28]),
              col,
            );
          });
          const analogPins = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const;
          analogPins.forEach((pin, idx) => {
            const lx = 1.3 + idx * PITCH;
            registerPin(
              `uno:${pin}`,
              `Board ${pin}`,
              toChassisLocal(spec, boardScale, [lx, UNO_SOCKET_TOP_Y, 2.28]),
              0xf59e0b,
            );
          });
        } else if (part.kind === 'l298n') {
          const s = 0.48;
          const h = createL298N3D({
            worldPos: new THREE.Vector3(0, 0, 0),
            maxAnisotropy,
            customId: part.id,
            skipSocketRegistration: true,
          });
          h.group.scale.setScalar(s);
          holder.add(h.group);
          mountedDisposables.push(() => h.dispose());

          const l298nPins: Array<[string, string, [number, number, number], number]> = [
            ['v12', 'L298N +12V', [-0.92, 0.72, 1.3], 0xef4444],
            ['gnd', 'L298N GND', [-0.62, 0.72, 1.3], 0x94a3b8],
            ['v5', 'L298N +5V', [-0.32, 0.72, 1.3], 0xf97316],
            ['ena', 'L298N ENA (L-PWM)', [0.08, 0.7, 1.32], 0x22d3ee],
            ['in1', 'L298N IN1 (L-Dir A)', [0.08 + PITCH, 0.7, 1.32], 0x38bdf8],
            ['in2', 'L298N IN2 (L-Dir B)', [0.08 + PITCH * 2, 0.7, 1.32], 0x38bdf8],
            ['in3', 'L298N IN3 (R-Dir A)', [0.08 + PITCH * 3, 0.7, 1.32], 0xa855f7],
            ['in4', 'L298N IN4 (R-Dir B)', [0.08 + PITCH * 4, 0.7, 1.32], 0xa855f7],
            ['enb', 'L298N ENB (R-PWM)', [0.08 + PITCH * 5, 0.7, 1.32], 0x22d3ee],
            ['out1', 'L298N OUT1 (Left +)', [-1.3, 0.72, -0.42], 0xfacc15],
            ['out2', 'L298N OUT2 (Left -)', [-1.3, 0.72, 0.14], 0xfacc15],
            ['out3', 'L298N OUT3 (Right +)', [1.3, 0.72, -0.42], 0xfacc15],
            ['out4', 'L298N OUT4 (Right -)', [1.3, 0.72, 0.14], 0xfacc15],
          ];
          l298nPins.forEach(([suffix, lbl, coords, col]) => {
            registerPin(
              `offboard:${part.id}:${suffix}`,
              lbl,
              toChassisLocal(spec, s, coords),
              col,
            );
          });
        } else if (part.kind === 'dcmotor') {
          const s = 0.52;
          const h = createBoGearedMotor3D({
            dirPin: 0,
            pwmPin: 0,
            worldPos: new THREE.Vector3(0, 0, 0),
            maxAnisotropy,
            customId: part.id,
            skipSocketRegistration: true,
          });
          h.group.scale.setScalar(s);
          holder.add(h.group);
          mountedDisposables.push(() => h.dispose());

          const sideLbl = part.chassisSocketId === 'mount_motor_left' ? 'Left Motor' : 'Right Motor';
          registerPin(
            `offboard:${part.id}:pwm`,
            `${sideLbl} M+ (Red)`,
            toChassisLocal(spec, s, [0.0, 0.48, 0.92]),
            0xef4444,
          );
          registerPin(
            `offboard:${part.id}:gnd`,
            `${sideLbl} M- (Black)`,
            toChassisLocal(spec, s, [0.32, 0.48, 0.92]),
            0x94a3b8,
          );
        } else if (
          part.kind === 'lipo_battery' ||
          part.kind === 'battery9v' ||
          part.kind === 'battery_aa'
        ) {
          const s = 0.52;
          const h = createLipoBatteryPack3D({
            worldPos: new THREE.Vector3(0, 0, 0),
            maxAnisotropy,
            customId: part.id,
            skipSocketRegistration: true,
          });
          h.group.scale.setScalar(s);
          holder.add(h.group);
          mountedDisposables.push(() => h.dispose());

          registerPin(
            `offboard:${part.id}:pos`,
            'Battery +V (Red)',
            toChassisLocal(spec, s, [-0.36, 0.4, 1.08]),
            0xef4444,
          );
          registerPin(
            `offboard:${part.id}:neg`,
            'Battery GND (Black)',
            toChassisLocal(spec, s, [0.36, 0.4, 1.08]),
            0x94a3b8,
          );
        } else if (part.kind === 'ultrasonic') {
          const s = 0.75;
          const h = createUpgradedUltrasonic3D({
            trigPin: 11,
            echoPin: 12,
            worldPos: new THREE.Vector3(0, 0, 0),
            freestanding: true,
            maxAnisotropy,
            customId: part.id,
            skipSocketRegistration: true,
            hideTargetTrack: true,
          });
          h.group.scale.setScalar(s);
          holder.add(h.group);
          mountedDisposables.push(() => h.dispose());

          // Register pins on the inboard rear breakout header behind the CNC bracket
          // so sonar wires never cross over the front transducers!
          const usPins: Array<[string, string, number, number]> = [
            ['vcc', 'HC-SR04 VCC (+5V)', 1.5 * PITCH * 0.78, 0xef4444],
            ['trig', 'HC-SR04 TRIG', 0.5 * PITCH * 0.78, 0x38bdf8],
            ['echo', 'HC-SR04 ECHO', -0.5 * PITCH * 0.78, 0xa855f7],
            ['gnd', 'HC-SR04 GND', -1.5 * PITCH * 0.78, 0x94a3b8],
          ];
          usPins.forEach(([suffix, lbl, bx, col]) => {
            registerPin(
              `offboard:${part.id}:${suffix}`,
              lbl,
              new THREE.Vector3(bx, CHASSIS_DECK_Y + 0.27, -2.18),
              col,
            );
          });
        }

        mountedPartsGroup.add(holder);
      }

      // Route every wire connecting chassis-mounted components along clean side channels
      // in chassis-local space so they ride rigidly with zero clipping or lag in Drive Mode!
      wires.forEach((w, idx) => {
        const a = endpointMap.get(w.fromSocketId);
        const b = endpointMap.get(w.toSocketId);
        if (!a || !b) return;
        const lw = buildChassisLocalWireMesh({
          fromLocal: a,
          toLocal: b,
          color: w.color,
          laneIndex: idx,
          xrayMode,
        });
        // Add an invisible hit tube so clicking with the Delete (X) tool unplugs chassis wires!
        const hitTube = new THREE.Mesh(
          new THREE.TubeGeometry(lw.curve, 24, 0.085, 8, false),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hitTube.userData = {
          interactiveType: 'student_wire',
          wireId: w.id,
          partLabel: w.label ?? `${w.fromSocketId} → ${w.toSocketId}`,
          labelWorldPos: a.clone().lerp(b, 0.5),
        };
        lw.group.add(hitTube);
        localWiresGroup.add(lw.group);
        localWireHandles.push({
          wireId: w.id,
          hitMesh: hitTube,
          setXRayMode: lw.setXRayMode,
          dispose: () => {
            hitTube.geometry.dispose();
            (hitTube.material as THREE.Material).dispose();
            lw.dispose();
          },
        });
      });

      upgradeHardwareGroupPbrAndShadows(mountedPartsGroup);
    },
    setXRayMode: (enabled) => {
      localWireHandles.forEach((w) => w.setXRayMode(enabled));
    },
    dispose: () => {
      clearMounted();
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Unwired 2WD Rover Hardware Kit (mounts all 6 compatible chassis components cleanly with ZERO wires,
 * so students wire every jumper manually and write their own robot code!).
 */
export function createUnwiredRoverKitPreset(): {
  parts: StudentPart[];
  wires: StudentWire[];
} {
  const { parts } = createStarterRoverPreset();
  return { parts, wires: [] };
}

/**
 * Complete 2WD Rover Hardware Preset (pre-mounted & pre-wired hardware — driven strictly by the
 * student's own Blockly/Arduino code on pins D5–D10 & ultrasonic D11/D12, never auto-driving!).
 */
export function createStarterRoverPreset(): {
  parts: StudentPart[];
  wires: StudentWire[];
} {
  const arduinoId = 'rover-arduino';
  const driverId = 'rover-l298n';
  const leftMotorId = 'rover-motor-left';
  const rightMotorId = 'rover-motor-right';
  const batteryId = 'rover-lipo';
  const sonarId = 'rover-ultrasonic';

  const parts: StudentPart[] = [
    {
      id: arduinoId,
      kind: 'arduino',
      mountType: 'freestanding',
      placementMode: 'chassis',
      chassisSocketId: 'mount_arduino_top',
      socketIds: [],
      worldPos: { x: -4.5, y: 0, z: 0 },
    },
    {
      id: driverId,
      kind: 'l298n',
      mountType: 'freestanding',
      placementMode: 'chassis',
      chassisSocketId: 'mount_driver',
      socketIds: [
        `offboard:${driverId}:v12`,
        `offboard:${driverId}:gnd`,
        `offboard:${driverId}:v5`,
        `offboard:${driverId}:ena`,
        `offboard:${driverId}:in1`,
        `offboard:${driverId}:in2`,
        `offboard:${driverId}:in3`,
        `offboard:${driverId}:in4`,
        `offboard:${driverId}:enb`,
        `offboard:${driverId}:out1`,
        `offboard:${driverId}:out2`,
        `offboard:${driverId}:out3`,
        `offboard:${driverId}:out4`,
      ],
      worldPos: { x: 2.3, y: 0, z: -0.6 },
    },
    {
      id: leftMotorId,
      kind: 'dcmotor',
      mountType: 'freestanding',
      placementMode: 'chassis',
      chassisSocketId: 'mount_motor_left',
      socketIds: [
        `offboard:${leftMotorId}:dir`,
        `offboard:${leftMotorId}:pwm`,
        `offboard:${leftMotorId}:gnd`,
      ],
      worldPos: { x: 6.4, y: 0, z: -2.0 },
    },
    {
      id: rightMotorId,
      kind: 'dcmotor',
      mountType: 'freestanding',
      placementMode: 'chassis',
      chassisSocketId: 'mount_motor_right',
      socketIds: [
        `offboard:${rightMotorId}:dir`,
        `offboard:${rightMotorId}:pwm`,
        `offboard:${rightMotorId}:gnd`,
      ],
      worldPos: { x: 6.4, y: 0, z: 1.8 },
    },
    {
      id: batteryId,
      kind: 'lipo_battery',
      mountType: 'freestanding',
      placementMode: 'chassis',
      chassisSocketId: 'mount_battery',
      socketIds: [`offboard:${batteryId}:pos`, `offboard:${batteryId}:neg`],
      worldPos: { x: 2.0, y: 0, z: 3.4 },
    },
    {
      id: sonarId,
      kind: 'ultrasonic',
      mountType: 'hybrid',
      placementMode: 'chassis',
      chassisSocketId: 'mount_front_ultrasonic',
      socketIds: [
        `offboard:${sonarId}:vcc`,
        `offboard:${sonarId}:trig`,
        `offboard:${sonarId}:echo`,
        `offboard:${sonarId}:gnd`,
      ],
      worldPos: { x: 2.3, y: 0, z: -3.8 },
    },
  ];

  const wires: StudentWire[] = [
    // LiPo Power -> L298N + Common Ground with Arduino
    { id: 'rw-pwr-pos', fromSocketId: `offboard:${batteryId}:pos`, toSocketId: `offboard:${driverId}:v12`, color: '#A33838', label: 'LiPo +7.4V → L298N 12V' },
    { id: 'rw-pwr-gnd', fromSocketId: `offboard:${batteryId}:neg`, toSocketId: `offboard:${driverId}:gnd`, color: '#232A34', label: 'LiPo GND → L298N GND' },
    { id: 'rw-com-gnd', fromSocketId: 'uno:GND_BOT', toSocketId: `offboard:${driverId}:gnd`, color: '#232A34', label: 'Board GND → L298N GND' },
    // Arduino Logic -> L298N H-Bridge Control (D5=ENA, D6=IN1, D7=IN2, D8=IN3, D9=IN4, D10=ENB)
    { id: 'rw-ena', fromSocketId: 'uno:5', toSocketId: `offboard:${driverId}:ena`, color: '#C48A2D', label: 'D5 → L298N ENA' },
    { id: 'rw-in1', fromSocketId: 'uno:6', toSocketId: `offboard:${driverId}:in1`, color: '#2E7D50', label: 'D6 → L298N IN1' },
    { id: 'rw-in2', fromSocketId: 'uno:7', toSocketId: `offboard:${driverId}:in2`, color: '#33659E', label: 'D7 → L298N IN2' },
    { id: 'rw-in3', fromSocketId: 'uno:8', toSocketId: `offboard:${driverId}:in3`, color: '#6E499E', label: 'D8 → L298N IN3' },
    { id: 'rw-in4', fromSocketId: 'uno:9', toSocketId: `offboard:${driverId}:in4`, color: '#C48A2D', label: 'D9 → L298N IN4' },
    { id: 'rw-enb', fromSocketId: 'uno:10', toSocketId: `offboard:${driverId}:enb`, color: '#2E7D50', label: 'D10 → L298N ENB' },
    // L298N Outputs -> Left & Right Yellow BO Motors
    { id: 'rw-ml-1', fromSocketId: `offboard:${driverId}:out1`, toSocketId: `offboard:${leftMotorId}:pwm`, color: '#A33838', label: 'L298N OUT1 → Left Motor +' },
    { id: 'rw-ml-2', fromSocketId: `offboard:${driverId}:out2`, toSocketId: `offboard:${leftMotorId}:gnd`, color: '#232A34', label: 'L298N OUT2 → Left Motor -' },
    { id: 'rw-mr-1', fromSocketId: `offboard:${driverId}:out3`, toSocketId: `offboard:${rightMotorId}:pwm`, color: '#A33838', label: 'L298N OUT3 → Right Motor +' },
    { id: 'rw-mr-2', fromSocketId: `offboard:${driverId}:out4`, toSocketId: `offboard:${rightMotorId}:gnd`, color: '#232A34', label: 'L298N OUT4 → Right Motor -' },
    // Front HC-SR04 Ultrasonic Sensor -> Arduino 5V, D11 (TRIG), D12 (ECHO), GND
    { id: 'rw-us-vcc', fromSocketId: 'uno:5V', toSocketId: `offboard:${sonarId}:vcc`, color: '#A33838', label: 'Board 5V → HC-SR04 VCC' },
    { id: 'rw-us-trig', fromSocketId: 'uno:11', toSocketId: `offboard:${sonarId}:trig`, color: '#33659E', label: 'D11 → HC-SR04 TRIG' },
    { id: 'rw-us-echo', fromSocketId: 'uno:12', toSocketId: `offboard:${sonarId}:echo`, color: '#6E499E', label: 'D12 → HC-SR04 ECHO' },
    { id: 'rw-us-gnd', fromSocketId: 'uno:GND_TOP', toSocketId: `offboard:${sonarId}:gnd`, color: '#232A34', label: 'Board GND → HC-SR04 GND' },
  ];

  return { parts, wires };
}
