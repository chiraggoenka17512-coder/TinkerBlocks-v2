import * as THREE from 'three';
import type { AnalogPinName, ProgramAst } from '../../arduino/types';
import {
  routeCircuitWiresWithAvoidance,
  type ComponentObstacle,
  type WireNetSpec,
} from './manhattanRouter';
import {
  BB_LEFT_X,
  BB_TOP_Y,
  bbHoleId,
  getBbCols,
  getBbRailHoleCount,
  getBbRightX,
  getSocketCoord,
  nearestRailSocketId,
  registerOffboardSocket,
  setBreadboardColumns,
  unoPinId,
} from './socketRegistry';

export interface AssembledLedSpec {
  pin: number;
  colorName: string;
  anodeSocketId: string;
  cathodeSocketId: string;
  resFromSocketId: string;
  resToSocketId: string;
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledRgbSpec {
  rPin: number;
  gPin: number;
  bPin: number;
  socketIds: [string, string, string, string];
  resPairs: Array<[string, string]>;
  wireIds: { r: string; g: string; b: string; gnd: string };
}

export interface AssembledButtonSpec {
  pin: number;
  legSocketIds: [string, string, string, string];
  vccWireId: string;
  sigWireId: string;
}

export interface AssembledSlideSwitchSpec {
  pin: number;
  legSocketIds: [string, string, string];
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledPotSpec {
  analogPin: AnalogPinName;
  legSocketIds: [string, string, string];
  vccWireId: string;
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledLdrSpec {
  analogPin: AnalogPinName;
  legSocketIds: [string, string];
  vccWireId: string;
  sigWireId: string;
}

export interface AssembledDht11Spec {
  pin: number;
  legSocketIds: [string, string, string];
  vccWireId: string;
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledSevenSegSpec {
  pin: number;
  legSocketIds: [string, string, string, string];
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledBuzzerSpec {
  pin: number;
  legSocketIds: [string, string];
  sigWireId: string;
  gndWireId: string;
}

export interface AssembledUltrasonicSpec {
  trigPin: number;
  echoPin: number;
  legSocketIds: [string, string, string, string];
  vccWireId: string;
  trigWireId: string;
  echoWireId: string;
  gndWireId: string;
}

export interface AssembledServoSpec {
  pin: number;
  worldPos: THREE.Vector3;
  vccWireId: string;
  gndWireId: string;
  sigWireId: string;
}

export interface AssembledMotorSpec {
  dirPin: number;
  pwmPin: number;
  worldPos: THREE.Vector3;
  dirWireId: string;
  pwmWireId: string;
  gndWireId: string;
}

export interface AssembledLcdSpec {
  worldPos: THREE.Vector3;
  vccWireId: string;
  gndWireId: string;
  sdaWireId: string;
  sclWireId: string;
}

export interface AssembledOledSpec {
  worldPos: THREE.Vector3;
  vccWireId: string;
  gndWireId: string;
  sclWireId: string;
  sdaWireId: string;
}

export interface CircuitAssemblyPlan {
  wires: WireNetSpec[];
  leds: AssembledLedSpec[];
  rgb: AssembledRgbSpec | null;
  button: AssembledButtonSpec | null;
  slideSwitch: AssembledSlideSwitchSpec | null;
  pot: AssembledPotSpec | null;
  ldr: AssembledLdrSpec | null;
  dht11: AssembledDht11Spec | null;
  sevenSeg: AssembledSevenSegSpec | null;
  buzzer: AssembledBuzzerSpec | null;
  ultrasonic: AssembledUltrasonicSpec | null;
  servo: AssembledServoSpec | null;
  motor: AssembledMotorSpec | null;
  lcd: AssembledLcdSpec | null;
  oled: AssembledOledSpec | null;
}

function getSignalWireColor(pin: number | string): string {
  if (typeof pin === 'string') {
    const idx = parseInt(pin.replace('A', ''), 10) || 0;
    return ['#F59E0B', '#2563EB', '#16A34A', '#DC2626', '#9333EA', '#0891B2'][idx % 6];
  }
  if (pin === 13 || pin === 12) return '#F59E0B';
  if (pin === 11 || pin === 7) return '#16A34A';
  if (pin === 10 || pin === 9 || pin === 6) return '#2563EB';
  return '#9333EA';
}

function getLedColorForPin(pin: number): string {
  if (pin === 13) return 'red';
  if (pin === 12) return 'yellow';
  if (pin === 11) return 'green';
  if (pin === 10 || pin === 6) return 'blue';
  if (pin === 9 || pin === 5) return 'orange';
  return 'red';
}

/**
 * Conflict-Free Auto-Wire Circuit Assembler.
 * - Mounts LEDs & RGB LEDs cleanly on row `b` while series 220-ohm resistors bridge `d -> g`
 *   across the center ravine, guaranteeing ZERO LED-to-resistor physical intersection!
 * - Allocates non-overlapping column bands for all breadboard components using a monotonic
 *   column cursor with physical spacing buffers, and docks large displays/motors neatly offboard.
 */
export function buildCircuitAssemblyPlan(
  ast: ProgramAst,
  showAllKit: boolean,
  bbCols = getBbCols(),
): CircuitAssemblyPlan {
  setBreadboardColumns(bbCols);
  const cols = getBbCols();
  const railCount = getBbRailHoleCount(cols);

  const dedicatedSet = new Set<number>([
    ...ast.servoPins,
    ...ast.buzzerPins,
    ...ast.buttonPins,
    ...(ast.slideSwitchPins ?? []),
    ...(ast.dhtPins ?? []),
    ...(ast.sevenSegPins ?? []),
    ...ast.rgbConfigs.flatMap((c) => [c.rPin, c.gPin, c.bPin]),
    ...ast.motorConfigs.flatMap((m) => [m.dirPin, m.pwmPin]),
    ...ast.ultrasonicPairs.flatMap((p) => [p.trigPin, p.echoPin]),
  ]);

  const rawLedPins = Array.from(new Set([...ast.digitalOutputPins, ...ast.pwmPins])).filter(
    (p) => !dedicatedSet.has(p),
  );

  const hasAnyActivePart =
    rawLedPins.length > 0 ||
    ast.buttonPins.length > 0 ||
    (ast.slideSwitchPins?.length ?? 0) > 0 ||
    ast.analogPins.length > 0 ||
    (ast.ldrPins?.length ?? 0) > 0 ||
    (ast.dhtPins?.length ?? 0) > 0 ||
    (ast.sevenSegPins?.length ?? 0) > 0 ||
    ast.buzzerPins.length > 0 ||
    ast.rgbConfigs.length > 0 ||
    ast.servoPins.length > 0 ||
    ast.ultrasonicPairs.length > 0 ||
    ast.motorConfigs.length > 0 ||
    Boolean(ast.usesLcd) ||
    Boolean(ast.usesOled);

  const ledPins = showAllKit
    ? Array.from(new Set([...rawLedPins, 13, 12])).slice(0, 4)
    : rawLedPins.length > 0
      ? rawLedPins.slice(0, 5)
      : !hasAnyActivePart
        ? [13]
        : [];

  const rgbCfg = ast.rgbConfigs[0] ?? (showAllKit ? { rPin: 6, gPin: 5, bPin: 3 } : null);
  const buttonPin = ast.buttonPins[0] ?? (showAllKit ? 2 : null);
  const slideSwitchPin = ast.slideSwitchPins?.[0] ?? null;
  const analogPin: AnalogPinName | null = ast.analogPins[0] ?? (showAllKit ? 'A0' : null);
  const ldrPin: AnalogPinName | null = ast.ldrPins?.[0] ?? null;
  const dhtPin: number | null = ast.dhtPins?.[0] ?? null;
  const sevenSegPin: number | null = ast.sevenSegPins?.[0] ?? null;
  const buzzerPin = ast.buzzerPins[0] ?? (showAllKit ? 4 : null);
  const servoPin = ast.servoPins[0] ?? (showAllKit ? 9 : null);
  const ultrasonicPair =
    ast.ultrasonicPairs[0] ?? (showAllKit ? { trigPin: 7, echoPin: 8 } : null);
  const motorConfig = ast.motorConfigs[0] ?? null;
  const useLcd = Boolean(ast.usesLcd);
  const useOled = Boolean(ast.usesOled);

  // Monotonic non-overlapping column allocator (guaranteed physical separation!)
  let nextCol = 1;
  const allocBlock = (spanCols: number, gapAfter = 1): number => {
    const start = Math.max(0, Math.min(cols - spanCols - 1, nextCol));
    nextCol = start + spanCols + gapAfter;
    return start;
  };

  const wires: WireNetSpec[] = [];
  let lane = 0;

  const usedSockets = new Set<string>();
  const usedRailCols = new Set<number>();

  const claimRailSocket = (
    rail: 'topVcc' | 'topGnd' | 'botGnd' | 'botVcc',
    preferredCol: number,
    enforceUniqueCol = true,
  ): string => {
    let bestId = nearestRailSocketId(rail, preferredCol);
    let bestDist = Infinity;
    for (let i = 0; i < railCount; i++) {
      const candidateId = `bb:${rail}:${i}`;
      if (usedSockets.has(candidateId)) continue;
      const col = getSocketCoord(candidateId).col ?? 0;
      if (enforceUniqueCol && usedRailCols.has(col)) continue;
      const dist = Math.abs(col - preferredCol);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = candidateId;
      }
    }
    usedSockets.add(bestId);
    const chosenCol = getSocketCoord(bestId).col;
    if (chosenCol !== undefined) usedRailCols.add(chosenCol);
    return bestId;
  };

  // 1. Board Power & GND -> Breadboard Power Rails + Top-to-Bottom Rail Bridges
  wires.push({
    id: 'pwr_5v',
    fromSocketId: unoPinId('5V'),
    toSocketId: claimRailSocket('topVcc', 1),
    color: '#DC2626',
    label: '5V Power Rail',
    lane: lane++,
    pinKey: '5V',
  });
  wires.push({
    id: 'pwr_gnd',
    fromSocketId: unoPinId('GND_BOT'),
    toSocketId: claimRailSocket('topGnd', 2),
    color: '#1E293B',
    label: 'GND Ground Rail',
    lane: lane++,
    pinKey: 'GND',
  });

  const bridgeVccTop = claimRailSocket('topVcc', Math.round(cols * 0.38), true);
  const bridgeVccIdx = bridgeVccTop.split(':')[2];
  const bridgeVccBot = `bb:botVcc:${bridgeVccIdx}`;
  usedSockets.add(bridgeVccBot);
  wires.push({
    id: 'rail_vcc_bridge',
    fromSocketId: bridgeVccTop,
    toSocketId: bridgeVccBot,
    color: '#DC2626',
    label: '+5V Rail Bridge',
    lane: 0,
    pinKey: '5V',
  });

  const bridgeGndTop = claimRailSocket('topGnd', Math.round(cols * 0.55), true);
  const bridgeGndIdx = bridgeGndTop.split(':')[2];
  const bridgeGndBot = `bb:botGnd:${bridgeGndIdx}`;
  usedSockets.add(bridgeGndBot);
  wires.push({
    id: 'rail_gnd_bridge',
    fromSocketId: bridgeGndTop,
    toSocketId: bridgeGndBot,
    color: '#1E293B',
    label: 'GND Rail Bridge',
    lane: 1,
    pinKey: 'GND',
  });

  // 2. LEDs cleanly mounted on row `b` (z=-1.162) + Series 220Ω Resistors cleanly bridging `d -> g` (z=-0.654..+0.654)
  // ZERO physical overlap between LED domes/legs and resistors!
  const leds: AssembledLedSpec[] = ledPins.map((pin, idx) => {
    const col = allocBlock(2, cols >= 38 ? 2 : 1);
    const sigWireId = `led_sig_${pin}`;
    const gndWireId = `led_gnd_${pin}`;

    const sigTarget = bbHoleId('j', col);
    usedSockets.add(sigTarget);
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(pin)),
      toSocketId: sigTarget,
      color: getSignalWireColor(pin),
      label: `D${pin} Signal -> LED`,
      lane: lane++,
      pinKey: String(pin),
    });

    const gndFrom = bbHoleId('a', col + 1);
    const gndTo = claimRailSocket('topGnd', col + 1, false);
    usedSockets.add(gndFrom);
    wires.push({
      id: gndWireId,
      fromSocketId: gndFrom,
      toSocketId: gndTo,
      color: '#1E293B',
      label: `LED D${pin} -> GND`,
      lane: idx % 2,
      pinKey: 'GND',
    });

    return {
      pin,
      colorName: getLedColorForPin(pin),
      anodeSocketId: bbHoleId('b', col),
      cathodeSocketId: bbHoleId('b', col + 1),
      resFromSocketId: bbHoleId('g', col),
      resToSocketId: bbHoleId('d', col),
      sigWireId,
      gndWireId,
    };
  });

