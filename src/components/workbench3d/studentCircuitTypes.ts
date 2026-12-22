import type { AnalogPinName, BoardId } from '../../arduino/types';
import type { BreadboardRow } from './socketRegistry';

export type WorkbenchMode = 'autowire' | 'build' | 'robotics';
export type BuildTool = 'select' | 'wire' | 'delete';
export type BuildSubMode = 'challenges' | 'sandbox';
export type ComponentMountType = 'breadboard' | 'freestanding' | 'hybrid';

export type ChassisSocketId =
  | 'mount_arduino_top'
  | 'mount_motor_left'
  | 'mount_motor_right'
  | 'mount_battery'
  | 'mount_driver'
  | 'mount_front_ultrasonic';

export type StudentPartKind =
  // Boards & Prototyping
  | 'arduino'
  | 'breadboard'
  // Power & Instruments
  | 'battery9v'
  | 'battery_aa'
  | 'lipo_battery'
  | 'psu'
  | 'multimeter'
  // Passive & Semiconductors
  | 'resistor'
  | 'capacitor'
  | 'ceramic_cap'
  | 'inductor'
  | 'diode'
  | 'transistor'
  | 'mosfet'
  | 'vreg7805'
  | 'ic555'
  | 'relay5v'
  // Switches & Inputs / Sensors
  | 'button'
  | 'slideswitch'
  | 'toggleswitch'
  | 'pot'
  | 'joystick'
  | 'ldr'
  | 'dht11'
  | 'dht22'
  | 'ultrasonic'
  | 'gas_mq2'
  | 'flame_sensor'
  | 'pir_motion'
  | 'gyro_mpu6050'
  | 'soil_moisture'
  | 'sound_sensor'
  | 'ir_obstacle'
  // Outputs, Displays & Motion
  | 'led'
  | 'rgb'
  | 'led_bargraph'
  | 'bulb'
  | 'buzzer'
  | 'lcd1602'
  | 'oled'
  | 'sevenseg'
  | 'servo'
  | 'stepper'
  | 'dcmotor'
  | 'l298n';

export type LedColorName = 'red' | 'yellow' | 'green' | 'blue' | 'white' | 'orange';

export type ResistorOhmValue = 100 | 220 | 330 | 1000 | 4700 | 10000;

export type PsuVoltageValue = 3.3 | 5 | 9 | 12;

export type MultimeterMode = 'DCV' | 'DCA' | 'OHM' | 'CONT' | 'OFF';

export const MULTIMETER_MODE_ORDER: MultimeterMode[] = ['DCV', 'DCA', 'OHM', 'CONT', 'OFF'];

export const MULTIMETER_MODE_OPTIONS: Array<{
  value: MultimeterMode;
  shortLabel: string;
  label: string;
}> = [
  { value: 'DCV', shortLabel: 'V⎓', label: 'DC Volts' },
  { value: 'DCA', shortLabel: 'mA', label: 'DC Amps' },
  { value: 'OHM', shortLabel: 'Ω', label: 'Ohms' },
  { value: 'CONT', shortLabel: '🔊', label: 'Continuity' },
  { value: 'OFF', shortLabel: 'OFF', label: 'Off' },
];

export const PSU_VOLTAGE_OPTIONS: Array<{ value: PsuVoltageValue; label: string }> = [
  { value: 3.3, label: '3.3V' },
  { value: 5, label: '5V' },
  { value: 9, label: '9V' },
  { value: 12, label: '12V' },
];

export const RESISTOR_OHM_OPTIONS: Array<{ value: ResistorOhmValue; label: string }> = [
  { value: 100, label: '100 Ω' },
  { value: 220, label: '220 Ω' },
  { value: 330, label: '330 Ω' },
  { value: 1000, label: '1 kΩ' },
  { value: 4700, label: '4.7 kΩ' },
  { value: 10000, label: '10 kΩ' },
];

export const LED_COLOR_OPTIONS: Array<{ value: LedColorName; label: string; hex: string }> = [
  { value: 'red', label: 'Red', hex: '#E11D48' },
  { value: 'green', label: 'Green', hex: '#16A34A' },
  { value: 'blue', label: 'Blue', hex: '#2563EB' },
  { value: 'yellow', label: 'Yellow', hex: '#F59E0B' },
  { value: 'orange', label: 'Orange', hex: '#F97316' },
  { value: 'white', label: 'White', hex: '#F1F5F9' },
];

export interface StudentPart {
  id: string;
  kind: StudentPartKind;
  colorName?: LedColorName;
  resistorOhms?: ResistorOhmValue;
  psuVoltage?: PsuVoltageValue;
  multimeterMode?: MultimeterMode;
  capacitorUf?: number;
  mountType?: ComponentMountType;
  placementMode: 'breadboard' | 'bench' | 'chassis';
  chassisSocketId?: ChassisSocketId;
  bbCol?: number;
  bbRow?: BreadboardRow;
  bbHalf?: 'top' | 'bottom' | 'center';
  reversed?: boolean;
  vertical?: boolean;
  servoSlotIndex?: number;
  benchSlotIndex?: number;
  socketIds: string[];
  worldPos: { x: number; y: number; z: number };
}

