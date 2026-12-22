import * as THREE from 'three';
import type { BoardId } from '../../arduino/types';
import type { StudentPart, StudentPartKind } from './studentCircuitTypes';

export const PITCH = 0.254; // Standard 2.54mm breadboard & header pitch in cm

// Board Anchor Dimensions & Placement
export const UNO_POS = new THREE.Vector3(-4.65, 0, 0);
export const UNO_W = 6.86;
export const UNO_D = 5.33;
export const UNO_THICK = 0.16;
export const UNO_PCB_BOTTOM_Y = 0.12;
export const UNO_PCB_TOP_Y = UNO_PCB_BOTTOM_Y + UNO_THICK; // 0.28
export const UNO_SOCKET_TOP_Y = UNO_PCB_TOP_Y + 0.725; // 1.005

// Compact Nano & ESP32 board envelope dimensions (centered at UNO_POS)
export const NANO_W = 4.7;
export const NANO_D = 2.25;
export const NANO_SOCKET_TOP_Y = UNO_PCB_TOP_Y + 0.66; // 0.94

export const ESP32_W = 5.6;
export const ESP32_D = 3.05;
export const ESP32_SOCKET_TOP_Y = UNO_PCB_TOP_Y + 0.66; // 0.94

export const ESP32_S3_W = 6.2;
export const ESP32_S3_D = 3.1;

export const ESP32_C3_W = 4.55;
export const ESP32_C3_D = 2.55;

export const PICO_W = 5.6;
export const PICO_D = 2.65;

export const PI_ZERO_W = 6.5;
export const PI_ZERO_D = 3.2;

export const PI_SBC_W = 7.0;
export const PI_SBC_D = 4.95;

// Standard Solderless Breadboard Dimensions & Placement
export const BB_MIN_COLS = 30;
export const BB_MAX_COLS = 60;
export const BB_LEFT_X = -0.35;
export const BB_D = 5.56;
export const BB_TOP_Y = 0.86;

let currentBbCols = 30;
let currentBoardId: BoardId = 'uno-hc05';

export function getActiveBoardId(): BoardId {
  return currentBoardId;
}

export function getBbCols(): number {
  return currentBbCols;
}

export function getBbWidth(cols = currentBbCols): number {
  return (cols - 1) * PITCH + 1.034; // 8.40 cm at 30 cols
}

export function getBbRightX(cols = currentBbCols): number {
  return BB_LEFT_X + getBbWidth(cols);
}

export function getBbRailHoleCount(cols = currentBbCols): number {
  let count = 0;
  while (bbRailColForIndex(count) < cols) {
    count++;
  }
  return count;
}

export let BB_W = getBbWidth(currentBbCols);
export const BB_POS = new THREE.Vector3(BB_LEFT_X + BB_W / 2, 0, 0);

export type BreadboardRow = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j';
export type BreadboardRail = 'topVcc' | 'topGnd' | 'botGnd' | 'botVcc';

export const BB_ROWS: BreadboardRow[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

// Local Z coordinates on the solderless breadboard
export const BB_LOCAL_Z: Record<BreadboardRow | BreadboardRail, number> = {
  topVcc: -2.28,
  topGnd: -1.98,
  a: -1.416,
  b: -1.162,
  c: -0.908,
  d: -0.654,
  e: -0.4,
  f: 0.4,
  g: 0.654,
  h: 0.908,
  i: 1.162,
  j: 1.416,
  botGnd: 1.98,
  botVcc: 2.28,
};

export function bbColLocalX(col: number, cols = currentBbCols): number {
  return -(((cols - 1) * PITCH) / 2) + col * PITCH;
}

export function bbRailColForIndex(railIdx: number): number {
  const group = Math.floor(railIdx / 5);
  const offset = railIdx % 5;
  return 1 + group * 6 + offset;
}

export type TerminalGender = 'female' | 'male';

export interface SocketCoord {
  id: string;
  pos: THREE.Vector3;
  zone:
    | 'uno_top'
    | 'uno_bot'
    | 'bb_top_rail'
    | 'bb_main_top'
    | 'bb_main_bot'
    | 'bb_bot_rail'
    | 'offboard';
  /** Terminal gender: breadboard holes & Uno headers = 'female', RPi GPIO pins = 'male' */
  type: TerminalGender;
  /** Exposed male pin shaft height above header base when type === 'male' (cm) */
  malePinHeight?: number;
  col?: number;
}

// Uno Pin Mapping (matches physical Uno R3 header spacing)
const UNO_TOP_LEFT_PINS = ['SCL', 'SDA', 'AREF', 'GND_TOP', '13', '12', '11', '10', '9', '8'] as const;
const UNO_TOP_RIGHT_PINS = ['7', '6', '5', '4', '3', '2', '1', '0'] as const;
const UNO_POWER_PINS = ['NC', 'IOREF', 'RESET', '3.3V', '5V', 'GND_BOT', 'GND_BOT2', 'VIN'] as const;
const UNO_ANALOG_PINS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const;

// Nano 15-pin top & bottom header layouts (logical IDs kept compatible with `uno:*` net solver!)
export const NANO_TOP_PINS = [
  '12',
  '11',
  '10',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
  'GND_TOP',
  'RESET',
  '0',
  '1',
] as const;

export const NANO_BOT_PINS = [
  '13',
  '3.3V',
  'AREF',
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'SDA',
  'SCL',
  '5V',
  'GND_BOT2',
  'GND_BOT',
  'VIN',
] as const;

// ESP32 DevKit 15-pin dual-row layout (mapped cleanly to logical pin IDs with real GPIO display labels)
export const ESP32_TOP_PINS = [
  'GND_TOP',
  '13',
  '12',
  '11',
  '10',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
  'SDA',
  'SCL',
] as const;

export const ESP32_BOT_PINS = [
  '3.3V',
  'RESET',
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  '0',
  '1',
  'AREF',
  'GND_BOT2',
  'GND_BOT',
  '5V',
  'VIN',
] as const;

export const ESP32_SILKSCREEN_TOP = [
  'GND',
  'G13',
  'G12',
  'G14',
  'G27',
  'G26',
  'G25',
  'G19',
  'G18',
  'G5',
  'G17',
  'G16',
  'G4',
  'G21',
  'G22',
] as const;

export const ESP32_SILKSCREEN_BOT = [
  '3V3',
  'EN',
  'VP',
  'VN',
  'G34',
  'G35',
  'G32',
  'G33',
  'RX0',
  'TX0',
  'G15',
  'GND',
  'GND',
  '5V',
  'VIN',
] as const;

export const ESP32_S3_SILKSCREEN_TOP = [
  'GND', 'G4', 'G5', 'G6', 'G7', 'G15', 'G16', 'G17', 'G18', 'G8', 'G3', 'G46', 'G9', 'G10', 'G11',
] as const;

export const ESP32_S3_SILKSCREEN_BOT = [
  '3V3', 'RST', 'G1', 'G2', 'G42', 'G41', 'G40', 'G39', 'RX', 'TX', 'G48', 'GND', 'GND', '5V', 'VIN',
] as const;

export const ESP32_C3_SILKSCREEN_TOP = [
  'GND', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G20', 'G21', 'G0', 'SDA', 'SCL',
] as const;

export const ESP32_C3_SILKSCREEN_BOT = [
  '3V3', 'RST', 'A0', 'A1', 'A2', 'A3', 'A4', 'G1', 'RX', 'TX', 'BOOT', 'GND', 'GND', '5V', 'VIN',
] as const;

export const PICO_SILKSCREEN_TOP = [
  'GND', 'GP15', 'GP14', 'GP13', 'GP12', 'GP11', 'GP10', 'GP9', 'GP8', 'GP7', 'GP6', 'GP5', 'GP4', 'GP2', 'GP3',
] as const;

export const PICO_SILKSCREEN_BOT = [
  '3V3', 'RUN', 'A0/26', 'A1/27', 'A2/28', 'GP22', 'GP21', 'GP20', 'GP0', 'GP1', 'VREF', 'GND', 'GND', 'VBUS', 'VSYS',
] as const;

// Raspberry Pi 40-pin GPIO dual-row header logical pin mappings (compatible with all circuits & solver!)
export const RPI_SBC_OUTER_PINS = [
  '5V',
  'VIN',
  'GND_TOP',
  '13',
  '12',
  '11',
  '10',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
] as const;

export const RPI_SBC_INNER_PINS = [
  '3.3V',
  'SDA',
  'SCL',
  '0',
  '1',
  'A0',
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'RESET',
  'AREF',
  'GND_BOT',
  'GND_BOT2',
] as const;

export const RPI_SBC_SILKSCREEN_OUTER = [
  '5V', '5V', 'GND', 'G14', 'G15', 'G18', 'G23', 'G24', 'G25', 'G8', 'G7', 'G12', 'G16', 'G20', 'G21',
] as const;

export const RPI_SBC_SILKSCREEN_INNER = [
  '3V3', 'G2', 'G3', 'G4', 'G17', 'G27', 'G22', 'G10', 'G9', 'G11', 'G5', 'G6', 'G13', 'GND', 'GND',
] as const;

const REGISTRY = new Map<string, SocketCoord>();

function registerDualEdgeSockets(
  topPins: readonly string[],
  botPins: readonly string[],
  startX: number,
  topZ: number,
  botZ: number,
  topY: number,
  gender: TerminalGender = 'female',
  malePinHeight?: number,
): void {
  topPins.forEach((pin, idx) => {
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + startX + idx * PITCH, topY, UNO_POS.z + topZ),
      zone: 'uno_top',
      type: gender,
      ...(malePinHeight !== undefined ? { malePinHeight } : {}),
    });
  });
  botPins.forEach((pin, idx) => {
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + startX + idx * PITCH, topY, UNO_POS.z + botZ),
      zone: 'uno_bot',
      type: gender,
      ...(malePinHeight !== undefined ? { malePinHeight } : {}),
    });
  });
}

