import type {
  ChassisSocketId,
  ComponentMountType,
  StudentPartKind,
} from './studentCircuitTypes';

export type ComponentPinType = 'power' | 'ground' | 'digital' | 'analog' | 'pwm' | 'passive';

export type ComponentCategory =
  | 'boards'
  | 'power'
  | 'passive'
  | 'inputs'
  | 'outputs'
  | 'motion'
  | 'robotics';

export interface ComponentPinBlueprint {
  id: string;
  label: string;
  type: ComponentPinType;
  /** Local 3D coordinates relative to component origin (in cm, matching Three.js workbench scale) */
  localPos: [number, number, number];
  polarized?: 'positive' | 'negative';
}

export type ComponentSimModelKind =
  | 'mcu_board'
  | 'breadboard'
  | 'voltage_source'
  | 'multimeter'
  | 'resistor'
  | 'capacitor'
  | 'diode'
  | 'led'
  | 'rgb_led'
  | 'bulb'
  | 'switch_momentary'
  | 'switch_spdt'
  | 'potentiometer'
  | 'photoresistor'
  | 'transistor_npn'
  | 'ic555'
  | 'buzzer'
  | 'dht11'
  | 'ultrasonic'
  | 'lcd1602'
  | 'oled'
  | 'sevenseg'
  | 'servo_sg90'
  | 'dc_geared_motor'
  | 'l298n_driver'
  | 'sensor_module'
  | 'gyro_i2c'
  | 'relay_module'
  | 'inductor'
  | 'ceramic_cap'
  | 'mosfet_n'
  | 'vreg_7805'
  | 'stepper_motor'
  | 'joystick_2axis'
  | 'led_bargraph';

export interface ComponentSimModelConfig {
  modelKind: ComponentSimModelKind;
  nominalVoltage?: number;
  defaultOhms?: number;
  forwardVoltage?: number;
  maxSafeCurrentMa?: number;
  polarized?: boolean;
  maxRpm?: number;
}

export interface ComponentDefinition {
  id: StudentPartKind;
  name: string;
  shortName: string;
  category: ComponentCategory;
  mountType: ComponentMountType;
  footprintMm: { w: number; d: number; h: number };
  pins: ComponentPinBlueprint[];
  compatibleChassisSockets: ChassisSocketId[];
  meshFactory: string;
  simModel: ComponentSimModelConfig;
}

