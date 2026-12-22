import {
  BOARD_PROFILES,
  type BoardId,
  type ProgramAst,
  type StatementNode,
} from '../../arduino/types';
import {
  createStarterRoverPreset,
  createUnwiredRoverKitPreset,
} from './roboticsChassis3D';
import type { StudentPart, StudentWire } from './studentCircuitTypes';

export interface RobotBoardPreset {
  id: string;
  boardId: BoardId;
  name: string;
  family: 'Arduino' | 'ESP32' | 'Raspberry Pi';
  badge: string;
  description: string;
  drivePwm: number;
  turnPwm: number;
  safeClearCm: number;
}

export const ROBOT_BOARD_PRESETS: RobotBoardPreset[] = [
  {
    id: 'bot-uno-r4-wifi',
    boardId: 'uno-hc05',
    name: 'UNO R4 WiFi Rover',
    family: 'Arduino',
    badge: '5V · WiFi',
    description: 'Classic 2WD obstacle-avoidance rover with UNO R4 WiFi, L298N, 7.4V LiPo & HC-SR04.',
    drivePwm: 205,
    turnPwm: 225,
    safeClearCm: 48,
  },
  {
    id: 'bot-uno-r4-minima',
    boardId: 'nano',
    name: 'UNO R4 Minima Rover',
    family: 'Arduino',
    badge: '5V · USB-C',
    description: 'High-torque autonomous rover driven by Arduino UNO R4 Minima.',
    drivePwm: 200,
    turnPwm: 220,
    safeClearCm: 48,
  },
  {
    id: 'bot-esp32-devkit',
    boardId: 'esp32-ble',
    name: 'ESP32 DevKit Smart Bot',
    family: 'ESP32',
    badge: '3.3V · BLE',
    description: 'Dual-core ESP32 DevKit V1 wireless rover with wide-fan ultrasonic avoidance.',
    drivePwm: 215,
    turnPwm: 235,
    safeClearCm: 50,
  },
  {
    id: 'bot-esp32-s3',
    boardId: 'esp32-s3',
    name: 'ESP32-S3 Turbo Rover',
    family: 'ESP32',
    badge: '3.3V · AI',
    description: 'Fast ESP32-S3 DevKitC rover tuned for snappy obstacle avoidance & tight pivots.',
    drivePwm: 225,
    turnPwm: 240,
    safeClearCm: 52,
  },
  {
    id: 'bot-esp32-c3',
    boardId: 'esp32-c3',
    name: 'ESP32-C3 Agile Mini',
    family: 'ESP32',
    badge: '3.3V · RISC-V',
    description: 'Ultra-light RISC-V ESP32-C3 rover with precision corner clearance.',
    drivePwm: 195,
    turnPwm: 220,
    safeClearCm: 46,
  },
  {
    id: 'bot-rpi-pico',
    boardId: 'rpi-pico',
    name: 'RPi Pico RP2040 Rover',
    family: 'Raspberry Pi',
    badge: '3.3V · RP2040',
    description: 'RP2040 dual-core rover with smooth PWM differential drive and live sonar sweep.',
    drivePwm: 205,
    turnPwm: 225,
    safeClearCm: 48,
  },
  {
    id: 'bot-rpi-pico-w',
    boardId: 'rpi-pico-w',
    name: 'RPi Pico W Wireless Bot',
    family: 'Raspberry Pi',
    badge: '3.3V · WiFi',
    description: 'Wireless Raspberry Pi Pico W autonomous rover ready for telemetry & patrol.',
    drivePwm: 210,
    turnPwm: 230,
    safeClearCm: 50,
  },
  {
    id: 'bot-rpi-zero-2w',
    boardId: 'rpi-zero-2w',
    name: 'RPi Zero 2 W Scout',
    family: 'Raspberry Pi',
    badge: '3.3V · Quad',
    description: 'Compact 40-pin Raspberry Pi Zero 2 W scout rover with active obstacle evasion.',
    drivePwm: 205,
    turnPwm: 225,
    safeClearCm: 48,
  },
  {
    id: 'bot-rpi-4b',
    boardId: 'rpi-4b',
    name: 'Raspberry Pi 4B Patrol',
    family: 'Raspberry Pi',
    badge: '3.3V · SBC',
    description: 'Full-power Raspberry Pi 4 Model B compute rover with wide-clearance turning.',
    drivePwm: 210,
    turnPwm: 230,
    safeClearCm: 52,
  },
  {
    id: 'bot-rpi-5',
    boardId: 'rpi-5',
    name: 'Raspberry Pi 5 Flagship',
    family: 'Raspberry Pi',
    badge: '3.3V · RP1',
    description: 'Flagship Raspberry Pi 5 robotics platform with reactive 30ms sonar polling.',
    drivePwm: 220,
    turnPwm: 240,
    safeClearCm: 52,
  },
];

