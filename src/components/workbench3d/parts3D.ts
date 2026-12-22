import * as THREE from 'three';
import type { AnalogPinName } from '../../arduino/types';
import { roundedBox } from './pcbDetailKit';
import {
  BB_TOP_Y,
  getSocketCoord,
  registerOffboardSocket,
} from './socketRegistry';
import { createContactShadowTexture } from './workbenchScene';

export interface Led3DHandle {
  kind: 'led';
  pin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (brightness: number, delta: number) => void;
  dispose: () => void;
}

export interface RgbLed3DHandle {
  kind: 'rgb';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (r: number, g: number, b: number, delta: number) => void;
  dispose: () => void;
}

export interface Resistor3DHandle {
  kind: 'resistor';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  dispose: () => void;
}

export interface Pushbutton3DHandle {
  kind: 'button';
  pin: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  update: (pressed: boolean, hovered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Potentiometer3DHandle {
  kind: 'pot';
  analogPin: AnalogPinName;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  update: (value: number, hovered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Servo3DHandle {
  kind: 'servo';
  pin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (angleDeg: number, energized: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Ultrasonic3DHandle {
  kind: 'ultrasonic';
  trigPin: number;
  echoPin: number;
  group: THREE.Group;
  targetHitMesh: THREE.Mesh;
  labelHitMesh: THREE.Mesh;
  railOriginZ: number;
  railLength: number;
  update: (distanceCm: number, hovered: boolean, active: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Buzzer3DHandle {
  kind: 'buzzer';
  pin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (active: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Motor3DHandle {
  kind: 'motor';
  dirPin: number;
  pwmPin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (angleDeg: number, active: boolean, delta: number) => void;
  dispose: () => void;
}

export type Part3DHandle =
  | Led3DHandle
  | RgbLed3DHandle
  | Resistor3DHandle
  | Pushbutton3DHandle
  | Potentiometer3DHandle
  | Servo3DHandle
  | Ultrasonic3DHandle
  | Buzzer3DHandle
  | Motor3DHandle;

const LED_HEX_COLORS: Record<string, { shell: number; glow: number }> = {
  red: { shell: 0xe11d48, glow: 0xff1e42 },
  yellow: { shell: 0xf59e0b, glow: 0xffb703 },
  green: { shell: 0x16a34a, glow: 0x10ff58 },
  blue: { shell: 0x2563eb, glow: 0x0088ff },
  orange: { shell: 0xf97316, glow: 0xff6d00 },
  white: { shell: 0xf1f5f9, glow: 0xffffff },
};

const RESISTOR_OHM_BANDS: Record<number, [number, number, number, number]> = {
  100: [0x78350f, 0x0f172a, 0x78350f, 0xd4af37], // Brown Black Brown Gold
  220: [0xdc2626, 0xdc2626, 0x78350f, 0xd4af37], // Red Red Brown Gold
  330: [0xf97316, 0xf97316, 0x78350f, 0xd4af37], // Orange Orange Brown Gold
  1000: [0x78350f, 0x0f172a, 0xdc2626, 0xd4af37], // Brown Black Red Gold
  4700: [0xeab308, 0x7c3aed, 0xdc2626, 0xd4af37], // Yellow Violet Red Gold
  10000: [0x78350f, 0x0f172a, 0xf97316, 0xd4af37], // Brown Black Orange Gold
};

export function formatResistorLabel(ohms: number): string {
  if (ohms >= 1000) {
    const k = ohms / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}kΩ Resistor`;
  }
  return `${ohms}Ω Resistor`;
}

/**
 * 1. Chunky (~2.2x) 5mm Tinted LED with Exposed Silver Legs, Saturated Neon Core & Grounded Contact Shadow
 */
export function createLed3D(params: {
  pin: number;
  colorName: string;
  anodeSocketId: string;
  cathodeSocketId: string;
  anodePos?: THREE.Vector3;
  cathodePos?: THREE.Vector3;
  enablePointLight?: boolean;
}): Led3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const anodePos = params.anodePos ?? getSocketCoord(params.anodeSocketId).pos;
  const cathodePos = params.cathodePos ?? getSocketCoord(params.cathodeSocketId).pos;
  const midX = (anodePos.x + cathodePos.x) / 2;
  const midZ = (anodePos.z + cathodePos.z) / 2;
  const baseY = Math.max(anodePos.y, cathodePos.y);

  const group = new THREE.Group();
  const palette = LED_HEX_COLORS[params.colorName] ?? LED_HEX_COLORS.red;

  // Grounding contact shadow directly beneath the LED base
  const shadowTex = track(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.62, 0.62)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
      }),
    ),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(midX, baseY + 0.004, midZ);
  group.add(shadowPlane);

  const silverMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2eaf4,
      metalness: 0.94,
      roughness: 0.2,
      envMapIntensity: 1.55,
    }),
  );

  // Two exposed silver leads rising straight out of exact sockets (longer anode slightly distinct)
  const legHeight = 0.42;
  const legGeo = track(new THREE.CylinderGeometry(0.025, 0.021, legHeight, 20));
  [anodePos, cathodePos].forEach((p, idx) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + legHeight / 2 - 0.04, p.z);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
    // Tiny red/gold ring collar on the Anode (+) leg so polarity is visible in 3D
    if (idx === 0) {
      const anodeMark = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.044, 0.044, 0.03, 12)),
        track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.2 })),
      );
      anodeMark.position.set(p.x, baseY + 0.28, p.z);
      group.add(anodeMark);
    }
  });

  // Chunky ~2.2x elevated epoxy flange + cylinder + dome head
  const headY = baseY + 0.34;
  const shellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: palette.shell,
      emissive: palette.glow,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.7,
      roughness: 0.1,
      metalness: 0.02,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      depthWrite: false,
      toneMapped: false,
    }),
  );

  const flange = new THREE.Mesh(track(new THREE.CylinderGeometry(0.245, 0.245, 0.085, 24)), shellMat);
  flange.position.set(midX, headY + 0.04, midZ);
  flange.castShadow = true;
  flange.renderOrder = 2;
  group.add(flange);

  const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.225, 0.225, 0.36, 24)), shellMat);
  barrel.position.set(midX, headY + 0.24, midZ);
  barrel.castShadow = true;
  barrel.renderOrder = 2;
  group.add(barrel);

  const dome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.225, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2)),
    shellMat,
  );
  dome.position.set(midX, headY + 0.42, midZ);
  dome.renderOrder = 2;
  group.add(dome);

  // Internal metallic anvil & reflector cup visible inside the translucent epoxy dome
  const anvil = new THREE.Mesh(track(roundedBox(0.11, 0.22, 0.04)), silverMat);
  anvil.position.set(midX + (cathodePos.x - midX) * 0.35, headY + 0.16, midZ);
  group.add(anvil);

  const post = new THREE.Mesh(track(roundedBox(0.05, 0.19, 0.04)), silverMat);
  post.position.set(midX + (anodePos.x - midX) * 0.35, headY + 0.14, midZ);
  group.add(post);

  // Bright saturated inner HDR glowing die core (emissiveIntensity 4.2, toneMapped: false)
  const dieMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: palette.glow,
      emissiveIntensity: 0,
      roughness: 0.18,
      toneMapped: false,
    }),
  );
  const dieMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.105, 0.125, 0.26, 20)), dieMat);
  dieMesh.position.set(midX, headY + 0.27, midZ);
  group.add(dieMesh);

  const dieTop = new THREE.Mesh(track(new THREE.SphereGeometry(0.105, 20, 14)), dieMat);
  dieTop.position.set(midX, headY + 0.4, midZ);
  group.add(dieTop);

  // Rich localized neon bounce PointLight illuminating warm putty-gray #CEC8BC underneath
  let bounceLight: THREE.PointLight | null = null;
  if (params.enablePointLight !== false) {
    bounceLight = new THREE.PointLight(palette.glow, 0, 2.8, 1.8);
    bounceLight.position.set(midX, headY + 0.34, midZ);
    group.add(bounceLight);
  }

  const colorLabel = params.colorName.charAt(0).toUpperCase() + params.colorName.slice(1);
  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.26, 0.26, 0.64, 16)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(midX, headY + 0.3, midZ);
  labelHitMesh.userData = {
    interactiveType: 'part_label',
    partLabel: `${colorLabel} LED`,
    labelWorldPos: new THREE.Vector3(midX, headY + 0.68, midZ),
  };
  group.add(labelHitMesh);

  let smoothed = 0;

  return {
    kind: 'led',
    pin: params.pin,
    group,
    labelHitMesh,
    update: (brightness, delta) => {
      smoothed = THREE.MathUtils.damp(smoothed, Math.max(0, Math.min(1, brightness)), 20, delta);
      dieMat.emissiveIntensity = smoothed * 4.5;
      dieMat.color.setHex(smoothed > 0.05 ? palette.glow : 0x334155);
      shellMat.emissiveIntensity = smoothed * 1.45;
      shellMat.opacity = 0.68 + smoothed * 0.24;
      if (bounceLight) {
        bounceLight.intensity = smoothed * 2.2;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function createResistorBandTexture(
  bands: [string, string, string, string],
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Warm tan ceramic lacquer body gradient along axial V
  const bg = ctx.createLinearGradient(0, 0, 0, 1024);
  bg.addColorStop(0, '#C79B63');
  bg.addColorStop(0.5, '#DCBA87');
  bg.addColorStop(1, '#C79B63');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 1024);

  // Subtle horizontal shading wrap for 3D ceramic depth
  const shade = ctx.createLinearGradient(0, 0, 256, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.08)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  shade.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 1024);

  // 4 razor-sharp color-code bands (mapped from top v=1 down to bottom v=0)
  const positions = [0.22, 0.39, 0.56, 0.78];
  const widths = [74, 70, 70, 74];
  bands.forEach((col, i) => {
    const cy = Math.round(positions[i] * 1024);
    const bh = widths[i];
    ctx.fillStyle = col;
    ctx.fillRect(0, cy - bh / 2, 256, bh);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2. Chunky (~2.2x) Dogbone Axial 220-Ohm Resistor with Anisotropic Color-Code Bands, Bent Silver Leads & Contact Shadow
 */
export function createAxialResistor3D(params: {
  fromSocketId: string;
  toSocketId: string;
  fromPos?: THREE.Vector3;
  toPos?: THREE.Vector3;
  ohms?: number;
  bands?: [number, number, number, number];
  maxAnisotropy?: number;
}): Resistor3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const pA = params.fromPos ?? getSocketCoord(params.fromSocketId).pos;
  const pB = params.toPos ?? getSocketCoord(params.toSocketId).pos;
  const baseY = Math.max(pA.y, pB.y);
  const bodyY = baseY + 0.24;

  const group = new THREE.Group();

  // Continuous 90-degree bent silver wire leads spanning pA -> elevated span -> pB
  const leadPath = new THREE.CurvePath<THREE.Vector3>();
  const pAUp = new THREE.Vector3(pA.x, bodyY, pA.z);
  const pBUp = new THREE.Vector3(pB.x, bodyY, pB.z);
  leadPath.add(new THREE.LineCurve3(new THREE.Vector3(pA.x, Math.max(0.01, pA.y - 0.04), pA.z), pAUp));
  leadPath.add(new THREE.LineCurve3(pAUp, pBUp));
  leadPath.add(new THREE.LineCurve3(pBUp, new THREE.Vector3(pB.x, Math.max(0.01, pB.y - 0.04), pB.z)));

  const silverMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.25,
      envMapIntensity: 0.55,
    }),
  );
  const leadGeo = track(new THREE.TubeGeometry(leadPath, 32, 0.032, 20, false));
  const leadMesh = new THREE.Mesh(leadGeo, silverMat);
  leadMesh.castShadow = true;
  leadMesh.receiveShadow = true;
  group.add(leadMesh);

  // Dogbone ceramic body centered between pA and pB (~2.2x physical scale)
  const mid = new THREE.Vector3().addVectors(pAUp, pBUp).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(pBUp, pAUp).normalize();

  const bodyLen = Math.min(0.86, pAUp.distanceTo(pBUp) * 0.66);
  const lathePts = [
    new THREE.Vector2(0, -bodyLen / 2),
    new THREE.Vector2(0.185, -bodyLen / 2),
    new THREE.Vector2(0.198, -bodyLen * 0.34),
    new THREE.Vector2(0.155, -bodyLen * 0.18),
    new THREE.Vector2(0.155, bodyLen * 0.18),
    new THREE.Vector2(0.198, bodyLen * 0.34),
    new THREE.Vector2(0.185, bodyLen / 2),
    new THREE.Vector2(0, bodyLen / 2),
  ];
  const bodyGeo = track(new THREE.LatheGeometry(lathePts, 24));
  // Normalize axial V coordinate directly along bodyLen for razor-sharp band mapping
  const posAttr = bodyGeo.attributes.position;
  const uvAttr = bodyGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vy = posAttr.getY(i);
    uvAttr.setY(i, (vy + bodyLen / 2) / bodyLen);
  }
  uvAttr.needsUpdate = true;

  const ohms = params.ohms ?? 220;
  const bandHexes = params.bands ?? RESISTOR_OHM_BANDS[ohms] ?? RESISTOR_OHM_BANDS[220];
  const bandCss = bandHexes.map((h) => `#${h.toString(16).padStart(6, '0')}`) as [
    string,
    string,
    string,
    string,
  ];
  const bandTex = track(createResistorBandTexture(bandCss, params.maxAnisotropy ?? 8));

  const ceramicMat = track(
    new THREE.MeshPhysicalMaterial({
      map: bandTex,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.45,
    }),
  );

  // Grounding contact shadow directly beneath the resistor body
  const shadowTex = track(createContactShadowTexture());
  const shadowStrip = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.5, bodyLen + 0.3)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.58,
      }),
    ),
  );
  shadowStrip.rotation.x = -Math.PI / 2;
  shadowStrip.rotation.z = Math.atan2(dir.x, dir.z);
  shadowStrip.position.set(mid.x, baseY + 0.004, mid.z);
  group.add(shadowStrip);

  const resGroup = new THREE.Group();
  resGroup.position.copy(mid);
  resGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const bodyMesh = new THREE.Mesh(bodyGeo, ceramicMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  resGroup.add(bodyMesh);

  // Metallic pressed end-caps where leads enter ceramic body
  const capGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.05, 16));
  [-bodyLen / 2 - 0.015, bodyLen / 2 + 0.015].forEach((ey) => {
    const cap = new THREE.Mesh(capGeo, silverMat);
    cap.position.y = ey;
    resGroup.add(cap);
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24, 0.24, bodyLen + 0.14, 12)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.userData = {
    interactiveType: 'part_label',
    partLabel: formatResistorLabel(ohms),
    labelWorldPos: new THREE.Vector3(mid.x, bodyY + 0.28, mid.z),
  };
  resGroup.add(labelHitMesh);

  group.add(resGroup);

  return {
    kind: 'resistor',
    group,
    labelHitMesh,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 3. Common-Cathode 4-Leg RGB LED with Dynamic Mixed-Color Bounce Light
 */
export function createRgbLed3D(params: {
  socketIds: [string, string, string, string];
}): RgbLed3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.socketIds.map((id) => getSocketCoord(id).pos);
  const avgX = coords.reduce((s, p) => s + p.x, 0) / coords.length;
  const avgZ = coords.reduce((s, p) => s + p.z, 0) / coords.length;
  const baseY = coords[0].y;

  const group = new THREE.Group();
  const silverMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.92,
      roughness: 0.2,
      envMapIntensity: 0.85,
    }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.019, 0.4, 20));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.16, p.z);
    leg.castShadow = true;
    group.add(leg);
  });

  const headY = baseY + 0.34;
  const shellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      emissive: 0x000000,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.72,
      roughness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const dome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.24, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2)),
    shellMat,
  );
  dome.position.set(avgX, headY + 0.36, avgZ);
  dome.renderOrder = 2;
  group.add(dome);

  const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 24)), shellMat);
  barrel.position.set(avgX, headY + 0.19, avgZ);
  barrel.renderOrder = 2;
  group.add(barrel);

  const coreMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x000000,
      emissiveIntensity: 0,
      toneMapped: false,
    }),
  );
  const coreMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 20, 14)), coreMat);
  coreMesh.position.set(avgX, headY + 0.26, avgZ);
  group.add(coreMesh);

  const bounceLight = new THREE.PointLight(0xffffff, 0, 2.8, 1.8);
  bounceLight.position.set(avgX, headY + 0.3, avgZ);
  group.add(bounceLight);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.28, 0.65, 16)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(avgX, headY + 0.28, avgZ);
  labelHitMesh.userData = {
    interactiveType: 'part_label',
    partLabel: 'RGB LED',
    labelWorldPos: new THREE.Vector3(avgX, headY + 0.68, avgZ),
  };
  group.add(labelHitMesh);

  return {
    kind: 'rgb',
    group,
    labelHitMesh,
    update: (r, g, b, delta) => {
      const maxC = Math.max(r, g, b) / 255;
      if (maxC > 0.02) {
        coreMat.emissive.setRGB(r / 255, g / 255, b / 255);
        shellMat.emissive.setRGB(r / 255, g / 255, b / 255);
        bounceLight.color.setRGB(r / 255, g / 255, b / 255);
      }
      coreMat.emissiveIntensity = THREE.MathUtils.damp(
        coreMat.emissiveIntensity,
        maxC * 4.2,
        18,
        delta,
      );
      shellMat.emissiveIntensity = THREE.MathUtils.damp(
        shellMat.emissiveIntensity,
        maxC * 1.5,
        18,
        delta,
      );
      bounceLight.intensity = THREE.MathUtils.damp(bounceLight.intensity, maxC * 2.1, 18, delta);
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 4. Clickable 3D Tactile Pushbutton Straddling the Center DIP Ravine
 */
export function createPushbutton3D(params: {
  pin: number;
  legSocketIds: [string, string, string, string];
  worldCoords?: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  customId?: string;
}): Pushbutton3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.worldCoords ?? params.legSocketIds.map((id) => getSocketCoord(id).pos);
  const cx = coords.reduce((s, p) => s + p.x, 0) / coords.length;
  const cz = coords.reduce((s, p) => s + p.z, 0) / coords.length;
  const baseY = coords[0].y;

  const group = new THREE.Group();

  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8c96a3, metalness: 0.6, roughness: 0.45 }),
  );
  const legGeo = track(roundedBox(0.072, 0.26, 0.072));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.07, p.z);
    leg.castShadow = true;
    group.add(leg);
  });

  const bodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1a1f26, roughness: 0.85, metalness: 0.04 }),
  );
  const body = new THREE.Mesh(track(roundedBox(0.96, 0.38, 0.96)), bodyMat);
  body.position.set(cx, baseY + 0.21, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3ec,
      metalness: 0.9,
      roughness: 0.24,
      envMapIntensity: 1.1,
    }),
  );
  const bezel = new THREE.Mesh(track(roundedBox(0.92, 0.055, 0.92)), chromeMat);
  bezel.position.set(cx, baseY + 0.42, cz);
  bezel.castShadow = true;
  group.add(bezel);

  // Stamped steel retaining side crimps hugging the tactile housing
  const crimpGeo = track(roundedBox(0.05, 0.26, 0.24));
  [-0.48, 0.48].forEach((ox) => {
    const cr = new THREE.Mesh(crimpGeo, chromeMat);
    cr.position.set(cx + ox, baseY + 0.3, cz);
    group.add(cr);
  });

  // Four molded black melt-rivet corner bosses on tactile switch plate
  const rivetGeo = track(new THREE.CylinderGeometry(0.048, 0.052, 0.036, 12));
  [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]].forEach(([rx, rz]) => {
    const r = new THREE.Mesh(rivetGeo, bodyMat);
    r.position.set(cx + rx, baseY + 0.455, cz + rz);
    group.add(r);
  });

  // Recessed guide collar around tactile plunger
  const guideCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.35, 0.37, 0.04, 24)),
    chromeMat,
  );
  guideCollar.position.set(cx, baseY + 0.46, cz);
  group.add(guideCollar);

  const capMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x14181d,
      emissive: 0x000000,
      roughness: 0.3,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    }),
  );
  const capMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.27, 0.31, 0.23, 24)), capMat);
  capMesh.position.set(cx, baseY + 0.54, cz);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  group.add(capMesh);

  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.82, 1.12)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(cx, baseY + 0.4, cz);
  const labelWorldPos = new THREE.Vector3(cx, baseY + 0.82, cz);
  hitMesh.userData = params.customId
    ? { interactiveType: 'custom_button', customId: params.customId, partLabel: 'Pushbutton', labelWorldPos }
    : { interactiveType: 'button', pin: params.pin, partLabel: 'Pushbutton', labelWorldPos };
  group.add(hitMesh);

  let pressDepth = 0;

  return {
    kind: 'button',
    pin: params.pin,
    group,
    hitMesh,
    update: (pressed, hovered, delta) => {
      pressDepth = THREE.MathUtils.damp(pressDepth, pressed ? 0.09 : 0, 22, delta);
      capMesh.position.y = baseY + 0.56 - pressDepth;
      capMat.emissive.setHex(pressed ? 0x0284c7 : hovered ? 0x1e293b : 0x000000);
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 5. Twistable 3D Rotary Potentiometer Module
 */
export function createPotentiometer3D(params: {
  analogPin?: AnalogPinName;
  customId?: string;
  legSocketIds: [string, string, string];
}): Potentiometer3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.legSocketIds.map((id) => getSocketCoord(id).pos);
  const cx = coords[1].x;
  const cz = coords[1].z;
  const baseY = BB_TOP_Y;

  const group = new THREE.Group();
  const silverMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.24,
      envMapIntensity: 0.45,
    }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.018, 0.016, 0.16, 20));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.03, p.z);
    group.add(leg);
  });

  const baseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a5a7d,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.3,
    }),
  );
  const baseBox = new THREE.Mesh(track(roundedBox(0.74, 0.26, 0.74)), baseMat);
  baseBox.position.set(cx, baseY + 0.18, cz);
  baseBox.castShadow = true;
  baseBox.receiveShadow = true;
  group.add(baseBox);

  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 20)), silverMat);
  collar.position.set(cx, baseY + 0.34, cz);
  group.add(collar);

  const knobGroup = new THREE.Group();
  knobGroup.position.set(cx, baseY + 0.42, cz);
  group.add(knobGroup);

  const knobMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.08,
      clearcoat: 0.5,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.45,
    }),
  );
  const knobBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.26, 0.32, 24)), knobMat);
  knobBody.position.y = 0.14;
  knobBody.castShadow = true;
  knobGroup.add(knobBody);

  const dialStripe = new THREE.Mesh(
    track(roundedBox(0.04, 0.03, 0.2)),
    track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 })),
  );
  dialStripe.position.set(0, 0.31, -0.07);
  knobGroup.add(dialStripe);

  const hitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.38, 0.38, 0.65, 20)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(cx, baseY + 0.45, cz);
  const pinLabel = params.analogPin ?? 'A0';
  const labelWorldPos = new THREE.Vector3(cx, baseY + 0.85, cz);
  hitMesh.userData = params.customId
    ? {
        interactiveType: 'custom_pot',
        customId: params.customId,
        partLabel: 'Potentiometer',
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
      knobMat.emissiveIntensity = hovered ? 0.28 : 0;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 6. Tabletop-Mounted SG90 Micro Servo with Rotating White Horn & Off-Board Terminals
 */
export function createServo3D(params: {
  pin: number;
  worldPos: THREE.Vector3;
  socketPrefix?: string;
  customId?: string;
}): Servo3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  // Soft contact shadow
  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.2, 2.2)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  const bluePlasticMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1d6fe8,
      transparent: true,
      opacity: 0.9,
      roughness: 0.28,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.6,
    }),
  );
  const whiteHornMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, envMapIntensity: 0.4 }),
  );
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));

  const mainCase = new THREE.Mesh(track(roundedBox(1.25, 2.15, 2.25)), bluePlasticMat);
  mainCase.position.set(0, 1.075, 0);
  mainCase.castShadow = true;
  mainCase.receiveShadow = true;
  group.add(mainCase);

  const flange = new THREE.Mesh(track(roundedBox(1.25, 0.22, 3.1)), bluePlasticMat);
  flange.position.set(0, 1.56, 0);
  flange.castShadow = true;
  group.add(flange);

  const gearBoss = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.56, 0.58, 0.42, 24)),
    bluePlasticMat,
  );
  gearBoss.position.set(0, 2.34, -0.5);
  gearBoss.castShadow = true;
  group.add(gearBoss);

  const spline = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 20)), whiteHornMat);
  spline.position.set(0, 2.58, -0.5);
  group.add(spline);

  const hornGroup = new THREE.Group();
  hornGroup.position.set(0, 2.68, -0.5);
  group.add(hornGroup);

  const hornHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 20)), whiteHornMat);
  hornHub.castShadow = true;
  hornGroup.add(hornHub);

  const hornArm = new THREE.Mesh(track(roundedBox(0.28, 0.08, 1.35)), whiteHornMat);
  hornArm.position.set(0, 0, -0.56);
  hornArm.castShadow = true;
  hornGroup.add(hornArm);

  // Small terminal header block on side facing breadboard so Manhattan wires plug in neatly
  const termBlock = new THREE.Mesh(track(roundedBox(0.26, 0.26, 0.78)), darkMat);
  termBlock.position.set(-0.74, 0.56, 0.5);
  group.add(termBlock);

  // Color-coded socket collars (Red VCC, Dark GND, Amber SIG) so students see exact Servo terminals
  const socketMarkerGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14));
  const termSpecs: Array<{ dz: number; col: number; suffix: string }> = [
    { dz: 0.26, col: 0xdc2626, suffix: 'vcc' },
    { dz: 0.5, col: 0x475569, suffix: 'gnd' },
    { dz: 0.74, col: 0xf59e0b, suffix: 'sig' },
  ];
  const prefix = params.socketPrefix ?? `offboard:servo_${params.pin}`;
  termSpecs.forEach(({ dz, col, suffix }) => {
    const marker = new THREE.Mesh(
      socketMarkerGeo,
      track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })),
    );
    marker.position.set(-0.74, 0.7, dz);
    group.add(marker);
    registerOffboardSocket(
      `${prefix}:${suffix}`,
      new THREE.Vector3(params.worldPos.x - 0.74, 0.7, params.worldPos.z + dz),
    );
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.4, 2.8, 3.15)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 1.4, 0);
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
 * 7. Breadboard-Mounted HC-SR04 Ultrasonic Sensor + Draggable Target Block on Ruler Track
 */
