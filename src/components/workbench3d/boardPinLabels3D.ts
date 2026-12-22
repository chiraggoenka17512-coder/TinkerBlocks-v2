import * as THREE from 'three';
import type { BoardId } from '../../arduino/types';
import { createBeveledFaceGroup, roundedBox, type TrackFn } from './pcbDetailKit';
import {
  ESP32_C3_SILKSCREEN_BOT,
  ESP32_C3_SILKSCREEN_TOP,
  ESP32_S3_SILKSCREEN_BOT,
  ESP32_S3_SILKSCREEN_TOP,
  ESP32_SILKSCREEN_BOT,
  ESP32_SILKSCREEN_TOP,
  ESP32_SOCKET_TOP_Y,
  PICO_SILKSCREEN_BOT,
  PICO_SILKSCREEN_TOP,
  PITCH,
  RPI_SBC_SILKSCREEN_INNER,
  RPI_SBC_SILKSCREEN_OUTER,
  UNO_PCB_TOP_Y,
  UNO_SOCKET_TOP_Y,
} from './socketRegistry';

const UNO_TOP_LEFT_LABELS = ['SCL', 'SDA', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'] as const;
const UNO_TOP_RIGHT_LABELS = ['7', '~6', '~5', '4', '~3', '2', 'TX1', 'RX0'] as const;
const UNO_POWER_LABELS = ['NC', 'IORF', 'RST', '3.3V', '5V', 'GND', 'GND', 'VIN'] as const;
const UNO_ANALOG_LABELS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const;

type PinAccentStyle = {
  bar: string;
  text: string;
  bg: string;
};

function getPinAccent(label: string): PinAccentStyle {
  const u = label.toUpperCase();
  if (u === '5V' || u === '3.3V' || u === '3V3' || u === 'VIN' || u === 'VBUS' || u === 'VSYS' || u === 'IORF') {
    return { bar: '#EF4444', text: '#FEE2E2', bg: '#2B1317' };
  }
  if (u === 'GND') {
    return { bar: '#94A3B8', text: '#E2E8F0', bg: '#151D26' };
  }
  if (u.startsWith('A') || u.startsWith('VP') || u.startsWith('VN') || u.includes('A0') || u.includes('A1') || u.includes('A2')) {
    return { bar: '#F59E0B', text: '#FEF3C7', bg: '#241B0D' };
  }
  if (u.startsWith('~')) {
    return { bar: '#22D3EE', text: '#ECFEFF', bg: '#0D222B' };
  }
  if (u === 'SCL' || u === 'SDA' || u === 'RST' || u === 'EN' || u === 'RUN' || u === 'BOOT' || u === 'AREF' || u === 'VREF' || u.startsWith('TX') || u.startsWith('RX')) {
    return { bar: '#A78BFA', text: '#EDE9FE', bg: '#1B152A' };
  }
  return { bar: '#38BDF8', text: '#F0F9FF', bg: '#0E1C28' };
}

function createPinLegendStripTexture(
  labels: readonly string[],
  maxAnisotropy: number,
  edge: 'top' | 'bottom',
  track: TrackFn,
): THREE.CanvasTexture {
  const count = labels.length;
  const cellW = 112;
  const W = Math.max(256, count * cellW);
  const H = 256;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Matte obsidian legend carrier
  ctx.fillStyle = '#0B121A';
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal metallic bezel border
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, W, 10);
  ctx.fillRect(0, H - 10, W, 10);

  for (let i = 0; i < count; i++) {
    const lbl = labels[i];
    const x0 = i * cellW;
    const cx = x0 + cellW / 2;
    const style = getPinAccent(lbl);

    // Subtle per-pin tinted cell background
    ctx.fillStyle = style.bg;
    ctx.fillRect(x0 + 3, 12, cellW - 6, H - 24);

    // Color-coded indicator bar closest to the actual header socket
    ctx.fillStyle = style.bar;
    if (edge === 'top') {
      // Header is below (+Z), so bar & pointer tick sit on the bottom edge of the strip
      ctx.fillRect(x0 + 6, H - 28, cellW - 12, 16);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(cx - 3, H - 12, 6, 12);
    } else {
      // Header is above (-Z), so bar & pointer tick sit on the top edge of the strip
      ctx.fillRect(x0 + 6, 12, cellW - 12, 16);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(cx - 3, 0, 6, 12);
    }

    // Crisp hairline divider between adjacent pins
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(x0, 10, 2, H - 20);

    // Large, high-contrast pin number text rotated neatly for vertical legibility
    ctx.save();
    ctx.translate(cx, edge === 'top' ? H * 0.44 : H * 0.56);
    if (lbl.length >= 3) {
      ctx.rotate(-Math.PI / 2);
      ctx.font = `900 ${lbl.length >= 5 ? 46 : lbl.length >= 4 ? 54 : 62}px "JetBrains Mono", monospace`;
    } else {
      ctx.font = `900 ${lbl.length === 1 ? 74 : 64}px "JetBrains Mono", monospace`;
    }
    ctx.fillStyle = style.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, 0, 0);
    ctx.restore();
  }

  const tex = track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function addPinLegendRail(params: {
  parent: THREE.Group;
  labels: readonly string[];
  startX: number;
  headerZ: number;
  headerTopY: number;
  edge: 'top' | 'bottom';
  zOffset?: number;
  stripDepth?: number;
  maxAnisotropy: number;
  track: TrackFn;
}): void {
  const { parent, labels, startX, headerZ, headerTopY, edge, maxAnisotropy, track } = params;
  const count = labels.length;
  const stripW = count * PITCH;
  const stripD = params.stripDepth ?? 0.54;
  const centerX = startX + ((count - 1) * PITCH) / 2;
  const zOffset = params.zOffset ?? (edge === 'top' ? -0.44 : 0.44);
  const posZ = headerZ + zOffset;
  const posY = Math.max(UNO_PCB_TOP_Y + 0.14, headerTopY - 0.12);

  const tex = createPinLegendStripTexture(labels, maxAnisotropy, edge, track);

  const topFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.08,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const bodyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0b121a,
      roughness: 0.55,
      metalness: 0.22,
    }),
  );

  // Subtle beveled carrier bar holding the printed pin legend
  const bar = createBeveledFaceGroup(
    stripW + 0.04,
    0.06,
    stripD,
    bodyMat,
    topFaceMat,
    'top',
    track,
    0.015,
  );
  bar.position.set(centerX, posY, posZ);
  // Tilt gently toward the studio 3/4 isometric camera (+Z) so numbers read cleanly at a glance
  bar.rotation.x = edge === 'top' ? 0.34 : 0.22;
  parent.add(bar);

  // Tiny matte standoffs anchoring the legend bar cleanly to the board edge
  const legGeo = track(roundedBox(0.06, Math.max(0.08, posY - UNO_PCB_TOP_Y), 0.06, 0.012));
  for (const dx of [-stripW / 2 + 0.12, stripW / 2 - 0.12]) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(centerX + dx, UNO_PCB_TOP_Y + (posY - UNO_PCB_TOP_Y) / 2, posZ);
    parent.add(leg);
  }
}

