import * as THREE from 'three';
import { createBeveledFaceGroup, roundedBox } from './pcbDetailKit';

function makeSilkscreenTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeWireMeshTexture(): THREE.CanvasTexture {
  return makeSilkscreenTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    for (let i = 0; i <= w; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.5;
    for (let i = 5; i <= w; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  });
}

function makeFresnelTexture(): THREE.CanvasTexture {
  return makeSilkscreenTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#E8EDF2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 2;
    const rows = 8;
    const cols = 12;
    for (let r = 0; r <= rows; r++) {
      const y = (r / rows) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      const x = (c / cols) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    // Concentric Fresnel micro-rings in each facet cell
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.85)';
    ctx.lineWidth = 1.2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = ((c + 0.5) / cols) * w;
        const cy = ((r + 0.5) / rows) * h;
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  });
}

function addPcbMountingHoles(group: THREE.Group, corners: Array<[number, number]>, y: number) {
  const padMat = new THREE.MeshStandardMaterial({
    color: '#D4AF37',
    metalness: 0.88,
    roughness: 0.24,
  });
  const holeMat = new THREE.MeshStandardMaterial({
    color: '#090D12',
    roughness: 0.9,
  });
  for (const [x, z] of corners) {
    const pad = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.115, 20), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, y + 0.004, z);
    group.add(pad);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.064, 20), holeMat);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(x, y + 0.005, z);
    group.add(hole);
  }
}

function addHeaderPinsRow(
  group: THREE.Group,
  count: number,
  startX: number,
  y: number,
  z: number,
  pitch = 0.254,
  horizontalOut = true,
) {
  const housingMat = new THREE.MeshStandardMaterial({
    color: '#141B24',
    roughness: 0.58,
    metalness: 0.08,
  });
  const pinMat = new THREE.MeshStandardMaterial({
    color: '#D4AF37',
    metalness: 0.9,
    roughness: 0.2,
  });
  const housingW = count * pitch;
  const housing = new THREE.Mesh(roundedBox(housingW, 0.2, 0.2), housingMat);
  housing.position.set(startX + ((count - 1) * pitch) / 2, y + 0.1, z);
  housing.castShadow = true;
  group.add(housing);

  for (let i = 0; i < count; i++) {
    const px = startX + i * pitch;
    const pin = new THREE.Mesh(
      horizontalOut
        ? roundedBox(0.055, 0.055, 0.42)
        : roundedBox(0.055, 0.42, 0.055),
      pinMat,
    );
    pin.position.set(px, y + (horizontalOut ? 0.1 : 0.22), z + (horizontalOut ? 0.22 : 0));
    group.add(pin);
  }
}

function addBlueTrimmerPot(group: THREE.Group, x: number, y: number, z: number) {
  const potMat = new THREE.MeshStandardMaterial({
    color: '#2B567D',
    roughness: 0.78,
    metalness: 0.02,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#D4AF37',
    metalness: 0.88,
    roughness: 0.22,
  });
  const body = new THREE.Mesh(roundedBox(0.42, 0.42, 0.42), potMat);
  body.position.set(x, y + 0.21, z);
  body.castShadow = true;
  group.add(body);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 18), brassMat);
  dial.position.set(x, y + 0.43, z);
  group.add(dial);
  const slot = new THREE.Mesh(
    roundedBox(0.22, 0.03, 0.04),
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.8 }),
  );
  slot.position.set(x, y + 0.45, z);
  group.add(slot);
}

function addLm393Ic(group: THREE.Group, x: number, y: number, z: number) {
  const icMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.1 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.85, roughness: 0.25 });
  const chip = new THREE.Mesh(roundedBox(0.36, 0.11, 0.28), icMat);
  chip.position.set(x, y + 0.055, z);
  group.add(chip);
  for (let i = 0; i < 4; i++) {
    const lx = x - 0.12 + i * 0.08;
    const legTop = new THREE.Mesh(roundedBox(0.03, 0.03, 0.1), legMat);
    legTop.position.set(lx, y + 0.02, z - 0.17);
    group.add(legTop);
    const legBot = new THREE.Mesh(roundedBox(0.03, 0.03, 0.1), legMat);
    legBot.position.set(lx, y + 0.02, z + 0.17);
    group.add(legBot);
  }
}

function createStatusLed(colorHex: string): {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
} {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.08,
    roughness: 0.25,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(roundedBox(0.11, 0.06, 0.08), mat);
  return { mesh, mat };
}

// ---------------------------------------------------------------------------
// 1. MQ-2 Gas / Smoke Sensor Module
// ---------------------------------------------------------------------------
export interface SensorModuleHandle {
  group: THREE.Group;
  setState: (powered: boolean, triggered: boolean, level01?: number) => void;
}