function registerBoardSockets(): void {
  if (currentBoardId === 'esp32-ble') {
    const startX = -((ESP32_TOP_PINS.length - 1) * PITCH) / 2 + 0.18;
    registerDualEdgeSockets(
      ESP32_TOP_PINS,
      ESP32_BOT_PINS,
      startX,
      -1.16,
      1.16,
      ESP32_SOCKET_TOP_Y,
      'female',
    );
    return;
  }

  if (currentBoardId === 'esp32-s3') {
    const startX = -((ESP32_TOP_PINS.length - 1) * PITCH) / 2 + 0.25;
    registerDualEdgeSockets(
      ESP32_TOP_PINS,
      ESP32_BOT_PINS,
      startX,
      -1.18,
      1.18,
      ESP32_SOCKET_TOP_Y,
      'female',
    );
    return;
  }

  if (currentBoardId === 'esp32-c3') {
    const startX = -((ESP32_TOP_PINS.length - 1) * PITCH) / 2 + 0.14;
    registerDualEdgeSockets(
      ESP32_TOP_PINS,
      ESP32_BOT_PINS,
      startX,
      -0.96,
      0.96,
      ESP32_SOCKET_TOP_Y,
      'female',
    );
    return;
  }

  if (currentBoardId === 'rpi-pico' || currentBoardId === 'rpi-pico-w') {
    const startX = -((ESP32_TOP_PINS.length - 1) * PITCH) / 2 + 0.22;
    registerDualEdgeSockets(
      ESP32_TOP_PINS,
      ESP32_BOT_PINS,
      startX,
      -1.02,
      1.02,
      ESP32_SOCKET_TOP_Y,
      'male',
      0.44,
    );
    return;
  }

  if (currentBoardId === 'rpi-zero-2w') {
    const startX = -((RPI_SBC_OUTER_PINS.length - 1) * PITCH) / 2 - 0.12;
    registerDualEdgeSockets(
      RPI_SBC_OUTER_PINS,
      RPI_SBC_INNER_PINS,
      startX,
      -1.26,
      -0.96,
      ESP32_SOCKET_TOP_Y,
      'male',
      0.44,
    );
    return;
  }

  if (currentBoardId === 'rpi-4b' || currentBoardId === 'rpi-5') {
    const startX = -((RPI_SBC_OUTER_PINS.length - 1) * PITCH) / 2 - 0.82;
    registerDualEdgeSockets(
      RPI_SBC_OUTER_PINS,
      RPI_SBC_INNER_PINS,
      startX,
      -2.14,
      -1.84,
      ESP32_SOCKET_TOP_Y,
      'male',
      0.44,
    );
    return;
  }

  // Default: Arduino Uno R3/R4 (female socket headers)
  UNO_TOP_LEFT_PINS.forEach((pin, idx) => {
    const lx = -1.651 + idx * PITCH;
    const lz = -2.28;
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + lx, UNO_SOCKET_TOP_Y, UNO_POS.z + lz),
      zone: 'uno_top',
      type: 'female',
    });
  });

  UNO_TOP_RIGHT_PINS.forEach((pin, idx) => {
    const lx = 1.04 + idx * PITCH;
    const lz = -2.28;
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + lx, UNO_SOCKET_TOP_Y, UNO_POS.z + lz),
      zone: 'uno_top',
      type: 'female',
    });
  });

  UNO_POWER_PINS.forEach((pin, idx) => {
    const lx = -0.88 + idx * PITCH;
    const lz = 2.28;
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + lx, UNO_SOCKET_TOP_Y, UNO_POS.z + lz),
      zone: 'uno_bot',
      type: 'female',
    });
  });

  UNO_ANALOG_PINS.forEach((pin, idx) => {
    const lx = 1.3 + idx * PITCH;
    const lz = 2.28;
    const id = `uno:${pin}`;
    REGISTRY.set(id, {
      id,
      pos: new THREE.Vector3(UNO_POS.x + lx, UNO_SOCKET_TOP_Y, UNO_POS.z + lz),
      zone: 'uno_bot',
      type: 'female',
    });
  });
}

function buildRegistry(forceRebuild = false) {
  if (REGISTRY.size > 0 && !forceRebuild) return;

  const offboardEntries: SocketCoord[] = [];
  if (forceRebuild) {
    for (const coord of REGISTRY.values()) {
      if (coord.zone === 'offboard') offboardEntries.push(coord);
    }
    REGISTRY.clear();
  }

  registerBoardSockets();

  for (let col = 0; col < currentBbCols; col++) {
    const wx = BB_POS.x + bbColLocalX(col, currentBbCols);
    BB_ROWS.forEach((row) => {
      const wz = BB_POS.z + BB_LOCAL_Z[row];
      const id = `bb:${row}:${col}`;
      REGISTRY.set(id, {
        id,
        pos: new THREE.Vector3(wx, BB_TOP_Y, wz),
        zone: row <= 'e' ? 'bb_main_top' : 'bb_main_bot',
        type: 'female',
        col,
      });
    });
  }

  const railCount = getBbRailHoleCount(currentBbCols);
  const rails: BreadboardRail[] = ['topVcc', 'topGnd', 'botGnd', 'botVcc'];
  rails.forEach((rail) => {
    const wz = BB_POS.z + BB_LOCAL_Z[rail];
    const zone = rail.startsWith('top') ? 'bb_top_rail' : 'bb_bot_rail';
    for (let i = 0; i < railCount; i++) {
      const col = bbRailColForIndex(i);
      const wx = BB_POS.x + bbColLocalX(col, currentBbCols);
      const id = `bb:${rail}:${i}`;
      REGISTRY.set(id, {
        id,
        pos: new THREE.Vector3(wx, BB_TOP_Y, wz),
        zone,
        type: 'female',
        col,
      });
    }
  });

  offboardEntries.forEach((entry) => {
    REGISTRY.set(entry.id, entry);
  });
}

buildRegistry();

export function setActiveBoardId(boardId: BoardId): void {
  if (boardId === currentBoardId && REGISTRY.size > 0) return;
  currentBoardId = boardId;
  buildRegistry(true);
}