export interface StudentWire {
  id: string;
  fromSocketId: string;
  toSocketId: string;
  color: string;
  label?: string;
}

export interface SavedCircuit {
  id: string;
  name: string;
  boardId: BoardId;
  bbCols: number;
  parts: StudentPart[];
  wires: StudentWire[];
  createdAt: number;
  updatedAt: number;
  source: 'cloud' | 'local';
  teacherGrade?: string;
  teacherRemark?: string;
  reviewedBy?: string;
  reviewedAt?: number;
}

export interface WireColorSwatch {
  name: string;
  hex: string;
}

export const WIRE_COLOR_SWATCHES: WireColorSwatch[] = [
  { name: 'Red (+V)', hex: '#A33838' },
  { name: 'Black (GND)', hex: '#232A34' },
  { name: 'Amber', hex: '#C48A2D' },
  { name: 'Green', hex: '#2E7D50' },
  { name: 'Blue', hex: '#33659E' },
  { name: 'Purple', hex: '#6E499E' },
  { name: 'White', hex: '#D0D8E2' },
];

export interface CircuitDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'ok';
  title: string;
  detail: string;
  partId?: string;
  socketIds?: string[];
}

export type StudentPartBinding =
  | {
      kind: 'arduino';
      powered: boolean;
    }
  | {
      kind: 'breadboard';
      hasPowerRail: boolean;
      hasGndRail: boolean;
      cols?: number;
    }
  | {
      kind: 'battery9v';
      voltage: number;
      shorted: boolean;
      supplying: boolean;
      connected?: boolean;
    }
  | {
      kind: 'battery_aa';
      voltage: number;
      shorted: boolean;
      supplying: boolean;
      connected?: boolean;
    }
  | {
      kind: 'lipo_battery';
      voltage: number;
      shorted: boolean;
      supplying: boolean;
      connected?: boolean;
    }
  | {
      kind: 'psu';
      voltage: number;
      shorted: boolean;
      supplying: boolean;
      connected?: boolean;
    }
  | {
      kind: 'multimeter';
      voltage: number;
      currentMa: number;
      resistanceOhms: number | null;
      continuity: boolean;
      connected: boolean;
      mode: MultimeterMode;
    }
  | {
      kind: 'capacitor';
      charged: boolean;
      reversed: boolean;
      capacitanceUf: number;
      voltage: number;
    }
  | {
      kind: 'diode';
      conducting: boolean;
      reversed: boolean;
    }
  | {
      kind: 'transistor';
      conducting: boolean;
      baseDriven: boolean;
      emitterGrounded?: boolean;
    }
  | {
      kind: 'ic555';
      powered: boolean;
      grounded: boolean;
      outputHigh: boolean;
      oscillating?: boolean;
    }
  | {
      kind: 'bulb';
      energized: boolean;
      brightness: number;
      voltage: number;
    }
  | {
      kind: 'toggleswitch';
      closed: boolean;
      isOn?: boolean;
      connected?: boolean;
    }
  | {
      kind: 'led';
      signalPin: number | '5V' | null;
      grounded: boolean;
      hasResistor: boolean;
      resistorOhms?: number;
      reversed: boolean;
      energized: boolean;
      brightness: number;
      sourceLabel?: string;
    }
  | {
      kind: 'resistor';
      shortedAcrossSameStrip: boolean;
      connected: boolean;
      ohms: number;
    }
  | {
      kind: 'button';
      signalPin: number | null;
      reference: 'GND' | '5V' | null;
      valid: boolean;
    }
  | {
      kind: 'slideswitch';
      signalPin: number | null;
      reference: 'GND' | '5V' | null;
      valid: boolean;
    }
  | {
      kind: 'pot';
      analogPin: AnalogPinName | null;
      powered: boolean;
      grounded: boolean;
      valid: boolean;
    }
  | {
      kind: 'ldr';
      analogPin: AnalogPinName | null;
      powered: boolean;
      grounded: boolean;
      valid: boolean;
    }
  | {
      kind: 'dht11';
      dataPin: number | null;
      powered: boolean;
      grounded: boolean;
      valid: boolean;
    }
  | {
      kind: 'buzzer';
      signalPin: number | '5V' | null;
      grounded: boolean;
      reversed: boolean;
      active: boolean;
    }
  | {
      kind: 'rgb';
      rPin: number | '5V' | null;
      gPin: number | '5V' | null;
      bPin: number | '5V' | null;
      cathodeGrounded: boolean;
      missingResistorChannels: ('R' | 'G' | 'B')[];
      r: number;
      g: number;
      b: number;
    }
  | {
      kind: 'servo';
      signalPin: number | null;
      powered: boolean;
      grounded: boolean;
      angle: number;
      energized: boolean;
    }
  | {
      kind: 'ultrasonic';
      trigPin: number | null;
      echoPin: number | null;
      powered: boolean;
      grounded: boolean;
      valid: boolean;
    }
  | {
      kind: 'lcd1602';
      powered: boolean;
      grounded: boolean;
      sdaConnected: boolean;
      sclConnected: boolean;
      active: boolean;
    }
  | {
      kind: 'oled';
      powered: boolean;
      grounded: boolean;
      sdaConnected: boolean;
      sclConnected: boolean;
      active: boolean;
    }
  | {
      kind: 'sevenseg';
      signalPin: number | '5V' | null;
      grounded: boolean;
      active: boolean;
      digit: string;
    }
  | {
      kind: 'dcmotor';
      pwmPin: number | '5V' | null;
      dirPin: number | null;
      grounded: boolean;
      speed: number;
      rpm?: number;
      torque?: number;
      direction: 'FORWARD' | 'BACKWARD';
      active: boolean;
    }
  | {
      kind: 'l298n';
      powered12v: boolean;
      powered5v: boolean;
      grounded: boolean;
      reversed: boolean;
      enaPwm: number;
      in1: boolean;
      in2: boolean;
      enbPwm: number;
      in3: boolean;
      in4: boolean;
      motorALeftRpm: number;
      motorBRightRpm: number;
      motorALeftTorque: number;
      motorBRightTorque: number;
      active: boolean;
    }
  | {
      kind: 'gas_mq2' | 'flame_sensor' | 'pir_motion' | 'soil_moisture' | 'sound_sensor' | 'ir_obstacle';
      powered: boolean;
      grounded: boolean;
      signalPin: number | null;
      analogPin: AnalogPinName | null;
      triggered: boolean;
      valid: boolean;
    }
  | {
      kind: 'gyro_mpu6050';
      powered: boolean;
      grounded: boolean;
      sdaConnected: boolean;
      sclConnected: boolean;
      active: boolean;
    }
  | {
      kind: 'dht22';
      dataPin: number | null;
      powered: boolean;
      grounded: boolean;
      valid: boolean;
    }
  | {
      kind: 'relay5v';
      powered: boolean;
      grounded: boolean;
      signalPin: number | '5V' | null;
      energized: boolean;
    }
  | {
      kind: 'inductor';
      connected: boolean;
      inductanceUh: number;
    }
  | {
      kind: 'ceramic_cap';
      connected: boolean;
      capacitanceNf: number;
    }
  | {
      kind: 'mosfet';
      gateDriven: boolean;
      conducting: boolean;
    }
  | {
      kind: 'vreg7805';
      inputPowered: boolean;
      grounded: boolean;
      regulating: boolean;
      outputVolts: number;
    }
  | {
      kind: 'stepper';
      powered: boolean;
      activePins: number;
      active: boolean;
    }
  | {
      kind: 'joystick';
      powered: boolean;
      grounded: boolean;
      vrxPin: AnalogPinName | null;
      vryPin: AnalogPinName | null;
      swPin: number | null;
      valid: boolean;
    }
  | {
      kind: 'led_bargraph';
      signalPin: number | '5V' | null;
      grounded: boolean;
      litSegments: number;
      active: boolean;
    };