export function createGasMq23D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#1E4366';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('MQ-2 GAS', 24, 52);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('VCC  GND  DO  AO', 105, h - 22);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.2, 0.14, 1.5),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.45, metalness: 0.12 }),
  );
  pcb.position.y = 0.07;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-0.92, -0.58], [0.92, -0.58]], 0.14);

  // Cylindrical black ceramic heater base + stainless woven flame-arrestor cap
  const baseRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.56, 0.28, 32),
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.52, metalness: 0.18 }),
  );
  baseRing.position.set(-0.34, 0.28, -0.06);
  baseRing.castShadow = true;
  group.add(baseRing);

  const brassRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.51, 0.04, 12, 32),
    new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.88, roughness: 0.24 }),
  );
  brassRim.rotation.x = Math.PI / 2;
  brassRim.position.set(-0.34, 0.43, -0.06);
  group.add(brassRim);

  const meshTex = makeWireMeshTexture();
  meshTex.wrapS = THREE.RepeatWrapping;
  meshTex.wrapT = THREE.RepeatWrapping;
  meshTex.repeat.set(3, 1.5);
  const meshCan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.49, 0.5, 0.62, 32),
    new THREE.MeshStandardMaterial({
      map: meshTex,
      color: '#CBD5E1',
      metalness: 0.72,
      roughness: 0.34,
    }),
  );
  meshCan.position.set(-0.34, 0.74, -0.06);
  meshCan.castShadow = true;
  group.add(meshCan);

  const meshCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.49, 0.05, 32),
    new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.82, roughness: 0.28 }),
  );
  meshCap.position.set(-0.34, 1.07, -0.06);
  group.add(meshCap);

  // Heater glow inside the mesh when powered
  const heaterMat = new THREE.MeshStandardMaterial({
    color: '#F97316',
    emissive: '#EA580C',
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  const heaterCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), heaterMat);
  heaterCore.position.set(-0.34, 1.08, -0.06);
  group.add(heaterCore);

  addBlueTrimmerPot(group, 0.62, 0.14, -0.22);
  addLm393Ic(group, 0.62, 0.14, 0.34);

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(0.28, 0.17, 0.44);
  group.add(pwrLed.mesh);
  const alertLed = createStatusLed('#EF4444');
  alertLed.mesh.position.set(0.28, 0.17, 0.24);
  group.add(alertLed.mesh);

  addHeaderPinsRow(group, 4, -0.381, 0.04, 0.76, 0.254, true);

  return {
    group,
    setState: (powered, triggered, level01 = 0) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      alertLed.mat.emissiveIntensity = powered && triggered ? 2.1 : 0.04;
      heaterMat.emissiveIntensity = powered ? 0.35 + level01 * 0.9 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 2. IR Flame / Fire Sensor Module
// ---------------------------------------------------------------------------
export function createFlameSensor3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#22456D';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('IR FLAME', 24, 52);
    ctx.font = 'bold 19px monospace';
    ctx.fillText('AO  DO  GND  VCC', 110, h - 20);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.1, 0.14, 1.25),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.44, metalness: 0.12 }),
  );
  pcb.position.y = 0.07;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-0.86, 0]], 0.14);

  // Forward-facing 5mm black IR flame receiver photodiode
  const diodeMat = new THREE.MeshPhysicalMaterial({
    color: '#1E1B4B',
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 0.9,
    emissive: '#F97316',
    emissiveIntensity: 0,
  });
  const diodeCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.44, 24), diodeMat);
  diodeCyl.rotation.x = Math.PI / 2;
  diodeCyl.position.set(0, 0.34, -0.78);
  diodeCyl.castShadow = true;
  group.add(diodeCyl);

  const diodeTip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), diodeMat);
  diodeTip.position.set(0, 0.34, -1.0);
  group.add(diodeTip);

  // Twin bent leads into PCB
  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.2 });
  for (const dx of [-0.09, 0.09]) {
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 8), leadMat);
    lead.position.set(dx, 0.24, -0.52);
    group.add(lead);
  }

  addBlueTrimmerPot(group, 0.56, 0.14, -0.05);
  addLm393Ic(group, -0.25, 0.14, 0.06);

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(-0.62, 0.17, 0.34);
  group.add(pwrLed.mesh);
  const fireLed = createStatusLed('#F97316');
  fireLed.mesh.position.set(-0.36, 0.17, 0.34);
  group.add(fireLed.mesh);

  addHeaderPinsRow(group, 4, -0.381, 0.04, 0.64, 0.254, true);

  return {
    group,
    setState: (powered, triggered) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      fireLed.mat.emissiveIntensity = powered && triggered ? 2.2 : 0.04;
      diodeMat.emissiveIntensity = powered && triggered ? 0.55 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 3. HC-SR501 PIR Motion / Movement Sensor
// ---------------------------------------------------------------------------
export function createPirMotion3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#234F39';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('HC-SR501 PIR', 24, 48);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('VCC   OUT   GND', 142, h - 22);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.35, 0.15, 1.85),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.48, metalness: 0.1 }),
  );
  pcb.position.y = 0.075;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-0.98, 0], [0.98, 0]], 0.15);

  // White polymer Fresnel dome collar + faceted dome
  const collar = new THREE.Mesh(
    roundedBox(1.52, 0.2, 1.52),
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.45 }),
  );
  collar.position.set(0, 0.24, -0.04);
  collar.castShadow = true;
  group.add(collar);

  const fresnelTex = makeFresnelTexture();
  const domeMat = new THREE.MeshPhysicalMaterial({
    map: fresnelTex,
    color: '#F8FAFC',
    roughness: 0.36,
    metalness: 0.02,
    transmission: 0.18,
    thickness: 0.25,
    emissive: '#38BDF8',
    emissiveIntensity: 0,
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    domeMat,
  );
  dome.position.set(0, 0.32, -0.04);
  dome.castShadow = true;
  group.add(dome);

  // Twin orange delay/sensitivity trimmers on side
  const trimMat = new THREE.MeshStandardMaterial({ color: '#B56B3D', roughness: 0.78 });
  for (const dz of [-0.36, 0.32]) {
    const t = new THREE.Mesh(roundedBox(0.26, 0.18, 0.26), trimMat);
    t.position.set(0.95, 0.24, dz);
    group.add(t);
  }

  const trigLed = createStatusLed('#38BDF8');
  trigLed.mesh.position.set(-0.88, 0.18, 0.62);
  group.add(trigLed.mesh);

  addHeaderPinsRow(group, 3, -0.254, 0.04, 0.94, 0.254, true);

  return {
    group,
    setState: (powered, triggered) => {
      trigLed.mat.emissiveIntensity = powered && triggered ? 2.2 : 0.04;
      domeMat.emissiveIntensity = powered && triggered ? 0.32 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 4. MPU-6050 6-Axis Gyroscope & Accelerometer (GY-521)
// ---------------------------------------------------------------------------
export interface GyroModuleHandle {
  group: THREE.Group;
  setState: (powered: boolean, tiltXDeg: number, tiltYDeg: number) => void;
}

export function createGyroMpu60503D(): GyroModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#223D5E';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('GY-521 MPU-6050', 22, 46);
    // X / Y axis arrows
    ctx.strokeStyle = '#C4A44A';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(90, 200);
    ctx.lineTo(175, 200);
    ctx.moveTo(90, 200);
    ctx.lineTo(90, 115);
    ctx.stroke();
    ctx.fillStyle = '#C4A44A';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('X', 184, 208);
    ctx.fillText('Y', 82, 104);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('VCC  GND  SCL  SDA', 110, h - 22);
  });

  const pcb = new THREE.Mesh(
    roundedBox(1.75, 0.14, 1.35),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.76, metalness: 0.04 }),
  );
  pcb.position.y = 0.07;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-0.68, -0.48], [0.68, -0.48]], 0.14);

  // QFN-24 MEMS IC in center
  const qfn = new THREE.Mesh(
    roundedBox(0.38, 0.08, 0.38),
    new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.38, metalness: 0.15 }),
  );
  qfn.position.set(0.08, 0.18, -0.02);
  group.add(qfn);

  // Animated 3D Gimbal Indicator Ring above the chip showing real-time X/Y tilt
  const gimbal = new THREE.Group();
  gimbal.position.set(0.08, 0.48, -0.02);
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    emissive: '#0284C7',
    emissiveIntensity: 0.25,
    metalness: 0.6,
    roughness: 0.25,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.025, 10, 28), ringMat);
  ring.rotation.x = Math.PI / 2;
  gimbal.add(ring);
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: '#FACC15', emissive: '#D97706', emissiveIntensity: 0.3 }),
  );
  arrow.position.y = 0.12;
  gimbal.add(arrow);
  group.add(gimbal);

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(-0.52, 0.17, 0.28);
  group.add(pwrLed.mesh);

  addHeaderPinsRow(group, 4, -0.381, 0.04, 0.68, 0.254, true);

  return {
    group,
    setState: (powered, tiltXDeg, tiltYDeg) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.6 : 0.04;
      ringMat.emissiveIntensity = powered ? 0.85 : 0.05;
      gimbal.rotation.z = THREE.MathUtils.degToRad(-tiltXDeg * 0.7);
      gimbal.rotation.x = THREE.MathUtils.degToRad(tiltYDeg * 0.7);
    },
  };
}