export function setBreadboardColumns(cols: number): void {
  const clamped = Math.max(BB_MIN_COLS, Math.min(BB_MAX_COLS, Math.round(cols)));
  if (clamped === currentBbCols && REGISTRY.size > 0) return;
  currentBbCols = clamped;
  BB_W = getBbWidth(clamped);
  BB_POS.set(BB_LEFT_X + BB_W / 2, 0, 0);
  buildRegistry(true);
}

export function getSocketCoord(socketId: string): SocketCoord {
  const found = REGISTRY.get(socketId);
  if (found) return found;
  return {
    id: socketId,
    pos: new THREE.Vector3(BB_POS.x, BB_TOP_Y, BB_POS.z),
    zone: 'bb_main_top',
    type: 'female',
  };
}

export function bbHoleId(row: BreadboardRow, col: number): string {
  const clamped = Math.max(0, Math.min(currentBbCols - 1, Math.round(col)));
  return `bb:${row}:${clamped}`;
}

export function unoPinId(pinKey: string): string {
  return `uno:${pinKey}`;
}

export function nearestRailSocketId(
  rail: BreadboardRail,
  targetCol: number,
  offsetSteps = 0,
): string {
  const railCount = getBbRailHoleCount(currentBbCols);
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < railCount; i++) {
    const dist = Math.abs(bbRailColForIndex(i) - targetCol);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  const shifted = Math.max(0, Math.min(railCount - 1, bestIdx + offsetSteps));
  return `bb:${rail}:${shifted}`;
}

export function registerOffboardSocket(
  id: string,
  pos: THREE.Vector3,
  type: TerminalGender = 'female',
  malePinHeight?: number,
): SocketCoord {
  const coord: SocketCoord = {
    id,
    pos: pos.clone(),
    zone: 'offboard',
    type,
    ...(malePinHeight !== undefined ? { malePinHeight } : {}),
  };
  REGISTRY.set(id, coord);
  return coord;
}

export function unregisterOffboardSocketsWithPrefix(prefix: string): void {
  for (const key of Array.from(REGISTRY.keys())) {
    if (key.startsWith(prefix)) {
      REGISTRY.delete(key);
    }
  }
}

export function formatSocketShortLabel(socketId: string): string {
  if (socketId.startsWith('uno:')) {
    const pin = socketId.slice(4);
    const boardPrefix =
      currentBoardId === 'esp32-ble'
        ? 'ESP32'
        : currentBoardId === 'esp32-s3'
          ? 'ESP32-S3'
          : currentBoardId === 'esp32-c3'
            ? 'ESP32-C3'
            : currentBoardId === 'rpi-pico'
              ? 'Pico'
              : currentBoardId === 'rpi-pico-w'
                ? 'Pico W'
                : currentBoardId === 'rpi-zero-2w'
                  ? 'Pi Zero'
                  : currentBoardId === 'rpi-4b'
                    ? 'Pi 4B'
                    : currentBoardId === 'rpi-5'
                      ? 'Pi 5'
                      : 'UNO R4';
    if (pin.startsWith('GND')) return `${boardPrefix} GND`;
    if (
      currentBoardId === 'rpi-pico' ||
      currentBoardId === 'rpi-pico-w'
    ) {
      const topIdx = (ESP32_TOP_PINS as readonly string[]).indexOf(pin);
      if (topIdx >= 0) return `${boardPrefix} ${PICO_SILKSCREEN_TOP[topIdx]}`;
      const botIdx = (ESP32_BOT_PINS as readonly string[]).indexOf(pin);
      if (botIdx >= 0) return `${boardPrefix} ${PICO_SILKSCREEN_BOT[botIdx]}`;
    }
    if (
      currentBoardId === 'rpi-zero-2w' ||
      currentBoardId === 'rpi-4b' ||
      currentBoardId === 'rpi-5'
    ) {
      const outIdx = (RPI_SBC_OUTER_PINS as readonly string[]).indexOf(pin);
      if (outIdx >= 0) return `${boardPrefix} ${RPI_SBC_SILKSCREEN_OUTER[outIdx]}`;
      const inIdx = (RPI_SBC_INNER_PINS as readonly string[]).indexOf(pin);
      if (inIdx >= 0) return `${boardPrefix} ${RPI_SBC_SILKSCREEN_INNER[inIdx]}`;
    }
    if (currentBoardId === 'esp32-s3') {
      const topIdx = (ESP32_TOP_PINS as readonly string[]).indexOf(pin);
      if (topIdx >= 0) return `${boardPrefix} ${ESP32_S3_SILKSCREEN_TOP[topIdx]}`;
      const botIdx = (ESP32_BOT_PINS as readonly string[]).indexOf(pin);
      if (botIdx >= 0) return `${boardPrefix} ${ESP32_S3_SILKSCREEN_BOT[botIdx]}`;
    }
    if (currentBoardId === 'esp32-c3') {
      const topIdx = (ESP32_TOP_PINS as readonly string[]).indexOf(pin);
      if (topIdx >= 0) return `${boardPrefix} ${ESP32_C3_SILKSCREEN_TOP[topIdx]}`;
      const botIdx = (ESP32_BOT_PINS as readonly string[]).indexOf(pin);
      if (botIdx >= 0) return `${boardPrefix} ${ESP32_C3_SILKSCREEN_BOT[botIdx]}`;
    }
    if (/^\d+$/.test(pin)) return `${boardPrefix} D${pin}`;
    return `${boardPrefix} ${pin}`;
  }
  const mainMatch = /^bb:([a-j]):(\d+)$/.exec(socketId);
  if (mainMatch) {
    return `BB ${mainMatch[1]}${Number(mainMatch[2]) + 1}`;
  }
  const railMatch = /^bb:(topVcc|topGnd|botVcc|botGnd):(\d+)$/.exec(socketId);
  if (railMatch) {
    const rail = railMatch[1];
    return rail.includes('Vcc') ? 'BB +5V Rail' : 'BB GND Rail';
  }
  const offMatch = /^offboard:([^:]+):(.+)$/.exec(socketId);
  if (offMatch) {
    const raw = offMatch[1].toLowerCase();
    const pin = offMatch[2].toUpperCase();
    const label = raw.includes('servo')
      ? 'Servo'
      : raw.includes('l298n')
        ? 'L298N'
        : raw.includes('lipo')
          ? '7.4V LiPo'
          : raw.includes('lcd')
            ? 'LCD'
            : raw.includes('oled')
              ? 'OLED'
              : raw.includes('ultrasonic') || raw.includes('hcsr')
                ? 'HC-SR04'
                : raw.includes('pot')
                  ? 'Pot'
                  : raw.includes('motor') || raw.includes('fan')
                    ? 'BO Motor'
                    : raw.includes('bat9v')
                      ? '9V Batt'
                      : raw.includes('bataa')
                        ? '3V AA'
                        : raw.includes('psu')
                          ? 'DC Supply'
                          : raw.includes('bulb')
                            ? 'Bulb'
                            : raw.includes('togsw')
                              ? 'Toggle Sw'
                              : raw.includes('meter')
                                ? 'Multimeter'
                                : raw.includes('gas') || raw.includes('mq2')
                                  ? 'MQ-2 Gas'
                                  : raw.includes('flame')
                                    ? 'Flame'
                                    : raw.includes('pir')
                                      ? 'PIR Motion'
                                      : raw.includes('gyro') || raw.includes('mpu')
                                        ? 'MPU-6050'
                                        : raw.includes('soil')
                                          ? 'Soil'
                                          : raw.includes('sound')
                                            ? 'Sound Mic'
                                            : raw.includes('ir_obs') || raw.includes('irobs')
                                              ? 'IR Sensor'
                                              : raw.includes('relay')
                                                ? '5V Relay'
                                                : raw.includes('stepper')
                                                  ? 'Stepper'
                                                  : raw.includes('joy')
                                                    ? 'Joystick'
                                                    : 'Part';
    const nicePin =
      pin === 'POS' ? '(+)' : pin === 'NEG' ? '(-)' : pin;
    return `${label} ${nicePin}`;
  }
  return socketId;
}

