import * as THREE from 'three';
import {
  PITCH,
  UNO_D,
  UNO_PCB_BOTTOM_Y,
  UNO_PCB_TOP_Y,
  UNO_POS,
  UNO_THICK,
  UNO_W,
} from './socketRegistry';
import {
  createFemaleSocketCollarGeometry,
  roundedBox,
} from './pcbDetailKit';
import { createContactShadowTexture } from './workbenchScene';

export type UnoR4Variant = 'wifi' | 'minima';

export interface UnoModelHandle {
  group: THREE.Group;
  resetHitMesh: THREE.Mesh;
  updateVisualState: (params: {
    ledPower: boolean;
    led13: boolean;
    ledTX: boolean;
    hoverReset: boolean;
    delta: number;
  }) => void;
  triggerResetPress: () => void;
}

const _targetColor = new THREE.Color();
const _matrixColor = new THREE.Color();

// 12x8 LED Matrix bitmaps for Arduino UNO R4 WiFi
const R4_HEART_BITMAP: readonly string[] = [
  '............',
  '..##....##..',
  '.####..####.',
  '.##########.',
  '..########..',
  '...######...',
  '....####....',
  '.....##.....',
];

const R4_TEXT_BITMAP: readonly string[] = [
  '............',
  '.####...##..',
  '.#...#.#.#..',
  '.####.#..#..',
  '.#..#.#####.',
  '.#...#...#..',
  '.#...#...#..',
  '............',
];