// ---------------------------------------------------------------------------
// 5. DHT22 (AM2302) Precision Temp & Humidity Sensor
// ---------------------------------------------------------------------------
export function createDht223D(): SensorModuleHandle {
  const group = new THREE.Group();
  const faceTex = makeSilkscreenTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('AM2302', 58, 52);
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#2A5E82';
    ctx.fillText('DHT22', 82, 82);
    // Ventilation louver grid
    ctx.fillStyle = '#1E293B';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillRect(32 + c * 50, 108 + r * 36, 36, 22);
      }
    }
  });

  const bodyMat = new THREE.MeshStandardMaterial({ color: '#D8DCE2', roughness: 0.78, metalness: 0.02 });
  const frontMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.78, metalness: 0.02 });
  const body = createBeveledFaceGroup(1.18, 1.32, 0.56, bodyMat, frontMat, 'front', undefined, 0.055);
  body.position.set(0, 0.82, 0);
  group.add(body);

  // Top mounting ear with hole
  const ear = new THREE.Mesh(roundedBox(0.68, 0.34, 0.14), bodyMat);
  ear.position.set(0, 1.62, -0.18);
  group.add(ear);
  const grommet = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.03, 10, 20),
    new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.8, roughness: 0.3 }),
  );
  grommet.position.set(0, 1.64, -0.11);
  group.add(grommet);

  // 3 breadboard leads (VCC, DATA, GND)
  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 });
  for (let i = -1; i <= 1; i++) {
    const leg = new THREE.Mesh(roundedBox(0.05, 0.32, 0.05), leadMat);
    leg.position.set(i * 0.254, 0.02, 0);
    group.add(leg);
  }

  const indLed = createStatusLed('#38BDF8');
  indLed.mesh.position.set(0.42, 1.38, 0.285);
  group.add(indLed.mesh);

  return {
    group,
    setState: (powered) => {
      indLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Soil Moisture / Water Level Sensor
// ---------------------------------------------------------------------------
export function createSoilMoisture3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1E4366';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('SOIL MOISTURE', 20, 44);
    ctx.font = 'bold 19px monospace';
    ctx.fillText('VCC  GND  DO  AO', 102, h - 18);
  });

  // Comparator module PCB
  const pcb = new THREE.Mesh(
    roundedBox(1.75, 0.14, 1.2),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.45, metalness: 0.12 }),
  );
  pcb.position.set(0, 0.07, 0.28);
  pcb.castShadow = true;
  group.add(pcb);

  addBlueTrimmerPot(group, 0.42, 0.14, 0.18);
  addLm393Ic(group, -0.28, 0.14, 0.22);

  // Twin-forked gold-immersion sensing probe extending forward (-Z)
  const forkMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.55 });
  const goldTraceMat = new THREE.MeshStandardMaterial({
    color: '#D4AF37',
    metalness: 0.9,
    roughness: 0.2,
    emissive: '#0284C7',
    emissiveIntensity: 0,
  });
  const bridge = new THREE.Mesh(roundedBox(1.1, 0.12, 0.36), forkMat);
  bridge.position.set(0, 0.08, -0.44);
  group.add(bridge);

  for (const fx of [-0.32, 0.32]) {
    const prong = new THREE.Mesh(roundedBox(0.28, 0.1, 1.25), forkMat);
    prong.position.set(fx, 0.07, -1.16);
    prong.castShadow = true;
    group.add(prong);
    const trace = new THREE.Mesh(roundedBox(0.18, 0.025, 1.12), goldTraceMat);
    trace.position.set(fx, 0.13, -1.14);
    group.add(trace);
  }

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(-0.62, 0.17, 0.55);
  group.add(pwrLed.mesh);
  const wetLed = createStatusLed('#38BDF8');
  wetLed.mesh.position.set(-0.36, 0.17, 0.55);
  group.add(wetLed.mesh);

  addHeaderPinsRow(group, 4, -0.381, 0.04, 0.9, 0.254, true);

  return {
    group,
    setState: (powered, triggered, level01 = 0) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      wetLed.mat.emissiveIntensity = powered && triggered ? 2.0 : 0.04;
      goldTraceMat.emissiveIntensity = powered ? level01 * 0.45 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 7. KY-037 High-Sensitivity Sound / Microphone Sensor
// ---------------------------------------------------------------------------
export function createSoundSensor3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6E2A2D';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('KY-037 MIC', 22, 48);
    ctx.font = 'bold 19px monospace';
    ctx.fillText('AO   G   +   DO', 112, h - 18);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.15, 0.14, 1.25),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.44, metalness: 0.12 }),
  );
  pcb.position.y = 0.07;
  pcb.castShadow = true;
  group.add(pcb);

  // Electret condenser mic capsule on front edge
  const micBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.42, 28),
    new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.24 }),
  );
  micBody.rotation.x = Math.PI / 2;
  micBody.position.set(0, 0.38, -0.78);
  micBody.castShadow = true;
  group.add(micBody);

  const micFelt = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 24),
    new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.95 }),
  );
  micFelt.position.set(0, 0.38, -0.995);
  micFelt.rotation.y = Math.PI;
  group.add(micFelt);

  addBlueTrimmerPot(group, 0.56, 0.14, -0.06);
  addLm393Ic(group, -0.25, 0.14, 0.06);

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(-0.68, 0.17, 0.34);
  group.add(pwrLed.mesh);
  const sigLed = createStatusLed('#FACC15');
  sigLed.mesh.position.set(-0.42, 0.17, 0.34);
  group.add(sigLed.mesh);

  addHeaderPinsRow(group, 4, -0.381, 0.04, 0.64, 0.254, true);

  return {
    group,
    setState: (powered, triggered) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      sigLed.mat.emissiveIntensity = powered && triggered ? 2.2 : 0.04;
    },
  };
}