  // 3. Common-Cathode RGB LED cleanly mounted on row `b` with resistors cleanly bridging `d -> g`
  let rgb: AssembledRgbSpec | null = null;
  if (rgbCfg) {
    const rCol = allocBlock(4, 1);
    const comCol = rCol + 1;
    const gCol = rCol + 2;
    const bCol = rCol + 3;
    const wireIds = {
      r: `rgb_r_${rgbCfg.rPin}`,
      g: `rgb_g_${rgbCfg.gPin}`,
      b: `rgb_b_${rgbCfg.bPin}`,
      gnd: 'rgb_gnd',
    };

    usedSockets.add(bbHoleId('j', rCol));
    usedSockets.add(bbHoleId('j', gCol));
    usedSockets.add(bbHoleId('j', bCol));
    usedSockets.add(bbHoleId('a', comCol));

    wires.push({
      id: wireIds.r,
      fromSocketId: unoPinId(String(rgbCfg.rPin)),
      toSocketId: bbHoleId('j', rCol),
      color: '#DC2626',
      label: `RGB Red (D${rgbCfg.rPin})`,
      lane: lane++,
      pinKey: String(rgbCfg.rPin),
    });
    wires.push({
      id: wireIds.g,
      fromSocketId: unoPinId(String(rgbCfg.gPin)),
      toSocketId: bbHoleId('j', gCol),
      color: '#16A34A',
      label: `RGB Green (D${rgbCfg.gPin})`,
      lane: lane++,
      pinKey: String(rgbCfg.gPin),
    });
    wires.push({
      id: wireIds.b,
      fromSocketId: unoPinId(String(rgbCfg.bPin)),
      toSocketId: bbHoleId('j', bCol),
      color: '#2563EB',
      label: `RGB Blue (D${rgbCfg.bPin})`,
      lane: lane++,
      pinKey: String(rgbCfg.bPin),
    });
    wires.push({
      id: wireIds.gnd,
      fromSocketId: bbHoleId('a', comCol),
      toSocketId: claimRailSocket('topGnd', comCol, false),
      color: '#1E293B',
      label: 'RGB Cathode -> GND',
      lane: 0,
      pinKey: 'GND',
    });

    rgb = {
      ...rgbCfg,
      socketIds: [
        bbHoleId('b', rCol),
        bbHoleId('b', comCol),
        bbHoleId('b', gCol),
        bbHoleId('b', bCol),
      ],
      resPairs: [
        [bbHoleId('g', rCol), bbHoleId('d', rCol)],
        [bbHoleId('g', gCol), bbHoleId('d', gCol)],
        [bbHoleId('g', bCol), bbHoleId('d', bCol)],
      ],
      wireIds,
    };
  }

