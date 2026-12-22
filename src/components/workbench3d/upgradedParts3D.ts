import * as THREE from 'three';
import type { AnalogPinName, OledDrawCommand } from '../../arduino/types';
import {
  createBeveledFaceGroup,
  createBeveledPcbGeometry,
  createBoardPbrMaterialKit,
  createBrushedMetalMaps,
  createKnurledMaps,
  createStippleMaps,
  createSynchronizedPcbMaps,
  roundedBox,
} from './pcbDetailKit';
import { BB_TOP_Y, getSocketCoord, PITCH, registerOffboardSocket } from './socketRegistry';
import { createContactShadowTexture } from './workbenchScene';
import type {
  Potentiometer3DHandle,
  Servo3DHandle,
  Ultrasonic3DHandle,
} from './parts3D';
import type { DcFan3DHandle, Oled3DHandle } from './extraParts3D';

export interface L298N3DHandle {
  kind: 'l298n';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (powered: boolean, active: boolean, delta: number) => void;
  dispose: () => void;
}

export interface LipoBattery3DHandle {
  kind: 'lipo_battery';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (supplying: boolean, shorted: boolean, delta: number) => void;
  dispose: () => void;
}

function createWovenMeshTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, size, size);

  // Fine woven metallic transducer grille
  const step = 12;
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i - 1, 0);
    ctx.lineTo(i - 1, size);
    ctx.stroke();
  }

  // Subtle concentric piezo element beneath grille
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
  grad.addColorStop(0, 'rgba(226, 232, 240, 0.25)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function addSiliconeLeadWire(params: {
  group: THREE.Group;
  points: THREE.Vector3[];
  colorHex: number;
  radius?: number;
  track: <T extends { dispose: () => void }>(res: T) => T;
  addMaleJumperPin?: boolean;
}): void {
  const { group, points, colorHex, track } = params;
  const radius = params.radius ?? 0.036;
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = track(new THREE.TubeGeometry(curve, 24, radius, 12, false));
  const mat = track(
    new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  group.add(mesh);

  if (params.addMaleJumperPin) {
    const end = points[points.length - 1];
    const bootMat = track(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.58 }));
    const pinMat = track(
      new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.9, roughness: 0.22 }),
    );
    const boot = new THREE.Mesh(track(roundedBox(0.14, 0.22, 0.14)), bootMat);
    boot.position.set(end.x, end.y + 0.06, end.z);
    boot.castShadow = true;
    const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.02, 0.15, 10)), pinMat);
    pin.position.set(end.x, end.y + 0.21, end.z);
    group.add(boot, pin);
  }
}

/**
 * 1. Studio-Grade Yellow BO DC Geared Motor:
 *    - Yellow ribbed ABS gearbox housing (stipple PBR)
 *    - Brushed aluminum cylindrical motor can with end-bell vent slots
 *    - White dual-flat D-shaft rotating live on both sides
 *    - Mounting screw holes
 *    - Two brass solder-lug terminals with realistic red & black silicone lead wires
 *      terminating in male jumper pins + exact offboard socket anchors
 */