// ---------------------------------------------------------------------------
// 8. IR Obstacle / Line-Tracking Sensor Module
// ---------------------------------------------------------------------------
export function createIrObstacle3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1E4661';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('IR OBSTACLE', 22, 48);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('OUT  GND  VCC', 132, h - 18);
  });

  const pcb = new THREE.Mesh(
    roundedBox(1.95, 0.14, 1.25),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.44, metalness: 0.12 }),
  );
  pcb.position.y = 0.07;
  pcb.castShadow = true;
  group.add(pcb);

  // Twin side-by-side IR emitter (clear blue tint) + IR receiver (black tinted)
  const emitterMat = new THREE.MeshPhysicalMaterial({
    color: '#E0F2FE',
    roughness: 0.1,
    transmission: 0.65,
    thickness: 0.2,
    emissive: '#38BDF8',
    emissiveIntensity: 0,
  });
  const rxMat = new THREE.MeshPhysicalMaterial({
    color: '#0F172A',
    roughness: 0.14,
    clearcoat: 0.9,
  });

  const makeDiode = (x: number, mat: THREE.Material) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.4, 20), mat);
    cyl.rotation.x = Math.PI / 2;
    cyl.position.set(x, 0.32, -0.78);
    group.add(cyl);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 14), mat);
    tip.position.set(x, 0.32, -0.98);
    group.add(tip);
  };
  makeDiode(-0.28, emitterMat);
  makeDiode(0.28, rxMat);

  addBlueTrimmerPot(group, 0.48, 0.14, 0.02);
  addLm393Ic(group, -0.22, 0.14, 0.08);

  const pwrLed = createStatusLed('#22C55E');
  pwrLed.mesh.position.set(-0.62, 0.17, 0.36);
  group.add(pwrLed.mesh);
  const obsLed = createStatusLed('#EF4444');
  obsLed.mesh.position.set(-0.36, 0.17, 0.36);
  group.add(obsLed.mesh);

  addHeaderPinsRow(group, 3, -0.254, 0.04, 0.64, 0.254, true);

  return {
    group,
    setState: (powered, triggered) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      obsLed.mat.emissiveIntensity = powered && triggered ? 2.1 : 0.04;
      emitterMat.emissiveIntensity = powered ? 0.5 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 9. 5V Single-Channel Songle Relay Module
// ---------------------------------------------------------------------------
export function createRelay5v3D(): SensorModuleHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#20496B';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('5V RELAY', 24, 44);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('VCC  GND  IN', 155, h - 18);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.55, 0.16, 1.75),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.76, metalness: 0.04 }),
  );
  pcb.position.y = 0.08;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-1.08, -0.68], [1.08, -0.68], [-1.08, 0.68], [1.08, 0.68]], 0.16);

  // Songle Blue Relay Cube with authentic spec sheet printed on top
  const songleTex = makeSilkscreenTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2D6082';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('SONGLE', 24, 52);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('SRD-05VDC-SL-C', 24, 96);
    ctx.font = '18px monospace';
    ctx.fillText('10A 250VAC', 24, 142);
    ctx.fillText('10A 30VDC', 24, 174);
  });
  const relayBlue = new THREE.MeshStandardMaterial({ color: '#2D6082', roughness: 0.78, metalness: 0.02 });
  const relayTop = new THREE.MeshStandardMaterial({ map: songleTex, roughness: 0.76, metalness: 0.02 });
  const cube = createBeveledFaceGroup(1.15, 0.96, 0.96, relayBlue, relayTop, 'top', undefined, 0.055);
  cube.position.set(0.05, 0.64, -0.05);
  group.add(cube);

  // Green 3-pin screw terminal block (NO, COM, NC) on left edge
  const termMat = new THREE.MeshStandardMaterial({ color: '#2E6648', roughness: 0.78, metalness: 0.02 });
  const termBlock = new THREE.Mesh(roundedBox(0.46, 0.56, 1.18), termMat);
  termBlock.position.set(-0.92, 0.44, -0.05);
  termBlock.castShadow = true;
  group.add(termBlock);

  const screwMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.24 });
  for (const dz of [-0.36, 0, 0.36]) {
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16), screwMat);
    screw.position.set(-0.92, 0.74, -0.05 + dz);
    group.add(screw);
  }

  // PC817 Optocoupler IC on right
  const opto = new THREE.Mesh(
    roundedBox(0.28, 0.16, 0.36),
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.45 }),
  );
  opto.position.set(0.86, 0.24, -0.1);
  group.add(opto);

  const pwrLed = createStatusLed('#EF4444');
  pwrLed.mesh.position.set(0.86, 0.19, 0.42);
  group.add(pwrLed.mesh);
  const coilLed = createStatusLed('#22C55E');
  coilLed.mesh.position.set(0.86, 0.19, 0.22);
  group.add(coilLed.mesh);

  addHeaderPinsRow(group, 3, -0.254, 0.04, 0.88, 0.254, true);

  return {
    group,
    setState: (powered, energized) => {
      pwrLed.mat.emissiveIntensity = powered ? 1.5 : 0.04;
      coilLed.mat.emissiveIntensity = powered && energized ? 2.2 : 0.04;
    },
  };
}