/**
 * Attaches high-contrast, color-coded 3D pin-number legend rails to ANY supported board
 * (Arduino UNO R4 WiFi/Minima, ESP32 DevKit/S3/C3, Raspberry Pi Pico/Pico W/Zero 2W/4B/5).
 * Returns the toggleable THREE.Group (stored on boardGroup.userData.pinLabelsGroup).
 */
export function attachBoardPinLegendRails(params: {
  boardGroup: THREE.Group;
  boardId: BoardId;
  maxAnisotropy: number;
  track: TrackFn;
}): THREE.Group {
  const { boardGroup, boardId, maxAnisotropy, track } = params;
  const labelsGroup = new THREE.Group();
  labelsGroup.name = 'board_pin_labels_rail_group';

  if (boardId === 'uno-hc05' || boardId === 'nano') {
    addPinLegendRail({
      parent: labelsGroup,
      labels: UNO_TOP_LEFT_LABELS,
      startX: -1.651,
      headerZ: -2.28,
      headerTopY: UNO_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.45,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: UNO_TOP_RIGHT_LABELS,
      startX: 1.04,
      headerZ: -2.28,
      headerTopY: UNO_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.45,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: UNO_POWER_LABELS,
      startX: -0.88,
      headerZ: 2.28,
      headerTopY: UNO_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.45,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: UNO_ANALOG_LABELS,
      startX: 1.3,
      headerZ: 2.28,
      headerTopY: UNO_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.45,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'esp32-ble') {
    const startX = -((15 - 1) * PITCH) / 2 + 0.18;
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_SILKSCREEN_TOP,
      startX,
      headerZ: -1.16,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.44,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_SILKSCREEN_BOT,
      startX,
      headerZ: 1.16,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.44,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'esp32-s3') {
    const startX = -((15 - 1) * PITCH) / 2 + 0.25;
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_S3_SILKSCREEN_TOP,
      startX,
      headerZ: -1.18,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.44,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_S3_SILKSCREEN_BOT,
      startX,
      headerZ: 1.18,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.44,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'esp32-c3') {
    const startX = -((15 - 1) * PITCH) / 2 + 0.14;
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_C3_SILKSCREEN_TOP,
      startX,
      headerZ: -0.96,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.44,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: ESP32_C3_SILKSCREEN_BOT,
      startX,
      headerZ: 0.96,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.44,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'rpi-pico' || boardId === 'rpi-pico-w') {
    const startX = -((15 - 1) * PITCH) / 2 + 0.22;
    addPinLegendRail({
      parent: labelsGroup,
      labels: PICO_SILKSCREEN_TOP,
      startX,
      headerZ: -1.02,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.44,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: PICO_SILKSCREEN_BOT,
      startX,
      headerZ: 1.02,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.44,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'rpi-zero-2w') {
    const startX = -((15 - 1) * PITCH) / 2 - 0.12;
    addPinLegendRail({
      parent: labelsGroup,
      labels: RPI_SBC_SILKSCREEN_OUTER,
      startX,
      headerZ: -1.26,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.44,
      stripDepth: 0.5,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: RPI_SBC_SILKSCREEN_INNER,
      startX,
      headerZ: -0.96,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.42,
      stripDepth: 0.48,
      maxAnisotropy,
      track,
    });
  } else if (boardId === 'rpi-4b' || boardId === 'rpi-5') {
    const startX = -((15 - 1) * PITCH) / 2 - 0.82;
    addPinLegendRail({
      parent: labelsGroup,
      labels: RPI_SBC_SILKSCREEN_OUTER,
      startX,
      headerZ: -2.14,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'top',
      zOffset: -0.45,
      stripDepth: 0.52,
      maxAnisotropy,
      track,
    });
    addPinLegendRail({
      parent: labelsGroup,
      labels: RPI_SBC_SILKSCREEN_INNER,
      startX,
      headerZ: -1.84,
      headerTopY: ESP32_SOCKET_TOP_Y,
      edge: 'bottom',
      zOffset: 0.44,
      stripDepth: 0.5,
      maxAnisotropy,
      track,
    });
  }

  boardGroup.add(labelsGroup);
  boardGroup.userData.pinLabelsGroup = labelsGroup;
  return labelsGroup;
}