export function createBoGearedMotor3D(params: {
  dirPin: number;
  pwmPin: number;
  worldPos: THREE.Vector3;
  maxAnisotropy?: number;
  customId?: string;
  skipSocketRegistration?: boolean;
}): DcFan3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.2, 2.2)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  const stipple = createStippleMaps(aniso, track, 3);
  const brushed = createBrushedMetalMaps(aniso, track, { baseHex: '#D8E0EA', contrast: 1.1 });

  const yellowAbsMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2a246,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.012,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const yellowDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xab8d3b,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const brushedCanMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.014,
      roughnessMap: brushed.roughnessMap,
      roughness: 0.3,
      metalness: 0.9,
      envMapIntensity: 1.35,
    }),
  );
  const whiteShaftMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38, metalness: 0.04 }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdda438, metalness: 0.9, roughness: 0.24 }),
  );
  const darkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.65, metalness: 0.06 }),
  );

  // Main Yellow ABS Gearbox Body (resting flush on y = 0)
  const gearMain = new THREE.Mesh(track(roundedBox(1.48, 0.88, 0.96)), yellowAbsMat);
  gearMain.position.set(-0.22, 0.44, 0);
  gearMain.castShadow = true;
  gearMain.receiveShadow = true;
  group.add(gearMain);

  // Rounded front gear-train nose
  const gearNose = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.44, 0.44, 0.94, 24)).rotateX(Math.PI / 2),
    yellowAbsMat,
  );
  gearNose.position.set(-0.92, 0.44, 0);
  gearNose.castShadow = true;
  group.add(gearNose);

  // Structural ABS reinforcement ribs along gearbox shell
  const ribGeo = track(roundedBox(0.08, 0.9, 1.02));
  [-0.7, -0.35, 0.02, 0.36].forEach((rx) => {
    const rib = new THREE.Mesh(ribGeo, yellowDarkMat);
    rib.position.set(rx, 0.44, 0);
    group.add(rib);
  });

  // Mounting screw bosses, stainless M3 screw heads & rear hex nuts
  const holeGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 1.04, 14)).rotateX(Math.PI / 2);
  const boltHeadGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14)).rotateX(Math.PI / 2);
  const hexNutGeo = track(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 6)).rotateX(Math.PI / 2);
  [
    [-0.18, 0.72],
    [-0.18, 0.16],
  ].forEach(([hx, hy]) => {
    const hole = new THREE.Mesh(holeGeo, darkMat);
    hole.position.set(hx, hy, 0);
    const head = new THREE.Mesh(boltHeadGeo, brushedCanMat);
    head.position.set(hx, hy, 0.51);
    const nut = new THREE.Mesh(hexNutGeo, brassMat);
    nut.position.set(hx, hy, -0.51);
    group.add(hole, head, nut);
  });

  // Gearbox casing seam groove & 4 recessed micro-screws on the front cover
  const seamLine = new THREE.Mesh(track(roundedBox(1.5, 0.025, 0.99)), darkMat);
  seamLine.position.set(-0.22, 0.44, 0);
  group.add(seamLine);

  // White molded retention strap clamping the brushed metal 130-size DC motor can
  const strap = new THREE.Mesh(track(roundedBox(0.18, 0.82, 0.98)), whiteShaftMat);
  strap.position.set(0.66, 0.44, 0);
  strap.castShadow = true;
  group.add(strap);

  // Brushed-aluminum cylindrical DC motor can extending along +X with crimped cooling slots
  const canGeo = track(new THREE.CylinderGeometry(0.38, 0.38, 0.96, 28)).rotateZ(Math.PI / 2);
  const motorCan = new THREE.Mesh(canGeo, brushedCanMat);
  motorCan.position.set(0.95, 0.44, 0);
  motorCan.castShadow = true;
  motorCan.receiveShadow = true;
  group.add(motorCan);

  // Machined ventilation slot recesses on motor can
  const ventGeo = track(roundedBox(0.28, 0.05, 0.79));
  [0.62, 0.26].forEach((vy) => {
    const vent = new THREE.Mesh(ventGeo, darkMat);
    vent.position.set(1.06, vy, 0);
    group.add(vent);
  });

  // Black nylon rear end-bell cap with brass bearing boss
  const endBell = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.37, 0.37, 0.16, 24)).rotateZ(Math.PI / 2),
    darkMat,
  );
  endBell.position.set(1.46, 0.44, 0);
  endBell.castShadow = true;
  group.add(endBell);

  const bearingBoss = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 16)).rotateZ(Math.PI / 2),
    brassMat,
  );
  bearingBoss.position.set(1.56, 0.44, 0);
  group.add(bearingBoss);

  // TWO Brass Solder-Lug Terminals with crimp eyelets protruding from rear motor end-bell
  const lugGeo = track(roundedBox(0.24, 0.08, 0.032));
  const eyeletGeo = track(new THREE.TorusGeometry(0.032, 0.012, 8, 14));
  const lugPos = new THREE.Mesh(lugGeo, brassMat);
  lugPos.position.set(1.62, 0.56, 0.18);
  const eyePos = new THREE.Mesh(eyeletGeo, brassMat);
  eyePos.position.set(1.72, 0.56, 0.18);
  const lugNeg = new THREE.Mesh(lugGeo, brassMat);
  lugNeg.position.set(1.62, 0.32, -0.18);
  const eyeNeg = new THREE.Mesh(eyeletGeo, brassMat);
  eyeNeg.position.set(1.72, 0.32, -0.18);
  group.add(lugPos, eyePos, lugNeg, eyeNeg);

  // Rotating White Dual-Flat D-Shaft protruding from BOTH sides of the gearbox
  const shaftGroup = new THREE.Group();
  shaftGroup.position.set(-0.92, 0.44, 0);
  group.add(shaftGroup);

  const shaftCore = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.145, 0.145, 1.56, 20)).rotateX(Math.PI / 2),
    whiteShaftMat,
  );
  shaftCore.castShadow = true;
  shaftGroup.add(shaftCore);

  // Machined flat keyways on both protruding ends so rotation is unmistakable
  const flatBarGeo = track(roundedBox(0.31, 0.06, 0.32));
  [-0.64, 0.64].forEach((sz) => {
    const flat = new THREE.Mesh(flatBarGeo, yellowDarkMat);
    flat.position.set(0, 0, sz);
    shaftGroup.add(flat);
  });

  // Compact terminal dock at front (+Z) with crisp DIR · M+ · M- silkscreen plate
  const dockX = 0.0;
  const dockZ = 0.92;
  const dock = new THREE.Mesh(track(roundedBox(1.12, 0.22, 0.34)), darkMat);
  dock.position.set(dockX, 0.11, dockZ);
  dock.castShadow = true;
  group.add(dock);

  const dockCanvas = document.createElement('canvas');
  dockCanvas.width = 256;
  dockCanvas.height = 64;
  const dCtx = dockCanvas.getContext('2d')!;
  dCtx.fillStyle = '#11161F';
  dCtx.fillRect(0, 0, 256, 64);
  dCtx.font = '800 22px "JetBrains Mono", monospace';
  dCtx.textAlign = 'center';
  dCtx.textBaseline = 'middle';
  dCtx.fillStyle = '#FBBF24';
  dCtx.fillText('DIR', 48, 34);
  dCtx.fillStyle = '#F87171';
  dCtx.fillText('M+', 128, 34);
  dCtx.fillStyle = '#94A3B8';
  dCtx.fillText('M-', 208, 34);
  const dockLabelTex = track(new THREE.CanvasTexture(dockCanvas));
  dockLabelTex.colorSpace = THREE.SRGBColorSpace;
  dockLabelTex.anisotropy = aniso;
  const dockFrontPlate = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.06, 0.18)),
    track(new THREE.MeshStandardMaterial({ map: dockLabelTex, roughness: 0.45 })),
  );
  dockFrontPlate.position.set(dockX, 0.11, dockZ + 0.172);
  group.add(dockFrontPlate);

  // Silicone Red (+) and Black (-) lead wires sweeping cleanly from brass solder lugs to jumper pins
  addSiliconeLeadWire({
    group,
    points: [
      new THREE.Vector3(1.68, 0.56, 0.18),
      new THREE.Vector3(1.82, 0.52, 0.65),
      new THREE.Vector3(0.95, 0.3, 1.02),
      new THREE.Vector3(0.0, 0.24, dockZ),
    ],
    colorHex: 0xa13b39,
    track,
    addMaleJumperPin: true,
  });

  addSiliconeLeadWire({
    group,
    points: [
      new THREE.Vector3(1.68, 0.32, -0.18),
      new THREE.Vector3(1.75, 0.28, 0.38),
      new THREE.Vector3(1.05, 0.22, 0.88),
      new THREE.Vector3(0.32, 0.24, dockZ),
    ],
    colorHex: 0x242b35,
    track,
    addMaleJumperPin: true,
  });

  // Optional DIR control pin marker (leftmost dock slot) so both 3-wire MCU mode & 2-wire L298N mode work!
  const collarGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12));
  const pinSpecs = [
    { dx: -0.32, col: 0xb5893e, suffix: 'dir' },
    { dx: 0.0, col: 0xa13b39, suffix: 'pwm' },
    { dx: 0.32, col: 0x475569, suffix: 'gnd' },
  ];
  const prefix = params.customId ? `offboard:${params.customId}` : `offboard:motor_${params.dirPin}`;
  pinSpecs.forEach(({ dx, col, suffix }) => {
    const cMesh = new THREE.Mesh(
      collarGeo,
      track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })),
    );
    cMesh.position.set(dockX + dx, 0.24, dockZ);
    group.add(cMesh);
    if (!params.skipSocketRegistration) {
      registerOffboardSocket(
        `${prefix}:${suffix}`,
        new THREE.Vector3(params.worldPos.x + dockX + dx, 0.34, params.worldPos.z + dockZ),
      );
    }
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.0, 1.15, 2.0)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0.18, 0.56, 0.22);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId
      ? 'Yellow BO Geared Motor (DIR · M+/PWM · M-/GND)'
      : `Yellow BO Geared Motor (D${params.dirPin}/D${params.pwmPin})`,
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.25, params.worldPos.z),
  };
  group.add(labelHitMesh);

  let spinAngle = 0;

  return {
    kind: 'dcmotor',
    dirPin: params.dirPin,
    pwmPin: params.pwmPin,
    group,
    labelHitMesh,
    update: (speedNorm, forward, delta) => {
      const clamped = Math.max(0, Math.min(1, speedNorm));
      const dirSign = forward ? 1 : -1;
      spinAngle += clamped * dirSign * delta * 18;
      shaftGroup.rotation.z = spinAngle;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 2. Studio-Grade L298N Dual H-Bridge Motor Driver Module:
 *    - Matte Red FR4 PCB with synchronized silkscreen & copper traces
 *    - Tall black extruded aluminum finned heatsink + Multiwatt-15 L298N IC
 *    - Blue 2-pin/3-pin screw terminals (OUT1-OUT4, 12V, GND, 5V) with brass recessed screws
 *    - 6-pin gold male header (ENA, IN1, IN2, IN3, IN4, ENB) + onboard power LED & electrolytic caps
 */
export function createL298N3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy?: number;
  customId?: string;
  skipSocketRegistration?: boolean;
}): L298N3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;
  const kit = createBoardPbrMaterialKit(aniso, track);

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.6, 3.6)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  const W = 3.1;
  const D = 3.1;
  const pcbThick = 0.16;
  const pcbY = 0.08 + pcbThick; // top surface = 0.24

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: W,
    depthCm: D,
    texWidth: 1024,
    texHeight: 1024,
    maxAnisotropy: aniso,
    track,
    maskColors: ['#7A2B2F', '#682226', '#581C20'],
    traceOutlineColor: '#3A1114',
    traceColor: '#8F383C',
    pourColor: 'rgba(143, 56, 60, 0.16)',
    grooveColor: '#3A1114',
    grooveHighlightColor: 'rgba(220, 175, 175, 0.14)',
    drawBoardDetail: (_aCtx, _bCtx, _rCtx, h) => {
      h.drawCopperPour(-1.3, -1.3, 2.6, 2.6);
      // Traces from logic header to L298N IC
      for (let i = 0; i < 6; i++) {
        const tx = 0.08 + i * PITCH;
        h.drawTrace([
          [tx, 1.32],
          [tx, 0.65],
          [-0.25 + i * 0.12, 0.15],
        ]);
      }
      // Heavy power traces to OUT1..OUT4
      h.drawTrace([[-1.3, -0.42], [-0.55, -0.42], [-0.35, -0.1]], 0.06);
      h.drawTrace([[-1.3, 0.14], [-0.55, 0.14], [-0.35, 0.08]], 0.06);
      h.drawTrace([[1.3, -0.42], [0.55, -0.42], [0.35, -0.1]], 0.06);
      h.drawTrace([[1.3, 0.14], [0.55, 0.14], [0.35, 0.08]], 0.06);

      // Silkscreen labels
      h.drawSilkText('L298N', 0, -1.25, 0.22, { color: '#FFFFFF' });
      h.drawSilkText('MOTOR DRIVER', 0, -1.0, 0.11, { color: '#FEE2E2' });
      h.drawSilkText('OUT1', -0.9, -0.42, 0.1, { align: 'left' });
      h.drawSilkText('OUT2', -0.9, 0.14, 0.1, { align: 'left' });
      h.drawSilkText('OUT3', 0.9, -0.42, 0.1, { align: 'right' });
      h.drawSilkText('OUT4', 0.9, 0.14, 0.1, { align: 'right' });
      h.drawSilkText('12V', -0.92, 0.92, 0.1);
      h.drawSilkText('GND', -0.62, 0.92, 0.1);
      h.drawSilkText('5V', -0.32, 0.92, 0.1);
      const logicNames = ['ENA', 'IN1', 'IN2', 'IN3', 'IN4', 'ENB'];
      logicNames.forEach((lbl, idx) => {
        h.drawSilkText(lbl, 0.08 + idx * PITCH, 0.94, 0.08, { rotate: -Math.PI / 2 });
      });

      // Corner mounting hole pads
      [
        [-1.34, -1.34],
        [1.34, -1.34],
        [-1.34, 1.34],
        [1.34, 1.34],
      ].forEach(([vx, vz]) => h.drawVia(vx, vz, 0.13, 0.07));
    },
  });

  const pcbSideMat = track(
    new THREE.MeshStandardMaterial({ color: 0x581c20, roughness: 0.78, metalness: 0.04 }),
  );
  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.016,
      roughnessMap: pcbMaps.roughnessMap,
      metalnessMap: pcbMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(W, D, pcbThick, 0.09, 0.016)),
    [pcbTopMat, pcbSideMat],
  );
  pcb.position.set(0, 0.08, 0);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4 rubber standoff feet so PCB rests cleanly at y = 0
  const footGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12));
  [
    [-1.34, -1.34],
    [1.34, -1.34],
    [-1.34, 1.34],
    [1.34, 1.34],
  ].forEach(([fx, fz]) => {
    const f = new THREE.Mesh(footGeo, kit.blackPlastic);
    f.position.set(fx, 0.04, fz);
    group.add(f);
  });

  // Large Black Extruded Finned Aluminum Heatsink
  const heatsinkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.34,
      metalness: 0.82,
      envMapIntensity: 1.25,
    }),
  );
  const hsSpine = new THREE.Mesh(track(roundedBox(1.48, 1.62, 0.24)), heatsinkMat);
  hsSpine.position.set(0, pcbY + 0.81, -0.45);
  hsSpine.castShadow = true;
  hsSpine.receiveShadow = true;
  group.add(hsSpine);

  const finGeo = track(roundedBox(0.1, 1.62, 0.72));
  for (let i = -3; i <= 3; i++) {
    const fin = new THREE.Mesh(finGeo, heatsinkMat);
    fin.position.set(i * 0.22, pcbY + 0.81, -0.76);
    fin.castShadow = true;
    group.add(fin);
  }

  // L298N Multiwatt-15 IC bolted against front face of heatsink with M3 stainless flange screw
  const icBody = new THREE.Mesh(track(roundedBox(1.24, 0.92, 0.24)), kit.blackEpoxy);
  icBody.position.set(0, pcbY + 0.68, -0.2);
  icBody.castShadow = true;
  group.add(icBody);

  const icTab = new THREE.Mesh(track(roundedBox(1.2, 0.34, 0.06)), kit.brushedSteel);
  icTab.position.set(0, pcbY + 1.24, -0.3);
  const icBolt = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 14)).rotateX(Math.PI / 2),
    kit.chromeMetal,
  );
  icBolt.position.set(0, pcbY + 1.24, -0.22);
  group.add(icTab, icBolt);

  // 15 bent metallic legs descending from IC into PCB
  const icPinGeo = track(roundedBox(0.036, 0.32, 0.04));
  for (let i = 0; i < 15; i++) {
    const px = -0.56 + i * 0.08;
    const p = new THREE.Mesh(icPinGeo, kit.chromeMetal);
    p.position.set(px, pcbY + 0.16, -0.14 + (i % 2 === 0 ? 0.06 : -0.02));
    group.add(p);
  }

  // Row of 8 iconic 1N4007 flyback protection diodes flanking the H-bridge outputs
  const diodeBodyGeo = track(roundedBox(0.14, 0.08, 0.24));
  const diodeBandGeo = track(roundedBox(0.145, 0.084, 0.05));
  [-0.92, -0.74, 0.74, 0.92].forEach((dx) => {
    [-0.58, 0.42].forEach((dz) => {
      const db = new THREE.Mesh(diodeBodyGeo, kit.blackEpoxy);
      db.position.set(dx, pcbY + 0.045, dz);
      const band = new THREE.Mesh(diodeBandGeo, kit.chromeMetal);
      band.position.set(dx, pcbY + 0.047, dz - 0.07);
      group.add(db, band);
    });
  });

  // Onboard 78M05 5V voltage regulator (SOT-223 package) + 5V enable jumper
  const regBody = new THREE.Mesh(track(roundedBox(0.32, 0.12, 0.28)), kit.blackEpoxy);
  regBody.position.set(-0.92, pcbY + 0.06, 0.78);
  const regTab = new THREE.Mesh(track(roundedBox(0.18, 0.04, 0.12)), kit.chromeMetal);
  regTab.position.set(-0.92, pcbY + 0.03, 0.62);
  group.add(regBody, regTab);

  // Twin Electrolytic Filtering Capacitors (220uF 35V) with brushed cross-scored aluminum tops
  const capCanMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.3 }),
  );
  const capStripeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.1 }),
  );
  [
    [-0.54, 0.46],
    [0.06, 0.46],
  ].forEach(([cx, cz]) => {
    const cBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 0.62, 18)), capCanMat);
    cBody.position.set(cx, pcbY + 0.31, cz);
    cBody.castShadow = true;
    const cTop = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 18)),
      kit.brushedSteel,
    );
    cTop.position.set(cx, pcbY + 0.625, cz);
    const cStripe = new THREE.Mesh(track(roundedBox(0.06, 0.56, 0.04)), capStripeMat);
    cStripe.position.set(cx, pcbY + 0.31, cz + 0.205);
    group.add(cBody, cTop, cStripe);
  });

  // Power indicator LED + SMD current-limiting resistor on board
  const pwrLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0,
      roughness: 0.25,
      toneMapped: false,
    }),
  );
  const pwrLed = new THREE.Mesh(track(roundedBox(0.14, 0.08, 0.1)), pwrLedMat);
  pwrLed.position.set(0.48, pcbY + 0.04, 0.72);
  group.add(pwrLed);

  // Blue Screw Terminal Blocks (OUT1/OUT2 left, OUT3/OUT4 right, 12V/GND/5V front-left)
  const blueTermMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f5880,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const screwGeo = track(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 12));
  const slotGeo = track(roundedBox(0.13, 0.02, 0.024));

  const addScrewBlock = (
    bx: number,
    bz: number,
    bw: number,
    bd: number,
    screwOffsets: Array<[number, number, string]>,
  ) => {
    const blk = new THREE.Mesh(track(roundedBox(bw, 0.44, bd)), blueTermMat);
    blk.position.set(bx, pcbY + 0.22, bz);
    blk.castShadow = true;
    blk.receiveShadow = true;
    group.add(blk);

    screwOffsets.forEach(([sx, sz, suffix]) => {
      const sc = new THREE.Mesh(screwGeo, kit.enigGold);
      sc.position.set(bx + sx, pcbY + 0.45, bz + sz);
      const sl = new THREE.Mesh(slotGeo, kit.recessDark);
      sl.position.set(bx + sx, pcbY + 0.472, bz + sz);
      group.add(sc, sl);

      if (!params.skipSocketRegistration) {
        const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:l298n';
        registerOffboardSocket(
          `${prefix}:${suffix}`,
          new THREE.Vector3(params.worldPos.x + bx + sx, pcbY + 0.46, params.worldPos.z + bz + sz),
        );
      }
    });
  };

  addScrewBlock(-1.26, -0.14, 0.52, 0.96, [
    [-0.04, -0.28, 'out1'],
    [-0.04, 0.28, 'out2'],
  ]);
  addScrewBlock(1.26, -0.14, 0.52, 0.96, [
    [0.04, -0.28, 'out3'],
    [0.04, 0.28, 'out4'],
  ]);
  addScrewBlock(-0.62, 1.24, 1.06, 0.52, [
    [-0.3, 0.06, 'v12'],
    [0, 0.06, 'gnd'],
    [0.3, 0.06, 'v5'],
  ]);

  // 6-Pin Male Gold Logic Header (ENA, IN1, IN2, IN3, IN4, ENB)
  const logicShroud = new THREE.Mesh(track(roundedBox(1.56, 0.16, 0.26)), kit.blackPlastic);
  logicShroud.position.set(0.715, pcbY + 0.08, 1.32);
  logicShroud.castShadow = true;
  group.add(logicShroud);

  const logicPinGeo = track(roundedBox(0.06, 0.42, 0.06));
  const logicSuffixes = ['ena', 'in1', 'in2', 'in3', 'in4', 'enb'];
  const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:l298n';
  logicSuffixes.forEach((suffix, idx) => {
    const px = 0.08 + idx * PITCH;
    const pin = new THREE.Mesh(logicPinGeo, kit.enigGold);
    pin.position.set(px, pcbY + 0.24, 1.32);
    pin.castShadow = true;
    group.add(pin);
    if (!params.skipSocketRegistration) {
      registerOffboardSocket(
        `${prefix}:${suffix}`,
        new THREE.Vector3(params.worldPos.x + px, pcbY + 0.44, params.worldPos.z + 1.32),
      );
    }
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.25, 1.95, 3.25)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.98, 0);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: 'L298N Dual H-Bridge Motor Driver',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 2.15, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'l298n',
    group,
    labelHitMesh,
    update: (powered, active, delta) => {
      const target = powered ? (active ? 3.2 : 1.8) : 0;
      pwrLedMat.emissiveIntensity = THREE.MathUtils.damp(
        pwrLedMat.emissiveIntensity,
        target,
        14,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 3. Studio-Grade 7.4V 2S LiPo Battery Pack (Metallic Shrink-Wrapped Cells + JST/DuPont Leads)
 */
export function createLipoBatteryPack3D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy?: number;
  customId?: string;
  skipSocketRegistration?: boolean;
}): LipoBattery3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.5, 2.3)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // Crisp top label texture
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#1B2838');
  grad.addColorStop(0.55, '#253C58');
  grad.addColorStop(1, '#2B4666');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#B89948';
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillStyle = '#141D28';
  ctx.font = '800 20px "JetBrains Mono", monospace';
  ctx.fillText('2S HIGH-DISCHARGE LiPo PACK', 18, 24);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '900 68px "Outfit", sans-serif';
  ctx.fillText('7.4V', 22, 128);
  ctx.fillStyle = '#9BB3CC';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText('2200mAh · 25C · 16.3Wh', 24, 178);
  ctx.fillStyle = '#B6C4D4';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('RED (+)  ·  BLACK (-)', 24, 224);

  const labelTex = track(new THREE.CanvasTexture(canvas));
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = aniso;

  const sideWrapMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x253c58,
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
    }),
  );
  const topWrapMat = track(
    new THREE.MeshPhysicalMaterial({
      map: labelTex,
      roughness: 0.38,
      metalness: 0.06,
      clearcoat: 0.3,
      clearcoatRoughness: 0.3,
    }),
  );

  // Twin stacked LiPo pouch cell pack
  const pack = createBeveledFaceGroup(
    3.15,
    0.96,
    1.72,
    sideWrapMat,
    topWrapMat,
    'top',
    track,
    0.11,
  );
  pack.position.set(0, 0.48, -0.14);
  group.add(pack);

  // Protective matte black rubber end-caps
  const capMat = track(new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.72 }));
  [-1.56, 1.56].forEach((cx) => {
    const cap = new THREE.Mesh(track(roundedBox(0.16, 1.0, 1.78)), capMat);
    cap.position.set(cx, 0.5, -0.14);
    cap.castShadow = true;
    group.add(cap);
  });

  // JST/DuPont terminal dock on front edge
  const dock = new THREE.Mesh(track(roundedBox(1.12, 0.26, 0.38)), capMat);
  dock.position.set(0, 0.13, 1.08);
  dock.castShadow = true;
  group.add(dock);

  addSiliconeLeadWire({
    group,
    points: [
      new THREE.Vector3(-0.62, 0.52, 0.7),
      new THREE.Vector3(-0.56, 0.42, 0.96),
      new THREE.Vector3(-0.36, 0.26, 1.08),
    ],
    colorHex: 0xa13b39,
    radius: 0.052,
    track,
  });
  addSiliconeLeadWire({
    group,
    points: [
      new THREE.Vector3(0.62, 0.52, 0.7),
      new THREE.Vector3(0.56, 0.42, 0.96),
      new THREE.Vector3(0.36, 0.26, 1.08),
    ],
    colorHex: 0x222831,
    radius: 0.052,
    track,
  });

  const posCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14)),
    track(new THREE.MeshStandardMaterial({ color: 0xa13b39, roughness: 0.76 })),
  );
  posCollar.position.set(-0.36, 0.28, 1.08);
  const negCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14)),
    track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.76 })),
  );
  negCollar.position.set(0.36, 0.28, 1.08);
  group.add(posCollar, negCollar);

  const ledMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x14532d,
      emissive: 0x22c55e,
      emissiveIntensity: 0,
      toneMapped: false,
    }),
  );
  const statusLed = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 12, 10)), ledMat);
  statusLed.position.set(0, 0.27, 1.08);
  group.add(statusLed);

  if (!params.skipSocketRegistration) {
    const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:lipo';
    registerOffboardSocket(
      `${prefix}:pos`,
      new THREE.Vector3(params.worldPos.x - 0.36, 0.32, params.worldPos.z + 1.08),
    );
    registerOffboardSocket(
      `${prefix}:neg`,
      new THREE.Vector3(params.worldPos.x + 0.36, 0.32, params.worldPos.z + 1.08),
    );
  }

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(3.4, 1.15, 2.3)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.56, 0.08);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: '7.4V 2S LiPo Battery Pack (+7.4V / GND)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.25, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'lipo_battery',
    group,
    labelHitMesh,
    update: (supplying, shorted, delta) => {
      ledMat.emissive.setHex(shorted ? 0xef4444 : 0x22c55e);
      ledMat.emissiveIntensity = THREE.MathUtils.damp(
        ledMat.emissiveIntensity,
        shorted ? 3.5 : supplying ? 2.1 : 0.25,
        14,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 4. Studio-Grade HC-SR04 Ultrasonic Sensor (Hybrid Breadboard OR Freestanding Desk Mount):
 *    - Matte Blue PCB with silkscreen labels (VCC, TRIG, ECHO, GND)
 *    - Twin brushed-aluminum cylindrical transducers with fine woven mesh grilles
 *    - Central metallic HC-49 crystal oscillator
 *    - Rear SMD ICs (LM324, MAX232, passives)
 *    - 4-pin bent 2.54mm male header (plugs into breadboard OR sits in freestanding cradle at y = 0)
 */
export function createUpgradedUltrasonic3D(params: {
  trigPin: number;
  echoPin: number;
  legSocketIds?: [string, string, string, string];
  worldPos?: THREE.Vector3;
  freestanding?: boolean;
  maxAnisotropy?: number;
  customId?: string;
  skipSocketRegistration?: boolean;
  hideTargetTrack?: boolean;
}): Ultrasonic3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;
  const kit = createBoardPbrMaterialKit(aniso, track);
  const brushed = createBrushedMetalMaps(aniso, track, { baseHex: '#DDE5EF', contrast: 1.1 });
  const meshTex = track(createWovenMeshTexture(aniso));

  const isFree = Boolean(params.freestanding || !params.legSocketIds);
  let cx = 0;
  let cz = 0;
  let baseY = BB_TOP_Y;
  let pinCoords: THREE.Vector3[] = [];

  if (isFree && params.worldPos) {
    cx = params.worldPos.x;
    cz = params.worldPos.z;
    baseY = 0;
    pinCoords = [-1.5, -0.5, 0.5, 1.5].map(
      (i) => new THREE.Vector3(cx + i * PITCH, 0.24, cz + 0.42),
    );
  } else if (params.legSocketIds) {
    pinCoords = params.legSocketIds.map((id) => getSocketCoord(id).pos.clone());
    cx = (pinCoords[0].x + pinCoords[3].x) / 2;
    cz = pinCoords[0].z;
    baseY = pinCoords[0].y;
  }

  const group = new THREE.Group();

  if (isFree) {
    // Contact shadow + compact acrylic tabletop stand when placed freestanding on desk
    const shadowTex = track(createContactShadowTexture());
    const shadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(2.7, 1.8)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.5,
        }),
      ),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(cx, 0.008, cz + 0.12);
    group.add(shadow);

    const cradle = new THREE.Mesh(
      track(roundedBox(2.18, 0.18, 0.92)),
      kit.darkCharcoal,
    );
    cradle.position.set(cx, 0.09, cz + 0.14);
    cradle.castShadow = true;
    cradle.receiveShadow = true;
    group.add(cradle);
  }

  // 4-pin bent 2.54mm male header pins
  const pinGeo = track(roundedBox(0.044, 0.24, 0.044));
  const pinNames = ['vcc', 'trig', 'echo', 'gnd'] as const;
  const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:ultrasonic';
  pinCoords.forEach((p, idx) => {
    const leg = new THREE.Mesh(pinGeo, kit.enigGold);
    leg.position.set(p.x, isFree ? 0.24 : baseY + 0.09, p.z);
    group.add(leg);

    if (isFree && !params.skipSocketRegistration) {
      registerOffboardSocket(`${prefix}:${pinNames[idx]}`, new THREE.Vector3(p.x, 0.3, p.z));
    }
  });

  // Black header shroud
  const headerBlock = new THREE.Mesh(
    track(roundedBox(1.06, 0.14, 0.22)),
    kit.blackPlastic,
  );
  headerBlock.position.set(cx, baseY + (isFree ? 0.2 : 0.16), isFree ? cz + 0.42 : cz);
  headerBlock.castShadow = true;
  group.add(headerBlock);

  // Upright Blue FR4 PCB with crisp silkscreen labels (VCC, TRIG, ECHO, GND + HC-SR04)
  const pcbW = 2.18;
  const pcbH = 1.12;
  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: pcbW,
    depthCm: pcbH,
    texWidth: 1024,
    texHeight: 512,
    maxAnisotropy: aniso,
    track,
    maskColors: ['#255275', '#1E4563', '#183852'],
    traceOutlineColor: '#102638',
    traceColor: '#366D91',
    pourColor: 'rgba(54, 109, 145, 0.16)',
    grooveColor: '#102638',
    grooveHighlightColor: 'rgba(148, 190, 218, 0.16)',
    drawBoardDetail: (_a, _b, _r, h) => {
      h.drawSilkText('HC-SR04', 0, -0.42, 0.14, { color: '#E2E8F0' });
      h.drawSilkText('T', -0.92, -0.38, 0.12, { color: '#CBD5E1' });
      h.drawSilkText('R', 0.92, -0.38, 0.12, { color: '#CBD5E1' });
      const labels = ['VCC', 'TRIG', 'ECHO', 'GND'];
      labels.forEach((lbl, idx) => {
        const lx = (-1.5 + idx) * PITCH;
        h.drawSilkText(lbl, lx, 0.4, 0.08, { color: '#E2E8F0' });
        h.drawVia(lx, 0.48, 0.055, 0.025);
      });
      [
        [-0.95, -0.44],
        [0.95, -0.44],
        [-0.95, 0.44],
        [0.95, 0.44],
      ].forEach(([vx, vz]) => h.drawVia(vx, vz, 0.08, 0.04));
    },
  });

  const pcbSideMat = track(
    new THREE.MeshStandardMaterial({ color: 0x183852, roughness: 0.78, metalness: 0.04 }),
  );
  const pcbFaceMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.014,
      roughnessMap: pcbMaps.roughnessMap,
      metalnessMap: pcbMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );

  const pcbCenterY = baseY + (isFree ? 0.78 : 0.74);
  const pcbMesh = createBeveledFaceGroup(
    pcbW,
    pcbH,
    0.12,
    pcbSideMat,
    pcbFaceMat,
    'front',
    track,
    0.025,
  );
  pcbMesh.position.set(cx, pcbCenterY, cz);
  group.add(pcbMesh);

  // Twin Brushed-Aluminum Cylindrical Transducers with Fine Woven Mesh Grilles
  const transducerCanMat = track(
    new THREE.MeshStandardMaterial({
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.014,
      roughnessMap: brushed.roughnessMap,
      roughness: 0.28,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
  );
  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      map: meshTex,
      roughness: 0.46,
      metalness: 0.72,
    }),
  );
  const canGeo = track(new THREE.CylinderGeometry(0.4, 0.4, 0.56, 28)).rotateX(Math.PI / 2);
  const lipGeo = track(new THREE.TorusGeometry(0.38, 0.032, 12, 28));
  const grilleGeo = track(new THREE.CylinderGeometry(0.35, 0.35, 0.03, 24)).rotateX(Math.PI / 2);

  [-0.56, 0.56].forEach((dx) => {
    const can = new THREE.Mesh(canGeo, transducerCanMat);
    can.position.set(cx + dx, pcbCenterY, cz + 0.32);
    can.castShadow = true;
    group.add(can);

    const lip = new THREE.Mesh(lipGeo, kit.chromeMetal);
    lip.position.set(cx + dx, pcbCenterY, cz + 0.6);
    group.add(lip);

    const grille = new THREE.Mesh(grilleGeo, grilleMat);
    grille.position.set(cx + dx, pcbCenterY, cz + 0.59);
    group.add(grille);
  });

  // Central Metallic HC-49 Crystal Oscillator (4.000 MHz) between the transducers
  const crystal = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 16)).rotateZ(Math.PI / 2),
    kit.chromeMetal,
  );
  crystal.position.set(cx, pcbCenterY + 0.22, cz + 0.14);
  crystal.castShadow = true;
  group.add(crystal);

  // Rear SMD ICs (MAX232, LM324, EM78P153) & SMD passive components on back of PCB
  const smdIcGeo = track(roundedBox(0.42, 0.22, 0.09));
  [-0.56, 0, 0.56].forEach((ix) => {
    const ic = new THREE.Mesh(smdIcGeo, kit.blackEpoxy);
    ic.position.set(cx + ix, pcbCenterY, cz - 0.09);
    group.add(ic);
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.24, 1.32, 0.92)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, pcbCenterY, cz + 0.24);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: 'HC-SR04 Ultrasonic Sensor (VCC·TRIG·ECHO·GND)',
    labelWorldPos: new THREE.Vector3(cx, pcbCenterY + 0.78, cz + 0.2),
  };
  group.add(labelHitMesh);

  // Draggable Obstacle Track (optional — hidden when mounted on robot chassis!)
  const railOriginZ = cz + 1.48;
  const railLength = 4.6;
  let targetHitMesh: THREE.Mesh;
  let targetGroup: THREE.Group | null = null;
  let blockMat: THREE.MeshStandardMaterial | null = null;
  let beamMat: THREE.MeshBasicMaterial | null = null;

  if (!params.hideTargetTrack) {
    const trackBase = new THREE.Mesh(
      track(roundedBox(0.95, 0.06, railLength)),
      track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })),
    );
    trackBase.position.set(cx, 0.03, railOriginZ + railLength / 2);
    trackBase.receiveShadow = true;
    group.add(trackBase);

    const railRod = new THREE.Mesh(
      track(roundedBox(0.14, 0.08, railLength - 0.3)),
      kit.chromeMetal,
    );
    railRod.position.set(cx, 0.08, railOriginZ + railLength / 2);
    group.add(railRod);

    beamMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const beamGeo = track(new THREE.ConeGeometry(0.84, 3.1, 20, 1, true));
    beamGeo.rotateX(-Math.PI / 2);
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(cx, pcbCenterY, cz + 2.15);
    group.add(beamMesh);

    targetGroup = new THREE.Group();
    targetGroup.position.set(cx, 0, railOriginZ + 1.4);
    group.add(targetGroup);

    blockMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xb87046,
        emissive: 0x000000,
        roughness: 0.82,
      }),
    );
    const targetBody = new THREE.Mesh(track(roundedBox(0.88, 1.35, 0.44)), blockMat);
    targetBody.position.y = 0.72;
    targetBody.castShadow = true;
    targetBody.receiveShadow = true;
    targetGroup.add(targetBody);

    const targetSlider = new THREE.Mesh(
      track(roundedBox(0.98, 0.14, 0.56)),
      kit.darkCharcoal,
    );
    targetSlider.position.y = 0.09;
    targetGroup.add(targetSlider);

    targetHitMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.15, 1.6, 0.75)),
      track(new THREE.MeshBasicMaterial({ visible: false })),
    );
    targetHitMesh.position.y = 0.8;
    targetHitMesh.userData = {
      interactiveType: 'ultrasonic_target',
      partLabel: 'Obstacle Target',
      labelWorldPos: targetGroup.position,
    };
    targetGroup.add(targetHitMesh);
  } else {
    targetHitMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.01, 0.01, 0.01)),
      track(new THREE.MeshBasicMaterial({ visible: false })),
    );
  }

  let currentZ = railOriginZ + 1.2;

  return {
    kind: 'ultrasonic',
    trigPin: params.trigPin,
    echoPin: params.echoPin,
    group,
    targetHitMesh,
    labelHitMesh,
    railOriginZ,
    railLength,
    update: (distanceCm, hovered, active, delta) => {
      if (!targetGroup || !blockMat || !beamMat) return;
      const norm = Math.max(0, Math.min(1, (distanceCm - 2) / 198));
      const desiredZ = railOriginZ + 0.3 + norm * (railLength - 0.6);
      currentZ = THREE.MathUtils.damp(currentZ, desiredZ, 22, delta);
      targetGroup.position.z = currentZ;
      blockMat.emissive.setHex(hovered ? 0x7c2d12 : 0x000000);
      beamMat.opacity = active ? 0.16 : 0.05;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 5. Studio-Grade SG90 Micro Servo:
 *    - Translucent cobalt-blue housing revealing internal nylon & brass gear train silhouette
 *    - White mounting ears with screw holes + SG90 spec sticker
 *    - Detachable white servo horn rotating 0–180° with center screw
 *    - 3-wire flat ribbon cable (brown / red / orange) terminating in a 3-pin black DuPont connector
 */
export function createUpgradedServo3D(params: {
  pin: number;
  worldPos: THREE.Vector3;
  socketPrefix?: string;
  customId?: string;
  maxAnisotropy?: number;
  skipSocketRegistration?: boolean;
}): Servo3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.2, 2.6)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.54,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  // Translucent smoky-blue polycarbonate housing (realistic matte-satin SG90 shell)
  const translucentBlueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x2c5b8c,
      transparent: true,
      opacity: 0.72,
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.24,
      depthWrite: false,
    }),
  );
  const opaqueBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x254c75,
      roughness: 0.76,
    }),
  );
  const whiteNylonMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.04 }),
  );
  const brassGearMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd9a036, metalness: 0.88, roughness: 0.26 }),
  );
  const darkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.65, metalness: 0.08 }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 }),
  );

  // Internal motor can + nylon & brass reduction gears visible through the translucent blue shell!
  const innerMotor = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 16)),
    chromeMat,
  );
  innerMotor.position.set(0, 0.72, 0.38);
  group.add(innerMotor);

  const innerGear1 = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 16)),
    whiteNylonMat,
  );
  innerGear1.position.set(0, 1.56, -0.45);
  const innerGear2 = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14)),
    brassGearMat,
  );
  innerGear2.position.set(0.14, 1.72, -0.1);
  const innerGear3 = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 14)),
    whiteNylonMat,
  );
  innerGear3.position.set(-0.1, 1.88, -0.45);
  group.add(innerGear1, innerGear2, innerGear3);

  // Translucent outer housing
  const mainCase = new THREE.Mesh(
    track(roundedBox(1.16, 2.04, 2.16)),
    translucentBlueMat,
  );
  mainCase.position.set(0, 1.02, 0);
  mainCase.castShadow = true;
  mainCase.renderOrder = 2;
  group.add(mainCase);

  // White/translucent side mounting ears with screw holes
  const ears = new THREE.Mesh(track(roundedBox(1.18, 0.2, 3.04)), whiteNylonMat);
  ears.position.set(0, 1.52, 0);
  ears.castShadow = true;
  group.add(ears);

  const earHoleGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 12));
  [-1.3, 1.3].forEach((ez) => {
    const h = new THREE.Mesh(earHoleGeo, darkMat);
    h.position.set(0, 1.52, ez);
    group.add(h);
  });

  // SG90 micro servo side sticker
  const labelC = document.createElement('canvas');
  labelC.width = 256;
  labelC.height = 128;
  const lCtx = labelC.getContext('2d')!;
  lCtx.fillStyle = '#0F172A';
  lCtx.fillRect(0, 0, 256, 128);
  lCtx.fillStyle = '#38BDF8';
  lCtx.fillRect(0, 0, 256, 28);
  lCtx.fillStyle = '#0F172A';
  lCtx.font = '800 18px "JetBrains Mono", monospace';
  lCtx.fillText('TOWER PRO · MICRO', 16, 20);
  lCtx.fillStyle = '#FFFFFF';
  lCtx.font = '900 44px "Outfit", sans-serif';
  lCtx.fillText('SG90 9g', 28, 84);
  const stickerTex = track(new THREE.CanvasTexture(labelC));
  stickerTex.colorSpace = THREE.SRGBColorSpace;
  stickerTex.anisotropy = aniso;

  const sticker = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.25, 0.62)),
    track(new THREE.MeshStandardMaterial({ map: stickerTex, roughness: 0.4 })),
  );
  sticker.position.set(0.586, 0.88, 0);
  sticker.rotation.y = Math.PI / 2;
  group.add(sticker);

  // Top gearbox cap & spline output boss
  const gearBoss = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.52, 0.54, 0.36, 24)),
    opaqueBlueMat,
  );
  gearBoss.position.set(0, 2.22, -0.45);
  gearBoss.castShadow = true;
  group.add(gearBoss);

  const spline = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 20)),
    whiteNylonMat,
  );
  spline.position.set(0, 2.48, -0.45);
  group.add(spline);

  // Detachable White Servo Horn rotating 0–180° with center chrome screw & linkage holes
  const hornGroup = new THREE.Group();
  hornGroup.position.set(0, 2.58, -0.45);
  group.add(hornGroup);

  const hornHub = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, 0.11, 20)),
    whiteNylonMat,
  );
  hornHub.castShadow = true;
  const hornScrew = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.08, 0.13, 12)),
    chromeMat,
  );
  const hornArm = new THREE.Mesh(
    track(roundedBox(0.26, 0.08, 1.38)),
    whiteNylonMat,
  );
  hornArm.position.set(0, 0, -0.58);
  hornArm.castShadow = true;
  hornGroup.add(hornHub, hornScrew, hornArm);

  // 3-wire flat ribbon cable (Brown GND, Red VCC, Orange SIG) exiting side into a black 3-pin DuPont plug
  const plugX = -0.82;
  const plugZ = 0.56;
  const dupontPlug = new THREE.Mesh(track(roundedBox(0.28, 0.3, 0.82)), darkMat);
  dupontPlug.position.set(plugX, 0.15, plugZ);
  dupontPlug.castShadow = true;
  group.add(dupontPlug);

  const ribbonSpecs: Array<{ dz: number; col: number; suffix: string }> = [
    { dz: -0.254, col: 0xa13b39, suffix: 'vcc' },   // Red (+5V)
    { dz: 0, col: 0x6b3a22, suffix: 'gnd' },        // Brown (GND)
    { dz: 0.254, col: 0xc27b3c, suffix: 'sig' },    // Orange (PWM Signal)
  ];
  const prefix = params.socketPrefix ?? `offboard:servo_${params.pin}`;
  const collarGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12));

  ribbonSpecs.forEach(({ dz, col, suffix }) => {
    addSiliconeLeadWire({
      group,
      points: [
        new THREE.Vector3(-0.56, 0.24, 0.62 + dz * 0.45),
        new THREE.Vector3(-0.74, 0.2, 0.62 + dz * 0.72),
        new THREE.Vector3(plugX, 0.16, plugZ + dz),
      ],
      colorHex: col,
      radius: 0.032,
      track,
    });
    const marker = new THREE.Mesh(
      collarGeo,
      track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })),
    );
    marker.position.set(plugX, 0.31, plugZ + dz);
    group.add(marker);

    if (!params.skipSocketRegistration) {
      registerOffboardSocket(
        `${prefix}:${suffix}`,
        new THREE.Vector3(params.worldPos.x + plugX, 0.32, params.worldPos.z + plugZ + dz),
      );
    }
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.65, 2.75, 3.15)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(-0.1, 1.38, 0);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId ? 'SG90 Micro Servo' : `SG90 Micro Servo (D${params.pin})`,
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 2.95, params.worldPos.z),
  };
  group.add(labelHitMesh);

  let currentDeg = 0;

  return {
    kind: 'servo',
    pin: params.pin,
    group,
    labelHitMesh,
    update: (angleDeg, energized, delta) => {
      const target = energized ? Math.max(0, Math.min(180, angleDeg)) : 0;
      currentDeg = THREE.MathUtils.damp(currentDeg, target, 12, delta);
      hornGroup.rotation.y = THREE.MathUtils.degToRad(90 - currentDeg);
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 6. Studio-Grade Rotary Potentiometer (Hybrid Breadboard OR Freestanding Desk Mount):
 *    - Knurled rotatable shaft knob using procedural createKnurledMaps
 *    - Threaded brass bushing & nut + stippled blue housing
 */
export function createUpgradedPotentiometer3D(params: {
  analogPin?: AnalogPinName;
  customId?: string;
  legSocketIds?: [string, string, string];
  worldPos?: THREE.Vector3;
  freestanding?: boolean;
  maxAnisotropy?: number;
  skipSocketRegistration?: boolean;
}): Potentiometer3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy ?? 8;
  const knurl = createKnurledMaps(aniso, track, 24);
  const stipple = createStippleMaps(aniso, track, 3);

  const isFree = Boolean(params.freestanding || !params.legSocketIds);
  let cx = 0;
  let cz = 0;
  let baseY = BB_TOP_Y;
  let pinCoords: THREE.Vector3[] = [];

  if (isFree && params.worldPos) {
    cx = params.worldPos.x;
    cz = params.worldPos.z;
    baseY = 0;
    pinCoords = [-1, 0, 1].map((i) => new THREE.Vector3(cx + i * PITCH, 0.22, cz + 0.56));
  } else if (params.legSocketIds) {
    pinCoords = params.legSocketIds.map((id) => getSocketCoord(id).pos.clone());
    cx = pinCoords[1].x;
    cz = pinCoords[1].z;
    baseY = pinCoords[1].y;
  }

  const group = new THREE.Group();

  if (isFree) {
    const shadowTex = track(createContactShadowTexture());
    const shadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.5, 1.5)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.48,
        }),
      ),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(cx, 0.008, cz + 0.12);
    group.add(shadow);

    const dock = new THREE.Mesh(
      track(roundedBox(0.96, 0.22, 0.34)),
      track(new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.65 })),
    );
    dock.position.set(cx, 0.11, cz + 0.56);
    dock.castShadow = true;
    group.add(dock);
  }

  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd4a138, metalness: 0.88, roughness: 0.24 }),
  );
  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd6dee8, metalness: 0.88, roughness: 0.24 }),
  );

  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.018, 0.22, 14));
  const pinNames = ['a', 'w', 'b'] as const;
  const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:pot';
  pinCoords.forEach((p, idx) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, isFree ? 0.22 : baseY + 0.05, p.z);
    group.add(leg);
    if (isFree && !params.skipSocketRegistration) {
      registerOffboardSocket(`${prefix}:${pinNames[idx]}`, new THREE.Vector3(p.x, 0.26, p.z));
    }
  });

  const baseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a5a7d,
      bumpMap: stipple.bumpMap,
      bumpScale: 0.01,
      roughnessMap: stipple.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const bodyY = baseY + (isFree ? 0.18 : 0.2);
  const baseBox = new THREE.Mesh(track(roundedBox(0.78, 0.34, 0.78)), baseMat);
  baseBox.position.set(cx, bodyY, cz);
  baseBox.castShadow = true;
  baseBox.receiveShadow = true;
  group.add(baseBox);

  // Threaded brass bushing + hexagonal lock nut
  const bushing = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 20)),
    brassMat,
  );
  bushing.position.set(cx, bodyY + 0.24, cz);
  const hexNut = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 6)),
    silverMat,
  );
  hexNut.position.set(cx, bodyY + 0.21, cz);
  group.add(bushing, hexNut);

  // Knurled Rotatable Knob with matte terracotta dial indicator
  const knobGroup = new THREE.Group();
  knobGroup.position.set(cx, bodyY + 0.34, cz);
  group.add(knobGroup);

  const knobMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x242c38,
      bumpMap: knurl.bumpMap,
      bumpScale: 0.024,
      roughnessMap: knurl.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
    }),
  );
  const knobBody = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.26, 0.28, 0.42, 28)),
    knobMat,
  );
  knobBody.position.y = 0.21;
  knobBody.castShadow = true;
  knobGroup.add(knobBody);

  const knobCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 24)),
    silverMat,
  );
  knobCap.position.y = 0.425;
  knobGroup.add(knobCap);

  const dialStripe = new THREE.Mesh(
    track(roundedBox(0.048, 0.04, 0.22)),
    track(new THREE.MeshStandardMaterial({ color: 0xb86e42, roughness: 0.76 })),
  );
  dialStripe.position.set(0, 0.44, -0.075);
  knobGroup.add(dialStripe);

  const hitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.42, 0.42, 0.85, 20)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(cx, bodyY + 0.38, cz);
  const pinLabel = params.analogPin ?? 'A0';
  const labelWorldPos = new THREE.Vector3(cx, bodyY + 0.9, cz);
  hitMesh.userData = params.customId
    ? {
        interactiveType: 'custom_pot',
        customId: params.customId,
        partLabel: '10kΩ Potentiometer (Drag Knob)',
        labelWorldPos,
      }
    : {
        interactiveType: 'potentiometer',
        analogPin: pinLabel,
        partLabel: `Potentiometer (${pinLabel})`,
        labelWorldPos,
      };
  group.add(hitMesh);

  let currentAngle = 0;

  return {
    kind: 'pot',
    analogPin: pinLabel,
    group,
    hitMesh,
    update: (value, hovered, delta) => {
      const norm = Math.max(0, Math.min(1, value / 1023));
      const targetAngle = THREE.MathUtils.degToRad(135 - norm * 270);
      currentAngle = THREE.MathUtils.damp(currentAngle, targetAngle, 18, delta);
      knobGroup.rotation.y = currentAngle;
      knobMat.emissive.setHex(hovered ? 0x0ea5e9 : 0x000000);
      knobMat.emissiveIntensity = hovered ? 0.3 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 7. Studio-Grade 0.96" OLED Display (Hybrid Breadboard OR Freestanding Desk Mount):
 *    - Matte Blue PCB with crisp silkscreen (VCC, GND, SCL, SDA) & gold corner mounting holes
 *    - Glossy black glass bezel + live CanvasTexture (yellow header + cyan pixel area)
 */
export function createUpgradedOled3D(params: {
  worldPos: THREE.Vector3;
  legSocketIds?: [string, string, string, string];
  freestanding?: boolean;
  maxAnisotropy: number;
  customId?: string;
}): Oled3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const aniso = params.maxAnisotropy;
  const isFree = Boolean(params.freestanding || !params.legSocketIds);

  const group = new THREE.Group();
  let anchorX = params.worldPos.x;
  let anchorY = 0;
  let anchorZ = params.worldPos.z;
  if (!isFree && params.legSocketIds) {
    const coords = params.legSocketIds.map((id) => getSocketCoord(id).pos);
    anchorX = (coords[0].x + coords[3].x) / 2;
    anchorY = BB_TOP_Y;
    anchorZ = coords[0].z;
  }
  group.position.set(anchorX, anchorY, anchorZ);

  if (isFree) {
    const shadowTex = track(createContactShadowTexture());
    const shadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(2.6, 2.0)),
      track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.54,
        }),
      ),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.008;
    group.add(shadow);
  }

  const tiltGrp = new THREE.Group();
  tiltGrp.position.set(0, isFree ? 0.56 : 0.72, 0);
  tiltGrp.rotation.x = isFree ? -0.36 : -0.18;
  group.add(tiltGrp);

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: 2.24,
    depthCm: 1.62,
    texWidth: 512,
    texHeight: 384,
    maxAnisotropy: aniso,
    track,
    maskColors: ['#213854', '#1B2E45', '#152438'],
    traceOutlineColor: '#0E1926',
    traceColor: '#365880',
    pourColor: 'rgba(54, 88, 128, 0.15)',
    grooveColor: '#0E1926',
    grooveHighlightColor: 'rgba(130, 165, 200, 0.14)',
    drawBoardDetail: (_a, _b, _r, h) => {
      const labels = ['VCC', 'GND', 'SCL', 'SDA'];
      labels.forEach((lbl, idx) => {
        const lx = -0.381 + idx * PITCH;
        h.drawSilkText(lbl, lx, -0.62, 0.085, { color: '#E2E8F0' });
        h.drawVia(lx, -0.72, 0.055, 0.025);
      });
      [
        [-0.96, -0.66],
        [0.96, -0.66],
        [-0.96, 0.66],
        [0.96, 0.66],
      ].forEach(([vx, vz]) => h.drawVia(vx, vz, 0.09, 0.045));
    },
  });

  const pcbSideMat = track(new THREE.MeshStandardMaterial({ color: 0x152438, roughness: 0.78 }));
  const pcbFrontMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.014,
      roughnessMap: pcbMaps.roughnessMap,
      metalnessMap: pcbMaps.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcb = createBeveledFaceGroup(
    2.24,
    1.62,
    0.12,
    pcbSideMat,
    pcbFrontMat,
    'front',
    track,
    0.025,
  );
  tiltGrp.add(pcb);

  const glassBezel = new THREE.Mesh(
    track(roundedBox(1.98, 1.08, 0.1)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0x070a10,
        roughness: 0.1,
        clearcoat: 0.88,
        clearcoatRoughness: 0.08,
      }),
    ),
  );
  glassBezel.position.set(0, -0.1, 0.1);
  tiltGrp.add(glassBezel);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const oledTex = track(new THREE.CanvasTexture(canvas));
  oledTex.colorSpace = THREE.SRGBColorSpace;
  oledTex.anisotropy = aniso;

  const oledMat = track(
    new THREE.MeshStandardMaterial({
      map: oledTex,
      emissiveMap: oledTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.25,
      roughness: 0.15,
      toneMapped: false,
    }),
  );
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(1.84, 0.92)), oledMat);
  screen.position.set(0, -0.1, 0.156);
  tiltGrp.add(screen);

  // Pin header dock (freestanding) OR vertical header pins (breadboard)
  const pinMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdda438, metalness: 0.9, roughness: 0.25 }),
  );
  if (isFree) {
    const headerBlock = new THREE.Mesh(
      track(roundedBox(1.18, 0.26, 0.32)),
      track(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.72 })),
    );
    headerBlock.position.set(0, 0.13, 0.72);
    group.add(headerBlock);

    const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:oled';
    const pins = ['vcc', 'gnd', 'scl', 'sda'] as const;
    const pinGeo = track(roundedBox(0.08, 0.08, 0.08));
    pins.forEach((pName, idx) => {
      const px = -0.381 + idx * PITCH;
      const sock = new THREE.Mesh(pinGeo, pinMat);
      sock.position.set(px, 0.28, 0.72);
      group.add(sock);
      registerOffboardSocket(
        `${prefix}:${pName}`,
        new THREE.Vector3(anchorX + px, 0.28, anchorZ + 0.72),
      );
    });
  } else {
    const pinGeo = track(new THREE.CylinderGeometry(0.02, 0.018, 0.24, 10));
    for (let idx = 0; idx < 4; idx++) {
      const px = -0.381 + idx * PITCH;
      const leg = new THREE.Mesh(pinGeo, pinMat);
      leg.position.set(px, 0.06, 0);
      group.add(leg);
    }
  }

  let lastSig = '';
  const redraw = (commands: OledDrawCommand[], powered: boolean) => {
    const sig = `${powered ? 1 : 0}|${JSON.stringify(commands)}`;
    if (sig === lastSig) return;
    lastSig = sig;

    ctx.fillStyle = '#05080F';
    ctx.fillRect(0, 0, 512, 256);

    if (powered) {
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 26px "JetBrains Mono", monospace';
      ctx.fillText('OLED 128x64 · I2C', 16, 36);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, 50);
      ctx.lineTo(500, 50);
      ctx.stroke();

      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#38BDF8';
      if (commands.length === 0) {
        ctx.font = '700 34px "JetBrains Mono", monospace';
        ctx.fillText('READY', 180, 152);
      } else {
        for (const cmd of commands) {
          const x = Math.max(0, Math.min(127, cmd.x)) * 4;
          const y = Math.max(0, Math.min(63, cmd.y)) * 4;
          if (cmd.kind === 'text') {
            ctx.font = '700 30px "JetBrains Mono", monospace';
            ctx.fillText(cmd.text || '', x, Math.max(82, y + 28));
          } else if (cmd.kind === 'bar') {
            const pct = Math.max(0, Math.min(100, cmd.size ?? 50));
            ctx.lineWidth = 4;
            ctx.strokeRect(x, Math.max(66, y), 416, 38);
            ctx.fillRect(x + 6, Math.max(66, y) + 6, (404 * pct) / 100, 26);
          } else if (cmd.kind === 'circle') {
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(x, Math.max(80, y), Math.max(8, (cmd.size ?? 12) * 2), 0, Math.PI * 2);
            ctx.stroke();
          } else if (cmd.kind === 'rect') {
            const s = Math.max(12, (cmd.size ?? 16) * 2.5);
            ctx.lineWidth = 5;
            ctx.strokeRect(x, Math.max(64, y), s, s * 0.7);
          }
        }
      }
    }
    oledTex.needsUpdate = true;
  };

  redraw([], true);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.3, 1.4, 1.65)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, isFree ? 0.56 : 0.72, 0.08);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: '0.96" OLED Display (VCC·GND·SCL·SDA)',
    labelWorldPos: new THREE.Vector3(anchorX, anchorY + 1.35, anchorZ),
  };
  group.add(labelHitMesh);

  return {
    kind: 'oled',
    group,
    labelHitMesh,
    update: (commands, powered, delta) => {
      redraw(commands, powered);
      oledMat.emissiveIntensity = THREE.MathUtils.damp(
        oledMat.emissiveIntensity,
        powered ? 1.3 : 0,
        14,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