// ---------------------------------------------------------------------------
// 10. Toroid Ferrite Inductor (100µH, Breadboard)
// ---------------------------------------------------------------------------
export function createInductor3D(): THREE.Group {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#2B303A',
    roughness: 0.68,
    metalness: 0.25,
  });
  const core = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.11, 16, 32), coreMat);
  core.position.set(0, 0.42, 0);
  core.castShadow = true;
  group.add(core);

  // 14 enameled copper windings around the ferrite toroid
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#D97706',
    metalness: 0.88,
    roughness: 0.2,
  });
  const turns = 14;
  for (let i = 0; i < turns; i++) {
    const theta = (i / turns) * Math.PI * 2;
    const turn = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 8, 16), copperMat);
    turn.position.set(Math.cos(theta) * 0.26, 0.42 + Math.sin(theta) * 0.26, 0);
    turn.rotation.y = Math.PI / 2;
    turn.rotation.x = theta;
    group.add(turn);
  }

  // Twin tinned breadboard leads spanning 2 columns (±0.127)
  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.2 });
  for (const dx of [-0.127, 0.127]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 10), leadMat);
    leg.position.set(dx, 0.1, 0);
    group.add(leg);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 11. 104 (0.1µF) Ceramic Disc Capacitor (Breadboard)
// ---------------------------------------------------------------------------
export function createCeramicCap3D(): THREE.Group {
  const group = new THREE.Group();
  const discTex = makeSilkscreenTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 82px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('104', w / 2, h / 2 + 28);
  });

  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: discTex,
    roughness: 0.22,
    metalness: 0.04,
    clearcoat: 0.85,
  });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24), bodyMat);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, 0.44, 0);
  disc.castShadow = true;
  group.add(disc);

  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 });
  for (const dx of [-0.127, 0.127]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 10), leadMat);
    leg.position.set(dx, 0.14, 0);
    group.add(leg);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 12 & 13. TO-220 Power Semiconductors (IRFZ44N MOSFET & LM7805 Regulator)