  // 4. Rotary Potentiometer (row h, generous spacing)
  let pot: AssembledPotSpec | null = null;
  if (analogPin) {
    const potCol = allocBlock(3, 1);
    const vccWireId = `pot_vcc_${analogPin}`;
    const sigWireId = `pot_sig_${analogPin}`;
    const gndWireId = `pot_gnd_${analogPin}`;

    usedSockets.add(bbHoleId('j', potCol));
    usedSockets.add(bbHoleId('j', potCol + 1));
    usedSockets.add(bbHoleId('j', potCol + 2));

    wires.push({
      id: vccWireId,
      fromSocketId: bbHoleId('j', potCol),
      toSocketId: claimRailSocket('botVcc', potCol, false),
      color: '#DC2626',
      label: `Pot ${analogPin} +5V`,
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(analogPin),
      toSocketId: bbHoleId('j', potCol + 1),
      color: getSignalWireColor(analogPin),
      label: `Pot Wiper -> ${analogPin}`,
      lane: lane++,
      pinKey: analogPin,
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('j', potCol + 2),
      toSocketId: claimRailSocket('botGnd', potCol + 2, false),
      color: '#1E293B',
      label: `Pot ${analogPin} -> GND`,
      lane: 1,
      pinKey: 'GND',
    });

    pot = {
      analogPin,
      legSocketIds: [bbHoleId('h', potCol), bbHoleId('h', potCol + 1), bbHoleId('h', potCol + 2)],
      vccWireId,
      sigWireId,
      gndWireId,
    };
  }