type JsonBlock = Record<string, unknown>;

const numShadow = (n: number): Record<string, unknown> => ({
  shadow: { type: 'math_number', fields: { NUM: n } },
});

function chainBlocks(...blocks: JsonBlock[]): JsonBlock | undefined {
  if (blocks.length === 0) return undefined;
  let current: JsonBlock = { ...blocks[blocks.length - 1] };
  for (let i = blocks.length - 2; i >= 0; i--) {
    current = { ...blocks[i], next: { block: current } };
  }
  return current;
}

const setDigital = (pin: string, state: 'HIGH' | 'LOW'): JsonBlock => ({
  type: 'arduino_led_digital',
  fields: { PIN: pin, STATE: state },
});

const setPwm = (pin: string, value: number): JsonBlock => ({
  type: 'arduino_pwm_write',
  fields: { PIN: pin },
  inputs: { VALUE: numShadow(value) },
});

const waitSeconds = (seconds: number): JsonBlock => ({
  type: 'arduino_wait',
  inputs: { SECONDS: numShadow(seconds) },
});

const compareLt = (leftBlock: JsonBlock, threshold: number): JsonBlock => ({
  type: 'arduino_compare',
  fields: { OP: 'LT' },
  inputs: {
    LEFT: { block: leftBlock },
    RIGHT: numShadow(threshold),
  },
});

const readSonar = (): JsonBlock => ({
  type: 'arduino_ultrasonic_read',
  fields: { TRIG: '11', ECHO: '12' },
});

/**
 * Generates a reactive, non-blocking obstacle-avoidance Blockly program for any board preset:
 * - Polls HC-SR04 every 30ms so blocks moved mid-movement trigger an immediate response!
 * - Reverses smoothly away from obstacles, then pivots decisively AND keeps rotating until
 *   the full wide-angle sonar reads > safeClearCm + 18cm clear (+ extra wheel-clearance arc)
 *   so the outer rear wheel NEVER clips obstacle corners!
 */
export function buildRoverAvoidanceWorkspaceState(
  preset: RobotBoardPreset,
): Record<string, unknown> {
  const triggerCm = preset.safeClearCm;
  const clearCm = preset.safeClearCm + 18;

  const onStartBlocks: JsonBlock[] = [
    setPwm('5', preset.drivePwm),
    setPwm('10', preset.drivePwm),
  ];

  const avoidObstacleBlocks: JsonBlock[] = [
    // 1) Reverse briefly so front bumper & rear wheels pull cleanly away from the obstacle
    setPwm('5', preset.turnPwm),
    setPwm('10', preset.turnPwm),
    setDigital('6', 'LOW'),
    setDigital('7', 'HIGH'),
    setDigital('8', 'LOW'),
    setDigital('9', 'HIGH'),
    waitSeconds(0.24),
    // 2) Pivot decisively right (counter-rotating wheels) past initial 45° arc
    setDigital('6', 'HIGH'),
    setDigital('7', 'LOW'),
    setDigital('8', 'LOW'),
    setDigital('9', 'HIGH'),
    waitSeconds(0.38),
    // 3) Keep pivoting in tight 50ms reactive checks until full sonar cone is completely clear!
    {
      type: 'arduino_while',
      inputs: {
        CONDITION: { block: compareLt(readSonar(), clearCm) },
        DO: {
          block: chainBlocks(
            setDigital('6', 'HIGH'),
            setDigital('7', 'LOW'),
            setDigital('8', 'LOW'),
            setDigital('9', 'HIGH'),
            waitSeconds(0.05),
          )!,
        },
      },
    },
    // 4) Extra 0.18s wheel-clearance turn so rear tires never clip the block corner
    waitSeconds(0.18),
    setPwm('5', preset.drivePwm),
    setPwm('10', preset.drivePwm),
  ];

  const driveForwardBlocks: JsonBlock[] = [
    setDigital('6', 'HIGH'),
    setDigital('7', 'LOW'),
    setDigital('8', 'HIGH'),
    setDigital('9', 'LOW'),
    // Short 30ms tick so blocks dragged mid-movement are detected instantaneously!
    waitSeconds(0.03),
  ];

  const foreverChain = chainBlocks({
    type: 'arduino_if_else',
    inputs: {
      CONDITION: { block: compareLt(readSonar(), triggerCm) },
      THEN: { block: chainBlocks(...avoidObstacleBlocks)! },
      ELSE: { block: chainBlocks(...driveForwardBlocks)! },
    },
  });

  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'arduino_on_start',
          x: 40,
          y: 36,
          inputs: { DO: { block: chainBlocks(...onStartBlocks)! } },
        },
        {
          type: 'arduino_forever',
          x: 40,
          y: 190,
          inputs: { DO: { block: foreverChain! } },
        },
      ],
    },
  };
}