// ---------------------------------------------------------------------------
function createTo220Package(labelLine1: string, labelLine2: string): {
  group: THREE.Group;
  statusMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const faceTex = makeSilkscreenTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#141922';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(labelLine1, w / 2, 105);
    ctx.font = '24px monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(labelLine2, w / 2, 152);
  });

  const blackMat = new THREE.MeshStandardMaterial({ color: '#141922', roughness: 0.46, metalness: 0.1 });
  const frontMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.46, metalness: 0.1 });
  const epoxy = createBeveledFaceGroup(0.68, 0.62, 0.28, blackMat, frontMat, 'front', undefined, 0.03);
  epoxy.position.set(0, 0.56, 0);
  group.add(epoxy);

  // Brushed aluminum mounting tab with bolt hole
  const tabMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.24 });
  const tab = new THREE.Mesh(roundedBox(0.68, 0.4, 0.08), tabMat);
  tab.position.set(0, 1.07, -0.1);
  tab.castShadow = true;
  group.add(tab);

  const boltHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.09, 18),
    new THREE.MeshStandardMaterial({ color: '#090D12', roughness: 0.9 }),
  );
  boltHole.rotation.x = Math.PI / 2;
  boltHole.position.set(0, 1.09, -0.1);
  group.add(boltHole);

  // 3 breadboard-spaced leads (pitch 0.254)
  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 });
  for (let i = -1; i <= 1; i++) {
    const leg = new THREE.Mesh(roundedBox(0.05, 0.34, 0.03), leadMat);
    leg.position.set(i * 0.254, 0.1, 0);
    group.add(leg);
  }

  const statusMat = new THREE.MeshStandardMaterial({
    color: '#22C55E',
    emissive: '#22C55E',
    emissiveIntensity: 0.04,
  });
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), statusMat);
  dot.position.set(0.24, 0.78, 0.145);
  group.add(dot);

  return { group, statusMat };
}

