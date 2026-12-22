import * as THREE from 'three';
import type { AnalogPinName, OledDrawCommand } from '../../arduino/types';
import { createBeveledFaceGroup, roundedBox } from './pcbDetailKit';
import { BB_TOP_Y, getSocketCoord, registerOffboardSocket } from './socketRegistry';
import { createContactShadowTexture } from './workbenchScene';

export interface Lcd16023DHandle {
  kind: 'lcd1602';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (lines: [string, string], powered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Oled3DHandle {
  kind: 'oled';
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (commands: OledDrawCommand[], powered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface Ldr3DHandle {
  kind: 'ldr';
  analogPin: AnalogPinName;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (lightPct: number, delta: number) => void;
  dispose: () => void;
}

export interface Dht113DHandle {
  kind: 'dht11';
  pin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (tempC: number, humidityPct: number, delta: number) => void;
  dispose: () => void;
}

export interface SevenSeg3DHandle {
  kind: 'sevenseg';
  pin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (digit: string, powered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface SlideSwitch3DHandle {
  kind: 'slideswitch';
  pin: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  update: (isOn: boolean, hovered: boolean, delta: number) => void;
  dispose: () => void;
}

export interface DcFan3DHandle {
  kind: 'dcmotor';
  dirPin: number;
  pwmPin: number;
  group: THREE.Group;
  labelHitMesh: THREE.Mesh;
  update: (speedNorm: number, forward: boolean, delta: number) => void;
  dispose: () => void;
}

/**
 * 1. 16x2 I2C LCD Screen Module (Desk Docked, Live Dynamic CanvasTexture)
 */
export function createLcd16023D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId?: string;
}): Lcd16023DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(4.6, 2.3)),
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

  // Angled stand so screen is clearly readable from the workbench camera
  const standTilt = new THREE.Group();
  standTilt.position.set(0, 0.52, 0);
  standTilt.rotation.x = -0.36;
  group.add(standTilt);

  const pcbMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b6b4b,
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.2,
    }),
  );
  const pcb = new THREE.Mesh(track(roundedBox(4.1, 1.8, 0.14)), pcbMat);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  standTilt.add(pcb);

  // 4 Brass Corner Mounting Rings
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab544,
      metalness: 0.94,
      roughness: 0.2,
      envMapIntensity: 1.55,
    }),
  );
  const ringGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.15, 16));
  ringGeo.rotateX(Math.PI / 2);
  [
    [-1.85, 0.72],
    [1.85, 0.72],
    [-1.85, -0.72],
    [1.85, -0.72],
  ].forEach(([rx, ry]) => {
    const r = new THREE.Mesh(ringGeo, brassMat);
    r.position.set(rx, ry, 0.01);
    standTilt.add(r);
  });

  // Rear PCF8574 I2C Backpack PCB + blue contrast trimmer potentiometer
  const i2cBack = new THREE.Mesh(
    track(roundedBox(2.45, 0.96, 0.18)),
    track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.12 })),
  );
  i2cBack.position.set(-0.35, -0.04, -0.16);
  i2cBack.castShadow = true;
  standTilt.add(i2cBack);

  const trimPot = new THREE.Mesh(
    track(roundedBox(0.42, 0.42, 0.22)),
    track(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.36 })),
  );
  trimPot.position.set(0.42, 0.08, -0.3);
  standTilt.add(trimPot);

  // Matte-black brushed metal bezel
  const bezelMat = track(
    new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.34, metalness: 0.65 }),
  );
  const bezel = new THREE.Mesh(track(roundedBox(3.58, 1.26, 0.22)), bezelMat);
  bezel.position.set(0, 0.02, 0.12);
  bezel.castShadow = true;
  standTilt.add(bezel);

  // Live 16x2 Character LCD CanvasTexture
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const screenTex = track(new THREE.CanvasTexture(canvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = params.maxAnisotropy;

  const screenMat = track(
    new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color(0x9ee838),
      emissiveIntensity: 0.55,
      roughness: 0.24,
      metalness: 0.05,
    }),
  );
  const screenMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(3.22, 0.96)), screenMat);
  screenMesh.position.set(0, 0.02, 0.236);
  standTilt.add(screenMesh);

  // 4-pin I2C Header block along front edge (VCC, GND, SDA, SCL)
  const headerMat = track(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.75 }));
  const headerBlock = new THREE.Mesh(track(roundedBox(1.22, 0.28, 0.34)), headerMat);
  headerBlock.position.set(-1.1, 0.14, 0.88);
  headerBlock.castShadow = true;
  group.add(headerBlock);

  const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:lcd1602';
  const pinNames = ['vcc', 'gnd', 'sda', 'scl'] as const;
  const pinGeo = track(roundedBox(0.11, 0.06, 0.11));
  const pinMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.9 }));
  pinNames.forEach((pName, idx) => {
    const px = -1.48 + idx * 0.254;
    const sock = new THREE.Mesh(pinGeo, pinMat);
    sock.position.set(px, 0.28, 0.88);
    group.add(sock);
    registerOffboardSocket(
      `${prefix}:${pName}`,
      new THREE.Vector3(params.worldPos.x + px, 0.28, params.worldPos.z + 0.88),
    );
  });

  let lastKey = '';
  const redraw = (lines: [string, string], powered: boolean) => {
    const key = `${powered ? 1 : 0}|${lines[0]}|${lines[1]}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.fillStyle = powered ? '#9BE134' : '#3C4A32';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle 16x2 character cell grid
    ctx.fillStyle = powered ? 'rgba(20, 48, 8, 0.09)' : 'rgba(15, 25, 12, 0.18)';
    const cellW = 42;
    const cellH = 88;
    const startX = 28;
    const startY = 30;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 16; c++) {
        ctx.fillRect(startX + c * 45, startY + r * 108, cellW, cellH);
      }
    }

    if (powered) {
      ctx.fillStyle = '#122608';
      ctx.font = '700 62px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let r = 0; r < 2; r++) {
        const text = (lines[r] || '').slice(0, 16);
        for (let c = 0; c < text.length; c++) {
          ctx.fillText(text[c], startX + c * 45 + cellW / 2, startY + r * 108 + cellH / 2 + 2);
        }
      }
    }
    screenTex.needsUpdate = true;
  };

  redraw(['TinkerBlocks    ', 'I2C LCD Ready   '], true);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.2, 1.4, 2.0)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.65, 0.1);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: '16×2 I2C LCD Screen (VCC·GND·SDA·SCL)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.45, params.worldPos.z),
  };
  group.add(labelHitMesh);

  return {
    kind: 'lcd1602',
    group,
    labelHitMesh,
    update: (lines, powered, delta) => {
      redraw(lines, powered);
      screenMat.emissiveIntensity = THREE.MathUtils.damp(
        screenMat.emissiveIntensity,
        powered ? 0.62 : 0.04,
        12,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 2. 128x64 SSD1306 OLED Mini Display (Desk Docked, Crisp Cyan-on-Black CanvasTexture)
 */
export function createOled128x643D(params: {
  worldPos: THREE.Vector3;
  maxAnisotropy: number;
  customId?: string;
}): Oled3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.5, 1.9)),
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

  const tiltGrp = new THREE.Group();
  tiltGrp.position.set(0, 0.54, 0);
  tiltGrp.rotation.x = -0.38;
  group.add(tiltGrp);

  const pcbMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f2d59,
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.2,
    }),
  );
  const pcb = new THREE.Mesh(track(roundedBox(2.2, 1.55, 0.12)), pcbMat);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  tiltGrp.add(pcb);

  const glassBezel = new THREE.Mesh(
    track(roundedBox(1.96, 1.06, 0.1)),
    track(new THREE.MeshPhysicalMaterial({ color: 0x090d14, roughness: 0.14, clearcoat: 0.7 })),
  );
  glassBezel.position.set(0, -0.05, 0.1);
  tiltGrp.add(glassBezel);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const oledTex = track(new THREE.CanvasTexture(canvas));
  oledTex.colorSpace = THREE.SRGBColorSpace;
  oledTex.anisotropy = params.maxAnisotropy;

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
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(1.82, 0.91)), oledMat);
  screen.position.set(0, -0.05, 0.156);
  tiltGrp.add(screen);

  // 4-pin header dock along front edge (VCC, GND, SCL, SDA)
  const headerMat = track(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.75 }));
  const headerBlock = new THREE.Mesh(track(roundedBox(1.18, 0.26, 0.32)), headerMat);
  headerBlock.position.set(0, 0.13, 0.72);
  group.add(headerBlock);

  const prefix = params.customId ? `offboard:${params.customId}` : 'offboard:oled';
  const pins = ['vcc', 'gnd', 'scl', 'sda'] as const;
  const pinGeo = track(roundedBox(0.11, 0.06, 0.11));
  const pinMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.9 }));
  pins.forEach((pName, idx) => {
    const px = -0.381 + idx * 0.254;
    const sock = new THREE.Mesh(pinGeo, pinMat);
    sock.position.set(px, 0.26, 0.72);
    group.add(sock);
    registerOffboardSocket(
      `${prefix}:${pName}`,
      new THREE.Vector3(params.worldPos.x + px, 0.26, params.worldPos.z + 0.72),
    );
  });

  let lastSig = '';
  const redraw = (commands: OledDrawCommand[], powered: boolean) => {
    const sig = `${powered ? 1 : 0}|${JSON.stringify(commands)}`;
    if (sig === lastSig) return;
    lastSig = sig;

    ctx.fillStyle = '#05080F';
    ctx.fillRect(0, 0, 512, 256);

    if (powered) {
      // Top yellow status band (classic dual-color SSD1306 look)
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
          const cx = Math.max(0, Math.min(127, cmd.x)) * 4;
          const cy = Math.max(0, Math.min(63, cmd.y)) * 4;
          if (cmd.kind === 'text') {
            ctx.font = '700 30px "JetBrains Mono", monospace';
            ctx.fillText(cmd.text || '', cx, Math.max(82, cy + 28));
          } else if (cmd.kind === 'bar') {
            const pct = Math.max(0, Math.min(100, cmd.size ?? 50));
            ctx.lineWidth = 4;
            ctx.strokeRect(cx, Math.max(66, cy), 416, 38);
            ctx.fillRect(cx + 6, Math.max(66, cy) + 6, (404 * pct) / 100, 26);
          } else if (cmd.kind === 'circle') {
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(cx, Math.max(80, cy), Math.max(8, (cmd.size ?? 12) * 2), 0, Math.PI * 2);
            ctx.stroke();
          } else if (cmd.kind === 'rect') {
            const s = Math.max(12, (cmd.size ?? 16) * 2.5);
            ctx.lineWidth = 5;
            ctx.strokeRect(cx, Math.max(64, cy), s, s * 0.7);
          }
        }
      }
    }
    oledTex.needsUpdate = true;
  };

  redraw([], true);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.3, 1.3, 1.65)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.56, 0.08);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: '128×64 OLED Display (VCC·GND·SCL·SDA)',
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.25, params.worldPos.z),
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

/**
 * 3. Photoresistor (LDR) Light Sensor with Serpentine CdS Trace
 */
export function createLdr3D(params: {
  analogPin: AnalogPinName;
  legSocketIds: [string, string];
  maxAnisotropy: number;
  customId?: string;
}): Ldr3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const p0 = getSocketCoord(params.legSocketIds[0]).pos;
  const p1 = getSocketCoord(params.legSocketIds[1]).pos;
  const midX = (p0.x + p1.x) / 2;
  const midZ = (p0.z + p1.z) / 2;
  const baseY = BB_TOP_Y;

  const group = new THREE.Group();
  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.24 }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.02, 0.34, 14));
  [p0, p1].forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.14, p.z);
    leg.castShadow = true;
    group.add(leg);
  });

  // Ceramic serpentine CdS disc texture
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#E5D5C3';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let row = 0; row < 5; row++) {
    const y = 44 + row * 42;
    if (row % 2 === 0) {
      ctx.moveTo(42, y);
      ctx.lineTo(214, y);
    } else {
      ctx.moveTo(214, y);
      ctx.lineTo(42, y);
    }
  }
  ctx.stroke();

  const faceTex = track(new THREE.CanvasTexture(canvas));
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = params.maxAnisotropy;

  const discSideMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.35, clearcoat: 0.55 }),
  );
  const discTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: faceTex,
      emissive: 0xfef08a,
      emissiveIntensity: 0,
      roughness: 0.25,
      clearcoat: 0.65,
    }),
  );
  const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 24)), [
    discSideMat,
    discTopMat,
    discSideMat,
  ]);
  disc.position.set(midX, baseY + 0.34, midZ);
  disc.castShadow = true;
  group.add(disc);

  // Clear glossy epoxy lens dome sealing the serpentine CdS cell
  const epoxyDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.22, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        depthWrite: false,
      }),
    ),
  );
  epoxyDome.position.set(midX, baseY + 0.38, midZ);
  epoxyDome.scale.set(1, 0.42, 1);
  group.add(epoxyDome);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 16)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(midX, baseY + 0.26, midZ);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId
      ? 'Photoresistor (LDR)'
      : `Photoresistor LDR (${params.analogPin})`,
    labelWorldPos: new THREE.Vector3(midX, baseY + 0.6, midZ),
  };
  group.add(labelHitMesh);

  return {
    kind: 'ldr',
    analogPin: params.analogPin,
    group,
    labelHitMesh,
    update: (lightPct, delta) => {
      const target = Math.max(0, Math.min(1, lightPct / 100)) * 0.45;
      discTopMat.emissiveIntensity = THREE.MathUtils.damp(
        discTopMat.emissiveIntensity,
        target,
        12,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 4. DHT11 Temperature & Humidity Sensor (Sky-Blue Perforated Housing)
 */
export function createDht113D(params: {
  pin: number;
  legSocketIds: [string, string, string];
  maxAnisotropy: number;
  customId?: string;
}): Dht113DHandle {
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
  const pinMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.02, 0.24, 12));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, pinMat);
    leg.position.set(p.x, baseY + 0.1, p.z);
    group.add(leg);
  });

  // Iconic sky-blue perforated DHT11 face texture
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0284C7';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#082F49';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillRect(34 + c * 50, 34 + r * 38, 34, 24);
    }
  }
  ctx.fillStyle = '#E0F2FE';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DHT11', 128, 242);

  const gridTex = track(new THREE.CanvasTexture(canvas));
  gridTex.colorSpace = THREE.SRGBColorSpace;
  gridTex.anisotropy = params.maxAnisotropy;

  const blueSideMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.36, clearcoat: 0.4 }),
  );
  const blueFrontMat = track(
    new THREE.MeshPhysicalMaterial({ map: gridTex, roughness: 0.4, clearcoat: 0.35 }),
  );

  // Miniature PCB carrier & black 3-pin header shroud under DHT11 vented cage
  const carrierPcb = new THREE.Mesh(
    track(roundedBox(1.06, 0.09, 0.56)),
    track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.1 })),
  );
  carrierPcb.position.set(cx, baseY + 0.16, cz);
  carrierPcb.castShadow = true;
  group.add(carrierPcb);

  const housing = createBeveledFaceGroup(
    0.96,
    0.84,
    0.44,
    blueSideMat,
    blueFrontMat,
    'front',
    track,
    0.055,
  );
  housing.position.set(cx, baseY + 0.6, cz);
  group.add(housing);

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.06, 0.96, 0.56)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, baseY + 0.54, cz);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId ? 'DHT11 Temp/Humidity' : `DHT11 Sensor (D${params.pin})`,
    labelWorldPos: new THREE.Vector3(cx, baseY + 1.12, cz),
  };
  group.add(labelHitMesh);

  return {
    kind: 'dht11',
    pin: params.pin,
    group,
    labelHitMesh,
    update: () => {
      // Visual state driven cleanly via simulator climate controls
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 5. 7-Segment LED Digit Display (Individually Emissive Segments a-g + DP)
 */
const SEVEN_SEG_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  '-': [0, 0, 0, 0, 0, 0, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

export function createSevenSeg3D(params: {
  pin: number;
  legSocketIds: [string, string, string, string];
  customId?: string;
}): SevenSeg3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const coords = params.legSocketIds.map((id) => getSocketCoord(id).pos);
  const cx = (coords[0].x + coords[1].x) / 2;
  const cz = (coords[0].z + coords[2].z) / 2;
  const baseY = BB_TOP_Y;

  const group = new THREE.Group();
  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.02, 0.22, 12));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, silverMat);
    leg.position.set(p.x, baseY + 0.08, p.z);
    group.add(leg);
  });

  const bodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.82, metalness: 0.06 }),
  );
  const body = new THREE.Mesh(track(roundedBox(1.06, 0.44, 1.32)), bodyMat);
  body.position.set(cx, baseY + 0.32, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 7 individually emissive red LED bar segments (a, b, c, d, e, f, g)
  const segSpecs: Array<{ x: number; z: number; w: number; d: number }> = [
    { x: 0, z: -0.44, w: 0.46, d: 0.09 }, // a (top)
    { x: 0.24, z: -0.22, w: 0.09, d: 0.36 }, // b (top-right)
    { x: 0.24, z: 0.22, w: 0.09, d: 0.36 }, // c (bot-right)
    { x: 0, z: 0.44, w: 0.46, d: 0.09 }, // d (bottom)
    { x: -0.24, z: 0.22, w: 0.09, d: 0.36 }, // e (bot-left)
    { x: -0.24, z: -0.22, w: 0.09, d: 0.36 }, // f (top-left)
    { x: 0, z: 0, w: 0.46, d: 0.09 }, // g (middle)
  ];

  const segMats: THREE.MeshStandardMaterial[] = [];
  for (const s of segSpecs) {
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b1d22,
        emissive: 0xff1e42,
        emissiveIntensity: 0,
        roughness: 0.25,
        toneMapped: false,
      }),
    );
    const bar = new THREE.Mesh(track(roundedBox(s.w, 0.03, s.d)), mat);
    bar.position.set(cx + s.x, baseY + 0.545, cz + s.z);
    group.add(bar);
    segMats.push(mat);
  }

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.56, 1.38)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(cx, baseY + 0.34, cz);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId ? '7-Segment Display' : `7-Segment Display (D${params.pin})`,
    labelWorldPos: new THREE.Vector3(cx, baseY + 0.72, cz),
  };
  group.add(labelHitMesh);

  const litCol = new THREE.Color(0xff4d6d);
  const offCol = new THREE.Color(0x3b1d22);

  return {
    kind: 'sevenseg',
    pin: params.pin,
    group,
    labelHitMesh,
    update: (digit, powered, delta) => {
      const pattern = powered ? (SEVEN_SEG_MAP[digit] ?? SEVEN_SEG_MAP[' ']) : SEVEN_SEG_MAP[' '];
      for (let i = 0; i < 7; i++) {
        const on = pattern[i] === 1;
        segMats[i].emissiveIntensity = THREE.MathUtils.damp(
          segMats[i].emissiveIntensity,
          on ? 3.8 : 0,
          20,
          delta,
        );
        segMats[i].color.lerp(on ? litCol : offCol, Math.min(1, delta * 18));
      }
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 6. Interactive 3-Pin SPDT Slide Switch (Click to toggle ON/OFF)
 */
export function createSlideSwitch3D(params: {
  pin: number;
  legSocketIds: [string, string, string];
  customId?: string;
}): SlideSwitch3DHandle {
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
  const metalMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb0bac6, metalness: 0.8, roughness: 0.3 }),
  );
  const darkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.65, metalness: 0.06 }),
  );
  const legGeo = track(new THREE.CylinderGeometry(0.022, 0.02, 0.22, 12));
  coords.forEach((p) => {
    const leg = new THREE.Mesh(legGeo, metalMat);
    leg.position.set(p.x, baseY + 0.08, p.z);
    group.add(leg);
  });

  const casing = new THREE.Mesh(track(roundedBox(0.76, 0.24, 0.34)), metalMat);
  casing.position.set(cx, baseY + 0.22, cz);
  casing.castShadow = true;
  group.add(casing);

  const slot = new THREE.Mesh(track(roundedBox(0.56, 0.05, 0.16)), darkMat);
  slot.position.set(cx, baseY + 0.34, cz);
  group.add(slot);

  const knobMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf97316,
      emissive: 0x000000,
      roughness: 0.35,
      clearcoat: 0.5,
    }),
  );
  const knob = new THREE.Mesh(track(roundedBox(0.22, 0.22, 0.14)), knobMat);
  knob.position.set(cx - 0.14, baseY + 0.42, cz);
  knob.castShadow = true;
  group.add(knob);

  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.84, 0.62, 0.48)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitMesh.position.set(cx, baseY + 0.32, cz);
  hitMesh.userData = {
    interactiveType: 'slideswitch',
    pin: params.pin,
    customId: params.customId,
    partLabel: params.customId ? 'Slide Switch (Click)' : `Slide Switch (D${params.pin})`,
    labelWorldPos: new THREE.Vector3(cx, baseY + 0.66, cz),
  };
  group.add(hitMesh);

  let slideX = -0.14;

  return {
    kind: 'slideswitch',
    pin: params.pin,
    group,
    hitMesh,
    update: (isOn, hovered, delta) => {
      slideX = THREE.MathUtils.damp(slideX, isOn ? 0.14 : -0.14, 18, delta);
      knob.position.x = cx + slideX;
      knobMat.color.setHex(isOn ? 0x16a34a : 0xf97316);
      knobMat.emissive.setHex(hovered ? 0x1e3a8a : 0x000000);
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 7. Mini DC Fan / Hobby Motor (Tabletop Docked, 3-Blade Rotor, 3 Offboard Sockets)
 */
export function createDcFan3D(params: {
  dirPin: number;
  pwmPin: number;
  worldPos: THREE.Vector3;
  customId?: string;
}): DcFan3DHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.position.copy(params.worldPos);

  const shadowTex = track(createContactShadowTexture());
  const shadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.1, 2.0)),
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

  const metalMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.28 }),
  );
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));

  const cradle = new THREE.Mesh(track(roundedBox(1.12, 0.28, 1.05)), darkMat);
  cradle.position.y = 0.14;
  cradle.castShadow = true;
  group.add(cradle);

  const canGeo = track(new THREE.CylinderGeometry(0.56, 0.56, 1.25, 24));
  canGeo.rotateX(Math.PI / 2);
  const can = new THREE.Mesh(canGeo, metalMat);
  can.position.y = 0.62;
  can.castShadow = true;
  group.add(can);

  // 3-Blade Aerodynamic Cyan Fan Rotor
  const rotorGroup = new THREE.Group();
  rotorGroup.position.set(0, 0.62, 0.76);
  group.add(rotorGroup);

  const hubGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 20));
  hubGeo.rotateX(Math.PI / 2);
  rotorGroup.add(new THREE.Mesh(hubGeo, darkMat));

  const bladeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      emissive: 0x000000,
      roughness: 0.3,
      clearcoat: 0.55,
    }),
  );
  const bladeGeo = track(roundedBox(0.68, 0.2, 0.04));
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI * 2) / 3;
    const b = new THREE.Mesh(bladeGeo, bladeMat);
    b.position.x = 0.42;
    b.rotation.x = 0.24;
    b.castShadow = true;
    arm.add(b);
    rotorGroup.add(arm);
  }

  // 3-pin Header Dock on left side (DIR, PWM, GND)
  const dock = new THREE.Mesh(track(roundedBox(0.28, 0.3, 0.88)), darkMat);
  dock.position.set(-0.62, 0.15, 0);
  group.add(dock);

  const prefix = params.customId ? `offboard:${params.customId}` : `offboard:motor_${params.dirPin}`;
  registerOffboardSocket(
    `${prefix}:dir`,
    new THREE.Vector3(params.worldPos.x - 0.62, 0.32, params.worldPos.z - 0.254),
  );
  registerOffboardSocket(
    `${prefix}:pwm`,
    new THREE.Vector3(params.worldPos.x - 0.62, 0.32, params.worldPos.z),
  );
  registerOffboardSocket(
    `${prefix}:gnd`,
    new THREE.Vector3(params.worldPos.x - 0.62, 0.32, params.worldPos.z + 0.254),
  );

  const labelHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.75, 1.5, 1.85)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  labelHitMesh.position.set(0, 0.68, 0.12);
  labelHitMesh.userData = {
    interactiveType: params.customId ? 'student_part' : 'part_label',
    customId: params.customId,
    partLabel: params.customId
      ? 'Mini DC Fan (DIR·PWM·GND)'
      : `Mini DC Fan (D${params.dirPin}/D${params.pwmPin})`,
    labelWorldPos: new THREE.Vector3(params.worldPos.x, 1.55, params.worldPos.z),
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
      spinAngle += clamped * dirSign * delta * 24;
      rotorGroup.rotation.z = spinAngle;
      bladeMat.emissive.setHex(clamped > 0.05 ? 0x0e7490 : 0x000000);
      bladeMat.emissiveIntensity = THREE.MathUtils.damp(
        bladeMat.emissiveIntensity,
        clamped > 0.05 ? 0.32 : 0,
        14,
        delta,
      );
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