export const COMPONENT_DEFINITIONS: Record<StudentPartKind, ComponentDefinition> = {
  arduino: {
    id: 'arduino',
    name: 'Microcontroller Board',
    shortName: 'MCU Board',
    category: 'boards',
    mountType: 'freestanding',
    footprintMm: { w: 68.6, d: 53.3, h: 12.5 },
    pins: [
      { id: '5V', label: '+5V', type: 'power', localPos: [-0.12, 1.0, 2.28] },
      { id: '3.3V', label: '+3.3V', type: 'power', localPos: [-0.37, 1.0, 2.28] },
      { id: 'GND', label: 'GND', type: 'ground', localPos: [0.14, 1.0, 2.28] },
    ],
    compatibleChassisSockets: ['mount_arduino_top'],
    meshFactory: 'buildBoardModel3D',
    simModel: { modelKind: 'mcu_board', nominalVoltage: 5 },
  },
  breadboard: {
    id: 'breadboard',
    name: 'Solderless Breadboard',
    shortName: 'Breadboard',
    category: 'boards',
    mountType: 'freestanding',
    footprintMm: { w: 84, d: 55.6, h: 9.5 },
    pins: [],
    compatibleChassisSockets: [],
    meshFactory: 'createBreadboard3D',
    simModel: { modelKind: 'breadboard' },
  },
  battery9v: {
    id: 'battery9v',
    name: '9V Alkaline Battery',
    shortName: '9V Battery',
    category: 'power',
    mountType: 'freestanding',
    footprintMm: { w: 31, d: 24, h: 10 },
    pins: [
      { id: 'pos', label: '+9V', type: 'power', localPos: [-0.46, 0.24, 0.96], polarized: 'positive' },
      { id: 'neg', label: 'GND (-)', type: 'ground', localPos: [0.46, 0.24, 0.96], polarized: 'negative' },
    ],
    compatibleChassisSockets: ['mount_battery'],
    meshFactory: 'createBattery9V3D',
    simModel: { modelKind: 'voltage_source', nominalVoltage: 9, polarized: true },
  },
  battery_aa: {
    id: 'battery_aa',
    name: '2×AA Battery Pack (3V)',
    shortName: '3V AA Pack',
    category: 'power',
    mountType: 'freestanding',
    footprintMm: { w: 33, d: 24, h: 9.5 },
    pins: [
      { id: 'pos', label: '+3V', type: 'power', localPos: [-0.46, 0.24, 0.96], polarized: 'positive' },
      { id: 'neg', label: 'GND (-)', type: 'ground', localPos: [0.46, 0.24, 0.96], polarized: 'negative' },
    ],
    compatibleChassisSockets: ['mount_battery'],
    meshFactory: 'createBatteryAA3D',
    simModel: { modelKind: 'voltage_source', nominalVoltage: 3, polarized: true },
  },
  lipo_battery: {
    id: 'lipo_battery',
    name: '7.4V 2S LiPo Battery Pack',
    shortName: '7.4V LiPo',
    category: 'power',
    mountType: 'freestanding',
    footprintMm: { w: 34, d: 22, h: 11 },
    pins: [
      { id: 'pos', label: '+7.4V', type: 'power', localPos: [-0.36, 0.26, 1.08], polarized: 'positive' },
      { id: 'neg', label: 'GND (-)', type: 'ground', localPos: [0.36, 0.26, 1.08], polarized: 'negative' },
    ],
    compatibleChassisSockets: ['mount_battery'],
    meshFactory: 'createLipoBatteryPack3D',
    simModel: { modelKind: 'voltage_source', nominalVoltage: 7.4, polarized: true },
  },
  psu: {
    id: 'psu',
    name: 'Bench DC Power Supply',
    shortName: 'Bench PSU',
    category: 'power',
    mountType: 'freestanding',
    footprintMm: { w: 35.6, d: 27.5, h: 17.8 },
    pins: [
      { id: 'pos', label: '+V', type: 'power', localPos: [-0.58, 0.34, 1.06], polarized: 'positive' },
      { id: 'neg', label: 'GND', type: 'ground', localPos: [0.58, 0.34, 1.06], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createBenchPsu3D',
    simModel: { modelKind: 'voltage_source', nominalVoltage: 5, polarized: true },
  },
  multimeter: {
    id: 'multimeter',
    name: 'Digital Multimeter',
    shortName: 'Multimeter',
    category: 'power',
    mountType: 'freestanding',
    footprintMm: { w: 27.6, d: 35.6, h: 10.5 },
    pins: [
      { id: 'pos', label: 'VΩmA (+)', type: 'analog', localPos: [-0.48, 0.56, 1.24], polarized: 'positive' },
      { id: 'neg', label: 'COM (-)', type: 'ground', localPos: [0.48, 0.56, 1.24], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createMultimeter3D',
    simModel: { modelKind: 'multimeter' },
  },
  resistor: {
    id: 'resistor',
    name: 'Axial Resistor',
    shortName: 'Resistor',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 10.4, d: 2.8, h: 4.2 },
    pins: [
      { id: 'a', label: 'Lead A', type: 'passive', localPos: [-0.508, 0, 0] },
      { id: 'b', label: 'Lead B', type: 'passive', localPos: [0.508, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createResistor3D',
    simModel: { modelKind: 'resistor', defaultOhms: 220 },
  },
  capacitor: {
    id: 'capacitor',
    name: 'Electrolytic Capacitor (100µF)',
    shortName: 'Capacitor',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 5.6, d: 5.6, h: 9.6 },
    pins: [
      { id: 'pos', label: '+ Anode', type: 'passive', localPos: [-0.127, 0, 0], polarized: 'positive' },
      { id: 'neg', label: '- Cathode', type: 'passive', localPos: [0.127, 0, 0], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createCapacitor3D',
    simModel: { modelKind: 'capacitor', polarized: true },
  },
  diode: {
    id: 'diode',
    name: '1N4007 Rectifier Diode',
    shortName: 'Diode',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 9, d: 3.2, h: 4.2 },
    pins: [
      { id: 'a', label: 'Anode', type: 'passive', localPos: [-0.381, 0, 0], polarized: 'positive' },
      { id: 'k', label: 'Cathode', type: 'passive', localPos: [0.381, 0, 0], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createDiode3D',
    simModel: { modelKind: 'diode', forwardVoltage: 0.7, polarized: true },
  },
  transistor: {
    id: 'transistor',
    name: '2N2222 NPN Transistor',
    shortName: 'NPN Trans.',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 7.2, d: 4.8, h: 8.2 },
    pins: [
      { id: 'c', label: 'Collector', type: 'passive', localPos: [-0.254, 0, 0] },
      { id: 'b', label: 'Base', type: 'digital', localPos: [0, 0, 0] },
      { id: 'e', label: 'Emitter', type: 'passive', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createTransistor3D',
    simModel: { modelKind: 'transistor_npn' },
  },
  ic555: {
    id: 'ic555',
    name: 'NE555 Timer IC (DIP-8)',
    shortName: '555 Timer',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 11.2, d: 8.8, h: 5.8 },
    pins: [
      { id: 'gnd', label: '1:GND', type: 'ground', localPos: [-0.381, 0, 0.4] },
      { id: 'trig', label: '2:TRIG', type: 'analog', localPos: [-0.127, 0, 0.4] },
      { id: 'out', label: '3:OUT', type: 'digital', localPos: [0.127, 0, 0.4] },
      { id: 'rst', label: '4:RST', type: 'digital', localPos: [0.381, 0, 0.4] },
      { id: 'ctrl', label: '5:CTRL', type: 'analog', localPos: [0.381, 0, -0.4] },
      { id: 'thres', label: '6:THRES', type: 'analog', localPos: [0.127, 0, -0.4] },
      { id: 'disch', label: '7:DISCH', type: 'passive', localPos: [-0.127, 0, -0.4] },
      { id: 'vcc', label: '8:VCC', type: 'power', localPos: [-0.381, 0, -0.4] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createIc5553D',
    simModel: { modelKind: 'ic555' },
  },
  button: {
    id: 'button',
    name: 'Tactile Pushbutton',
    shortName: 'Pushbutton',
    category: 'inputs',
    mountType: 'breadboard',
    footprintMm: { w: 6.8, d: 9.2, h: 5.6 },
    pins: [
      { id: 'a1', label: '1A', type: 'passive', localPos: [-0.127, 0, -0.4] },
      { id: 'b1', label: '1B', type: 'passive', localPos: [0.127, 0, -0.4] },
      { id: 'a2', label: '2A', type: 'passive', localPos: [-0.127, 0, 0.4] },
      { id: 'b2', label: '2B', type: 'passive', localPos: [0.127, 0, 0.4] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createPushbutton3D',
    simModel: { modelKind: 'switch_momentary' },
  },
  slideswitch: {
    id: 'slideswitch',
    name: 'SPDT Slide Switch',
    shortName: 'Slide Sw',
    category: 'inputs',
    mountType: 'breadboard',
    footprintMm: { w: 8.4, d: 4.4, h: 4.6 },
    pins: [
      { id: 't1', label: 'Throw A', type: 'passive', localPos: [-0.254, 0, 0] },
      { id: 'com', label: 'COM', type: 'passive', localPos: [0, 0, 0] },
      { id: 't2', label: 'Throw B', type: 'passive', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createSlideSwitch3D',
    simModel: { modelKind: 'switch_spdt' },
  },
  toggleswitch: {
    id: 'toggleswitch',
    name: 'SPDT Toggle Switch',
    shortName: 'Toggle Sw',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 19.2, d: 19, h: 15.5 },
    pins: [
      { id: 'nc', label: 'NC', type: 'passive', localPos: [-0.52, 0.22, 0.68] },
      { id: 'com', label: 'COM', type: 'passive', localPos: [0, 0.22, 0.68] },
      { id: 'no', label: 'NO', type: 'passive', localPos: [0.52, 0.22, 0.68] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createToggleSwitch3D',
    simModel: { modelKind: 'switch_spdt' },
  },
  pot: {
    id: 'pot',
    name: '10kΩ Rotary Potentiometer',
    shortName: 'Potentiometer',
    category: 'inputs',
    mountType: 'hybrid',
    footprintMm: { w: 7.6, d: 7.6, h: 10.2 },
    pins: [
      { id: 'a', label: 'VCC / A', type: 'passive', localPos: [-0.254, 0.22, 0.56] },
      { id: 'w', label: 'Wiper', type: 'analog', localPos: [0, 0.22, 0.56] },
      { id: 'b', label: 'GND / B', type: 'passive', localPos: [0.254, 0.22, 0.56] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createUpgradedPotentiometer3D',
    simModel: { modelKind: 'potentiometer', defaultOhms: 10000 },
  },
  ldr: {
    id: 'ldr',
    name: 'CdS Photoresistor (LDR)',
    shortName: 'LDR Sensor',
    category: 'inputs',
    mountType: 'breadboard',
    footprintMm: { w: 5.2, d: 4.4, h: 5.4 },
    pins: [
      { id: 'a', label: 'Lead A', type: 'passive', localPos: [-0.127, 0, 0] },
      { id: 'b', label: 'Lead B', type: 'passive', localPos: [0.127, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createPhotoresistor3D',
    simModel: { modelKind: 'photoresistor', defaultOhms: 4700 },
  },
  dht11: {
    id: 'dht11',
    name: 'DHT11 Temp & Humidity Sensor',
    shortName: 'DHT11',
    category: 'inputs',
    mountType: 'breadboard',
    footprintMm: { w: 10.8, d: 6.4, h: 10.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.254, 0, 0] },
      { id: 'data', label: 'DATA', type: 'digital', localPos: [0, 0, 0] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createDht113D',
    simModel: { modelKind: 'dht11' },
  },
  ultrasonic: {
    id: 'ultrasonic',
    name: 'HC-SR04 Ultrasonic Sensor',
    shortName: 'HC-SR04',
    category: 'inputs',
    mountType: 'hybrid',
    footprintMm: { w: 20.8, d: 12, h: 11.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.381, 0.24, 0.42] },
      { id: 'trig', label: 'TRIG', type: 'digital', localPos: [-0.127, 0.24, 0.42] },
      { id: 'echo', label: 'ECHO', type: 'digital', localPos: [0.127, 0.24, 0.42] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0.381, 0.24, 0.42] },
    ],
    compatibleChassisSockets: ['mount_front_ultrasonic'],
    meshFactory: 'createUpgradedUltrasonic3D',
    simModel: { modelKind: 'ultrasonic' },
  },
  led: {
    id: 'led',
    name: '5mm Standard LED',
    shortName: 'LED',
    category: 'outputs',
    mountType: 'breadboard',
    footprintMm: { w: 5.2, d: 5, h: 8.5 },
    pins: [
      { id: 'anode', label: '+ Anode', type: 'passive', localPos: [-0.127, 0, 0], polarized: 'positive' },
      { id: 'cathode', label: '- Cathode', type: 'passive', localPos: [0.127, 0, 0], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createLed3D',
    simModel: { modelKind: 'led', forwardVoltage: 2.0, maxSafeCurrentMa: 30, polarized: true },
  },
  rgb: {
    id: 'rgb',
    name: '5mm RGB Common-Cathode LED',
    shortName: 'RGB LED',
    category: 'outputs',
    mountType: 'breadboard',
    footprintMm: { w: 8.8, d: 5.4, h: 8.8 },
    pins: [
      { id: 'r', label: 'Red', type: 'pwm', localPos: [-0.381, 0, 0] },
      { id: 'gnd', label: 'Cathode (-)', type: 'ground', localPos: [-0.127, 0, 0] },
      { id: 'g', label: 'Green', type: 'pwm', localPos: [0.127, 0, 0] },
      { id: 'b', label: 'Blue', type: 'pwm', localPos: [0.381, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createRgbLed3D',
    simModel: { modelKind: 'rgb_led', forwardVoltage: 2.2, maxSafeCurrentMa: 30 },
  },
  bulb: {
    id: 'bulb',
    name: 'Incandescent Lamp',
    shortName: 'Light Bulb',
    category: 'outputs',
    mountType: 'freestanding',
    footprintMm: { w: 21, d: 21, h: 18.5 },
    pins: [
      { id: 'a', label: 'Term A', type: 'passive', localPos: [-0.62, 0.24, 0.68] },
      { id: 'b', label: 'Term B', type: 'passive', localPos: [0.62, 0.24, 0.68] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createLightBulb3D',
    simModel: { modelKind: 'bulb', defaultOhms: 48 },
  },
  buzzer: {
    id: 'buzzer',
    name: 'Active Piezo Buzzer',
    shortName: 'Buzzer',
    category: 'outputs',
    mountType: 'breadboard',
    footprintMm: { w: 8, d: 8, h: 6.8 },
    pins: [
      { id: 'pos', label: '+ Signal', type: 'pwm', localPos: [-0.254, 0, 0], polarized: 'positive' },
      { id: 'neg', label: '- GND', type: 'ground', localPos: [0.254, 0, 0], polarized: 'negative' },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createBuzzer3D',
    simModel: { modelKind: 'buzzer', polarized: true },
  },
  lcd1602: {
    id: 'lcd1602',
    name: '16×2 I2C Backlit LCD',
    shortName: '16×2 LCD',
    category: 'outputs',
    mountType: 'freestanding',
    footprintMm: { w: 44, d: 22, h: 13.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.38, 0.24, 0.92] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.13, 0.24, 0.92] },
      { id: 'sda', label: 'SDA', type: 'digital', localPos: [0.13, 0.24, 0.92] },
      { id: 'scl', label: 'SCL', type: 'digital', localPos: [0.38, 0.24, 0.92] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createLcd16023D',
    simModel: { modelKind: 'lcd1602' },
  },
  oled: {
    id: 'oled',
    name: '0.96" I2C OLED Display',
    shortName: '0.96" OLED',
    category: 'outputs',
    mountType: 'hybrid',
    footprintMm: { w: 24.4, d: 18.4, h: 10.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.381, 0.22, 0.68] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.127, 0.22, 0.68] },
      { id: 'scl', label: 'SCL', type: 'digital', localPos: [0.127, 0.22, 0.68] },
      { id: 'sda', label: 'SDA', type: 'digital', localPos: [0.381, 0.22, 0.68] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createOled3D',
    simModel: { modelKind: 'oled' },
  },
  sevenseg: {
    id: 'sevenseg',
    name: '7-Segment LED Display',
    shortName: '7-Segment',
    category: 'outputs',
    mountType: 'breadboard',
    footprintMm: { w: 11.6, d: 14.4, h: 6.4 },
    pins: [
      { id: 'sig', label: 'SIG', type: 'digital', localPos: [-0.381, 0, -0.4] },
      { id: 'nc1', label: 'DP', type: 'passive', localPos: [0.381, 0, -0.4] },
      { id: 'gnd', label: 'COM', type: 'ground', localPos: [-0.381, 0, 0.4] },
      { id: 'nc2', label: 'COM2', type: 'ground', localPos: [0.381, 0, 0.4] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createSevenSeg3D',
    simModel: { modelKind: 'sevenseg' },
  },
  servo: {
    id: 'servo',
    name: 'SG90 Micro Servo',
    shortName: 'SG90 Servo',
    category: 'motion',
    mountType: 'freestanding',
    footprintMm: { w: 24.4, d: 15.6, h: 15 },
    pins: [
      { id: 'vcc', label: 'VCC (Red)', type: 'power', localPos: [-0.254, 0.26, 0.86] },
      { id: 'gnd', label: 'GND (Brown)', type: 'ground', localPos: [0, 0.26, 0.86] },
      { id: 'sig', label: 'SIG (Orange)', type: 'pwm', localPos: [0.254, 0.26, 0.86] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createUpgradedServo3D',
    simModel: { modelKind: 'servo_sg90' },
  },
  dcmotor: {
    id: 'dcmotor',
    name: 'Yellow BO DC Geared Motor',
    shortName: 'BO Motor',
    category: 'motion',
    mountType: 'freestanding',
    footprintMm: { w: 28, d: 18, h: 14 },
    pins: [
      { id: 'pwm', label: 'M+ / PWM (Red)', type: 'pwm', localPos: [-0.36, 0.28, 0.92] },
      { id: 'gnd', label: 'M- / GND (Black)', type: 'ground', localPos: [0.36, 0.28, 0.92] },
      { id: 'dir', label: 'DIR (Opt)', type: 'digital', localPos: [0, 0.28, 0.92] },
    ],
    compatibleChassisSockets: ['mount_motor_left', 'mount_motor_right'],
    meshFactory: 'createBoGearedMotor3D',
    simModel: { modelKind: 'dc_geared_motor', maxRpm: 180 },
  },
  l298n: {
    id: 'l298n',
    name: 'L298N Dual H-Bridge Motor Driver',
    shortName: 'L298N Driver',
    category: 'robotics',
    mountType: 'freestanding',
    footprintMm: { w: 32, d: 32, h: 20 },
    pins: [
      { id: 'v12', label: '12V', type: 'power', localPos: [-0.92, 0.44, 1.34], polarized: 'positive' },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.62, 0.44, 1.34], polarized: 'negative' },
      { id: 'v5', label: '5V', type: 'power', localPos: [-0.32, 0.44, 1.34] },
      { id: 'ena', label: 'ENA', type: 'pwm', localPos: [0.08, 0.56, 1.34] },
      { id: 'in1', label: 'IN1', type: 'digital', localPos: [0.334, 0.56, 1.34] },
      { id: 'in2', label: 'IN2', type: 'digital', localPos: [0.588, 0.56, 1.34] },
      { id: 'in3', label: 'IN3', type: 'digital', localPos: [0.842, 0.56, 1.34] },
      { id: 'in4', label: 'IN4', type: 'digital', localPos: [1.096, 0.56, 1.34] },
      { id: 'enb', label: 'ENB', type: 'pwm', localPos: [1.35, 0.56, 1.34] },
      { id: 'out1', label: 'OUT1', type: 'passive', localPos: [-1.34, 0.44, -0.42] },
      { id: 'out2', label: 'OUT2', type: 'passive', localPos: [-1.34, 0.44, 0.14] },
      { id: 'out3', label: 'OUT3', type: 'passive', localPos: [1.34, 0.44, -0.42] },
      { id: 'out4', label: 'OUT4', type: 'passive', localPos: [1.34, 0.44, 0.14] },
    ],
    compatibleChassisSockets: ['mount_driver'],
    meshFactory: 'createL298N3D',
    simModel: { modelKind: 'l298n_driver', polarized: true, maxRpm: 180 },
  },
  gas_mq2: {
    id: 'gas_mq2',
    name: 'MQ-2 Gas & Smoke Sensor',
    shortName: 'MQ-2 Gas',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 22, d: 18, h: 11.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.381, 0.14, 0.98] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.127, 0.14, 0.98] },
      { id: 'do', label: 'DO', type: 'digital', localPos: [0.127, 0.14, 0.98] },
      { id: 'ao', label: 'AO', type: 'analog', localPos: [0.381, 0.14, 0.98] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createGasMq23D',
    simModel: { modelKind: 'sensor_module' },
  },
  flame_sensor: {
    id: 'flame_sensor',
    name: 'IR Flame / Fire Detector',
    shortName: 'Flame Sensor',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 21, d: 18, h: 6 },
    pins: [
      { id: 'ao', label: 'AO', type: 'analog', localPos: [-0.381, 0.14, 0.86] },
      { id: 'do', label: 'DO', type: 'digital', localPos: [-0.127, 0.14, 0.86] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0.127, 0.14, 0.86] },
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [0.381, 0.14, 0.86] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createFlameSensor3D',
    simModel: { modelKind: 'sensor_module' },
  },
  pir_motion: {
    id: 'pir_motion',
    name: 'HC-SR501 PIR Motion Sensor',
    shortName: 'PIR Motion',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 24, d: 21, h: 11 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.254, 0.14, 1.16] },
      { id: 'out', label: 'OUT', type: 'digital', localPos: [0, 0.14, 1.16] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0.254, 0.14, 1.16] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createPirMotion3D',
    simModel: { modelKind: 'sensor_module' },
  },
  gyro_mpu6050: {
    id: 'gyro_mpu6050',
    name: 'MPU-6050 6-Axis Gyro + Accel',
    shortName: 'MPU-6050 Gyro',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 18, d: 16, h: 8 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.381, 0.14, 0.9] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.127, 0.14, 0.9] },
      { id: 'scl', label: 'SCL', type: 'digital', localPos: [0.127, 0.14, 0.9] },
      { id: 'sda', label: 'SDA', type: 'digital', localPos: [0.381, 0.14, 0.9] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createGyroMpu60503D',
    simModel: { modelKind: 'gyro_i2c' },
  },
  dht22: {
    id: 'dht22',
    name: 'DHT22 Precision Temp & Humidity',
    shortName: 'DHT22',
    category: 'inputs',
    mountType: 'breadboard',
    footprintMm: { w: 12, d: 6.4, h: 16.5 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.254, 0, 0] },
      { id: 'data', label: 'DATA', type: 'digital', localPos: [0, 0, 0] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createDht223D',
    simModel: { modelKind: 'dht11' },
  },
  soil_moisture: {
    id: 'soil_moisture',
    name: 'Soil Moisture / Water Sensor',
    shortName: 'Soil Sensor',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 18, d: 28, h: 6 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.381, 0.14, 1.12] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.127, 0.14, 1.12] },
      { id: 'do', label: 'DO', type: 'digital', localPos: [0.127, 0.14, 1.12] },
      { id: 'ao', label: 'AO', type: 'analog', localPos: [0.381, 0.14, 1.12] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createSoilMoisture3D',
    simModel: { modelKind: 'sensor_module' },
  },
  sound_sensor: {
    id: 'sound_sensor',
    name: 'KY-037 Sound / Mic Sensor',
    shortName: 'Sound Mic',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 22, d: 18, h: 7 },
    pins: [
      { id: 'ao', label: 'AO', type: 'analog', localPos: [-0.381, 0.14, 0.86] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.127, 0.14, 0.86] },
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [0.127, 0.14, 0.86] },
      { id: 'do', label: 'DO', type: 'digital', localPos: [0.381, 0.14, 0.86] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createSoundSensor3D',
    simModel: { modelKind: 'sensor_module' },
  },
  ir_obstacle: {
    id: 'ir_obstacle',
    name: 'IR Obstacle / Line Tracker',
    shortName: 'IR Obstacle',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 20, d: 18, h: 6 },
    pins: [
      { id: 'out', label: 'OUT', type: 'digital', localPos: [-0.254, 0.14, 0.86] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0, 0.14, 0.86] },
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [0.254, 0.14, 0.86] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createIrObstacle3D',
    simModel: { modelKind: 'sensor_module' },
  },
  relay5v: {
    id: 'relay5v',
    name: '5V Songle Relay Module',
    shortName: '5V Relay',
    category: 'outputs',
    mountType: 'freestanding',
    footprintMm: { w: 26, d: 20, h: 12 },
    pins: [
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [-0.254, 0.14, 1.1] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0, 0.14, 1.1] },
      { id: 'in', label: 'IN', type: 'digital', localPos: [0.254, 0.14, 1.1] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createRelay5v3D',
    simModel: { modelKind: 'relay_module' },
  },
  inductor: {
    id: 'inductor',
    name: '100µH Toroid Ferrite Inductor',
    shortName: 'Inductor',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 6.4, d: 4.2, h: 7.4 },
    pins: [
      { id: 'a', label: 'Lead A', type: 'passive', localPos: [-0.127, 0, 0] },
      { id: 'b', label: 'Lead B', type: 'passive', localPos: [0.127, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createInductor3D',
    simModel: { modelKind: 'inductor', defaultOhms: 2 },
  },
  ceramic_cap: {
    id: 'ceramic_cap',
    name: '0.1µF (104) Ceramic Capacitor',
    shortName: 'Ceramic Cap',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 5.4, d: 3.2, h: 7 },
    pins: [
      { id: 'a', label: 'Lead A', type: 'passive', localPos: [-0.127, 0, 0] },
      { id: 'b', label: 'Lead B', type: 'passive', localPos: [0.127, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createCeramicCap3D',
    simModel: { modelKind: 'ceramic_cap' },
  },
  mosfet: {
    id: 'mosfet',
    name: 'IRFZ44N Power MOSFET (TO-220)',
    shortName: 'MOSFET',
    category: 'passive',
    mountType: 'breadboard',
    footprintMm: { w: 7.2, d: 4, h: 12.8 },
    pins: [
      { id: 'g', label: 'Gate', type: 'digital', localPos: [-0.254, 0, 0] },
      { id: 'd', label: 'Drain', type: 'passive', localPos: [0, 0, 0] },
      { id: 's', label: 'Source', type: 'passive', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createMosfet3D',
    simModel: { modelKind: 'mosfet_n' },
  },
  vreg7805: {
    id: 'vreg7805',
    name: 'LM7805 +5V Voltage Regulator',
    shortName: 'LM7805 5V',
    category: 'power',
    mountType: 'breadboard',
    footprintMm: { w: 7.2, d: 4, h: 12.8 },
    pins: [
      { id: 'in', label: 'VIN', type: 'power', localPos: [-0.254, 0, 0] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [0, 0, 0] },
      { id: 'out', label: '+5V OUT', type: 'power', localPos: [0.254, 0, 0] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createVreg78053D',
    simModel: { modelKind: 'vreg_7805', nominalVoltage: 5 },
  },
  stepper: {
    id: 'stepper',
    name: '28BYJ-48 Geared Stepper Motor',
    shortName: 'Stepper Motor',
    category: 'motion',
    mountType: 'freestanding',
    footprintMm: { w: 22, d: 22, h: 13 },
    pins: [
      { id: 'in1', label: 'IN1', type: 'digital', localPos: [-0.508, 0.14, 1.28] },
      { id: 'in2', label: 'IN2', type: 'digital', localPos: [-0.254, 0.14, 1.28] },
      { id: 'in3', label: 'IN3', type: 'digital', localPos: [0, 0.14, 1.28] },
      { id: 'in4', label: 'IN4', type: 'digital', localPos: [0.254, 0.14, 1.28] },
      { id: 'vcc', label: 'VCC', type: 'power', localPos: [0.508, 0.14, 1.28] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createStepperMotor3D',
    simModel: { modelKind: 'stepper_motor' },
  },
  joystick: {
    id: 'joystick',
    name: 'KY-023 Dual-Axis Joystick',
    shortName: 'Joystick',
    category: 'inputs',
    mountType: 'freestanding',
    footprintMm: { w: 22, d: 24, h: 16 },
    pins: [
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.508, 0.14, 1.32] },
      { id: 'vcc', label: '+5V', type: 'power', localPos: [-0.254, 0.14, 1.32] },
      { id: 'vrx', label: 'VRx', type: 'analog', localPos: [0, 0.14, 1.32] },
      { id: 'vry', label: 'VRy', type: 'analog', localPos: [0.254, 0.14, 1.32] },
      { id: 'sw', label: 'SW', type: 'digital', localPos: [0.508, 0.14, 1.32] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createJoystick3D',
    simModel: { modelKind: 'joystick_2axis' },
  },
  led_bargraph: {
    id: 'led_bargraph',
    name: '10-Segment LED Bar Graph',
    shortName: 'LED Bar',
    category: 'outputs',
    mountType: 'breadboard',
    footprintMm: { w: 24.5, d: 9.6, h: 5.8 },
    pins: [
      { id: 'sig', label: 'SIG', type: 'pwm', localPos: [-0.381, 0, -0.4] },
      { id: 'sig2', label: 'SIG2', type: 'pwm', localPos: [0.381, 0, -0.4] },
      { id: 'gnd', label: 'GND', type: 'ground', localPos: [-0.381, 0, 0.4] },
      { id: 'gnd2', label: 'GND2', type: 'ground', localPos: [0.381, 0, 0.4] },
    ],
    compatibleChassisSockets: [],
    meshFactory: 'createLedBarGraph3D',
    simModel: { modelKind: 'led_bargraph' },
  },
};

export function getComponentDefinition(kind: StudentPartKind): ComponentDefinition {
  return COMPONENT_DEFINITIONS[kind];
}

export function getComponentMountType(kind: StudentPartKind): ComponentMountType {
  return COMPONENT_DEFINITIONS[kind]?.mountType ?? 'breadboard';
}

export function isHybridMountKind(kind: StudentPartKind): boolean {
  return getComponentMountType(kind) === 'hybrid';
}

export function isFreestandingMountKind(kind: StudentPartKind): boolean {
  return getComponentMountType(kind) === 'freestanding';
}

export function getCompatibleChassisSockets(kind: StudentPartKind): ChassisSocketId[] {
  return COMPONENT_DEFINITIONS[kind]?.compatibleChassisSockets ?? [];
}

/** Strict list of components physically compatible with the 2WD Smart Rover MK-II chassis. */
export const ROBOTICS_COMPATIBLE_PARTS: readonly StudentPartKind[] = [
  'arduino',
  'l298n',
  'lipo_battery',
  'battery9v',
  'battery_aa',
  'dcmotor',
  'ultrasonic',
] as const;

export interface CompatibilityFilterResult {
  allowedKinds: StudentPartKind[];
  filterTitle: string | null;
  filterSubtitle: string | null;
}

const ALL_COMPONENT_KINDS: StudentPartKind[] = Object.keys(
  COMPONENT_DEFINITIONS,
) as StudentPartKind[];

const BREADBOARD_PLUGGABLE_KINDS: StudentPartKind[] = ALL_COMPONENT_KINDS.filter(
  (k) => COMPONENT_DEFINITIONS[k].mountType !== 'freestanding',
);

function getBoardCompatibleParts(activeBoardId?: string): {
  allowed: StudentPartKind[];
  label: string;
  spec: string;
} {
  const id = activeBoardId ?? 'uno-hc05';

  // Raspberry Pi Linux SBCs (3.3V GPIO only, NO onboard analog ADC)
  if (id === 'rpi-zero-2w' || id === 'rpi-4b' || id === 'rpi-5') {
    const label =
      id === 'rpi-5'
        ? 'Raspberry Pi 5'
        : id === 'rpi-4b'
          ? 'Raspberry Pi 4B'
          : 'Raspberry Pi Zero 2W';
    return {
      label,
      spec: '3.3V Digital · I2C · PWM (No onboard ADC)',
      allowed: [
        'breadboard',
        'resistor',
        'capacitor',
        'ceramic_cap',
        'inductor',
        'diode',
        'transistor',
        'mosfet',
        'vreg7805',
        'relay5v',
        'button',
        'slideswitch',
        'toggleswitch',
        'dht11',
        'dht22',
        'ultrasonic',
        'pir_motion',
        'gyro_mpu6050',
        'ir_obstacle',
        'flame_sensor',
        'gas_mq2',
        'sound_sensor',
        'led',
        'rgb',
        'led_bargraph',
        'buzzer',
        'oled',
        'lcd1602',
        'sevenseg',
        'servo',
        'stepper',
        'dcmotor',
        'l298n',
        'lipo_battery',
        'psu',
        'multimeter',
      ],
    };
  }

  // Raspberry Pi Pico / Pico W (3.3V logic + 3× 12-bit ADC)
  if (id === 'rpi-pico' || id === 'rpi-pico-w') {
    return {
      label: id === 'rpi-pico-w' ? 'Raspberry Pi Pico W' : 'Raspberry Pi Pico',
      spec: '3.3V Logic · 12-bit ADC · I2C · PWM',
      allowed: ALL_COMPONENT_KINDS.filter((k) => k !== 'arduino'),
    };
  }

  // ESP32 family (3.3V logic + 12-bit ADC + Wi-Fi/BLE)
  if (id === 'esp32-ble' || id === 'esp32-s3' || id === 'esp32-c3') {
    const label =
      id === 'esp32-s3'
        ? 'ESP32-S3 DevKit'
        : id === 'esp32-c3'
          ? 'ESP32-C3 SuperMini'
          : 'ESP32 DevKit V1';
    return {
      label,
      spec: '3.3V Logic · Wi-Fi/BLE · 12-bit ADC',
      allowed: ALL_COMPONENT_KINDS.filter((k) => k !== 'arduino'),
    };
  }

  // Default: Arduino UNO R4 / Nano (5V Logic + 10-bit ADC — full 5V ecosystem)
  const label = id === 'nano' ? 'Arduino Nano' : 'Arduino UNO R4';
  return {
    label,
    spec: '5V Logic · 10-bit ADC · PWM · I2C',
    allowed: ALL_COMPONENT_KINDS.filter((k) => k !== 'arduino'),
  };
}

/**
 * Returns the exact set of parts allowed to be added given the active workspace mode
 * ('build' vs 'robotics') and the currently selected board or component.
 */
export function getCompatiblePartsForContext(params: {
  workbenchMode: 'build' | 'robotics';
  selectedPartKind?: StudentPartKind | null;
  activeBoardId?: string;
}): CompatibilityFilterResult {
  const { workbenchMode, selectedPartKind, activeBoardId } = params;

  if (workbenchMode === 'robotics') {
    return {
      allowedKinds: [...ROBOTICS_COMPATIBLE_PARTS],
      filterTitle: '2WD Robot Chassis Compatible Parts',
      filterSubtitle: 'Only parts that mount to chassis sockets can be added in Robotics Mode',
    };
  }

  if (!selectedPartKind) {
    return {
      allowedKinds: [...ALL_COMPONENT_KINDS],
      filterTitle: null,
      filterSubtitle: null,
    };
  }

  switch (selectedPartKind) {
    case 'arduino': {
      const boardInfo = getBoardCompatibleParts(activeBoardId);
      return {
        allowedKinds: boardInfo.allowed,
        filterTitle: `Compatible with ${boardInfo.label}`,
        filterSubtitle: boardInfo.spec,
      };
    }
    case 'l298n':
      return {
        allowedKinds: ['dcmotor', 'lipo_battery', 'battery9v', 'psu', 'arduino', 'multimeter'],
        filterTitle: 'Compatible with L298N Motor Driver',
        filterSubtitle: 'DC motors, 7.4V–12V power packs, MCU controller, & multimeter',
      };
    case 'dcmotor':
      return {
        allowedKinds: [
          'l298n',
          'lipo_battery',
          'battery9v',
          'battery_aa',
          'psu',
          'transistor',
          'diode',
          'toggleswitch',
          'slideswitch',
          'arduino',
          'multimeter',
        ],
        filterTitle: 'Compatible with BO Geared Motor',
        filterSubtitle: 'H-bridge driver, power supply, flyback diode, transistor, & switches',
      };
    case 'breadboard':
      return {
        allowedKinds: Array.from(
          new Set<StudentPartKind>([
            ...BREADBOARD_PLUGGABLE_KINDS,
            'arduino',
            'battery9v',
            'battery_aa',
            'lipo_battery',
            'psu',
            'multimeter',
          ]),
        ),
        filterTitle: 'Compatible with Breadboard',
        filterSubtitle: 'Plug-in DIP/through-hole parts, controllers, & bench power',
      };
    case 'led':
    case 'rgb':
    case 'sevenseg':
      return {
        allowedKinds: [
          'resistor',
          'breadboard',
          'button',
          'slideswitch',
          'toggleswitch',
          'pot',
          'transistor',
          'arduino',
          'battery9v',
          'battery_aa',
          'psu',
          'multimeter',
        ],
        filterTitle: `Compatible with ${COMPONENT_DEFINITIONS[selectedPartKind].shortName}`,
        filterSubtitle: 'Current-limiting resistors, switches, breadboard, & power/MCU',
      };
    case 'battery9v':
    case 'battery_aa':
    case 'lipo_battery':
    case 'psu':
      return {
        allowedKinds: [
          'breadboard',
          'resistor',
          'capacitor',
          'diode',
          'led',
          'bulb',
          'buzzer',
          'button',
          'slideswitch',
          'toggleswitch',
          'pot',
          'dcmotor',
          'l298n',
          'servo',
          'arduino',
          'multimeter',
        ],
        filterTitle: `Compatible with ${COMPONENT_DEFINITIONS[selectedPartKind].shortName}`,
        filterSubtitle: 'Loads, drivers, resistors, switches, & measuring instruments',
      };
    case 'ultrasonic':
    case 'dht11':
    case 'ldr':
    case 'pot':
      return {
        allowedKinds: [
          'arduino',
          'breadboard',
          'resistor',
          'led',
          'rgb',
          'buzzer',
          'oled',
          'lcd1602',
          'servo',
          'l298n',
          'multimeter',
        ],
        filterTitle: `Compatible with ${COMPONENT_DEFINITIONS[selectedPartKind].shortName}`,
        filterSubtitle: 'Microcontrollers, breadboard, pull-up/divider resistors, & outputs',
      };
    case 'servo':
      return {
        allowedKinds: [
          'arduino',
          'breadboard',
          'pot',
          'button',
          'ultrasonic',
          'lipo_battery',
          'psu',
          'capacitor',
          'multimeter',
        ],
        filterTitle: 'Compatible with SG90 Servo',
        filterSubtitle: 'PWM microcontroller, external 5V supply, & input sensors',
      };
    case 'oled':
    case 'lcd1602':
      return {
        allowedKinds: [
          'arduino',
          'breadboard',
          'pot',
          'dht11',
          'ultrasonic',
          'ldr',
          'button',
          'resistor',
          'multimeter',
        ],
        filterTitle: `Compatible with ${COMPONENT_DEFINITIONS[selectedPartKind].shortName}`,
        filterSubtitle: 'I2C controllers, sensors to display, & breadboard',
      };
    default:
      return {
        allowedKinds: [...ALL_COMPONENT_KINDS],
        filterTitle: null,
        filterSubtitle: null,
      };
  }
}

export function isPartCompatibleWithContext(
  kind: StudentPartKind,
  params: {
    workbenchMode: 'build' | 'robotics';
    selectedPartKind?: StudentPartKind | null;
    activeBoardId?: string;
  },
): { compatible: boolean; reason?: string } {
  const result = getCompatiblePartsForContext(params);
  if (result.allowedKinds.includes(kind)) {
    return { compatible: true };
  }
  const partName = COMPONENT_DEFINITIONS[kind]?.name ?? kind;
  if (params.workbenchMode === 'robotics') {
    return {
      compatible: false,
      reason: `${partName} does not fit any 2WD Robot Chassis mount socket. Switch to Electronics Bench to use it.`,
    };
  }
  return {
    compatible: false,
    reason: `${partName} is not directly compatible with ${result.filterTitle?.replace('Compatible with ', '') ?? 'the selected part'}. Clear selection to place freely.`,
  };
}