export function createMosfet3D(): SensorModuleHandle {
  const { group, statusMat } = createTo220Package('IRFZ44N', 'G   D   S');
  return {
    group,
    setState: (powered, conducting) => {
      statusMat.emissiveIntensity = powered && conducting ? 1.8 : 0.04;
    },
  };
}

export function createVreg78053D(): SensorModuleHandle {
  const { group, statusMat } = createTo220Package('L7805CV', 'IN GND 5V');
  return {
    group,
    setState: (powered, regulating) => {
      statusMat.emissiveIntensity = powered && regulating ? 1.8 : 0.04;
    },
  };
}

// ---------------------------------------------------------------------------
// 14. 28BYJ-48 5V Geared Stepper Motor
// ---------------------------------------------------------------------------
export interface StepperMotorHandle {
  group: THREE.Group;
  setAngle: (radians: number, active: boolean) => void;
}

export function createStepperMotor3D(): StepperMotorHandle {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#94A3B8',
    metalness: 0.82,
    roughness: 0.3,
  });
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.72, 32), metalMat);
  can.position.set(0, 0.36, 0);
  can.castShadow = true;
  can.receiveShadow = true;
  group.add(can);

  // Stamped mounting ears
  const ear = new THREE.Mesh(roundedBox(2.15, 0.08, 0.38), metalMat);
  ear.position.set(0, 0.68, 0);
  ear.castShadow = true;
  group.add(ear);

  // Blue plastic rear wire connector housing
  const blueMat = new THREE.MeshStandardMaterial({ color: '#2B567D', roughness: 0.78, metalness: 0.02 });
  const shroud = new THREE.Mesh(roundedBox(0.74, 0.56, 0.46), blueMat);
  shroud.position.set(0, 0.34, 0.76);
  shroud.castShadow = true;
  group.add(shroud);

  // Offset brass collar + rotating output shaft & indicator wheel
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24),
    new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.88, roughness: 0.22 }),
  );
  collar.position.set(0, 0.78, -0.24);
  group.add(collar);

  const rotor = new THREE.Group();
  rotor.position.set(0, 0.86, -0.24);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 18), metalMat);
  shaft.position.y = 0.18;
  rotor.add(shaft);

  const wheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.08, 28),
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.4 }),
  );
  wheel.position.y = 0.34;
  rotor.add(wheel);

  const pointerMat = new THREE.MeshStandardMaterial({
    color: '#0284C7',
    emissive: '#0284C7',
    emissiveIntensity: 0.15,
  });
  const pointer = new THREE.Mesh(roundedBox(0.08, 0.04, 0.34), pointerMat);
  pointer.position.set(0, 0.39, -0.12);
  rotor.add(pointer);
  group.add(rotor);

  // 5-pin JST/DuPont control header (IN1, IN2, IN3, IN4, VCC)
  addHeaderPinsRow(group, 5, -0.508, 0.04, 1.06, 0.254, true);

  return {
    group,
    setAngle: (radians, active) => {
      rotor.rotation.y = radians;
      pointerMat.emissiveIntensity = active ? 1.2 : 0.1;
    },
  };
}

// ---------------------------------------------------------------------------
// 15. KY-023 Dual-Axis Analog Thumb Joystick
// ---------------------------------------------------------------------------
export interface JoystickHandle {
  group: THREE.Group;
  setTilt: (xNorm: number, yNorm: number, pressed: boolean) => void;
}