export function createUltrasonic3D(params: {
  trigPin: number;
  echoPin: number;
  legSocketIds: [string, string, string, string];
}): Ultrasonic3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.legSocketIds.map((id) => getSocketCoord(id).pos);
  const cx = (coords[0].x + coords[3].x) / 2;
  const cz = coords[0].z;
  const baseY = BB_TOP_Y;

  const group = new THREE.Group();
  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 }),
  );
  const darkHeaderMat = track(
    new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.85, metalness: 0.05 }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.018, 0.016, 0.22, 20));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.06, p.z);
    group.add(leg);
  });

  // Molded 4-pin right-angle header collar locking onto row J sockets
  const pinSpan = Math.max(0.86, Math.abs(coords[3].x - coords[0].x) + 0.24);
  const headerBlock = new THREE.Mesh(
    track(roundedBox(pinSpan, 0.12, 0.2)),
    darkHeaderMat,
  );
  headerBlock.position.set(cx, baseY + 0.14, cz);
  headerBlock.castShadow = true;
  group.add(headerBlock);

  // Upright Blue HC-SR04 PCB centered over row J facing straight +Z (no corner overhang)
  const pcbMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0369a1,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.2,
    }),
  );
  const pcbMesh = new THREE.Mesh(track(roundedBox(2.08, 1.12, 0.12)), pcbMat);
  pcbMesh.position.set(cx, baseY + 0.72, cz);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  group.add(pcbMesh);

  // Twin Aluminum Ultrasonic Transducer Cans facing straight +Z
  const canGeo = track(new THREE.CylinderGeometry(0.39, 0.39, 0.52, 24));
  canGeo.rotateX(Math.PI / 2);
  const meshFaceGeo = track(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 24));
  meshFaceGeo.rotateX(Math.PI / 2);
  const darkGrillMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.2 }),
  );

  [-0.56, 0.56].forEach((dx) => {
    const can = new THREE.Mesh(canGeo, silverMat);
    can.position.set(cx + dx, baseY + 0.73, cz + 0.3);
    can.castShadow = true;
    group.add(can);

    const grill = new THREE.Mesh(meshFaceGeo, darkGrillMat);
    grill.position.set(cx + dx, baseY + 0.73, cz + 0.57);
    group.add(grill);
  });

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.14, 1.24, 0.72)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, baseY + 0.74, cz + 0.24);
  labelHitMesh.userData = {
    interactiveType: 'part_label',
    partLabel: 'HC-SR04 Ultrasonic',
    labelWorldPos: new THREE.Vector3(cx, baseY + 1.48, cz + 0.2),
  };
  group.add(labelHitMesh);

  // Calibrated Ruler Track extending straight forward (+Z) from breadboard front edge onto tabletop
  const railOriginZ = cz + 1.48;
  const railLength = 4.6;
  const trackBase = new THREE.Mesh(
    track(roundedBox(0.95, 0.06, railLength)),
    track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })),
  );
  trackBase.position.set(cx, 0.03, railOriginZ + railLength / 2);
  trackBase.receiveShadow = true;
  group.add(trackBase);

  const railRod = new THREE.Mesh(
    track(roundedBox(0.14, 0.08, railLength - 0.3)),
    silverMat,
  );
  railRod.position.set(cx, 0.08, railOriginZ + railLength / 2);
  group.add(railRod);

  // Subtle translucent acoustic wave beam aimed straight +Z toward orange obstacle target
  const beamMat = track(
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
  beamMesh.position.set(cx, baseY + 0.72, cz + 2.15);
  group.add(beamMesh);

  // Draggable 3D Target Obstacle Block
  const targetGroup = new THREE.Group();
  targetGroup.position.set(cx, 0, railOriginZ + 1.4);
  group.add(targetGroup);

  const blockMat = track(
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

  const targetSlider = new THREE.Mesh(track(roundedBox(0.98, 0.14, 0.56)), darkGrillMat);
  targetSlider.position.y = 0.09;
  targetGroup.add(targetSlider);

  const targetHitMesh = new THREE.Mesh(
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
 * 8. Piezo Buzzer Cylinder on Breadboard
 */
export function createBuzzer3D(params: {
  pin: number;
  legSocketIds: [string, string];
  customId?: string;
}): Buzzer3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.legSocketIds.map((id) => getSocketCoord(id).pos);
  const cx = (coords[0].x + coords[1].x) / 2;
  const cz = coords[0].z;
  const baseY = BB_TOP_Y;

  const group = new THREE.Group();
  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x181c22,
      roughness: 0.38,
      metalness: 0.06,
      clearcoat: 0.5,
      clearcoatRoughness: 0.22,
    }),
  );
  // Exposed tinned leads entering breadboard sockets beneath the buzzer cylinder
  const leadMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.9, roughness: 0.2 }),
  );
  const pinGeo = track(new THREE.CylinderGeometry(0.022, 0.018, 0.14, 12));
  coords.forEach((p) => {
    const pin = new THREE.Mesh(pinGeo, leadMat);
    pin.position.set(p.x, baseY + 0.02, p.z);
    group.add(pin);
  });

  // Molded ABS base lip + main cylindrical resonator body
  const baseLip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.44, 0.45, 0.06, 28)), bodyMat);
  baseLip.position.set(cx, baseY + 0.06, cz);
  group.add(baseLip);

  const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.41, 0.42, 0.4, 28)), bodyMat);
  body.position.set(cx, baseY + 0.24, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Subtle embossed '+' polarity cross above the positive leg
  const plusMat = track(new THREE.MeshStandardMaterial({ color: 0xf87171, roughness: 0.35 }));
  const plusBarH = new THREE.Mesh(track(roundedBox(0.11, 0.015, 0.028)), plusMat);
  plusBarH.position.set(coords[0].x, baseY + 0.448, coords[0].z);
  const plusBarV = new THREE.Mesh(track(roundedBox(0.028, 0.015, 0.11)), plusMat);
  plusBarV.position.set(coords[0].x, baseY + 0.448, coords[0].z);
  group.add(plusBarH, plusBarV);

  // Anodized chrome acoustic aperture collar revealing recessed brass piezo disc
  const apertureRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.165, 0.026, 12, 28)).rotateX(Math.PI / 2),
    leadMat,
  );
  apertureRim.position.set(cx, baseY + 0.445, cz);
  group.add(apertureRim);

  const ringMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      emissive: 0x8b5cf6,
      emissiveIntensity: 0,
      metalness: 0.88,
      roughness: 0.2,
    }),
  );
  const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 22)), ringMat);
  disc.position.set(cx, baseY + 0.435, cz);
  group.add(disc);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.44, 0.44, 0.48, 16)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, baseY + 0.24, cz);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId ? 'Piezo Buzzer' : `Piezo Buzzer (D${params.pin})`,
    labelWorldPos: new THREE.Vector3(cx, baseY + 0.58, cz),
  };
  group.add(labelHitMesh);

  return {
    kind: 'buzzer',
    pin: params.pin,
    group,
    labelHitMesh,
    update: (active, delta) => {
      ringMat.emissiveIntensity = THREE.MathUtils.damp(
        ringMat.emissiveIntensity,
        active ? 1.4 : 0,
        18,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 9. Tabletop DC Motor Pod with Spinning Rotor
 */
export function createMotor3D(params: {
  dirPin: number;
  pwmPin: number;
  worldPos: THREE.Vector3;
}): Motor3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const metalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 0.85,
    }),
  );
  const capMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));

  const canGeo = track(new THREE.CylinderGeometry(0.65, 0.65, 1.35, 24));
  canGeo.rotateX(Math.PI / 2);
  const can = new THREE.Mesh(canGeo, metalMat);
  can.position.y = 0.65;
  can.castShadow = true;
  group.add(can);

  const cradle = new THREE.Mesh(track(roundedBox(1.15, 0.28, 1.1)), capMat);
  cradle.position.y = 0.14;
  group.add(cradle);

  const rotorGroup = new THREE.Group();
  rotorGroup.position.set(0, 0.65, 0.82);
  group.add(rotorGroup);

  const hub = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 20)).rotateX(Math.PI / 2),
    capMat,
  );
  rotorGroup.add(hub);

  const bladeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xec4899,
      roughness: 0.34,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
    }),
  );
  const blade = new THREE.Mesh(track(roundedBox(1.5, 0.16, 0.05)), bladeMat);
  blade.castShadow = true;
  rotorGroup.add(blade);

  registerOffboardSocket(
    `offboard:motor_${params.dirPin}:a`,
    new THREE.Vector3(params.worldPos.x - 0.56, 0.32, params.worldPos.z - 0.35),
  );
  registerOffboardSocket(
    `offboard:motor_${params.dirPin}:b`,
    new THREE.Vector3(params.worldPos.x - 0.56, 0.32, params.worldPos.z + 0.0),
  );
  registerOffboardSocket(
    `offboard:motor_${params.dirPin}:gnd`,
    new THREE.Vector3(params.worldPos.x - 0.56, 0.32, params.worldPos.z + 0.35),
  );

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.6, 1.5, 1.85)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.72, 0.1);
  labelHitMesh.userData = {
    interactiveType: 'part_label',
    partLabel: `DC Motor (D${params.dirPin}/D${params.pwmPin})`,
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.55, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'motor',
    dirPin: params.dirPin,
    pwmPin: params.pwmPin,
    group,
    labelHitMesh,
    update: (angleDeg, active, delta) => {
      rotorGroup.rotation.z = THREE.MathUtils.degToRad(angleDeg);
      bladeMat.emissive.setHex(active ? 0x831843 : 0x000000);
      bladeMat.emissiveIntensity = THREE.MathUtils.damp(
        bladeMat.emissiveIntensity,
        active ? 0.35 : 0,
        14,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