export function findNearestSocketAtPoint(
  unoHit: THREE.Vector3 | null,
  bbHit: THREE.Vector3 | null,
  offboardHit?: THREE.Vector3 | null,
): SocketCoord | null {
  let best: SocketCoord | null = null;
  let bestDistSq = Infinity;

  if (unoHit) {
    const maxR2 = 0.175 * 0.175;
    for (const coord of REGISTRY.values()) {
      if (coord.zone !== 'uno_top' && coord.zone !== 'uno_bot') continue;
      const dx = coord.pos.x - unoHit.x;
      const dz = coord.pos.z - unoHit.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= maxR2 && d2 < bestDistSq) {
        bestDistSq = d2;
        best = coord;
      }
    }
    if (best) return best;
  }

  if (offboardHit) {
    const maxR2 = 0.25 * 0.25;
    for (const coord of REGISTRY.values()) {
      if (coord.zone !== 'offboard') continue;
      const dx = coord.pos.x - offboardHit.x;
      const dz = coord.pos.z - offboardHit.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= maxR2 && d2 < bestDistSq) {
        bestDistSq = d2;
        best = coord;
      }
    }
    if (best) return best;
  }

  if (bbHit) {
    const maxR2 = 0.155 * 0.155;
    for (const coord of REGISTRY.values()) {
      if (
        coord.zone !== 'bb_main_top' &&
        coord.zone !== 'bb_main_bot' &&
        coord.zone !== 'bb_top_rail' &&
        coord.zone !== 'bb_bot_rail'
      ) {
        continue;
      }
      const dx = coord.pos.x - bbHit.x;
      const dz = coord.pos.z - bbHit.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= maxR2 && d2 < bestDistSq) {
        bestDistSq = d2;
        best = coord;
      }
    }
  }

  return best;
}

// ============================================================================
// Unified 3D Physical Footprint Anti-Intersection Engine
// ============================================================================

export interface FootprintBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

/**
 * Returns the physical 3D world-space footprint envelope for any placed or previewed component.
 * Used by Build Mode drop-checks, resistor rotation guards, and the 3D wire router obstacle map.
 */
export function getPartFootprintBounds(spec: {
  kind: StudentPartKind;
  centerWorldPos: { x: number; y: number; z: number };
  vertical?: boolean;
  bbHalf?: 'top' | 'bottom' | 'center';
  socketIds?: string[];
}): FootprintBounds2D {
  const { x: cx, y: cy, z: cz } = spec.centerWorldPos;
  const baseY = cy || BB_TOP_Y;

  switch (spec.kind) {
    case 'led':
      return { minX: cx - 0.26, maxX: cx + 0.26, minZ: cz - 0.25, maxZ: cz + 0.25, maxY: baseY + 0.85 };
    case 'rgb':
      return { minX: cx - 0.44, maxX: cx + 0.44, minZ: cz - 0.27, maxZ: cz + 0.27, maxY: baseY + 0.88 };
    case 'resistor': {
      const isVert = Boolean(spec.vertical || spec.bbHalf === 'center');
      if (isVert) {
        return { minX: cx - 0.14, maxX: cx + 0.14, minZ: cz - 0.64, maxZ: cz + 0.64, maxY: baseY + 0.42 };
      }
      return { minX: cx - 0.52, maxX: cx + 0.52, minZ: cz - 0.14, maxZ: cz + 0.14, maxY: baseY + 0.42 };
    }
    case 'button':
      return { minX: cx - 0.34, maxX: cx + 0.34, minZ: cz - 0.46, maxZ: cz + 0.46, maxY: baseY + 0.56 };
    case 'slideswitch':
      return { minX: cx - 0.42, maxX: cx + 0.42, minZ: cz - 0.22, maxZ: cz + 0.22, maxY: baseY + 0.46 };
    case 'pot':
      return { minX: cx - 0.38, maxX: cx + 0.38, minZ: cz - 0.38, maxZ: cz + 0.38, maxY: baseY + 1.02 };
    case 'buzzer':
      return { minX: cx - 0.40, maxX: cx + 0.40, minZ: cz - 0.40, maxZ: cz + 0.40, maxY: baseY + 0.68 };
    case 'ldr':
      return { minX: cx - 0.26, maxX: cx + 0.26, minZ: cz - 0.22, maxZ: cz + 0.22, maxY: baseY + 0.54 };
    case 'dht11':
      return { minX: cx - 0.54, maxX: cx + 0.54, minZ: cz - 0.32, maxZ: cz + 0.32, maxY: baseY + 1.05 };
    case 'sevenseg':
      return { minX: cx - 0.58, maxX: cx + 0.58, minZ: cz - 0.72, maxZ: cz + 0.72, maxY: baseY + 0.64 };
    case 'ultrasonic':
      return { minX: cx - 1.04, maxX: cx + 1.04, minZ: cz - 0.24, maxZ: cz + 0.96, maxY: baseY + 1.15 };
    case 'arduino': {
      const env = getBoardEnvelopeSize(currentBoardId);
      const hx = env.w / 2 + 0.35;
      const hz = env.d / 2 + 0.35;
      return {
        minX: UNO_POS.x - hx,
        maxX: UNO_POS.x + hx,
        minZ: UNO_POS.z - hz,
        maxZ: UNO_POS.z + hz,
        maxY: 1.25,
      };
    }
    case 'breadboard': {
      const bbRight = getBbRightX(currentBbCols);
      return {
        minX: BB_LEFT_X - 0.22,
        maxX: bbRight + 0.22,
        minZ: BB_POS.z - BB_D / 2 - 0.22,
        maxZ: BB_POS.z + BB_D / 2 + 0.22,
        maxY: 0.95,
      };
    }
    case 'battery9v':
      return { minX: cx - 1.55, maxX: cx + 1.55, minZ: cz - 1.0, maxZ: cz + 1.4, maxY: 1.0 };
    case 'battery_aa':
      return { minX: cx - 1.65, maxX: cx + 1.65, minZ: cz - 1.0, maxZ: cz + 1.4, maxY: 0.95 };
    case 'lipo_battery':
      return { minX: cx - 1.72, maxX: cx + 1.72, minZ: cz - 1.1, maxZ: cz + 1.38, maxY: 1.15 };
    case 'psu':
      return { minX: cx - 1.78, maxX: cx + 1.78, minZ: cz - 1.2, maxZ: cz + 1.55, maxY: 1.78 };
    case 'multimeter':
      return { minX: cx - 1.38, maxX: cx + 1.38, minZ: cz - 1.78, maxZ: cz + 1.78, maxY: 1.05 };
    case 'bulb':
      return { minX: cx - 1.05, maxX: cx + 1.05, minZ: cz - 1.05, maxZ: cz + 1.05, maxY: 1.85 };
    case 'toggleswitch':
      return { minX: cx - 0.96, maxX: cx + 0.96, minZ: cz - 0.78, maxZ: cz + 1.12, maxY: 1.55 };
    case 'capacitor':
      return { minX: cx - 0.28, maxX: cx + 0.28, minZ: cz - 0.28, maxZ: cz + 0.28, maxY: baseY + 0.96 };
    case 'diode':
      return { minX: cx - 0.45, maxX: cx + 0.45, minZ: cz - 0.16, maxZ: cz + 0.16, maxY: baseY + 0.42 };
    case 'transistor':
      return { minX: cx - 0.36, maxX: cx + 0.36, minZ: cz - 0.24, maxZ: cz + 0.24, maxY: baseY + 0.82 };
    case 'ic555':
      return { minX: cx - 0.56, maxX: cx + 0.56, minZ: cz - 0.44, maxZ: cz + 0.44, maxY: baseY + 0.58 };
    case 'servo':
      return { minX: cx - 1.22, maxX: cx + 1.22, minZ: cz - 0.78, maxZ: cz + 1.02, maxY: 1.55 };
    case 'dcmotor':
      return { minX: cx - 1.42, maxX: cx + 1.42, minZ: cz - 0.92, maxZ: cz + 1.12, maxY: 1.48 };
    case 'l298n':
      return { minX: cx - 1.68, maxX: cx + 1.68, minZ: cz - 1.65, maxZ: cz + 1.65, maxY: 2.05 };
    case 'lcd1602':
      return { minX: cx - 2.2, maxX: cx + 2.2, minZ: cz - 1.1, maxZ: cz + 1.1, maxY: 1.35 };
    case 'oled':
      return { minX: cx - 1.22, maxX: cx + 1.22, minZ: cz - 0.92, maxZ: cz + 0.92, maxY: 1.05 };
    case 'gas_mq2':
      return { minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 0.85, maxZ: cz + 1.15, maxY: 1.2 };
    case 'flame_sensor':
    case 'sound_sensor':
    case 'ir_obstacle':
      return { minX: cx - 1.15, maxX: cx + 1.15, minZ: cz - 1.1, maxZ: cz + 1.0, maxY: 0.85 };
    case 'pir_motion':
      return { minX: cx - 1.3, maxX: cx + 1.3, minZ: cz - 1.05, maxZ: cz + 1.3, maxY: 1.2 };
    case 'gyro_mpu6050':
      return { minX: cx - 1.0, maxX: cx + 1.0, minZ: cz - 0.8, maxZ: cz + 1.05, maxY: 0.9 };
    case 'dht22':
      return { minX: cx - 0.62, maxX: cx + 0.62, minZ: cz - 0.34, maxZ: cz + 0.34, maxY: baseY + 1.65 };
    case 'soil_moisture':
      return { minX: cx - 1.0, maxX: cx + 1.0, minZ: cz - 1.85, maxZ: cz + 1.25, maxY: 0.7 };
    case 'relay5v':
      return { minX: cx - 1.4, maxX: cx + 1.4, minZ: cz - 1.0, maxZ: cz + 1.25, maxY: 1.25 };
    case 'inductor':
      return { minX: cx - 0.34, maxX: cx + 0.34, minZ: cz - 0.24, maxZ: cz + 0.24, maxY: baseY + 0.8 };
    case 'ceramic_cap':
      return { minX: cx - 0.28, maxX: cx + 0.28, minZ: cz - 0.18, maxZ: cz + 0.18, maxY: baseY + 0.72 };
    case 'mosfet':
    case 'vreg7805':
      return { minX: cx - 0.38, maxX: cx + 0.38, minZ: cz - 0.24, maxZ: cz + 0.24, maxY: baseY + 1.32 };
    case 'stepper':
      return { minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 0.95, maxZ: cz + 1.4, maxY: 1.35 };
    case 'joystick':
      return { minX: cx - 1.15, maxX: cx + 1.15, minZ: cz - 1.2, maxZ: cz + 1.45, maxY: 1.65 };
    case 'led_bargraph':
      return { minX: cx - 1.28, maxX: cx + 1.28, minZ: cz - 0.54, maxZ: cz + 0.54, maxY: baseY + 0.62 };
  }
}