export function createJoystick3D(): JoystickHandle {
  const group = new THREE.Group();
  const pcbTex = makeSilkscreenTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('KY-023 JOYSTICK', 24, 46);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('GND +5V VRx VRy SW', 92, h - 22);
  });

  const pcb = new THREE.Mesh(
    roundedBox(2.1, 0.15, 2.2),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.76, metalness: 0.04 }),
  );
  pcb.position.y = 0.075;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);
  addPcbMountingHoles(group, [[-0.86, -0.92], [0.86, -0.92], [-0.86, 0.92], [0.86, 0.92]], 0.15);

  // Gimbal metal housing + twin green side potentiometers
  const gimbalBox = new THREE.Mesh(
    roundedBox(1.12, 0.62, 1.12),
    new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.78, roughness: 0.3 }),
  );
  gimbalBox.position.set(0, 0.46, -0.1);
  gimbalBox.castShadow = true;
  group.add(gimbalBox);

  const potGreen = new THREE.MeshStandardMaterial({ color: '#2E6648', roughness: 0.78, metalness: 0.02 });
  const potX = new THREE.Mesh(roundedBox(0.16, 0.46, 0.62), potGreen);
  potX.position.set(0.62, 0.42, -0.1);
  group.add(potX);
  const potY = new THREE.Mesh(roundedBox(0.62, 0.46, 0.16), potGreen);
  potY.position.set(0, 0.42, -0.72);
  group.add(potY);

  // Articulated thumbstick pivot
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, 0.74, -0.1);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.56, 16),
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.55 }),
  );
  stem.position.y = 0.28;
  stickPivot.add(stem);

  const capMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.72, metalness: 0.05 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.52, 0.24, 32), capMat);
  cap.position.y = 0.64;
  cap.castShadow = true;
  stickPivot.add(cap);

  const gripRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.045, 10, 28),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 }),
  );
  gripRing.rotation.x = Math.PI / 2;
  gripRing.position.y = 0.76;
  stickPivot.add(gripRing);
  group.add(stickPivot);

  addHeaderPinsRow(group, 5, -0.508, 0.04, 1.1, 0.254, true);

  return {
    group,
    setTilt: (xNorm, yNorm, pressed) => {
      stickPivot.rotation.z = -xNorm * 0.42;
      stickPivot.rotation.x = yNorm * 0.42;
      stickPivot.position.y = pressed ? 0.66 : 0.74;
    },
  };
}

// ---------------------------------------------------------------------------
// 16. 10-Segment Multi-Color LED Bar Graph (Breadboard DIP)
// ---------------------------------------------------------------------------
export interface LedBarGraphHandle {
  group: THREE.Group;
  setLevel: (litCount0to10: number) => void;
}

export function createLedBarGraph3D(): LedBarGraphHandle {
  const group = new THREE.Group();
  const housing = new THREE.Mesh(
    roundedBox(2.45, 0.52, 0.96),
    new THREE.MeshStandardMaterial({ color: '#141B24', roughness: 0.48, metalness: 0.1 }),
  );
  housing.position.set(0, 0.28, 0);
  housing.castShadow = true;
  housing.receiveShadow = true;
  group.add(housing);

  const segColors = [
    '#22C55E', '#22C55E', '#22C55E', '#22C55E', '#22C55E', '#22C55E',
    '#FACC15', '#FACC15',
    '#EF4444', '#EF4444',
  ];
  const segMats: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < 10; i++) {
    const sx = -1.06 + i * 0.235;
    const mat = new THREE.MeshStandardMaterial({
      color: '#334155',
      emissive: segColors[i],
      emissiveIntensity: 0.04,
      roughness: 0.28,
    });
    segMats.push(mat);
    const bar = new THREE.Mesh(roundedBox(0.15, 0.06, 0.68), mat);
    bar.position.set(sx, 0.545, 0);
    group.add(bar);
  }

  // Breadboard side pins across center ravine
  const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 });
  for (let i = 0; i < 4; i++) {
    const px = -0.381 + i * 0.254;
    for (const pz of [-0.4, 0.4]) {
      const pin = new THREE.Mesh(roundedBox(0.045, 0.24, 0.045), leadMat);
      pin.position.set(px, -0.05, pz);
      group.add(pin);
    }
  }

  return {
    group,
    setLevel: (litCount0to10) => {
      const clamped = Math.max(0, Math.min(10, Math.round(litCount0to10)));
      for (let i = 0; i < 10; i++) {
        const on = i < clamped;
        segMats[i].color.set(on ? segColors[i] : '#334155');
        segMats[i].emissiveIntensity = on ? 1.45 : 0.03;
      }
    },
  };
}