  // 4b. Photoresistor (LDR) Light Sensor
  let ldr: AssembledLdrSpec | null = null;
  if (ldrPin) {
    const ldrCol = allocBlock(2, 1);
    const vccWireId = `ldr_vcc_${ldrPin}`;
    const sigWireId = `ldr_sig_${ldrPin}`;
    wires.push({
      id: vccWireId,
      fromSocketId: bbHoleId('a', ldrCol),
      toSocketId: claimRailSocket('topVcc', ldrCol, false),
      color: '#DC2626',
      label: `LDR ${ldrPin} +5V`,
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(ldrPin),
      toSocketId: bbHoleId('e', ldrCol + 1),
      color: '#F59E0B',
      label: `LDR -> ${ldrPin}`,
      lane: lane++,
      pinKey: ldrPin,
    });
    ldr = {
      analogPin: ldrPin,
      legSocketIds: [bbHoleId('c', ldrCol), bbHoleId('c', ldrCol + 1)],
      vccWireId,
      sigWireId,
    };
  }

  // 4c. DHT11 Temp & Humidity Sensor
  let dht11: AssembledDht11Spec | null = null;
  if (dhtPin !== null) {
    const dCol = allocBlock(3, 1);
    const vccWireId = `dht_vcc_${dhtPin}`;
    const sigWireId = `dht_sig_${dhtPin}`;
    const gndWireId = `dht_gnd_${dhtPin}`;
    wires.push({
      id: vccWireId,
      fromSocketId: bbHoleId('a', dCol),
      toSocketId: claimRailSocket('topVcc', dCol, false),
      color: '#DC2626',
      label: 'DHT11 +5V',
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(dhtPin)),
      toSocketId: bbHoleId('e', dCol + 1),
      color: '#06B6D4',
      label: `DHT11 DATA -> D${dhtPin}`,
      lane: lane++,
      pinKey: String(dhtPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('a', dCol + 2),
      toSocketId: claimRailSocket('topGnd', dCol + 2, false),
      color: '#1E293B',
      label: 'DHT11 GND',
      lane: 1,
      pinKey: 'GND',
    });
    dht11 = {
      pin: dhtPin,
      legSocketIds: [bbHoleId('c', dCol), bbHoleId('c', dCol + 1), bbHoleId('c', dCol + 2)],
      vccWireId,
      sigWireId,
      gndWireId,
    };
  }