export type WireSignalKind = 'power' | 'ground' | 'pwm' | 'signal' | 'idle';

export interface WireFlowTelemetry {
  wireId: string;
  currentAmps: number;
  direction: 1 | -1 | 0; // +1 = fromSocket -> toSocket, -1 = reversed, 0 = idle
  signalKind: WireSignalKind;
  voltage: number;
}

export type CircuitFaultKind = 'short_circuit' | 'led_overcurrent' | 'reverse_polarity';

export interface CircuitFixPreview {
  summary: string;
  steps: string[];
  actionKind: 'insert_resistor' | 'flip_polarity' | 'remove_short_wire';
  targetPartId?: string;
  targetWireIds?: string[];
  recommendedOhms?: ResistorOhmValue;
}

export interface CircuitFault {
  id: string;
  partId?: string;
  faultKind: CircuitFaultKind;
  severity: 'error' | 'warning';
  title: string;
  plainExplanation: string;
  worldAnchor?: { x: number; y: number; z: number };
  branchSocketIds: string[];
  measuredMa?: number;
  fixPreview: CircuitFixPreview;
}

export interface MnaSolveTelemetry {
  nodeVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  wireFlows: Record<string, WireFlowTelemetry>;
  faults: CircuitFault[];
  pausedBranchPartIds: string[];
}

export interface ElectricalNetSolveResult {
  socketToNet: Map<string, string>;
  netSources: Map<string, Set<string>>;
  hasShortCircuit: boolean;
  shortSocketIds: string[];
  has5vRail: boolean;
  hasGndRail: boolean;
  partBindings: Record<string, StudentPartBinding>;
  buttonPinMap: Record<number, string>;
  slideSwitchPinMap: Record<number, string>;
  potPinMap: Partial<Record<AnalogPinName, string>>;
  ldrPinMap: Partial<Record<AnalogPinName, string>>;
  dhtPinMap: Record<number, string>;
  ultrasonicBinding: { partId: string; trigPin: number; echoPin: number } | null;
  buzzerActiveAny: boolean;
  energizedWireIds: Set<string>;
  diagnostics: CircuitDiagnostic[];
  mna?: MnaSolveTelemetry;
}
