import { COMPONENT_DEFINITIONS } from '../components/workbench3d/componentBlueprints';
import type { StudentPartKind } from '../components/workbench3d/studentCircuitTypes';

export interface PcbPadDef {
  pinId: string;
  label: string;
  type: 'power' | 'ground' | 'digital' | 'analog' | 'pwm' | 'passive';
  /** Offset from footprint center in millimeters */
  dxMm: number;
  dyMm: number;
  /** Pad outer size in mm */
  widthMm: number;
  heightMm: number;
  /** Through-hole drill diameter in mm (0 = SMD) */
  drillMm: number;
}

export interface CutoutHintMm {
  kind: 'usb' | 'led' | 'button' | 'sensor' | 'display' | 'switch' | 'barrel' | 'none';
  widthMm: number;
  heightMm: number;
  /** Height from top of PCB surface to center of cutout (mm) */
  zOffsetMm: number;
  edgePreferred: 'left' | 'right' | 'top' | 'bottom' | 'lid';
}

export interface ComponentMmMetadata {
  kind: StudentPartKind;
  name: string;
  shortName: string;
  packageName: string;
  /** Physical body size in millimeters */
  widthMm: number;
  depthMm: number;
  heightMm: number;
  /** Estimated active current draw in mA */
  currentDrawMa: number;
  /** Estimated unit BOM cost in USD */
  unitCostUsd: number;
  /** Reference designator prefix (e.g. R, D, U, SW) */
  refPrefix: string;
  /** Default PCB pads in mm relative to center */
  pads: PcbPadDef[];
  /** Enclosure cutout hint if part is external-facing */
  cutout: CutoutHintMm;
  /** Whether component should be placed on PCB by default */
  pcbPlaceable: boolean;
}

const DEFAULT_COST_BY_KIND: Partial<Record<StudentPartKind, number>> = {
  arduino: 12.0,
  breadboard: 2.5,
  battery9v: 1.8,
  battery_aa: 1.2,
  lipo_battery: 6.5,
  psu: 8.0,
  multimeter: 14.0,
  resistor: 0.02,
  capacitor: 0.08,
  ceramic_cap: 0.03,
  inductor: 0.15,
  diode: 0.05,
  transistor: 0.06,
  mosfet: 0.35,
  vreg7805: 0.4,
  ic555: 0.25,
  relay5v: 0.9,
  button: 0.08,
  slideswitch: 0.12,
  toggleswitch: 0.45,
  pot: 0.4,
  joystick: 1.2,
  ldr: 0.15,
  dht11: 1.1,
  dht22: 2.8,
  ultrasonic: 1.5,
  gas_mq2: 1.8,
  flame_sensor: 1.2,
  pir_motion: 1.6,
  gyro_mpu6050: 1.9,
  soil_moisture: 1.1,
  sound_sensor: 1.0,
  ir_obstacle: 0.9,
  led: 0.05,
  rgb: 0.18,
  led_bargraph: 0.65,
  bulb: 0.5,
  buzzer: 0.35,
  lcd1602: 3.2,
  oled: 3.5,
  sevenseg: 0.55,
  servo: 2.4,
  stepper: 3.8,
  dcmotor: 1.9,
  l298n: 2.1,
};

const DEFAULT_CURRENT_MA: Partial<Record<StudentPartKind, number>> = {
  arduino: 45,
  breadboard: 0,
  battery9v: 0,
  battery_aa: 0,
  lipo_battery: 0,
  psu: 0,
  multimeter: 1,
  resistor: 0,
  capacitor: 0,
  ceramic_cap: 0,
  inductor: 0,
  diode: 0,
  transistor: 2,
  mosfet: 1,
  vreg7805: 5,
  ic555: 10,
  relay5v: 70,
  button: 0,
  slideswitch: 0,
  toggleswitch: 0,
  pot: 0.5,
  joystick: 1,
  ldr: 0.5,
  dht11: 2.5,
  dht22: 2.5,
  ultrasonic: 15,
  gas_mq2: 150,
  flame_sensor: 15,
  pir_motion: 65,
  gyro_mpu6050: 3.8,
  soil_moisture: 10,
  sound_sensor: 12,
  ir_obstacle: 20,
  led: 18,
  rgb: 45,
  led_bargraph: 80,
  bulb: 120,
  buzzer: 30,
  lcd1602: 40,
  oled: 20,
  sevenseg: 50,
  servo: 220,
  stepper: 280,
  dcmotor: 300,
  l298n: 36,
};