/**
 * Builds the matching executable ProgramAst for a preset bot so it runs and drives
 * autonomously immediately — even inside Standalone 3D Studio before opening Blocks Coder!
 */
export function buildRoverAvoidanceAst(preset: RobotBoardPreset): ProgramAst {
  const triggerCm = preset.safeClearCm;
  const clearCm = preset.safeClearCm + 18;

  const num = (value: number) => ({ kind: 'number' as const, value });
  const sonar = () => ({ kind: 'ultrasonic' as const, trigPin: 11, echoPin: 12 });
  const digital = (pin: number, state: 'HIGH' | 'LOW'): StatementNode => ({
    kind: 'led_digital',
    pin,
    state,
  });
  const pwm = (pin: number, value: number): StatementNode => ({
    kind: 'pwm_write',
    pin,
    value: num(value),
  });
  const wait = (seconds: number): StatementNode => ({
    kind: 'wait_sec',
    seconds: num(seconds),
  });

  const setupStatements: StatementNode[] = [
    pwm(5, preset.drivePwm),
    pwm(10, preset.drivePwm),
  ];

  const avoidBody: StatementNode[] = [
    pwm(5, preset.turnPwm),
    pwm(10, preset.turnPwm),
    digital(6, 'LOW'),
    digital(7, 'HIGH'),
    digital(8, 'LOW'),
    digital(9, 'HIGH'),
    wait(0.24),
    digital(6, 'HIGH'),
    digital(7, 'LOW'),
    digital(8, 'LOW'),
    digital(9, 'HIGH'),
    wait(0.38),
    {
      kind: 'while_loop',
      condition: { kind: 'compare', left: sonar(), op: 'LT', right: num(clearCm) },
      body: [
        digital(6, 'HIGH'),
        digital(7, 'LOW'),
        digital(8, 'LOW'),
        digital(9, 'HIGH'),
        wait(0.05),
      ],
    },
    wait(0.18),
    pwm(5, preset.drivePwm),
    pwm(10, preset.drivePwm),
  ];

  const driveForwardBody: StatementNode[] = [
    digital(6, 'HIGH'),
    digital(7, 'LOW'),
    digital(8, 'HIGH'),
    digital(9, 'LOW'),
    wait(0.03),
  ];

  const loopStatements: StatementNode[] = [
    {
      kind: 'if_else',
      condition: { kind: 'compare', left: sonar(), op: 'LT', right: num(triggerCm) },
      thenBody: avoidBody,
      elseBody: driveForwardBody,
    },
  ];

  return {
    setupStatements,
    loopStatements,
    functions: {},
    digitalOutputPins: [6, 7, 8, 9],
    pwmPins: [5, 10],
    servoPins: [],
    buzzerPins: [],
    buttonPins: [],
    slideSwitchPins: [],
    analogPins: [],
    ldrPins: [],
    dhtPins: [],
    sevenSegPins: [],
    rgbConfigs: [],
    motorConfigs: [],
    ultrasonicPairs: [{ trigPin: 11, echoPin: 12 }],
    usesLcd: false,
    usesOled: false,
    variables: [],
    usesSerial: false,
  };
}

export function buildBoardRoverHardware(
  boardId: BoardId,
  prewired: boolean,
): { parts: StudentPart[]; wires: StudentWire[]; preset: RobotBoardPreset; boardLabel: string } {
  const preset =
    ROBOT_BOARD_PRESETS.find((p) => p.boardId === boardId) ?? ROBOT_BOARD_PRESETS[0];
  const hw = prewired ? createStarterRoverPreset() : createUnwiredRoverKitPreset();
  const boardLabel = BOARD_PROFILES[boardId]?.shortLabel ?? preset.name;
  return {
    parts: hw.parts,
    wires: hw.wires,
    preset,
    boardLabel,
  };
}