export function getBoardEnvelopeSize(boardId: BoardId = currentBoardId): { w: number; d: number } {
  switch (boardId) {
    case 'nano':
      return { w: NANO_W, d: NANO_D };
    case 'esp32-ble':
      return { w: ESP32_W, d: ESP32_D };
    case 'esp32-s3':
      return { w: ESP32_S3_W, d: ESP32_S3_D };
    case 'esp32-c3':
      return { w: ESP32_C3_W, d: ESP32_C3_D };
    case 'rpi-pico':
    case 'rpi-pico-w':
      return { w: PICO_W, d: PICO_D };
    case 'rpi-zero-2w':
      return { w: PI_ZERO_W, d: PI_ZERO_D };
    case 'rpi-4b':
    case 'rpi-5':
      return { w: PI_SBC_W, d: PI_SBC_D };
    case 'uno-hc05':
    default:
      return { w: UNO_W, d: UNO_D };
  }
}

export function footprintsOverlap(a: FootprintBounds2D, b: FootprintBounds2D, margin = 0.02): boolean {
  return (
    a.minX < b.maxX - margin &&
    a.maxX > b.minX + margin &&
    a.minZ < b.maxZ - margin &&
    a.maxZ > b.minZ + margin
  );
}

export function checkPartFootprintCollision(
  candidate: {
    kind: StudentPartKind;
    centerWorldPos: { x: number; y: number; z: number };
    vertical?: boolean;
    bbHalf?: 'top' | 'bottom' | 'center';
    socketIds: string[];
    placementMode?: 'breadboard' | 'bench' | 'chassis';
  },
  existingParts: StudentPart[],
  ignorePartId?: string,
): { blocked: boolean; reason?: string } {
  const candBounds = getPartFootprintBounds(candidate);
  const candSockets = new Set(candidate.socketIds);
  const candIsOnBreadboard =
    candidate.kind !== 'breadboard' &&
    candidate.kind !== 'arduino' &&
    (candidate.placementMode === 'breadboard' ||
      candidate.socketIds.some((sid) => sid.startsWith('bb:')) ||
      (!isBenchMountKind(candidate.kind) && !isHybridBreadboardOrBenchKind(candidate.kind)));

  for (const part of existingParts) {
    if (ignorePartId && part.id === ignorePartId) continue;

    // A component plugging into the breadboard sits ON the breadboard — never block it against the breadboard itself
    if (candIsOnBreadboard && part.kind === 'breadboard') continue;

    // Conversely, when checking the breadboard platform itself, ignore components mounted on its holes
    if (
      candidate.kind === 'breadboard' &&
      (part.placementMode === 'breadboard' || part.socketIds.some((sid) => sid.startsWith('bb:')))
    ) {
      continue;
    }

    // 1. Exact socket conflict
    for (const sid of part.socketIds) {
      if (candSockets.has(sid)) {
        return { blocked: true, reason: 'Pin hole already occupied' };
      }
    }

    // 2. Physical 3D body overlap conflict
    const partBounds = getPartFootprintBounds({
      kind: part.kind,
      centerWorldPos: part.worldPos,
      vertical: part.vertical,
      bbHalf: part.bbHalf,
      socketIds: part.socketIds,
    });
    if (footprintsOverlap(candBounds, partBounds, 0.025)) {
      return { blocked: true, reason: 'Space blocked by nearby component' };
    }
  }

  return { blocked: false };
}

/**
 * Resolves any physical 3D collisions between the breadboard, microcontroller board,
 * and bench-mounted instruments (Multimeter, PSU, Batteries, Bulb, Toggle Switch, Servo, etc.)
 * whenever the breadboard is extended/shrunk or a new platform is added to the bench.
 */