const REF_PREFIX_BY_KIND: Partial<Record<StudentPartKind, string>> = {
  arduino: 'U',
  resistor: 'R',
  capacitor: 'C',
  ceramic_cap: 'C',
  inductor: 'L',
  diode: 'D',
  led: 'D',
  rgb: 'D',
  led_bargraph: 'DS',
  bulb: 'LP',
  transistor: 'Q',
  mosfet: 'Q',
  vreg7805: 'U',
  ic555: 'U',
  relay5v: 'K',
  button: 'SW',
  slideswitch: 'SW',
  toggleswitch: 'SW',
  pot: 'RV',
  joystick: 'J',
  buzzer: 'BZ',
  lcd1602: 'DS',
  oled: 'DS',
  sevenseg: 'DS',
  servo: 'M',
  stepper: 'M',
  dcmotor: 'M',
  l298n: 'U',
};

function buildDefaultPads(kind: StudentPartKind, widthMm: number, depthMm: number): PcbPadDef[] {
  const def = COMPONENT_DEFINITIONS[kind];
  if (kind === 'resistor' || kind === 'diode' || kind === 'inductor' || kind === 'ceramic_cap') {
    const pitch = Math.max(5.08, Math.min(10.16, widthMm * 0.75));
    return [
      { pinId: 'a', label: '1', type: 'passive', dxMm: -pitch / 2, dyMm: 0, widthMm: 1.8, heightMm: 1.8, drillMm: 0.9 },
      { pinId: 'b', label: '2', type: 'passive', dxMm: pitch / 2, dyMm: 0, widthMm: 1.8, heightMm: 1.8, drillMm: 0.9 },
    ];
  }
  if (kind === 'led' || kind === 'capacitor') {
    return [
      { pinId: 'anode', label: '+', type: 'passive', dxMm: -1.27, dyMm: 0, widthMm: 1.8, heightMm: 1.8, drillMm: 0.9 },
      { pinId: 'cathode', label: '-', type: 'ground', dxMm: 1.27, dyMm: 0, widthMm: 1.8, heightMm: 1.8, drillMm: 0.9 },
    ];
  }
  if (kind === 'button') {
    return [
      { pinId: '1', label: '1', type: 'passive', dxMm: -3.25, dyMm: -2.25, widthMm: 1.8, heightMm: 1.8, drillMm: 1.0 },
      { pinId: '2', label: '2', type: 'passive', dxMm: 3.25, dyMm: -2.25, widthMm: 1.8, heightMm: 1.8, drillMm: 1.0 },
      { pinId: '3', label: '3', type: 'passive', dxMm: -3.25, dyMm: 2.25, widthMm: 1.8, heightMm: 1.8, drillMm: 1.0 },
      { pinId: '4', label: '4', type: 'passive', dxMm: 3.25, dyMm: 2.25, widthMm: 1.8, heightMm: 1.8, drillMm: 1.0 },
    ];
  }
  if (kind === 'arduino') {
    const pads: PcbPadDef[] = [];
    const topPins = ['GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0'];
    const botPins = ['VIN', 'GND', '5V', '3.3V', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    topPins.forEach((p, idx) => {
      pads.push({
        pinId: p,
        label: p,
        type: p === 'GND' ? 'ground' : p === 'D9' || p === 'D10' || p === 'D11' || p === 'D5' || p === 'D6' || p === 'D3' ? 'pwm' : 'digital',
        dxMm: -((topPins.length - 1) * 2.54) / 2 + idx * 2.54,
        dyMm: -Math.min(depthMm / 2 - 2.54, 18),
        widthMm: 1.7,
        heightMm: 1.7,
        drillMm: 0.9,
      });
    });
    botPins.forEach((p, idx) => {
      pads.push({
        pinId: p,
        label: p,
        type: p === 'GND' ? 'ground' : p === '5V' || p === '3.3V' || p === 'VIN' ? 'power' : 'analog',
        dxMm: -((botPins.length - 1) * 2.54) / 2 + idx * 2.54,
        dyMm: Math.min(depthMm / 2 - 2.54, 18),
        widthMm: 1.7,
        heightMm: 1.7,
        drillMm: 0.9,
      });
    });
    return pads;
  }

  const pins = def.pins.length > 0 ? def.pins : [
    { id: '1', label: '1', type: 'passive' as const, localPos: [-0.25, 0, 0] as [number, number, number] },
    { id: '2', label: '2', type: 'passive' as const, localPos: [0.25, 0, 0] as [number, number, number] },
  ];
  const pitch = 2.54;
  return pins.map((pin, idx) => ({
    pinId: pin.id,
    label: pin.label,
    type: pin.type,
    dxMm: -((pins.length - 1) * pitch) / 2 + idx * pitch,
    dyMm: 0,
    widthMm: 1.7,
    heightMm: 1.7,
    drillMm: 0.9,
  }));
}

function buildCutoutHint(kind: StudentPartKind, widthMm: number, depthMm: number, heightMm: number): CutoutHintMm {
  if (kind === 'arduino') {
    return { kind: 'usb', widthMm: 12, heightMm: 10, zOffsetMm: 5.5, edgePreferred: 'left' };
  }
  if (kind === 'led' || kind === 'rgb') {
    return { kind: 'led', widthMm: 5.4, heightMm: 5.4, zOffsetMm: heightMm, edgePreferred: 'lid' };
  }
  if (kind === 'button') {
    return { kind: 'button', widthMm: 7.0, heightMm: 7.0, zOffsetMm: heightMm, edgePreferred: 'lid' };
  }
  if (kind === 'slideswitch' || kind === 'toggleswitch') {
    return { kind: 'switch', widthMm: Math.max(8, widthMm * 0.8), heightMm: 5.0, zOffsetMm: heightMm, edgePreferred: 'lid' };
  }
  if (kind === 'lcd1602' || kind === 'oled' || kind === 'sevenseg') {
    return { kind: 'display', widthMm: widthMm * 0.9, heightMm: depthMm * 0.75, zOffsetMm: heightMm, edgePreferred: 'lid' };
  }
  if (kind === 'ultrasonic' || kind === 'pir_motion' || kind === 'ldr' || kind === 'gas_mq2') {
    return { kind: 'sensor', widthMm: widthMm * 0.85, heightMm: Math.max(10, heightMm * 0.8), zOffsetMm: heightMm / 2, edgePreferred: 'top' };
  }
  return { kind: 'none', widthMm: 0, heightMm: 0, zOffsetMm: 0, edgePreferred: 'lid' };
}

function buildPackageName(kind: StudentPartKind): string {
  switch (kind) {
    case 'resistor': return 'AXIAL-0.4';
    case 'led': return 'LED-5MM-THT';
    case 'rgb': return 'LED-RGB-5MM';
    case 'capacitor': return 'CAP-RAD-5MM';
    case 'ceramic_cap': return 'CAP-DISC-2.54MM';
    case 'diode': return 'DO-41';
    case 'transistor': return 'TO-92';
    case 'mosfet':
    case 'vreg7805': return 'TO-220';
    case 'ic555': return 'DIP-8';
    case 'button': return 'SW-TACT-6X6';
    case 'arduino': return 'MODULE-MCU-HDR';
    case 'oled': return 'OLED-0.96-I2C';
    case 'lcd1602': return 'LCD-16X2-THT';
    case 'ultrasonic': return 'HC-SR04-4P';
    default: return `THT-${kind.toUpperCase()}`;
  }
}

export const COMPONENT_MM_CATALOG: Record<StudentPartKind, ComponentMmMetadata> = Object.fromEntries(
  (Object.keys(COMPONENT_DEFINITIONS) as StudentPartKind[]).map((kind) => {
    const def = COMPONENT_DEFINITIONS[kind];
    const widthMm = def.footprintMm.w;
    const depthMm = def.footprintMm.d;
    const heightMm = def.footprintMm.h;
    return [
      kind,
      {
        kind,
        name: def.name,
        shortName: def.shortName,
        packageName: buildPackageName(kind),
        widthMm,
        depthMm,
        heightMm,
        currentDrawMa: DEFAULT_CURRENT_MA[kind] ?? 5,
        unitCostUsd: DEFAULT_COST_BY_KIND[kind] ?? 0.5,
        refPrefix: REF_PREFIX_BY_KIND[kind] ?? 'J',
        pads: buildDefaultPads(kind, widthMm, depthMm),
        cutout: buildCutoutHint(kind, widthMm, depthMm, heightMm),
        pcbPlaceable: kind !== 'breadboard' && kind !== 'multimeter',
      } satisfies ComponentMmMetadata,
    ];
  }),
) as Record<StudentPartKind, ComponentMmMetadata>;

export function getComponentMm(kind: StudentPartKind): ComponentMmMetadata {
  return COMPONENT_MM_CATALOG[kind] ?? COMPONENT_MM_CATALOG.resistor;
}