function createUnoR4PcbTextures(
  maxAnisotropy: number,
  variant: UnoR4Variant,
): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
} {
  const TEX_W = 2048;
  const TEX_H = 1592;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = TEX_W;
  colorCanvas.height = TEX_H;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = TEX_W;
  bumpCanvas.height = TEX_H;
  const btx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = TEX_W;
  roughCanvas.height = TEX_H;
  const rtx = roughCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = TEX_W;
  metalCanvas.height = TEX_H;
  const mtx = metalCanvas.getContext('2d')!;

  const px = (x: number) => ((x + UNO_W / 2) / UNO_W) * TEX_W;
  const pz = (z: number) => ((z + UNO_D / 2) / UNO_D) * TEX_H;
  const sc = TEX_W / UNO_W;

  // Authentic Arduino UNO R4 Deep Signature Teal Solder Mask
  const pcbGrad = ctx.createLinearGradient(0, 0, TEX_W, TEX_H);
  if (variant === 'wifi') {
    pcbGrad.addColorStop(0, '#006E78');
    pcbGrad.addColorStop(0.5, '#005D67');
    pcbGrad.addColorStop(1, '#004A54');
  } else {
    pcbGrad.addColorStop(0, '#00737E');
    pcbGrad.addColorStop(0.5, '#00626C');
    pcbGrad.addColorStop(1, '#004E58');
  }
  ctx.fillStyle = pcbGrad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // Subtle FR4 fiberglass weave
  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  for (let i = 0; i < TEX_W; i += 8) ctx.fillRect(i, 0, 2, TEX_H);
  for (let j = 0; j < TEX_H; j += 8) ctx.fillRect(0, j, TEX_W, 2);

  btx.fillStyle = '#585858';
  btx.fillRect(0, 0, TEX_W, TEX_H);

  // Glossy-satin PCB solder mask (~0.40 roughness) contrasted against gleaming solder pads (~0.14)
  rtx.fillStyle = '#666666';
  rtx.fillRect(0, 0, TEX_W, TEX_H);

  // Dielectric solder mask base metalness (~0.02)
  mtx.fillStyle = '#060606';
  mtx.fillRect(0, 0, TEX_W, TEX_H);

  const drawTrace = (pts: [number, number][], widthCm = 0.036) => {
    if (pts.length < 2) return;
    const stroke = (target: CanvasRenderingContext2D, color: string, width: number) => {
      target.save();
      target.strokeStyle = color;
      target.lineWidth = width;
      target.lineCap = 'round';
      target.lineJoin = 'round';
      target.beginPath();
      target.moveTo(px(pts[0][0]), pz(pts[0][1]));
      for (let i = 1; i < pts.length; i++) target.lineTo(px(pts[i][0]), pz(pts[i][1]));
      target.stroke();
      target.restore();
    };
    stroke(ctx, 'rgba(0, 38, 44, 0.56)', (widthCm + 0.016) * sc);
    stroke(ctx, 'rgba(42, 206, 220, 0.58)', widthCm * sc);
    stroke(btx, '#D2D2D2', widthCm * sc);
    stroke(rtx, '#484848', widthCm * sc);
  };

  // Modern Renesas RA4M1 fanout traces to digital, analog, USB-C, and buck power stage
  for (let i = 0; i < 12; i++) {
    const icX = -0.78 + i * 0.085;
    const topPinX = i < 6 ? -0.635 + i * PITCH : 1.04 + (i - 6) * PITCH;
    drawTrace(
      [
        [icX, 0.16],
        [icX, -0.35 - (i % 4) * 0.12],
        [topPinX, -1.38],
        [topPinX, -2.28],
      ],
      0.032,
    );
  }
  for (let i = 0; i < 6; i++) {
    const icX = -0.1 + i * 0.095;
    const anaX = 1.3 + i * PITCH;
    drawTrace(
      [
        [icX, 1.24],
        [icX, 1.56 + (i % 3) * 0.07],
        [anaX, 1.92],
        [anaX, 2.28],
      ],
      0.032,
    );
  }
  // USB-C differential pair to RA4M1 / ESP32-S3
  drawTrace(
    [
      [-2.55, -1.24],
      [-1.7, -1.24],
      [-1.2, -0.75],
      [-0.78, 0.25],
    ],
    0.04,
  );
  drawTrace(
    [
      [-2.55, -1.12],
      [-1.62, -1.12],
      [-1.12, -0.65],
      [-0.7, 0.3],
    ],
    0.04,
  );
  // 6-24V Barrel to buck power stage
  drawTrace(
    [
      [-2.15, 1.58],
      [-1.64, 1.58],
      [-1.64, 1.18],
      [-0.85, 1.18],
      [-0.6, 1.95],
      [-0.1, 2.28],
    ],
    0.06,
  );

  // Subtle decorative R4 wave lines on right-side silkscreen area
  ctx.strokeStyle = 'rgba(234, 239, 245, 0.14)';
  ctx.lineWidth = 0.018 * sc;
  ctx.strokeRect(px(-3.32), pz(-2.54), 6.42 * sc, 5.08 * sc);

  const drawVia = (x: number, z: number, outerR = 0.055, innerR = 0.022) => {
    const cx = px(x);
    const cz = pz(z);
    const oR = outerR * sc;
    const iR = innerR * sc;

    ctx.beginPath();
    ctx.arc(cx, cz, oR, 0, Math.PI * 2);
    ctx.fillStyle = '#E2BC54';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cz, iR, 0, Math.PI * 2);
    ctx.fillStyle = '#081014';
    ctx.fill();

    btx.beginPath();
    btx.arc(cx, cz, oR, 0, Math.PI * 2);
    btx.fillStyle = '#EAEAEA';
    btx.fill();
    btx.beginPath();
    btx.arc(cx, cz, iR, 0, Math.PI * 2);
    btx.fillStyle = '#181818';
    btx.fill();

    // Glossy metallic solder pad roughness (~0.14) & high metalness (~0.95)
    rtx.beginPath();
    rtx.arc(cx, cz, oR, 0, Math.PI * 2);
    rtx.fillStyle = '#222222';
    rtx.fill();

    mtx.beginPath();
    mtx.arc(cx, cz, oR, 0, Math.PI * 2);
    mtx.fillStyle = '#F2F2F2';
    mtx.fill();
    mtx.beginPath();
    mtx.arc(cx, cz, iR, 0, Math.PI * 2);
    mtx.fillStyle = '#050505';
    mtx.fill();
  };

  [
    [-0.635, -1.72],
    [-0.381, -1.72],
    [0.2, -1.55],
    [0.85, -1.45],
    [1.45, -1.55],
    [2.15, 1.65],
    [-0.45, 1.7],
    [-1.15, 0.4],
    [2.58, 0.85],
    [-1.1, 1.68],
  ].forEach(([vx, vz]) => drawVia(vx, vz));

  // Mounting hole rings
  [
    [-2.03, -2.18],
    [3.02, -1.85],
    [3.02, 1.85],
    [-1.9, 2.18],
  ].forEach(([mx, mz]) => drawVia(mx, mz, 0.23, 0.145));

  // Crisp White Silkscreen Labels (#EAEFF5 calibrated well below 1.15 bloom threshold)
  ctx.fillStyle = '#EAEFF5';
  ctx.strokeStyle = '#EAEFF5';
  btx.fillStyle = '#DCDCDC';

  const topLeftPins = ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'];
  ctx.font = `700 ${Math.round(0.11 * sc)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  topLeftPins.forEach((lbl, idx) => {
    const x = -1.651 + idx * PITCH;
    ctx.save();
    ctx.translate(px(x), pz(-1.9));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  });

  const topRightPins = ['7', '~6', '~5', '4', '~3', '2', 'TX>1', 'RX<0'];
  topRightPins.forEach((lbl, idx) => {
    const x = 1.04 + idx * PITCH;
    ctx.save();
    ctx.translate(px(x), pz(-1.9));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  });

  ctx.font = `700 ${Math.round(0.105 * sc)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('DIGITAL (PWM ~)', px(1.05), pz(-1.54));

  const powerPins = ['NC', 'IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'VIN'];
  ctx.font = `700 ${Math.round(0.102 * sc)}px "JetBrains Mono", monospace`;
  powerPins.forEach((lbl, idx) => {
    const x = -0.88 + idx * PITCH;
    ctx.save();
    ctx.translate(px(x), pz(1.88));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  });
  ctx.font = `700 ${Math.round(0.102 * sc)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('POWER', px(0.0), pz(1.5));

  const analogPins = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
  ctx.font = `700 ${Math.round(0.105 * sc)}px "JetBrains Mono", monospace`;
  analogPins.forEach((lbl, idx) => {
    const x = 1.3 + idx * PITCH;
    ctx.save();
    ctx.translate(px(x), pz(1.9));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  });
  ctx.font = `700 ${Math.round(0.102 * sc)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('ANALOG IN', px(1.94), pz(1.5));

  // Authentic UNO R4 Logo & Inverted R4 Badge
  ctx.textAlign = 'left';
  ctx.font = `800 ${Math.round(0.3 * sc)}px "Outfit", sans-serif`;
  ctx.fillText('UNO', px(0.32), pz(-0.82));

  // Inverted white R4 badge (signature UNO R4 graphic)
  const badgeW = variant === 'wifi' ? 0.92 : 1.08;
  ctx.fillStyle = '#EAEFF5';
  ctx.fillRect(px(1.16), pz(-0.99), badgeW * sc, 0.3 * sc);
  ctx.fillStyle = '#00545E';
  ctx.font = `800 ${Math.round(0.15 * sc)}px "Outfit", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(
    variant === 'wifi' ? 'R4 WiFi' : 'R4 MINIMA',
    px(1.16 + badgeW / 2),
    pz(-0.84),
  );

  // Arduino outline mark + RA4M1 subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = '#EAEFF5';
  ctx.lineWidth = 0.035 * sc;
  ctx.strokeRect(px(-0.66), pz(-0.98), 0.86 * sc, 0.28 * sc);
  ctx.font = `800 ${Math.round(0.14 * sc)}px "Outfit", sans-serif`;
  ctx.fillText('ARDUINO', px(-0.59), pz(-0.84));

  ctx.font = `600 ${Math.round(0.088 * sc)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(234, 239, 245, 0.88)';
  ctx.fillText('RA4M1 · 48MHz · 32-BIT', px(0.32), pz(-0.56));

  // Component & Status Silkscreen Labels
  ctx.fillStyle = '#EAEFF5';
  ctx.font = `700 ${Math.round(0.105 * sc)}px "JetBrains Mono", monospace`;
  ctx.fillText('L', px(0.14), pz(-1.32));
  ctx.fillText('TX', px(-0.2), pz(-1.26));
  ctx.fillText('RX', px(-0.54), pz(-1.26));
  ctx.fillText('ON', px(2.5), pz(-0.98));
  ctx.fillText('RESET', px(-2.65), pz(-1.66));
  ctx.fillText('ICSP', px(2.74), pz(-0.42));
  ctx.fillText('USB-C', px(-2.55), pz(-0.58));
  ctx.fillText('6-24V', px(-2.68), pz(0.95));

  if (variant === 'wifi') {
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(0.082 * sc)}px "JetBrains Mono", monospace`;
    ctx.fillText('12×8 LED MATRIX', px(1.45), pz(1.24));
    ctx.fillText('QWIIC', px(2.72), pz(1.44));
    // Silkscreen border frame around the 12x8 LED matrix
    ctx.strokeStyle = 'rgba(234, 239, 245, 0.65)';
    ctx.lineWidth = 0.02 * sc;
    ctx.strokeRect(px(1.45 - 1.18), pz(0.38 - 0.8), 2.36 * sc, 1.6 * sc);
  } else {
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(0.088 * sc)}px "JetBrains Mono", monospace`;
    ctx.fillText('SWD DEBUG', px(1.48), pz(1.04));
    ctx.font = `800 ${Math.round(0.16 * sc)}px "Outfit", sans-serif`;
    ctx.fillStyle = 'rgba(234, 239, 245, 0.35)';
    ctx.fillText('MINIMA', px(1.48), pz(-0.14));
  }

  btx.textAlign = 'left';
  btx.font = `800 ${Math.round(0.3 * sc)}px "Outfit", sans-serif`;
  btx.fillText('UNO', px(0.32), pz(-0.82));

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

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;

  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  metalnessMap.colorSpace = THREE.NoColorSpace;
  metalnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  metalnessMap.magFilter = THREE.LinearFilter;
  metalnessMap.anisotropy = maxAnisotropy;
  metalnessMap.needsUpdate = true;

  return { albedoMap, bumpMap, roughnessMap, metalnessMap };
}

function createRa4m1ChipTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181C22';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle chamfer frame
  ctx.strokeStyle = '#252B35';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 484);

  // Pin-1 recessed dot
  ctx.fillStyle = '#0B0E12';
  ctx.beginPath();
  ctx.arc(76, 76, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#CBD5E1';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px "Outfit", sans-serif';
  ctx.fillText('RENESAS', 256, 195);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText('RA4M1', 256, 270);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillText('R7FA4M1AB · 48MHz', 256, 338);
  ctx.fillText('ARM CORTEX-M4', 256, 386);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createEsp32S3ShieldTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#B2BCC9');
  grad.addColorStop(0.5, '#96A0AF');
  grad.addColorStop(1, '#7D8797');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal brushed lines
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < 512; y += 4) ctx.fillRect(0, y, 512, 1);

  ctx.strokeStyle = '#626D7D';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 476, 476);

  ctx.fillStyle = '#1E2734';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px "Outfit", sans-serif';
  ctx.fillText('ESP32-S3', 256, 165);
  ctx.font = '700 36px "JetBrains Mono", monospace';
  ctx.fillText('MINI-1', 256, 232);
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillStyle = '#334155';
  ctx.fillText('Wi-Fi + BLE 5.0', 256, 302);

  // Wi-Fi arc emblem
  ctx.strokeStyle = '#1E2734';
  ctx.lineWidth = 8;
  [22, 42, 62].forEach((r) => {
    ctx.beginPath();
    ctx.arc(256, 420, r, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#D4D4D4';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 185 + ((y * 37) % 58);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createStadiumShape(width: number, height: number): THREE.Shape {
  const r = Math.min(width, height) / 2;
  const straight = Math.max(0.001, width / 2 - r);
  const s = new THREE.Shape();
  s.absarc(-straight, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  s.absarc(straight, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.closePath();
  return s;
}

export function createUnoModel3D(
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(res: T) => T,
  variant: UnoR4Variant = 'wifi',
): UnoModelHandle {
  const unoGroup = new THREE.Group();
  unoGroup.position.copy(UNO_POS);

  // Dual-layer tight contact shadow directly beneath the Uno R4 PCB on the green cutting mat
  const contactTex = track(createContactShadowTexture());
  const contactGeo = track(new THREE.PlaneGeometry(7.9, 6.35));
  const contactMat = track(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
    }),
  );
  const contactPlane = new THREE.Mesh(contactGeo, contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.004;
  unoGroup.add(contactPlane);

  // 4 Standoff Feet
  const standoffGeo = track(new THREE.CylinderGeometry(0.16, 0.18, UNO_PCB_BOTTOM_Y, 20));
  const standoffMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.2 }),
  );
  [
    [-2.03, -2.18],
    [3.02, -1.85],
    [3.02, 1.85],
    [-1.9, 2.18],
  ].forEach(([sx, sz]) => {
    const foot = new THREE.Mesh(standoffGeo, standoffMat);
    foot.position.set(sx, UNO_PCB_BOTTOM_Y / 2, sz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    unoGroup.add(foot);
  });

  // Notched Uno R4 PCB Silhouette (exact Arduino UNO form factor)
  const hw = UNO_W / 2;
  const hd = UNO_D / 2;
  const pcbShape = new THREE.Shape();
  pcbShape.moveTo(-hw, -hd);
  pcbShape.lineTo(hw - 0.28, -hd);
  pcbShape.lineTo(hw, -hd + 0.28);
  pcbShape.lineTo(hw, -1.1);
  pcbShape.lineTo(hw - 0.14, -0.96);
  pcbShape.lineTo(hw - 0.14, 1.32);
  pcbShape.lineTo(hw, 1.46);
  pcbShape.lineTo(hw, hd - 0.28);
  pcbShape.lineTo(hw - 0.28, hd);
  pcbShape.lineTo(-hw, hd);
  pcbShape.closePath();

  [
    [-2.03, -2.18],
    [3.02, -1.85],
    [3.02, 1.85],
    [-1.9, 2.18],
  ].forEach(([hx, hz]) => {
    const hole = new THREE.Path();
    hole.absarc(hx, -hz, 0.145, 0, Math.PI * 2, true);
    pcbShape.holes.push(hole);
  });

  const pcbGeo = track(
    new THREE.ExtrudeGeometry(pcbShape, {
      depth: UNO_THICK - 0.02,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.012,
      bevelSegments: 2,
    }),
  );
  pcbGeo.rotateX(-Math.PI / 2);

  const posAttr = pcbGeo.attributes.position;
  const uvAttr = pcbGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    uvAttr.setXY(i, (vx + UNO_W / 2) / UNO_W, 1 - (vz + UNO_D / 2) / UNO_D);
  }
  uvAttr.needsUpdate = true;
  pcbGeo.computeVertexNormals();

  const { albedoMap, bumpMap, roughnessMap, metalnessMap } = createUnoR4PcbTextures(
    maxAnisotropy,
    variant,
  );
  track(albedoMap);
  track(bumpMap);
  track(roughnessMap);
  track(metalnessMap);

  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: albedoMap,
      bumpMap,
      bumpScale: 0.018,
      roughnessMap,
      roughness: 1.0,
      metalnessMap,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcbEdgeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x004c56,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
      roughness: 0.48,
      metalness: 0.04,
      envMapIntensity: 0.75,
    }),
  );

  const pcbMesh = new THREE.Mesh(pcbGeo, [pcbTopMat, pcbEdgeMat]);
  pcbMesh.position.y = UNO_PCB_BOTTOM_Y + 0.01;
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  unoGroup.add(pcbMesh);

  // Shared calibrated PBR materials (true anisotropic brushed metal + matte-satin engineering plastics)
  const brushedRoughTex = track(createBrushedMetalTexture(maxAnisotropy));
  const usbMetalMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce4ee,
      metalness: 0.94,
      roughness: 0.26,
      roughnessMap: brushedRoughTex,
      anisotropy: 0.78,
      clearcoat: 0.14,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.65,
    }),
  );
  const darkPlasticMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161a21,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.55,
    }),
  );
  const recessDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x05070a,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.1,
    }),
  );
  const whitePlasticMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd6dee8, roughness: 0.52, envMapIntensity: 0.45 }),
  );
  const ivoryPlasticMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe7e2d5, roughness: 0.48, envMapIntensity: 0.48 }),
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab544,
      metalness: 0.94,
      roughness: 0.2,
      envMapIntensity: 1.6,
    }),
  );
  const ferriteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f3640,
      roughness: 0.62,
      metalness: 0.28,
      envMapIntensity: 0.65,
    }),
  );

  // Low-Profile Extruded Stadium USB-C Connector (Signature UNO R4 upgrade)
  const usbCGroup = new THREE.Group();
  usbCGroup.position.set(-3.04, UNO_PCB_TOP_Y, -1.18);
  unoGroup.add(usbCGroup);

  const usbcOuterGeo = track(
    new THREE.ExtrudeGeometry(createStadiumShape(0.92, 0.34), {
      depth: 0.94,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 2,
    }),
  );
  usbcOuterGeo.rotateY(Math.PI / 2);
  const usbcShell = new THREE.Mesh(usbcOuterGeo, usbMetalMat);
  usbcShell.position.set(-0.46, 0.18, 0);
  usbcShell.castShadow = true;
  usbcShell.receiveShadow = true;
  usbCGroup.add(usbcShell);

  const usbcCavityGeo = track(
    new THREE.ExtrudeGeometry(createStadiumShape(0.76, 0.22), {
      depth: 0.16,
      bevelEnabled: false,
    }),
  );
  usbcCavityGeo.rotateY(Math.PI / 2);
  const usbcCavity = new THREE.Mesh(usbcCavityGeo, darkPlasticMat);
  usbcCavity.position.set(-0.5, 0.18, 0);
  usbCGroup.add(usbcCavity);

  const usbcTongue = new THREE.Mesh(track(roundedBox(0.24, 0.05, 0.56, 0.014, 2)), darkPlasticMat);
  usbcTongue.position.set(-0.44, 0.18, 0);
  usbCGroup.add(usbcTongue);

  // Black 6-24V Barrel Power Jack (RoundedBoxGeometry housing + recessed tunnel + LatheGeometry brass pin)
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(-2.85, UNO_PCB_TOP_Y, 1.58);
  unoGroup.add(barrelGroup);

  const barrelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x151920,
      roughness: 0.52,
      metalness: 0.05,
      envMapIntensity: 0.55,
    }),
  );
  const barrelBody = new THREE.Mesh(track(roundedBox(1.42, 1.04, 0.9, 0.055, 3)), barrelMat);
  barrelBody.position.set(0, 0.52, 0);
  barrelBody.castShadow = true;
  barrelBody.receiveShadow = true;
  barrelGroup.add(barrelBody);

  const barrelBezelGeo = track(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 24));
  barrelBezelGeo.rotateZ(Math.PI / 2);
  const barrelBezel = new THREE.Mesh(barrelBezelGeo, barrelMat);
  barrelBezel.position.set(-0.69, 0.52, 0);
  barrelGroup.add(barrelBezel);

  const barrelHoleGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 24));
  barrelHoleGeo.rotateZ(Math.PI / 2);
  const barrelHole = new THREE.Mesh(barrelHoleGeo, recessDarkMat);
  barrelHole.position.set(-0.67, 0.52, 0);
  barrelGroup.add(barrelHole);

  const pinPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.095, 0.36),
    new THREE.Vector2(0.075, 0.42),
    new THREE.Vector2(0.0, 0.44),
  ];
  const brassPinGeo = track(new THREE.LatheGeometry(pinPts, 20));
  brassPinGeo.rotateZ(Math.PI / 2);
  const barrelCenterPin = new THREE.Mesh(brassPinGeo, goldMat);
  barrelCenterPin.position.set(-0.36, 0.52, 0);
  barrelGroup.add(barrelCenterPin);

  // Renesas RA4M1 32-bit ARM Cortex-M4 (Beveled LQFP-64 Package + 64 Instanced Gull-Wing Leads)
  const mcuGroup = new THREE.Group();
  mcuGroup.position.set(-0.32, UNO_PCB_TOP_Y, 0.72);
  unoGroup.add(mcuGroup);

  const ra4m1Tex = track(createRa4m1ChipTexture(maxAnisotropy));
  const chipSideMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x14181f,
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.16,
      clearcoatRoughness: 0.36,
      envMapIntensity: 0.65,
    }),
  );
  const chipTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: ra4m1Tex,
      roughness: 0.44,
      metalness: 0.06,
      clearcoat: 0.15,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.65,
    }),
  );
  const mcuBody = new THREE.Mesh(track(roundedBox(1.04, 0.14, 1.04, 0.025, 2)), chipSideMat);
  mcuBody.position.y = 0.085;
  mcuBody.castShadow = true;
  mcuBody.receiveShadow = true;
  mcuGroup.add(mcuBody);

  const mcuTopGeo = track(new THREE.PlaneGeometry(0.96, 0.96));
  mcuTopGeo.rotateX(-Math.PI / 2);
  const mcuTop = new THREE.Mesh(mcuTopGeo, chipTopMat);
  mcuTop.position.y = 0.157;
  mcuGroup.add(mcuTop);

  const qfpPinGeo = track(roundedBox(0.032, 0.045, 0.11, 0.008, 1));
  const qfpPinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2eaf4,
      metalness: 0.95,
      roughness: 0.2,
      envMapIntensity: 1.65,
    }),
  );
  const qfpPinsInst = new THREE.InstancedMesh(qfpPinGeo, qfpPinMat, 64);
  qfpPinsInst.castShadow = true;
  qfpPinsInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  const pinsPerSide = 16;
  const span = 0.88;
  for (let i = 0; i < pinsPerSide; i++) {
    const offset = -span / 2 + (i / (pinsPerSide - 1)) * span;
    dummy.position.set(offset, 0.035, -0.56);
    dummy.rotation.set(0.22, 0, 0);
    dummy.updateMatrix();
    qfpPinsInst.setMatrixAt(pIdx++, dummy.matrix);

    dummy.position.set(offset, 0.035, 0.56);
    dummy.rotation.set(-0.22, 0, 0);
    dummy.updateMatrix();
    qfpPinsInst.setMatrixAt(pIdx++, dummy.matrix);

    dummy.position.set(-0.56, 0.035, offset);
    dummy.rotation.set(0, Math.PI / 2, 0.22);
    dummy.updateMatrix();
    qfpPinsInst.setMatrixAt(pIdx++, dummy.matrix);

    dummy.position.set(0.56, 0.035, offset);
    dummy.rotation.set(0, Math.PI / 2, -0.22);
    dummy.updateMatrix();
    qfpPinsInst.setMatrixAt(pIdx++, dummy.matrix);
  }
  qfpPinsInst.instanceMatrix.needsUpdate = true;
  qfpPinsInst.computeBoundingSphere();
  mcuGroup.add(qfpPinsInst);

  // Shielded Square SMD Buck Inductor + Compact Power Stage
  const inductorBody = new THREE.Mesh(track(roundedBox(0.56, 0.3, 0.56, 0.045, 3)), ferriteMat);
  inductorBody.position.set(-1.64, UNO_PCB_TOP_Y + 0.15, 1.16);
  inductorBody.castShadow = true;
  inductorBody.receiveShadow = true;
  unoGroup.add(inductorBody);

  const inductorCap = new THREE.Mesh(track(roundedBox(0.42, 0.03, 0.42, 0.01, 2)), usbMetalMat);
  inductorCap.position.set(-1.64, UNO_PCB_TOP_Y + 0.31, 1.16);
  unoGroup.add(inductorCap);

  const buckIc = new THREE.Mesh(track(roundedBox(0.36, 0.09, 0.36, 0.018, 2)), darkPlasticMat);
  buckIc.position.set(-1.55, UNO_PCB_TOP_Y + 0.045, 0.44);
  buckIc.castShadow = true;
  unoGroup.add(buckIc);

  // Low-profile beveled SMD MLCC capacitors & silver end caps
  const smdCapMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc9945a, roughness: 0.38, metalness: 0.1 }),
  );
  const smdCapGeo = track(roundedBox(0.18, 0.07, 0.11, 0.014, 2));
  [
    [-1.12, 1.25],
    [-1.12, 1.02],
    [-1.98, 0.52],
    [-0.95, 0.1],
    [0.36, 0.72],
  ].forEach(([cx, cz]) => {
    const cap = new THREE.Mesh(smdCapGeo, smdCapMat);
    cap.position.set(cx, UNO_PCB_TOP_Y + 0.035, cz);
    unoGroup.add(cap);
  });

  // Variant-Specific UNO R4 Hardware
  let matrixDiesInst: THREE.InstancedMesh | null = null;
  let matrixLight: THREE.PointLight | null = null;
  const MATRIX_COLS = 12;
  const MATRIX_ROWS = 8;

  if (variant === 'wifi') {
    // 1. ESP32-S3-MINI-1 Wi-Fi / BLE RF Shield Module (RoundedBoxGeometry + laser-etched brushed crown)
    const rfCarrier = new THREE.Mesh(track(roundedBox(1.42, 0.06, 1.4, 0.015, 2)), darkPlasticMat);
    rfCarrier.position.set(-1.62, UNO_PCB_TOP_Y + 0.03, -0.96);
    rfCarrier.castShadow = true;
    unoGroup.add(rfCarrier);

    const espTex = track(createEsp32S3ShieldTexture(maxAnisotropy));
    const espTopMat = track(
      new THREE.MeshPhysicalMaterial({
        map: espTex,
        metalness: 0.92,
        roughness: 0.25,
        anisotropy: 0.72,
        clearcoat: 0.14,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.6,
      }),
    );
    const rfShield = new THREE.Mesh(track(roundedBox(1.3, 0.22, 1.28, 0.035, 3)), usbMetalMat);
    rfShield.position.set(-1.62, UNO_PCB_TOP_Y + 0.17, -0.96);
    rfShield.castShadow = true;
    rfShield.receiveShadow = true;
    unoGroup.add(rfShield);

    const rfTopGeo = track(new THREE.PlaneGeometry(1.22, 1.2));
    rfTopGeo.rotateX(-Math.PI / 2);
    const rfTop = new THREE.Mesh(rfTopGeo, espTopMat);
    rfTop.position.set(-1.62, UNO_PCB_TOP_Y + 0.282, -0.96);
    unoGroup.add(rfTop);

    // 2. Signature 12x8 Red SMD LED Matrix (96 instanced packages + 96 red dies)
    const matrixGroup = new THREE.Group();
    matrixGroup.position.set(1.45, UNO_PCB_TOP_Y, 0.38);
    unoGroup.add(matrixGroup);

    const pkgGeo = track(roundedBox(0.135, 0.045, 0.095, 0.01, 1));
    const pkgMat = track(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.44, metalness: 0.04 }),
    );
    const dieGeo = track(roundedBox(0.088, 0.03, 0.064, 0.008, 1));
    const dieMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        toneMapped: false,
      }),
    );

    const totalLeds = MATRIX_COLS * MATRIX_ROWS;
    const matrixPkgs = new THREE.InstancedMesh(pkgGeo, pkgMat, totalLeds);
    matrixDiesInst = new THREE.InstancedMesh(dieGeo, dieMat, totalLeds);

    const stepX = 0.18;
    const stepZ = 0.18;
    const startMX = -((MATRIX_COLS - 1) * stepX) / 2;
    const startMZ = -((MATRIX_ROWS - 1) * stepZ) / 2;
    let mIdx = 0;
    for (let r = 0; r < MATRIX_ROWS; r++) {
      for (let c = 0; c < MATRIX_COLS; c++) {
        const lx = startMX + c * stepX;
        const lz = startMZ + r * stepZ;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(lx, 0.025, lz);
        dummy.updateMatrix();
        matrixPkgs.setMatrixAt(mIdx, dummy.matrix);

        dummy.position.set(lx, 0.056, lz);
        dummy.updateMatrix();
        matrixDiesInst.setMatrixAt(mIdx, dummy.matrix);
        _matrixColor.setRGB(0.28, 0.08, 0.08);
        matrixDiesInst.setColorAt(mIdx, _matrixColor);
        mIdx++;
      }
    }
    matrixPkgs.instanceMatrix.needsUpdate = true;
    matrixDiesInst.instanceMatrix.needsUpdate = true;
    if (matrixDiesInst.instanceColor) matrixDiesInst.instanceColor.needsUpdate = true;
    matrixPkgs.computeBoundingSphere();
    matrixDiesInst.computeBoundingSphere();
    matrixGroup.add(matrixPkgs, matrixDiesInst);

    matrixLight = new THREE.PointLight(0xff2a2a, 0, 2.2, 2);
    matrixLight.position.set(1.45, UNO_PCB_TOP_Y + 0.35, 0.38);
    unoGroup.add(matrixLight);

    // 3. Ivory-White Qwiic 4-Pin I2C Connector on Right Edge
    const qwiicGroup = new THREE.Group();
    qwiicGroup.position.set(2.9, UNO_PCB_TOP_Y, 1.15);
    unoGroup.add(qwiicGroup);

    const qwiicBody = new THREE.Mesh(track(roundedBox(0.42, 0.24, 0.56, 0.028, 2)), ivoryPlasticMat);
    qwiicBody.position.y = 0.12;
    qwiicBody.castShadow = true;
    qwiicGroup.add(qwiicBody);

    const qwiicCavity = new THREE.Mesh(track(roundedBox(0.1, 0.15, 0.42, 0.015, 2)), recessDarkMat);
    qwiicCavity.position.set(0.18, 0.12, 0);
    qwiicGroup.add(qwiicCavity);

    const qwiicPinGeo = track(roundedBox(0.14, 0.03, 0.035, 0.006, 1));
    for (let i = 0; i < 4; i++) {
      const pin = new THREE.Mesh(qwiicPinGeo, goldMat);
      pin.position.set(0.12, 0.12, -0.135 + i * 0.09);
      qwiicGroup.add(pin);
    }
  } else {
    // UNO R4 Minima: 10-Pin (2x5) SWD Debug Header + Clean High-Density SMD Layout
    const swdBase = new THREE.Mesh(track(roundedBox(0.74, 0.22, 0.38, 0.024, 2)), darkPlasticMat);
    swdBase.position.set(1.48, UNO_PCB_TOP_Y + 0.11, 0.42);
    swdBase.castShadow = true;
    unoGroup.add(swdBase);

    const swdPinGeo = track(roundedBox(0.04, 0.34, 0.04, 0.008, 1));
    for (let c = 0; c < 5; c++) {
      for (let r = 0; r < 2; r++) {
        const pin = new THREE.Mesh(swdPinGeo, goldMat);
        pin.position.set(1.22 + c * 0.13, UNO_PCB_TOP_Y + 0.24, 0.35 + r * 0.14);
        unoGroup.add(pin);
      }
    }

    const esdIc = new THREE.Mesh(track(roundedBox(0.32, 0.07, 0.24, 0.015, 2)), darkPlasticMat);
    esdIc.position.set(-1.95, UNO_PCB_TOP_Y + 0.035, -1.18);
    unoGroup.add(esdIc);

    const smdXtal = new THREE.Mesh(track(roundedBox(0.32, 0.07, 0.22, 0.018, 2)), usbMetalMat);
    smdXtal.position.set(-1.32, UNO_PCB_TOP_Y + 0.035, -0.25);
    unoGroup.add(smdXtal);
  }

  // Recessed InstancedMesh Female Pin Headers (32 sockets — exact match to socketRegistry.ts)
  // Built with beveled ExtrudeGeometry socket collars, deep dark wells, and internal brass wipers!
  const headerSpecs = [
    { startX: -1.651, count: 10, z: -2.28 },
    { startX: 1.04, count: 8, z: -2.28 },
    { startX: -0.88, count: 8, z: 2.28 },
    { startX: 1.3, count: 6, z: 2.28 },
  ];
  const totalSockets = headerSpecs.reduce((acc, s) => acc + s.count, 0);
  const collarH = 0.14;
  const lowerBodyH = 0.585; // lowerBodyH + collarH = 0.725 => exact UNO_SOCKET_TOP_Y!
  const collarGeo = track(createFemaleSocketCollarGeometry(0.244, 0.108, collarH, 0.012));
  const sockWellGeo = track(roundedBox(0.115, 0.06, 0.115, 0.008, 1));
  const sockJawGeo = track(roundedBox(0.022, 0.09, 0.072, 0.005, 1));

  const sockCollars = new THREE.InstancedMesh(collarGeo, darkPlasticMat, totalSockets);
  const sockWells = new THREE.InstancedMesh(sockWellGeo, recessDarkMat, totalSockets);
  const sockJaws = new THREE.InstancedMesh(sockJawGeo, goldMat, totalSockets * 2);
  sockCollars.castShadow = true;
  sockCollars.receiveShadow = true;

  let sockIdx = 0;
  let jawIdx = 0;
  headerSpecs.forEach((spec) => {
    const w = spec.count * PITCH + 0.08;
    const cx = spec.startX + ((spec.count - 1) * PITCH) / 2;
    const bodyMesh = new THREE.Mesh(
      track(roundedBox(w, lowerBodyH, 0.256, 0.02, 2)),
      darkPlasticMat,
    );
    bodyMesh.position.set(cx, UNO_PCB_TOP_Y + lowerBodyH / 2, spec.z);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    unoGroup.add(bodyMesh);

    for (let i = 0; i < spec.count; i++) {
      const sx = spec.startX + i * PITCH;
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(sx, UNO_PCB_TOP_Y + lowerBodyH - 0.002, spec.z);
      dummy.updateMatrix();
      sockCollars.setMatrixAt(sockIdx, dummy.matrix);

      dummy.position.set(sx, UNO_PCB_TOP_Y + lowerBodyH + 0.025, spec.z);
      dummy.updateMatrix();
      sockWells.setMatrixAt(sockIdx, dummy.matrix);

      dummy.position.set(sx - 0.032, UNO_PCB_TOP_Y + lowerBodyH + 0.06, spec.z);
      dummy.updateMatrix();
      sockJaws.setMatrixAt(jawIdx++, dummy.matrix);

      dummy.position.set(sx + 0.032, UNO_PCB_TOP_Y + lowerBodyH + 0.06, spec.z);
      dummy.updateMatrix();
      sockJaws.setMatrixAt(jawIdx++, dummy.matrix);

      sockIdx++;
    }
  });
  sockCollars.instanceMatrix.needsUpdate = true;
  sockWells.instanceMatrix.needsUpdate = true;
  sockJaws.instanceMatrix.needsUpdate = true;
  sockCollars.computeBoundingSphere();
  sockWells.computeBoundingSphere();
  sockJaws.computeBoundingSphere();
  unoGroup.add(sockCollars, sockWells, sockJaws);

  // 2x3 ICSP Header
  const icspBase = new THREE.Mesh(track(roundedBox(0.54, 0.18, 0.78, 0.024, 2)), darkPlasticMat);
  icspBase.position.set(2.92, UNO_PCB_TOP_Y + 0.09, 0.1);
  icspBase.castShadow = true;
  unoGroup.add(icspBase);

  const goldPinGeo = track(roundedBox(0.055, 0.38, 0.055, 0.01, 2));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) {
      const pin = new THREE.Mesh(goldPinGeo, goldMat);
      pin.position.set(2.79 + c * PITCH, UNO_PCB_TOP_Y + 0.28, -0.154 + r * PITCH);
      pin.castShadow = true;
      unoGroup.add(pin);
    }
  }

  // Clickable Red Reset Button (top-left, signature UNO R4 tactile button)
  const resetGroup = new THREE.Group();
  resetGroup.position.set(-2.66, UNO_PCB_TOP_Y, -2.08);
  unoGroup.add(resetGroup);

  const swBase = new THREE.Mesh(track(roundedBox(0.56, 0.16, 0.42, 0.028, 2)), whitePlasticMat);
  swBase.position.y = 0.08;
  swBase.castShadow = true;
  resetGroup.add(swBase);

  const swMetal = new THREE.Mesh(track(roundedBox(0.6, 0.05, 0.46, 0.014, 2)), usbMetalMat);
  swMetal.position.y = 0.16;
  resetGroup.add(swMetal);

  const resetBtnMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      emissive: 0x000000,
      roughness: 0.32,
      clearcoat: 0.52,
      clearcoatRoughness: 0.18,
    }),
  );
  const resetBtnMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.14, 0.15, 0.18, 24)),
    resetBtnMat,
  );
  resetBtnMesh.position.y = 0.22;
  resetBtnMesh.castShadow = true;
  resetGroup.add(resetBtnMesh);

  const resetHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.8, 0.48, 0.7)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  resetHitMesh.position.y = 0.22;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: variant === 'wifi' ? 'Arduino UNO R4 WiFi Reset' : 'Arduino UNO R4 Minima Reset',
    labelWorldPos: new THREE.Vector3(UNO_POS.x - 2.66, UNO_PCB_TOP_Y + 0.45, UNO_POS.z - 2.08),
  };
  resetGroup.add(resetHitMesh);

  // HDR Selective-Bloom SMD LEDs
  const makeSmdLed = (x: number, z: number, colorHex: number) => {
    const ledGrp = new THREE.Group();
    ledGrp.position.set(x, UNO_PCB_TOP_Y, z);
    unoGroup.add(ledGrp);

    const pad = new THREE.Mesh(track(roundedBox(0.24, 0.04, 0.13, 0.01, 1)), whitePlasticMat);
    pad.position.y = 0.02;
    ledGrp.add(pad);

    const coreMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: colorHex,
        emissiveIntensity: 0,
        roughness: 0.22,
        toneMapped: false,
      }),
    );
    const core = new THREE.Mesh(track(roundedBox(0.16, 0.08, 0.1, 0.016, 2)), coreMat);
    core.position.y = 0.06;
    ledGrp.add(core);
    return coreMat;
  };

  const onLedMat = makeSmdLed(2.35, -1.02, 0x22c55e);
  const lLedMat = makeSmdLed(0.02, -1.36, 0xf59e0b);
  const txLedMat = makeSmdLed(-0.32, -1.36, 0xf97316);
  makeSmdLed(-0.64, -1.36, 0x334155);

  const led13Light = new THREE.PointLight(0xf59e0b, 0, 2.0, 2);
  led13Light.position.set(0.02, UNO_PCB_TOP_Y + 0.18, -1.36);
  unoGroup.add(led13Light);

  let resetPressDepth = 0;
  let elapsed = 0;
  let matrixPowerLevel = 0;

  return {
    group: unoGroup,
    resetHitMesh,
    triggerResetPress: () => {
      resetPressDepth = 0.06;
    },
    updateVisualState: ({ ledPower, led13, ledTX, hoverReset, delta }) => {
      elapsed += delta;
      resetPressDepth = THREE.MathUtils.damp(resetPressDepth, 0, 14, delta);
      resetBtnMesh.position.y = 0.22 - resetPressDepth;
      resetBtnMat.emissive.setHex(hoverReset ? 0x450a0a : 0x000000);

      onLedMat.emissiveIntensity = THREE.MathUtils.damp(
        onLedMat.emissiveIntensity,
        ledPower ? 3.5 : 0,
        16,
        delta,
      );
      _targetColor.setHex(ledPower ? 0x86efac : 0x334155);
      onLedMat.color.lerp(_targetColor, Math.min(1, delta * 14));

      lLedMat.emissiveIntensity = THREE.MathUtils.damp(
        lLedMat.emissiveIntensity,
        led13 ? 3.5 : 0,
        20,
        delta,
      );
      _targetColor.setHex(led13 ? 0xfef08a : 0x334155);
      lLedMat.color.lerp(_targetColor, Math.min(1, delta * 18));
      led13Light.intensity = THREE.MathUtils.damp(led13Light.intensity, led13 ? 0.85 : 0, 18, delta);

      txLedMat.emissiveIntensity = THREE.MathUtils.damp(
        txLedMat.emissiveIntensity,
        ledTX ? 3.5 : 0,
        22,
        delta,
      );
      _targetColor.setHex(ledTX ? 0xfdba74 : 0x334155);
      txLedMat.color.lerp(_targetColor, Math.min(1, delta * 18));

      // Animate 12x8 LED Matrix on Arduino UNO R4 WiFi when powered
      if (matrixDiesInst) {
        matrixPowerLevel = THREE.MathUtils.damp(matrixPowerLevel, ledPower ? 1 : 0, 8, delta);
        const phase = Math.floor(elapsed / 3.2) % 2;
        const bitmap = phase === 0 ? R4_HEART_BITMAP : R4_TEXT_BITMAP;
        const pulse = 0.92 + 0.08 * Math.sin(elapsed * 4.5) + (led13 || ledTX ? 0.18 : 0);

        let idx = 0;
        for (let r = 0; r < MATRIX_ROWS; r++) {
          const rowStr = bitmap[r];
          for (let c = 0; c < MATRIX_COLS; c++) {
            const lit = rowStr.charCodeAt(c) === 35; // '#'
            if (lit && matrixPowerLevel > 0.02) {
              const b = matrixPowerLevel * pulse;
              _matrixColor.setRGB(0.28 + 1.55 * b, 0.08 + 0.14 * b, 0.08 + 0.12 * b);
            } else {
              _matrixColor.setRGB(0.26, 0.08, 0.08);
            }
            matrixDiesInst.setColorAt(idx++, _matrixColor);
          }
        }
        if (matrixDiesInst.instanceColor) {
          matrixDiesInst.instanceColor.needsUpdate = true;
        }
        if (matrixLight) {
          matrixLight.intensity = matrixPowerLevel * (0.45 + (led13 ? 0.15 : 0));
        }
      }
    },
  };
}