export function resolveWorkbenchCollisions(
  parts: StudentPart[],
  bbCols: number,
  boardId: BoardId,
): { parts: StudentPart[]; movedCount: number } {
  setActiveBoardId(boardId);
  setBreadboardColumns(bbCols);

  const bbRight = getBbRightX(bbCols);
  const bbCenterX = BB_LEFT_X + getBbWidth(bbCols) / 2;
  const maxDeskX = Math.max(12.5, bbRight + 4.8);
  const minDeskX = -12.5;
  const maxDeskZ = 7.2;
  const minDeskZ = -7.2;

  // Keep fixed platforms (breadboard, microcontroller board) and breadboard-mounted parts locked first
  const fixedParts: StudentPart[] = [];
  const benchMovables: StudentPart[] = [];

  for (const p of parts) {
    if (p.kind === 'breadboard') {
      fixedParts.push({
        ...p,
        worldPos: { x: bbCenterX, y: 0, z: BB_POS.z },
      });
    } else if (p.kind === 'arduino') {
      fixedParts.push({
        ...p,
        worldPos: { x: UNO_POS.x, y: 0, z: UNO_POS.z },
      });
    } else if (
      isBenchMountKind(p.kind) ||
      p.placementMode === 'bench' ||
      p.placementMode === 'chassis'
    ) {
      // Any chassis-mounted rover part returning to the Electronics Workbench is converted to
      // freestanding desk placement so it never stacks onto the Arduino board!
      benchMovables.push(
        p.placementMode === 'chassis'
          ? { ...p, placementMode: 'bench', worldPos: { x: p.worldPos.x, y: 0, z: p.worldPos.z } }
          : p,
      );
    } else {
      fixedParts.push(p);
    }
  }

  // If breadboard-mounted parts exist without an explicit breadboard StudentPart, still enforce breadboard envelope
  const hasExplicitBb = fixedParts.some((p) => p.kind === 'breadboard');
  const hasBbChildren = fixedParts.some((p) => p.placementMode === 'breadboard');
  const syntheticObstacles: StudentPart[] =
    !hasExplicitBb && hasBbChildren
      ? [
          {
            id: '__synthetic_bb__',
            kind: 'breadboard',
            placementMode: 'bench',
            socketIds: [],
            worldPos: { x: bbCenterX, y: 0, z: BB_POS.z },
          },
        ]
      : [];

  const settled: StudentPart[] = [...fixedParts];
  let movedCount = 0;

  for (const part of benchMovables) {
    const obstacles = [...syntheticObstacles, ...settled];
    const currentBlocked = checkPartFootprintCollision(
      {
        kind: part.kind,
        centerWorldPos: part.worldPos,
        socketIds: [],
      },
      obstacles,
      part.id,
    ).blocked;

    if (!currentBlocked) {
      settled.push(part);
      continue;
    }

    const bounds = getPartFootprintBounds({
      kind: part.kind,
      centerWorldPos: part.worldPos,
    });
    const halfW = (bounds.maxX - bounds.minX) / 2;
    const halfD = (bounds.maxZ - bounds.minZ) / 2;

    // Build ordered candidate positions: first push smoothly past the expanded breadboard right edge
    // preserving Z, then try pushing above/below the breadboard, then a clean outward search grid.
    const candidates: Array<{ x: number; z: number }> = [
      { x: bbRight + halfW + 0.55, z: part.worldPos.z },
      { x: bbRight + halfW + 0.55, z: 0 },
      { x: bbRight + halfW + 0.55, z: -2.4 },
      { x: bbRight + halfW + 0.55, z: 2.4 },
      { x: part.worldPos.x, z: BB_POS.z + BB_D / 2 + halfD + 0.55 },
      { x: part.worldPos.x, z: BB_POS.z - BB_D / 2 - halfD - 0.55 },
      { x: bbRight + halfW + 2.8, z: part.worldPos.z },
      { x: bbRight + halfW + 2.8, z: -2.5 },
      { x: bbRight + halfW + 2.8, z: 2.5 },
    ];

    // Expanding concentric grid around current position
    for (let r = 1; r <= 7; r++) {
      const step = r * 1.45;
      candidates.push(
        { x: part.worldPos.x + step, z: part.worldPos.z },
        { x: part.worldPos.x, z: part.worldPos.z + step },
        { x: part.worldPos.x, z: part.worldPos.z - step },
        { x: part.worldPos.x + step, z: part.worldPos.z + step * 0.7 },
        { x: part.worldPos.x + step, z: part.worldPos.z - step * 0.7 },
        { x: part.worldPos.x - step, z: part.worldPos.z + step * 0.7 },
        { x: part.worldPos.x - step, z: part.worldPos.z - step * 0.7 },
        { x: part.worldPos.x - step, z: part.worldPos.z },
      );
    }

    let chosenPos = part.worldPos;
    for (const c of candidates) {
      const clamped = {
        x: Math.max(minDeskX, Math.min(maxDeskX, c.x)),
        y: 0,
        z: Math.max(minDeskZ, Math.min(maxDeskZ, c.z)),
      };
      const blocked = checkPartFootprintCollision(
        {
          kind: part.kind,
          centerWorldPos: clamped,
          socketIds: [],
        },
        obstacles,
        part.id,
      ).blocked;
      if (!blocked) {
        chosenPos = clamped;
        break;
      }
    }

    movedCount++;
    settled.push({
      ...part,
      worldPos: chosenPos,
    });
  }

  // Preserve original array ordering by id
  const settledById = new Map(settled.map((p) => [p.id, p]));
  const ordered = parts.map((p) => settledById.get(p.id) ?? p);
  return { parts: ordered, movedCount };
}

/**
 * Computes the minimum breadboard column count required so no placed Build Mode part overhangs.
 */
export function getMinRequiredBbCols(parts: StudentPart[]): number {
  let maxColUsed = 0;
  for (const p of parts) {
    if (p.placementMode !== 'breadboard') continue;
    for (const sid of p.socketIds) {
      const m = /^bb:[a-j]:(\d+)$/.exec(sid);
      if (m) {
        maxColUsed = Math.max(maxColUsed, Number(m[1]) + 1);
      }
    }
    if (typeof p.bbCol === 'number') {
      const span =
        p.kind === 'ultrasonic'
          ? 6
          : p.kind === 'resistor' && !p.vertical
            ? 5
            : p.kind === 'rgb' || p.kind === 'sevenseg'
              ? 4
              : 3;
      maxColUsed = Math.max(maxColUsed, p.bbCol + span);
    }
  }
  return Math.max(BB_MIN_COLS, Math.min(BB_MAX_COLS, maxColUsed));
}

export interface BreadboardGridSnap {
  valid: boolean;
  blocked?: boolean;
  blockReason?: string;
  placementMode?: 'breadboard' | 'bench';
  bbCol: number;
  bbRow: BreadboardRow;
  bbHalf: 'top' | 'bottom' | 'center';
  socketIds: string[];
  pinPositions: THREE.Vector3[];
  validRows: BreadboardRow[];
  activeRows: BreadboardRow[];
  centerWorldPos: { x: number; y: number; z: number };
  label: string;
}

export type SnapPartKind = StudentPartKind;

export function isBenchMountKind(kind: StudentPartKind): boolean {
  return (
    kind === 'arduino' ||
    kind === 'breadboard' ||
    kind === 'battery9v' ||
    kind === 'battery_aa' ||
    kind === 'lipo_battery' ||
    kind === 'psu' ||
    kind === 'multimeter' ||
    kind === 'bulb' ||
    kind === 'toggleswitch' ||
    kind === 'servo' ||
    kind === 'lcd1602' ||
    kind === 'dcmotor' ||
    kind === 'l298n' ||
    kind === 'gas_mq2' ||
    kind === 'flame_sensor' ||
    kind === 'pir_motion' ||
    kind === 'gyro_mpu6050' ||
    kind === 'soil_moisture' ||
    kind === 'sound_sensor' ||
    kind === 'ir_obstacle' ||
    kind === 'relay5v' ||
    kind === 'stepper' ||
    kind === 'joystick'
  );
}

export function isHybridBreadboardOrBenchKind(kind: StudentPartKind): boolean {
  return kind === 'ultrasonic' || kind === 'pot' || kind === 'oled';
}