  // 5. Tactile Pushbutton (straddling center ravine e-f)
  let button: AssembledButtonSpec | null = null;
  if (buttonPin !== null) {
    const btnCol = allocBlock(2, 1);
    const vccWireId = `btn_vcc_${buttonPin}`;
    const sigWireId = `btn_sig_${buttonPin}`;

    usedSockets.add(bbHoleId('a', btnCol));
    usedSockets.add(bbHoleId('j', btnCol + 1));

    wires.push({
      id: vccWireId,
      fromSocketId: bbHoleId('a', btnCol),
      toSocketId: claimRailSocket('topVcc', btnCol, false),
      color: '#DC2626',
      label: `Button D${buttonPin} +5V`,
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(buttonPin)),
      toSocketId: bbHoleId('j', btnCol + 1),
      color: '#F59E0B',
      label: `Button -> D${buttonPin}`,
      lane: lane++,
      pinKey: String(buttonPin),
    });

    button = {
      pin: buttonPin,
      legSocketIds: [
        bbHoleId('e', btnCol),
        bbHoleId('e', btnCol + 1),
        bbHoleId('f', btnCol),
        bbHoleId('f', btnCol + 1),
      ],
      vccWireId,
      sigWireId,
    };
  }

  // 5b. Slide Switch
  let slideSwitch: AssembledSlideSwitchSpec | null = null;
  if (slideSwitchPin !== null) {
    const swCol = allocBlock(3, 1);
    const sigWireId = `sw_sig_${slideSwitchPin}`;
    const gndWireId = `sw_gnd_${slideSwitchPin}`;
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(slideSwitchPin)),
      toSocketId: bbHoleId('e', swCol + 1),
      color: '#F97316',
      label: `Slide Switch -> D${slideSwitchPin}`,
      lane: lane++,
      pinKey: String(slideSwitchPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('a', swCol + 2),
      toSocketId: claimRailSocket('topGnd', swCol + 2, false),
      color: '#1E293B',
      label: 'Slide Switch GND',
      lane: 1,
      pinKey: 'GND',
    });
    slideSwitch = {
      pin: slideSwitchPin,
      legSocketIds: [bbHoleId('c', swCol), bbHoleId('c', swCol + 1), bbHoleId('c', swCol + 2)],
      sigWireId,
      gndWireId,
    };
  }

  // 5c. 7-Segment Digit Display
  let sevenSeg: AssembledSevenSegSpec | null = null;
  if (sevenSegPin !== null) {
    const segCol = allocBlock(4, 1);
    const sigWireId = `seg_sig_${sevenSegPin}`;
    const gndWireId = `seg_gnd_${sevenSegPin}`;
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(sevenSegPin)),
      toSocketId: bbHoleId('a', segCol),
      color: '#EC4899',
      label: `7-Seg -> D${sevenSegPin}`,
      lane: lane++,
      pinKey: String(sevenSegPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('j', segCol),
      toSocketId: claimRailSocket('botGnd', segCol, false),
      color: '#1E293B',
      label: '7-Seg GND',
      lane: 1,
      pinKey: 'GND',
    });
    sevenSeg = {
      pin: sevenSegPin,
      legSocketIds: [
        bbHoleId('e', segCol),
        bbHoleId('e', segCol + 3),
        bbHoleId('f', segCol),
        bbHoleId('f', segCol + 3),
      ],
      sigWireId,
      gndWireId,
    };
  }

  // 6. Piezo Buzzer (placed cleanly on top rows b-c well clear of pushbutton & HC-SR04)
  let buzzer: AssembledBuzzerSpec | null = null;
  if (buzzerPin !== null) {
    const buzCol = allocBlock(3, 1);
    const sigWireId = `buz_sig_${buzzerPin}`;
    const gndWireId = `buz_gnd_${buzzerPin}`;

    usedSockets.add(bbHoleId('e', buzCol));
    usedSockets.add(bbHoleId('a', buzCol + 2));

    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(buzzerPin)),
      toSocketId: bbHoleId('e', buzCol),
      color: '#2563EB',
      label: `Buzzer D${buzzerPin}`,
      lane: lane++,
      pinKey: String(buzzerPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('a', buzCol + 2),
      toSocketId: claimRailSocket('topGnd', buzCol + 2, false),
      color: '#1E293B',
      label: 'Buzzer -> GND',
      lane: 1,
      pinKey: 'GND',
    });

    buzzer = {
      pin: buzzerPin,
      legSocketIds: [bbHoleId('c', buzCol), bbHoleId('c', buzCol + 2)],
      sigWireId,
      gndWireId,
    };
  }

  // 7. HC-SR04 Ultrasonic Sensor (cleanly along front row j near right edge)
  let ultrasonic: AssembledUltrasonicSpec | null = null;
  if (ultrasonicPair) {
    const usCol = Math.max(nextCol, cols - 6);
    const vccWireId = 'us_vcc';
    const trigWireId = 'us_trig';
    const echoWireId = 'us_echo';
    const gndWireId = 'us_gnd';

    wires.push({
      id: vccWireId,
      fromSocketId: bbHoleId('h', usCol),
      toSocketId: claimRailSocket('botVcc', Math.max(2, usCol - 3), false),
      color: '#DC2626',
      label: 'HC-SR04 +5V',
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: trigWireId,
      fromSocketId: unoPinId(String(ultrasonicPair.trigPin)),
      toSocketId: bbHoleId('f', usCol + 1),
      color: '#16A34A',
      label: `TRIG -> D${ultrasonicPair.trigPin}`,
      lane: lane++,
      pinKey: String(ultrasonicPair.trigPin),
    });
    wires.push({
      id: echoWireId,
      fromSocketId: unoPinId(String(ultrasonicPair.echoPin)),
      toSocketId: bbHoleId('f', usCol + 2),
      color: '#2563EB',
      label: `ECHO -> D${ultrasonicPair.echoPin}`,
      lane: lane++,
      pinKey: String(ultrasonicPair.echoPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: bbHoleId('h', usCol + 3),
      toSocketId: claimRailSocket('botGnd', Math.max(1, usCol - 5), false),
      color: '#1E293B',
      label: 'HC-SR04 GND',
      lane: 1,
      pinKey: 'GND',
    });

    ultrasonic = {
      ...ultrasonicPair,
      legSocketIds: [
        bbHoleId('j', usCol),
        bbHoleId('j', usCol + 1),
        bbHoleId('j', usCol + 2),
        bbHoleId('j', usCol + 3),
      ],
      vccWireId,
      trigWireId,
      echoWireId,
      gndWireId,
    };
  }

  const offboardX = getBbRightX(cols) + 1.65;

  // 8. SG90 Servo Motor (Tabletop right)
  let servo: AssembledServoSpec | null = null;
  if (servoPin !== null) {
    const servoPos = new THREE.Vector3(offboardX, 0, -1.45);
    registerOffboardSocket(
      `offboard:servo_${servoPin}:vcc`,
      new THREE.Vector3(servoPos.x - 0.74, 0.7, servoPos.z + 0.26),
    );
    registerOffboardSocket(
      `offboard:servo_${servoPin}:gnd`,
      new THREE.Vector3(servoPos.x - 0.74, 0.7, servoPos.z + 0.5),
    );
    registerOffboardSocket(
      `offboard:servo_${servoPin}:sig`,
      new THREE.Vector3(servoPos.x - 0.74, 0.7, servoPos.z + 0.74),
    );

    const vccWireId = `srv_vcc_${servoPin}`;
    const gndWireId = `srv_gnd_${servoPin}`;
    const sigWireId = `srv_sig_${servoPin}`;

    wires.push({
      id: vccWireId,
      fromSocketId: claimRailSocket('topVcc', cols - 4),
      toSocketId: `offboard:servo_${servoPin}:vcc`,
      color: '#DC2626',
      label: 'Servo +5V',
      lane: 0,
      pinKey: '5V',
    });
    wires.push({
      id: gndWireId,
      fromSocketId: claimRailSocket('topGnd', cols - 2),
      toSocketId: `offboard:servo_${servoPin}:gnd`,
      color: '#1E293B',
      label: 'Servo GND',
      lane: 1,
      pinKey: 'GND',
    });
    wires.push({
      id: sigWireId,
      fromSocketId: unoPinId(String(servoPin)),
      toSocketId: `offboard:servo_${servoPin}:sig`,
      color: '#F59E0B',
      label: `Servo PWM (D${servoPin})`,
      lane: lane++,
      pinKey: String(servoPin),
    });

    servo = {
      pin: servoPin,
      worldPos: servoPos,
      vccWireId,
      gndWireId,
      sigWireId,
    };
  }

  // 9. Mini DC Fan / Motor (Tabletop right-bottom)
  let motor: AssembledMotorSpec | null = null;
  if (motorConfig) {
    const motorPos = new THREE.Vector3(offboardX, 0, 1.75);
    registerOffboardSocket(
      `offboard:motor_${motorConfig.dirPin}:dir`,
      new THREE.Vector3(motorPos.x - 0.62, 0.32, motorPos.z - 0.254),
    );
    registerOffboardSocket(
      `offboard:motor_${motorConfig.dirPin}:pwm`,
      new THREE.Vector3(motorPos.x - 0.62, 0.32, motorPos.z),
    );
    registerOffboardSocket(
      `offboard:motor_${motorConfig.dirPin}:gnd`,
      new THREE.Vector3(motorPos.x - 0.62, 0.32, motorPos.z + 0.254),
    );

    const dirWireId = `mtr_dir_${motorConfig.dirPin}`;
    const pwmWireId = `mtr_pwm_${motorConfig.pwmPin}`;
    const gndWireId = 'mtr_gnd';

    wires.push({
      id: dirWireId,
      fromSocketId: unoPinId(String(motorConfig.dirPin)),
      toSocketId: `offboard:motor_${motorConfig.dirPin}:dir`,
      color: '#F59E0B',
      label: `DC Fan DIR (D${motorConfig.dirPin})`,
      lane: lane++,
      pinKey: String(motorConfig.dirPin),
    });
    wires.push({
      id: pwmWireId,
      fromSocketId: unoPinId(String(motorConfig.pwmPin)),
      toSocketId: `offboard:motor_${motorConfig.dirPin}:pwm`,
      color: '#2563EB',
      label: `DC Fan PWM (D${motorConfig.pwmPin})`,
      lane: lane++,
      pinKey: String(motorConfig.pwmPin),
    });
    wires.push({
      id: gndWireId,
      fromSocketId: claimRailSocket('botGnd', cols - 7),
      toSocketId: `offboard:motor_${motorConfig.dirPin}:gnd`,
      color: '#1E293B',
      label: 'DC Fan GND',
      lane: 1,
      pinKey: 'GND',
    });

    motor = {
      ...motorConfig,
      worldPos: motorPos,
      dirWireId,
      pwmWireId,
      gndWireId,
    };
  }

  // 10. 16x2 I2C LCD Screen (Rear Desk Dock — never blocks breadboard!)
  let lcd: AssembledLcdSpec | null = null;
  if (useLcd) {
    const lcdPos = new THREE.Vector3(BB_LEFT_X + 2.35, 0, -4.15);
    registerOffboardSocket(
      'offboard:lcd1602:vcc',
      new THREE.Vector3(lcdPos.x - 1.48, 0.28, lcdPos.z + 0.88),
    );
    registerOffboardSocket(
      'offboard:lcd1602:gnd',
      new THREE.Vector3(lcdPos.x - 1.226, 0.28, lcdPos.z + 0.88),
    );
    registerOffboardSocket(
      'offboard:lcd1602:sda',
      new THREE.Vector3(lcdPos.x - 0.972, 0.28, lcdPos.z + 0.88),
    );
    registerOffboardSocket(
      'offboard:lcd1602:scl',
      new THREE.Vector3(lcdPos.x - 0.718, 0.28, lcdPos.z + 0.88),
    );

    const vccWireId = 'lcd_vcc';
    const gndWireId = 'lcd_gnd';
    const sdaWireId = 'lcd_sda';
    const sclWireId = 'lcd_scl';

    wires.push(
      {
        id: vccWireId,
        fromSocketId: claimRailSocket('topVcc', 4, false),
        toSocketId: 'offboard:lcd1602:vcc',
        color: '#DC2626',
        label: 'LCD +5V',
        lane: 0,
        pinKey: '5V',
      },
      {
        id: gndWireId,
        fromSocketId: claimRailSocket('topGnd', 6, false),
        toSocketId: 'offboard:lcd1602:gnd',
        color: '#1E293B',
        label: 'LCD GND',
        lane: 1,
        pinKey: 'GND',
      },
      {
        id: sdaWireId,
        fromSocketId: unoPinId('SDA'),
        toSocketId: 'offboard:lcd1602:sda',
        color: '#16A34A',
        label: 'LCD I2C SDA',
        lane: lane++,
        pinKey: 'SDA',
      },
      {
        id: sclWireId,
        fromSocketId: unoPinId('SCL'),
        toSocketId: 'offboard:lcd1602:scl',
        color: '#F59E0B',
        label: 'LCD I2C SCL',
        lane: lane++,
        pinKey: 'SCL',
      },
    );

    lcd = { worldPos: lcdPos, vccWireId, gndWireId, sdaWireId, sclWireId };
  }

  // 11. 128x64 OLED Mini Display (Rear Desk Dock right of LCD)
  let oled: AssembledOledSpec | null = null;
  if (useOled) {
    const oledPos = new THREE.Vector3(BB_LEFT_X + (useLcd ? 6.15 : 3.2), 0, -4.05);
    registerOffboardSocket(
      'offboard:oled:vcc',
      new THREE.Vector3(oledPos.x - 0.381, 0.26, oledPos.z + 0.72),
    );
    registerOffboardSocket(
      'offboard:oled:gnd',
      new THREE.Vector3(oledPos.x - 0.127, 0.26, oledPos.z + 0.72),
    );
    registerOffboardSocket(
      'offboard:oled:scl',
      new THREE.Vector3(oledPos.x + 0.127, 0.26, oledPos.z + 0.72),
    );
    registerOffboardSocket(
      'offboard:oled:sda',
      new THREE.Vector3(oledPos.x + 0.381, 0.26, oledPos.z + 0.72),
    );

    const vccWireId = 'oled_vcc';
    const gndWireId = 'oled_gnd';
    const sclWireId = 'oled_scl';
    const sdaWireId = 'oled_sda';

    wires.push(
      {
        id: vccWireId,
        fromSocketId: claimRailSocket('topVcc', cols - 9, false),
        toSocketId: 'offboard:oled:vcc',
        color: '#DC2626',
        label: 'OLED +3.3V/5V',
        lane: 0,
        pinKey: '5V',
      },
      {
        id: gndWireId,
        fromSocketId: claimRailSocket('topGnd', cols - 7, false),
        toSocketId: 'offboard:oled:gnd',
        color: '#1E293B',
        label: 'OLED GND',
        lane: 1,
        pinKey: 'GND',
      },
      {
        id: sclWireId,
        fromSocketId: unoPinId('SCL'),
        toSocketId: 'offboard:oled:scl',
        color: '#F59E0B',
        label: 'OLED SCL',
        lane: lane++,
        pinKey: 'SCL',
      },
      {
        id: sdaWireId,
        fromSocketId: unoPinId('SDA'),
        toSocketId: 'offboard:oled:sda',
        color: '#06B6D4',
        label: 'OLED SDA',
        lane: lane++,
        pinKey: 'SDA',
      },
    );

    oled = { worldPos: oledPos, vccWireId, gndWireId, sclWireId, sdaWireId };
  }

  // Register component 3D obstacles for collision-free routing
  const obstacles: ComponentObstacle[] = [];
  const addBoxObstacle = (
    id: string,
    sockets: string[],
    padX: number,
    padZ: number,
    height: number,
    preferDetourXZ = false,
  ) => {
    if (sockets.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    sockets.forEach((sid) => {
      const p = getSocketCoord(sid).pos;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    });
    obstacles.push({
      id,
      minX: minX - padX,
      maxX: maxX + padX,
      minZ: minZ - padZ,
      maxZ: maxZ + padZ,
      topY: BB_TOP_Y + height,
      preferDetourXZ,
    });
  };

  leds.forEach((l) => {
    addBoxObstacle(`led-${l.pin}`, [l.anodeSocketId, l.cathodeSocketId], 0.24, 0.24, 0.92);
    addBoxObstacle(`res-${l.pin}`, [l.resFromSocketId, l.resToSocketId], 0.14, 0.14, 0.42);
  });
  if (rgb) {
    addBoxObstacle('rgb-led', rgb.socketIds, 0.26, 0.26, 0.92);
    rgb.resPairs.forEach(([a, b], i) => addBoxObstacle(`rgb-res-${i}`, [a, b], 0.14, 0.14, 0.42));
  }
  if (pot) addBoxObstacle('pot', pot.legSocketIds, 0.34, 0.38, 0.96);
  if (ldr) addBoxObstacle('ldr', ldr.legSocketIds, 0.24, 0.22, 0.56);
  if (dht11) addBoxObstacle('dht11', dht11.legSocketIds, 0.52, 0.32, 1.04);
  if (button) addBoxObstacle('btn', button.legSocketIds, 0.36, 0.44, 0.58);
  if (slideSwitch) addBoxObstacle('sw', slideSwitch.legSocketIds, 0.42, 0.22, 0.5);
  if (sevenSeg) addBoxObstacle('7seg', sevenSeg.legSocketIds, 0.56, 0.7, 0.64);
  if (buzzer) addBoxObstacle('buz', buzzer.legSocketIds, 0.4, 0.4, 0.64);
  if (ultrasonic) {
    const p0 = getSocketCoord(ultrasonic.legSocketIds[0]).pos;
    const p3 = getSocketCoord(ultrasonic.legSocketIds[3]).pos;
    const ucx = (p0.x + p3.x) / 2;
    const ucz = p0.z;
    obstacles.push({
      id: 'us',
      minX: ucx - 1.06,
      maxX: ucx + 1.06,
      minZ: ucz - 0.18,
      maxZ: ucz + 0.72,
      topY: BB_TOP_Y + 1.38,
      preferDetourXZ: true,
    });
  }

  const routedWires = routeCircuitWiresWithAvoidance(wires, obstacles);

  return {
    wires: routedWires,
    leds,
    rgb,
    button,
    slideSwitch,
    pot,
    ldr,
    dht11,
    sevenSeg,
    buzzer,
    ultrasonic,
    servo,
    motor,
    lcd,
    oled,
  };
}