export function snapPartToBreadboardGrid(
  worldX: number,
  worldZ: number,
  kind: SnapPartKind,
  colorName?: string,
): BreadboardGridSnap {
  const clampDeskX = Math.max(-12.5, Math.min(Math.max(12.5, getBbRightX(currentBbCols) + 4.8), worldX));
  const clampDeskZ = Math.max(-7.2, Math.min(7.2, worldZ));

  if (kind === 'arduino') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: UNO_POS.x, y: 0, z: UNO_POS.z },
      label: 'Arduino Microcontroller Board -> Workbench Dock',
    };
  }

  if (kind === 'breadboard') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: BB_POS.x, y: 0, z: BB_POS.z },
      label: 'Solderless Breadboard -> Workbench Center',
    };
  }

  if (kind === 'battery9v') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: '9V Battery -> Desk Bench (+9V / GND)',
    };
  }

  if (kind === 'battery_aa') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: '2×AA Battery Pack -> Desk Bench (+3V / GND)',
    };
  }

  if (kind === 'psu') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'Bench DC Power Supply -> Desk Bench (+V / GND)',
    };
  }

  if (kind === 'multimeter') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'Digital Multimeter -> Desk Bench (V+ / COM)',
    };
  }

  if (kind === 'bulb') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'Light Bulb -> Desk Bench (Term A / B)',
    };
  }

  if (kind === 'toggleswitch') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'SPDT Toggle Switch -> Desk Bench (NC · COM · NO)',
    };
  }

  // Tabletop offboard modules can be dropped anywhere cleanly on the desk
  if (kind === 'servo') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: currentBbCols - 1,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'SG90 Micro Servo -> Tabletop Mount (VCC · GND · SIG)',
    };
  }

  if (kind === 'lipo_battery') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: '7.4V 2S LiPo Battery -> Desk Bench (+7.4V / GND)',
    };
  }

  if (kind === 'l298n') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'L298N Motor Driver -> Desk Bench (12V · GND · ENA · IN1-4 · OUT1-4)',
    };
  }

  if (kind === 'dcmotor') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: currentBbCols - 1,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: 'Yellow BO Geared Motor -> Desk Bench (M+/PWM · M-/GND · DIR)',
    };
  }

  if (kind === 'lcd1602') {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 10,
      bbRow: 'a',
      bbHalf: 'top',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: '16×2 I2C LCD Screen -> Desk Dock (VCC · GND · SDA · SCL)',
    };
  }

  const FREESTANDING_MODULE_LABELS: Partial<Record<StudentPartKind, string>> = {
    gas_mq2: 'MQ-2 Gas & Smoke Sensor -> Desk Bench (VCC · GND · DO · AO)',
    flame_sensor: 'IR Flame / Fire Detector -> Desk Bench (AO · DO · GND · VCC)',
    pir_motion: 'HC-SR501 PIR Motion Sensor -> Desk Bench (VCC · OUT · GND)',
    gyro_mpu6050: 'MPU-6050 6-Axis Gyroscope -> Desk Bench (VCC · GND · SCL · SDA)',
    soil_moisture: 'Soil Moisture Sensor -> Desk Bench (VCC · GND · DO · AO)',
    sound_sensor: 'KY-037 Sound / Mic Sensor -> Desk Bench (AO · G · + · DO)',
    ir_obstacle: 'IR Obstacle / Line Sensor -> Desk Bench (OUT · GND · VCC)',
    relay5v: '5V Songle Relay Module -> Desk Bench (VCC · GND · IN)',
    stepper: '28BYJ-48 Stepper Motor -> Desk Bench (IN1 · IN2 · IN3 · IN4 · VCC)',
    joystick: 'KY-023 Dual-Axis Joystick -> Desk Bench (GND · +5V · VRx · VRy · SW)',
  };
  if (FREESTANDING_MODULE_LABELS[kind]) {
    return {
      valid: true,
      placementMode: 'bench',
      bbCol: 0,
      bbRow: 'a',
      bbHalf: 'center',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
      label: FREESTANDING_MODULE_LABELS[kind]!,
    };
  }

  const inBounds =
    Math.abs(worldX - BB_POS.x) <= BB_W / 2 + 0.55 &&
    Math.abs(worldZ - BB_POS.z) <= BB_D / 2 + 0.55;

  // Hybrid components (HC-SR04, Potentiometer, 0.96" OLED):
  // Auto-snap into breadboard holes when hovered over the breadboard,
  // or drop freestanding flush on the desk mat (y = 0) outside the breadboard!
  if (!inBounds) {
    if (kind === 'oled') {
      return {
        valid: true,
        placementMode: 'bench',
        bbCol: 0,
        bbRow: 'a',
        bbHalf: 'top',
        socketIds: [],
        pinPositions: [],
        validRows: [],
        activeRows: [],
        centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
        label: '0.96" OLED Display -> Desk Freestanding (VCC · GND · SCL · SDA)',
      };
    }
    if (kind === 'ultrasonic') {
      return {
        valid: true,
        placementMode: 'bench',
        bbCol: 0,
        bbRow: 'j',
        bbHalf: 'bottom',
        socketIds: [],
        pinPositions: [],
        validRows: [],
        activeRows: [],
        centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
        label: 'HC-SR04 Ultrasonic -> Desk Freestanding (VCC · TRIG · ECHO · GND)',
      };
    }
    if (kind === 'pot') {
      return {
        valid: true,
        placementMode: 'bench',
        bbCol: 0,
        bbRow: 'e',
        bbHalf: 'center',
        socketIds: [],
        pinPositions: [],
        validRows: [],
        activeRows: [],
        centerWorldPos: { x: clampDeskX, y: 0, z: clampDeskZ },
        label: '10kΩ Potentiometer -> Desk Freestanding (A · WIPER · B)',
      };
    }
    return {
      valid: false,
      placementMode: 'breadboard',
      bbCol: 0,
      bbRow: 'd',
      bbHalf: 'top',
      socketIds: [],
      pinPositions: [],
      validRows: [],
      activeRows: [],
      centerWorldPos: { x: BB_POS.x, y: BB_TOP_Y, z: BB_POS.z },
      label: 'Drag onto Breadboard tie-points',
    };
  }

  if (kind === 'oled') {
    const localX = worldX - BB_POS.x;
    const cols = currentBbCols;
    const rawCol = Math.round((localX + ((cols - 1) * PITCH) / 2) / PITCH);
    const col = Math.max(2, Math.min(cols - 6, rawCol - 1));
    const socketIds = [
      bbHoleId('a', col),
      bbHoleId('a', col + 1),
      bbHoleId('a', col + 2),
      bbHoleId('a', col + 3),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[3].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'a',
      bbHalf: 'top',
      socketIds,
      pinPositions,
      validRows: ['a'],
      activeRows: ['a'],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z.a },
      label: `0.96" OLED (VCC·GND·SCL·SDA) -> a${col + 1}-a${col + 4}`,
    };
  }

  const localX = worldX - BB_POS.x;
  const localZ = worldZ - BB_POS.z;

  let nearestRow: BreadboardRow = 'd';
  let bestRowDist = Infinity;
  for (const row of BB_ROWS) {
    const d = Math.abs(localZ - BB_LOCAL_Z[row]);
    if (d < bestRowDist) {
      bestRowDist = d;
      nearestRow = row;
    }
  }

  const cols = currentBbCols;
  const maxColIdx = cols - 1;
  const rawCol = Math.round((localX + (maxColIdx * PITCH) / 2) / PITCH);

  if (kind === 'button') {
    const col = Math.max(0, Math.min(cols - 2, rawCol));
    const socketIds = [
      bbHoleId('e', col),
      bbHoleId('e', col + 1),
      bbHoleId('f', col),
      bbHoleId('f', col + 1),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const cx = BB_POS.x + bbColLocalX(col, cols) + PITCH * 0.5;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds,
      pinPositions,
      validRows: ['e', 'f'],
      activeRows: ['e', 'f'],
      centerWorldPos: { x: cx, y: BB_TOP_Y, z: BB_POS.z },
      label: `Pushbutton -> e${col + 1}-f${col + 2}`,
    };
  }

  if (kind === 'sevenseg') {
    const col = Math.max(1, Math.min(cols - 5, rawCol - 1));
    const socketIds = [
      bbHoleId('e', col),
      bbHoleId('e', col + 3),
      bbHoleId('f', col),
      bbHoleId('f', col + 3),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const cx = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds,
      pinPositions,
      validRows: ['e', 'f'],
      activeRows: ['e', 'f'],
      centerWorldPos: { x: cx, y: BB_TOP_Y, z: BB_POS.z },
      label: `7-Segment Display (SIG e${col + 1} · GND f${col + 1})`,
    };
  }

  if (kind === 'slideswitch') {
    const col = Math.max(0, Math.min(cols - 3, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: {
        x: pinPositions[1].x,
        y: BB_TOP_Y,
        z: BB_POS.z + BB_LOCAL_Z[nearestRow],
      },
      label: `Slide Switch -> ${nearestRow}${col + 1}-${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'ldr') {
    const col = Math.max(0, Math.min(cols - 2, rawCol));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 1)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `Photoresistor (LDR) -> ${nearestRow}${col + 1}-${nearestRow}${col + 2}`,
    };
  }

  if (kind === 'dht11') {
    const col = Math.max(1, Math.min(cols - 4, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: {
        x: pinPositions[1].x,
        y: BB_TOP_Y,
        z: BB_POS.z + BB_LOCAL_Z[nearestRow],
      },
      label: `DHT11 (VCC·DATA·GND) -> ${nearestRow}${col + 1}-${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'pot') {
    const col = Math.max(0, Math.min(cols - 3, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: {
        x: pinPositions[1].x,
        y: BB_TOP_Y,
        z: BB_POS.z + BB_LOCAL_Z[nearestRow],
      },
      label: `Potentiometer -> ${nearestRow}${col + 1}-${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'buzzer') {
    const col = Math.max(0, Math.min(cols - 3, rawCol - 1));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 2)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `Piezo Buzzer (+) ${nearestRow}${col + 1} · (-) ${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'rgb') {
    const col = Math.max(0, Math.min(cols - 4, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
      bbHoleId(nearestRow, col + 3),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[3].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `RGB LED (R, -, G, B) -> ${nearestRow}${col + 1}-${nearestRow}${col + 4}`,
    };
  }

  if (kind === 'ultrasonic') {
    const col = Math.max(2, Math.min(cols - 6, rawCol - 1));
    const socketIds = [
      bbHoleId('j', col),
      bbHoleId('j', col + 1),
      bbHoleId('j', col + 2),
      bbHoleId('j', col + 3),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[3].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'j',
      bbHalf: 'bottom',
      socketIds,
      pinPositions,
      validRows: ['j'],
      activeRows: ['j'],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z.j },
      label: `HC-SR04 (VCC·TRIG·ECHO·GND) -> j${col + 1}-j${col + 4}`,
    };
  }

  if (kind === 'resistor') {
    if (Math.abs(localZ) < 0.45) {
      const col = Math.max(0, Math.min(maxColIdx, rawCol));
      const socketIds = [bbHoleId('d', col), bbHoleId('g', col)];
      const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
      return {
        valid: true,
        placementMode: 'breadboard',
        bbCol: col,
        bbRow: 'd',
        bbHalf: 'center',
        socketIds,
        pinPositions,
        validRows: [...BB_ROWS],
        activeRows: ['d', 'g'],
        centerWorldPos: { x: BB_POS.x + bbColLocalX(col, cols), y: BB_TOP_Y, z: BB_POS.z },
        label: `220Ω Resistor -> d${col + 1}-g${col + 1}`,
      };
    }

    const col = Math.max(0, Math.min(cols - 5, rawCol - 2));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 4)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `220Ω Resistor -> ${nearestRow}${col + 1}-${nearestRow}${col + 5}`,
    };
  }

  if (kind === 'capacitor') {
    const col = Math.max(0, Math.min(cols - 2, rawCol));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 1)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `100µF Capacitor (+) ${nearestRow}${col + 1} · (-) ${nearestRow}${col + 2}`,
    };
  }

  if (kind === 'diode') {
    const col = Math.max(0, Math.min(cols - 4, rawCol - 1));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 3)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label: `1N4007 Diode (A ${nearestRow}${col + 1} → K ${nearestRow}${col + 4})`,
    };
  }

  if (kind === 'transistor') {
    const col = Math.max(0, Math.min(cols - 3, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: {
        x: pinPositions[1].x,
        y: BB_TOP_Y,
        z: BB_POS.z + BB_LOCAL_Z[nearestRow],
      },
      label: `NPN 2N2222 (C·B·E) -> ${nearestRow}${col + 1}-${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'ic555') {
    const col = Math.max(1, Math.min(cols - 5, rawCol - 1));
    // Standard DIP-8 pin numbering: bottom row left->right pins 1..4 (f), top row right->left pins 5..8 (e)
    const socketIds = [
      bbHoleId('f', col),     // Pin 1: GND
      bbHoleId('f', col + 1), // Pin 2: TRIG
      bbHoleId('f', col + 2), // Pin 3: OUT
      bbHoleId('f', col + 3), // Pin 4: RESET
      bbHoleId('e', col + 3), // Pin 5: CTRL
      bbHoleId('e', col + 2), // Pin 6: THRES
      bbHoleId('e', col + 1), // Pin 7: DISCH
      bbHoleId('e', col),     // Pin 8: VCC
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const cx = (pinPositions[0].x + pinPositions[3].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds,
      pinPositions,
      validRows: ['e', 'f'],
      activeRows: ['e', 'f'],
      centerWorldPos: { x: cx, y: BB_TOP_Y, z: BB_POS.z },
      label: `NE555 Timer IC (Pin1 GND f${col + 1} · Pin3 OUT f${col + 3} · Pin8 VCC e${col + 1})`,
    };
  }

  if (kind === 'dht22' || kind === 'mosfet' || kind === 'vreg7805') {
    const col = Math.max(0, Math.min(cols - 3, rawCol - 1));
    const socketIds = [
      bbHoleId(nearestRow, col),
      bbHoleId(nearestRow, col + 1),
      bbHoleId(nearestRow, col + 2),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const niceName =
      kind === 'dht22'
        ? 'DHT22 (VCC·DATA·GND)'
        : kind === 'mosfet'
          ? 'IRFZ44N MOSFET (G·D·S)'
          : 'LM7805 5V Reg (IN·GND·OUT)';
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: {
        x: pinPositions[1].x,
        y: BB_TOP_Y,
        z: BB_POS.z + BB_LOCAL_Z[nearestRow],
      },
      label: `${niceName} -> ${nearestRow}${col + 1}-${nearestRow}${col + 3}`,
    };
  }

  if (kind === 'inductor' || kind === 'ceramic_cap') {
    const col = Math.max(0, Math.min(cols - 2, rawCol));
    const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 1)];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: nearestRow,
      bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
      socketIds,
      pinPositions,
      validRows: [...BB_ROWS],
      activeRows: [nearestRow],
      centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
      label:
        kind === 'inductor'
          ? `100µH Toroid Inductor -> ${nearestRow}${col + 1}-${nearestRow}${col + 2}`
          : `104 Ceramic Cap (0.1µF) -> ${nearestRow}${col + 1}-${nearestRow}${col + 2}`,
    };
  }

  if (kind === 'led_bargraph') {
    const col = Math.max(1, Math.min(cols - 5, rawCol - 1));
    const socketIds = [
      bbHoleId('e', col),
      bbHoleId('e', col + 3),
      bbHoleId('f', col),
      bbHoleId('f', col + 3),
    ];
    const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
    const cx = (pinPositions[0].x + pinPositions[1].x) / 2;
    return {
      valid: true,
      placementMode: 'breadboard',
      bbCol: col,
      bbRow: 'e',
      bbHalf: 'center',
      socketIds,
      pinPositions,
      validRows: ['e', 'f'],
      activeRows: ['e', 'f'],
      centerWorldPos: { x: cx, y: BB_TOP_Y, z: BB_POS.z },
      label: `10-Seg LED Bar Graph (SIG e${col + 1} · GND f${col + 1})`,
    };
  }

  // LED
  const col = Math.max(0, Math.min(cols - 2, rawCol));
  const socketIds = [bbHoleId(nearestRow, col), bbHoleId(nearestRow, col + 1)];
  const pinPositions = socketIds.map((id) => getSocketCoord(id).pos.clone());
  const midX = (pinPositions[0].x + pinPositions[1].x) / 2;
  const cLabel = colorName ? colorName.charAt(0).toUpperCase() + colorName.slice(1) : 'Red';
  return {
    valid: true,
    placementMode: 'breadboard',
    bbCol: col,
    bbRow: nearestRow,
    bbHalf: nearestRow <= 'e' ? 'top' : 'bottom',
    socketIds,
    pinPositions,
    validRows: [...BB_ROWS],
    activeRows: [nearestRow],
    centerWorldPos: { x: midX, y: BB_TOP_Y, z: BB_POS.z + BB_LOCAL_Z[nearestRow] },
    label: `${cLabel} LED (+) ${nearestRow}${col + 1} · (-) ${nearestRow}${col + 2}`,
  };
}
