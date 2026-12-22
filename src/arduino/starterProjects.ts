import type { BoardId } from './types';

export type TemplateClassId =
  | 'class-5'
  | 'class-6'
  | 'class-7'
  | 'class-8'
  | 'class-9'
  | 'class-10';

export interface TemplateClassMeta {
  id: TemplateClassId;
  label: string;
  shortLabel: string;
  themeTitle: string;
  accentHex: string;
}

export const TEMPLATE_CLASSES: TemplateClassMeta[] = [
  {
    id: 'class-5',
    label: 'Class 5',
    shortLabel: 'Class 5',
    themeTitle: 'First LEDs & Loops',
    accentHex: '#0284C7',
  },
  {
    id: 'class-6',
    label: 'Class 6',
    shortLabel: 'Class 6',
    themeTitle: 'Buttons, Sound & RGB',
    accentHex: '#059669',
  },
  {
    id: 'class-7',
    label: 'Class 7',
    shortLabel: 'Class 7',
    themeTitle: 'Sensors, Analog & Servos',
    accentHex: '#D97706',
  },
  {
    id: 'class-8',
    label: 'Class 8',
    shortLabel: 'Class 8',
    themeTitle: 'Displays, Climate & Motors',
    accentHex: '#0891B2',
  },
  {
    id: 'class-9',
    label: 'Class 9',
    shortLabel: 'Class 9',
    themeTitle: 'OLED Dashboards & Logic',
    accentHex: '#7C3AED',
  },
  {
    id: 'class-10',
    label: 'Class 10',
    shortLabel: 'Class 10',
    themeTitle: 'Functions, Robotics & Automation',
    accentHex: '#E11D48',
  },
];

export interface StarterProject {
  id: string;
  name: string;
  subtitle: string;
  classId: TemplateClassId;
  classLabel: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  tags: string[];
  featured?: boolean;
  recommendedBoard: BoardId;
  workspaceState: Record<string, unknown>;
}

/**
 * Matches a student's class name (e.g. "Class 7", "7A", "Grade 8-B", "10th")
 * to its corresponding curriculum TemplateClassId.
 */
export function inferTemplateClassFromStudentClass(
  className?: string | null,
): TemplateClassId | null {
  if (!className) return null;
  const text = className.trim();
  if (!text) return null;
  const match = text.match(/(?:^|[^0-9])(10|[5-9])(?:[^0-9]|$)/);
  if (!match) return null;
  const num = match[1];
  if (num === '5') return 'class-5';
  if (num === '6') return 'class-6';
  if (num === '7') return 'class-7';
  if (num === '8') return 'class-8';
  if (num === '9') return 'class-9';
  if (num === '10') return 'class-10';
  return null;
}

// ============================================================================
// Blockly JSON Builder Helpers (100% schema-aligned with src/arduino/blocks.ts)
// ============================================================================

type JsonBlock = Record<string, unknown>;

const num = (n: number): Record<string, unknown> => ({
  shadow: { type: 'math_number', fields: { NUM: n } },
});

const val = (block: JsonBlock): Record<string, unknown> => ({ block });

function chain(...blocks: JsonBlock[]): JsonBlock | undefined {
  if (blocks.length === 0) return undefined;
  let current: JsonBlock = { ...blocks[blocks.length - 1] };
  for (let i = blocks.length - 2; i >= 0; i--) {
    current = {
      ...blocks[i],
      next: { block: current },
    };
  }
  return current;
}

function buildWorkspace(options: {
  onStart?: JsonBlock[];
  forever?: JsonBlock[];
  functions?: Array<{ name: string; body: JsonBlock[]; x?: number; y?: number }>;
}): Record<string, unknown> {
  const topBlocks: JsonBlock[] = [];

  if (options.onStart && options.onStart.length > 0) {
    const startChain = chain(...options.onStart);
    topBlocks.push({
      type: 'arduino_on_start',
      x: 40,
      y: 36,
      ...(startChain ? { inputs: { DO: { block: startChain } } } : {}),
    });
  } else {
    topBlocks.push({
      type: 'arduino_on_start',
      x: 40,
      y: 36,
    });
  }

  const foreverChain = options.forever ? chain(...options.forever) : undefined;
  topBlocks.push({
    type: 'arduino_forever',
    x: 40,
    y: options.onStart && options.onStart.length > 0 ? 185 : 155,
    ...(foreverChain ? { inputs: { DO: { block: foreverChain } } } : {}),
  });

  if (options.functions) {
    options.functions.forEach((fn, idx) => {
      const fnChain = chain(...fn.body);
      topBlocks.push({
        type: 'arduino_fn_define',
        x: fn.x ?? 520,
        y: fn.y ?? 36 + idx * 210,
        fields: { NAME: fn.name },
        ...(fnChain ? { inputs: { DO: { block: fnChain } } } : {}),
      });
    });
  }

  return {
    blocks: {
      languageVersion: 0,
      blocks: topBlocks,
    },
  };
}

// Common block builders
const led = (pin: string, state: 'HIGH' | 'LOW'): JsonBlock => ({
  type: 'arduino_led_digital',
  fields: { PIN: pin, STATE: state },
});

const pwm = (pin: string, value: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_pwm_write',
  fields: { PIN: pin },
  inputs: { VALUE: value },
});

const ledBlink = (pin: string, times: number, interval: number): JsonBlock => ({
  type: 'arduino_led_blink',
  fields: { PIN: pin },
  inputs: { TIMES: num(times), INTERVAL: num(interval) },
});

const ledFade = (pin: string, from: number, to: number, duration: number): JsonBlock => ({
  type: 'arduino_led_fade',
  fields: { PIN: pin },
  inputs: { FROM: num(from), TO: num(to), DURATION: num(duration) },
});

const waitSec = (seconds: number): JsonBlock => ({
  type: 'arduino_wait',
  inputs: { SECONDS: num(seconds) },
});

const repeatTimes = (times: number, body: JsonBlock[]): JsonBlock => ({
  type: 'arduino_repeat',
  inputs: {
    TIMES: num(times),
    ...(body.length > 0 ? { DO: { block: chain(...body)! } } : {}),
  },
});

const ifElse = (condition: JsonBlock, thenBody: JsonBlock[], elseBody?: JsonBlock[]): JsonBlock => ({
  type: 'arduino_if_else',
  inputs: {
    CONDITION: { block: condition },
    ...(thenBody.length > 0 ? { THEN: { block: chain(...thenBody)! } } : {}),
    ...(elseBody && elseBody.length > 0 ? { ELSE: { block: chain(...elseBody)! } } : {}),
  },
});

const whileDo = (condition: JsonBlock, body: JsonBlock[]): JsonBlock => ({
  type: 'arduino_while',
  inputs: {
    CONDITION: { block: condition },
    ...(body.length > 0 ? { DO: { block: chain(...body)! } } : {}),
  },
});

const compare = (
  op: 'EQ' | 'NEQ' | 'LT' | 'GT' | 'LTE' | 'GTE',
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): JsonBlock => ({
  type: 'arduino_compare',
  fields: { OP: op },
  inputs: { LEFT: left, RIGHT: right },
});

const logicOp = (op: 'AND' | 'OR', left: JsonBlock, right: JsonBlock): JsonBlock => ({
  type: 'arduino_logic_op',
  fields: { OP: op },
  inputs: { LEFT: { block: left }, RIGHT: { block: right } },
});

const mathOp = (
  op: 'ADD' | 'SUB' | 'MUL' | 'DIV',
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): JsonBlock => ({
  type: 'arduino_math_op',
  fields: { OP: op },
  inputs: { LEFT: left, RIGHT: right },
});

const mathMod = (left: Record<string, unknown>, right: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_math_mod',
  inputs: { LEFT: left, RIGHT: right },
});

const mapRange = (
  value: Record<string, unknown>,
  fromLow: number,
  fromHigh: number,
  toLow: number,
  toHigh: number,
): JsonBlock => ({
  type: 'arduino_map_range',
  fields: {
    FROM_LOW: fromLow,
    FROM_HIGH: fromHigh,
    TO_LOW: toLow,
    TO_HIGH: toHigh,
  },
  inputs: { VALUE: value },
});

const randomInt = (min: number, max: number): JsonBlock => ({
  type: 'arduino_random',
  inputs: { MIN: num(min), MAX: num(max) },
});

const buttonPressed = (pin: string): JsonBlock => ({
  type: 'arduino_button_pressed',
  fields: { PIN: pin },
});

const buttonEdge = (pin: string): JsonBlock => ({
  type: 'arduino_button_edge',
  fields: { PIN: pin },
});

const slideSwitchOn = (pin: string): JsonBlock => ({
  type: 'arduino_slideswitch_on',
  fields: { PIN: pin },
});

const analogRead = (pin: string): JsonBlock => ({
  type: 'arduino_analog_read',
  fields: { PIN: pin },
});

const ultrasonicRead = (trig: string, echo: string): JsonBlock => ({
  type: 'arduino_ultrasonic_read',
  fields: { TRIG: trig, ECHO: echo },
});

const ldrRead = (pin: string): JsonBlock => ({
  type: 'arduino_ldr_read',
  fields: { PIN: pin },
});

const dhtRead = (metric: 'TEMP' | 'HUMIDITY', pin: string): JsonBlock => ({
  type: 'arduino_dht_read',
  fields: { METRIC: metric, PIN: pin },
});

const buzzerNote = (note: string, pin: string, duration: number): JsonBlock => ({
  type: 'arduino_buzzer_note',
  fields: { NOTE: note, PIN: pin },
  inputs: { DURATION: num(duration) },
});

const buzzerToneContinuous = (pin: string, freq: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_buzzer_tone_continuous',
  fields: { PIN: pin },
  inputs: { FREQ: freq },
});

const buzzerMelody = (
  preset: 'VICTORY' | 'ALARM' | 'SIREN' | 'TWINKLE' | 'BEEP',
  pin: string,
): JsonBlock => ({
  type: 'arduino_buzzer_melody',
  fields: { PRESET: preset, PIN: pin },
});

const buzzerStop = (pin: string): JsonBlock => ({
  type: 'arduino_buzzer_stop',
  fields: { PIN: pin },
});

const rgbLed = (rPin: string, gPin: string, bPin: string, color: string): JsonBlock => ({
  type: 'arduino_rgb_led',
  fields: { R_PIN: rPin, G_PIN: gPin, B_PIN: bPin, COLOR: color },
});

const servoMove = (pin: string, angle: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_servo_move',
  fields: { PIN: pin },
  inputs: { ANGLE: angle },
});

const dcMotor = (
  dirPin: string,
  pwmPin: string,
  direction: 'FORWARD' | 'BACKWARD',
  speed: Record<string, unknown>,
): JsonBlock => ({
  type: 'arduino_dc_motor',
  fields: { DIR_PIN: dirPin, PWM_PIN: pwmPin, DIRECTION: direction },
  inputs: { SPEED: speed },
});

const lcdClear = (): JsonBlock => ({ type: 'arduino_lcd_clear' });

const lcdPrint = (
  text: string,
  value: Record<string, unknown>,
  row: '0' | '1',
  col = 0,
): JsonBlock => ({
  type: 'arduino_lcd_print',
  fields: { TEXT: text, ROW: row, COL: col },
  inputs: { VALUE: value },
});

const oledClear = (): JsonBlock => ({ type: 'arduino_oled_clear' });

const oledText = (
  text: string,
  value: Record<string, unknown>,
  x: number,
  y: number,
): JsonBlock => ({
  type: 'arduino_oled_text',
  fields: { TEXT: text },
  inputs: { VALUE: value, X: num(x), Y: num(y) },
});

const oledShape = (
  shape: 'BAR' | 'RECT' | 'CIRCLE',
  x: number,
  y: number,
  size: Record<string, unknown>,
): JsonBlock => ({
  type: 'arduino_oled_shape',
  fields: { SHAPE: shape },
  inputs: { X: num(x), Y: num(y), SIZE: size },
});

const sevenSegDigit = (pin: string, value: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_sevenseg_digit',
  fields: { PIN: pin },
  inputs: { VALUE: value },
});

const varSet = (name: string, value: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_var_set',
  fields: { VAR: name },
  inputs: { VALUE: value },
});

const varChange = (name: string, delta: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_var_change',
  fields: { VAR: name },
  inputs: { DELTA: delta },
});

const varGet = (name: string): JsonBlock => ({
  type: 'arduino_var_get',
  fields: { VAR: name },
});

const serialPrint = (label: string, value: Record<string, unknown>): JsonBlock => ({
  type: 'arduino_serial_print',
  fields: { LABEL: label },
  inputs: { VALUE: value },
});

const fnCall = (name: string): JsonBlock => ({
  type: 'arduino_fn_call',
  fields: { NAME: name },
});

// ============================================================================
// Blank Workspace & Full Class-Wise Curriculum Templates (Classes 5–10)
// ============================================================================

export const BLANK_WORKSPACE_STATE: Record<string, unknown> = buildWorkspace({});

export const STARTER_PROJECTS: StarterProject[] = [
  // --------------------------------------------------------------------------
  // CLASS 5 — First LEDs & Loops
  // --------------------------------------------------------------------------
  {
    id: 'blinking-led',
    name: 'Blinking LED',
    subtitle: 'Classic Pin 13 heartbeat blink every 1 second',
    classId: 'class-5',
    classLabel: 'Class 5',
    difficulty: 'Beginner',
    tags: ['LED', 'Pin 13', 'Loop'],
    featured: true,
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [led('13', 'HIGH'), waitSec(1), led('13', 'LOW'), waitSec(1)],
    }),
  },
  {
    id: 'c5-police-strobe',
    name: 'Police Strobe Flasher',
    subtitle: 'Alternating Red D13 & Blue D12 emergency lights',
    classId: 'class-5',
    classLabel: 'Class 5',
    difficulty: 'Beginner',
    tags: ['Dual LED', 'Timing'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        led('13', 'HIGH'),
        led('12', 'LOW'),
        waitSec(0.25),
        led('13', 'LOW'),
        led('12', 'HIGH'),
        waitSec(0.25),
      ],
    }),
  },
  {
    id: 'c5-sos-morse',
    name: 'SOS Morse Beacon',
    subtitle: 'Sends · · ·  — — —  · · · rescue signal on LED D13',
    classId: 'class-5',
    classLabel: 'Class 5',
    difficulty: 'Beginner',
    tags: ['Blink', 'Morse Code'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        ledBlink('13', 3, 0.2),
        waitSec(0.4),
        ledBlink('13', 3, 0.6),
        waitSec(0.4),
        ledBlink('13', 3, 0.2),
        waitSec(1.4),
      ],
    }),
  },
  {
    id: 'c5-breathing-led',
    name: 'Breathing Firefly LED',
    subtitle: 'Smoothly fades PWM LED on Pin 9 up and down',
    classId: 'class-5',
    classLabel: 'Class 5',
    difficulty: 'Beginner',
    tags: ['PWM', 'Fade'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [ledFade('9', 0, 255, 1.2), ledFade('9', 255, 0, 1.2), waitSec(0.2)],
    }),
  },

  // --------------------------------------------------------------------------
  // CLASS 6 — Buttons, Sound & RGB
  // --------------------------------------------------------------------------
  {
    id: 'traffic-light',
    name: 'Traffic Light Controller',
    subtitle: 'Green (D11), Yellow (D12), and Red (D13) intersection cycle',
    classId: 'class-6',
    classLabel: 'Class 6',
    difficulty: 'Beginner',
    tags: ['3 LEDs', 'Sequence'],
    featured: true,
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        led('11', 'HIGH'),
        led('12', 'LOW'),
        led('13', 'LOW'),
        waitSec(3),
        led('11', 'LOW'),
        led('12', 'HIGH'),
        waitSec(1),
        led('12', 'LOW'),
        led('13', 'HIGH'),
        waitSec(3),
      ],
    }),
  },
  {
    id: 'c6-doorbell-chime',
    name: 'Musical Doorbell',
    subtitle: 'Pushbutton D2 plays Twinkle chime and flashes LED D13',
    classId: 'class-6',
    classLabel: 'Class 6',
    difficulty: 'Beginner',
    tags: ['Button', 'Buzzer', 'Melody'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        ifElse(
          buttonPressed('2'),
          [led('13', 'HIGH'), buzzerMelody('TWINKLE', '8'), led('13', 'LOW')],
          [led('13', 'LOW'), buzzerStop('8')],
        ),
        waitSec(0.1),
      ],
    }),
  },
  {
    id: 'c6-rgb-mood-lamp',
    name: 'RGB Rainbow Mood Lamp',
    subtitle: 'Cycles 6 vivid colors on an RGB LED (D9, D10, D11)',
    classId: 'class-6',
    classLabel: 'Class 6',
    difficulty: 'Beginner',
    tags: ['RGB LED', 'Colors'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        rgbLed('9', '10', '11', '#FF0000'),
        waitSec(0.8),
        rgbLed('9', '10', '11', '#FFD000'),
        waitSec(0.8),
        rgbLed('9', '10', '11', '#00FF00'),
        waitSec(0.8),
        rgbLed('9', '10', '11', '#00E5FF'),
        waitSec(0.8),
        rgbLed('9', '10', '11', '#0066FF'),
        waitSec(0.8),
        rgbLed('9', '10', '11', '#D946EF'),
        waitSec(0.8),
      ],
    }),
  },
  {
    id: 'c6-switch-desk-lamp',
    name: 'Slide Switch Desk Lamp',
    subtitle: 'Flip Slide Switch D3 to toggle main LED D13 & indicator D12',
    classId: 'class-6',
    classLabel: 'Class 6',
    difficulty: 'Beginner',
    tags: ['Slide Switch', 'If/Else'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        ifElse(
          slideSwitchOn('3'),
          [led('13', 'HIGH'), led('12', 'LOW')],
          [led('13', 'LOW'), led('12', 'HIGH')],
        ),
        waitSec(0.1),
      ],
    }),
  },

  // --------------------------------------------------------------------------
  // CLASS 7 — Sensors, Analog & Servos
  // --------------------------------------------------------------------------
  {
    id: 'button-servo-gate',
    name: 'Button-Controlled Servo Gate',
    subtitle: 'Press Button D2 to raise Servo D6 with chime & indicator',
    classId: 'class-7',
    classLabel: 'Class 7',
    difficulty: 'Intermediate',
    tags: ['Servo', 'Button', 'Buzzer'],
    featured: true,
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [servoMove('6', num(0)), led('13', 'LOW')],
      forever: [
        ifElse(
          buttonPressed('2'),
          [led('13', 'HIGH'), servoMove('6', num(90)), buzzerNote('392', '8', 0.25)],
          [led('13', 'LOW'), servoMove('6', num(0))],
        ),
        waitSec(0.1),
      ],
    }),
  },
  {
    id: 'c7-auto-street-light',
    name: 'Automatic Street Light',
    subtitle: 'LDR Light Sensor A1 turns on LED D13 automatically at dusk',
    classId: 'class-7',
    classLabel: 'Class 7',
    difficulty: 'Intermediate',
    tags: ['LDR', 'Threshold', 'Serial'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        varSet('lightPct', val(ldrRead('A1'))),
        serialPrint('Light %', val(varGet('lightPct'))),
        ifElse(
          compare('LT', val(varGet('lightPct')), num(40)),
          [led('13', 'HIGH')],
          [led('13', 'LOW')],
        ),
        waitSec(0.25),
      ],
    }),
  },
  {
    id: 'c7-pot-dimmer-dial',
    name: 'Potentiometer Dimmer & Dial',
    subtitle: 'Turn Knob A0 to dim PWM LED D9 and sweep Servo D6 together',
    classId: 'class-7',
    classLabel: 'Class 7',
    difficulty: 'Intermediate',
    tags: ['Potentiometer', 'Map', 'PWM'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        varSet('knob', val(analogRead('A0'))),
        pwm('9', val(mapRange(val(varGet('knob')), 0, 1023, 0, 255))),
        servoMove('6', val(mapRange(val(varGet('knob')), 0, 1023, 0, 180))),
        serialPrint('Knob', val(varGet('knob'))),
        waitSec(0.1),
      ],
    }),
  },
  {
    id: 'theremin-light-buzzer',
    name: 'Theremin Light Buzzer',
    subtitle: 'Maps Analog A0 to musical pitch (262–988 Hz) on Piezo D8',
    classId: 'class-7',
    classLabel: 'Class 7',
    difficulty: 'Intermediate',
    tags: ['Analog', 'Map', 'Buzzer'],
    featured: true,
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        buzzerToneContinuous('8', val(mapRange(val(analogRead('A0')), 0, 1023, 262, 988))),
        waitSec(0.1),
      ],
    }),
  },

  // --------------------------------------------------------------------------
  // CLASS 8 — Displays, Climate & Motors
  // --------------------------------------------------------------------------
  {
    id: 'ultrasonic-alarm',
    name: 'Ultrasonic Distance Alarm',
    subtitle: 'HC-SR04 (D9/D10) triggers Alert LED D13 & Servo gate < 20 cm',
    classId: 'class-8',
    classLabel: 'Class 8',
    difficulty: 'Intermediate',
    tags: ['Ultrasonic', 'Servo', 'Alarm'],
    featured: true,
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [servoMove('6', num(0)), led('13', 'LOW')],
      forever: [
        ifElse(
          compare('LT', val(ultrasonicRead('9', '10')), num(20)),
          [led('13', 'HIGH'), servoMove('6', num(90))],
          [led('13', 'LOW'), servoMove('6', num(0))],
        ),
        waitSec(0.25),
      ],
    }),
  },
  {
    id: 'c8-lcd-weather-station',
    name: '16×2 LCD Weather Station',
    subtitle: 'Reads DHT11 D7 and prints live Temperature & Humidity on LCD',
    classId: 'class-8',
    classLabel: 'Class 8',
    difficulty: 'Intermediate',
    tags: ['DHT11', '16×2 LCD'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [lcdClear()],
      forever: [
        varSet('tempC', val(dhtRead('TEMP', '7'))),
        varSet('humPct', val(dhtRead('HUMIDITY', '7'))),
        lcdPrint('Temp C: ', val(varGet('tempC')), '0', 0),
        lcdPrint('Hum  %: ', val(varGet('humPct')), '1', 0),
        waitSec(0.5),
      ],
    }),
  },
  {
    id: 'c8-smart-climate-fan',
    name: 'Smart Temperature Fan',
    subtitle: 'Runs DC Fan Motor (D4/D5) when DHT11 D7 exceeds 28°C',
    classId: 'class-8',
    classLabel: 'Class 8',
    difficulty: 'Intermediate',
    tags: ['DHT11', 'DC Motor', 'LCD'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [lcdClear(), dcMotor('4', '5', 'FORWARD', num(0))],
      forever: [
        varSet('temp', val(dhtRead('TEMP', '7'))),
        lcdPrint('Room C: ', val(varGet('temp')), '0', 0),
        ifElse(
          compare('GT', val(varGet('temp')), num(28)),
          [dcMotor('4', '5', 'FORWARD', num(220)), led('13', 'HIGH')],
          [dcMotor('4', '5', 'FORWARD', num(0)), led('13', 'LOW')],
        ),
        waitSec(0.4),
      ],
    }),
  },
  {
    id: 'c8-sevenseg-counter',
    name: '7-Segment Click Counter',
    subtitle: 'Counts 0–9 on 7-Segment Display D12 each time Button D2 is clicked',
    classId: 'class-8',
    classLabel: 'Class 8',
    difficulty: 'Intermediate',
    tags: ['7-Segment', 'Edge Button', 'Variables'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [varSet('count', num(0)), sevenSegDigit('12', val(varGet('count')))],
      forever: [
        ifElse(buttonEdge('2'), [
          varSet('count', val(mathMod(val(mathOp('ADD', val(varGet('count')), num(1))), num(10)))),
          sevenSegDigit('12', val(varGet('count'))),
          buzzerNote('440', '8', 0.1),
        ]),
        waitSec(0.05),
      ],
    }),
  },

  // --------------------------------------------------------------------------
  // CLASS 9 — OLED Dashboards & Logic
  // --------------------------------------------------------------------------
  {
    id: 'c9-oled-light-meter',
    name: 'OLED Light Meter Bar',
    subtitle: 'Live 128×64 OLED readout + horizontal bar graph from LDR A1',
    classId: 'class-9',
    classLabel: 'Class 9',
    difficulty: 'Intermediate',
    tags: ['OLED', 'LDR', 'Bar Graph'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        varSet('lux', val(ldrRead('A1'))),
        oledClear(),
        oledText('Light %: ', val(varGet('lux')), 8, 16),
        oledShape('BAR', 8, 40, val(varGet('lux'))),
        waitSec(0.25),
      ],
    }),
  },
  {
    id: 'c9-parking-radar',
    name: '3-Zone Parking Radar',
    subtitle: 'Ultrasonic D9/D10 shows Safe/Caution/Stop on OLED & LEDs',
    classId: 'class-9',
    classLabel: 'Class 9',
    difficulty: 'Advanced',
    tags: ['Ultrasonic', 'OLED', 'Nested If'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        varSet('dist', val(ultrasonicRead('9', '10'))),
        oledClear(),
        oledText('Dist cm: ', val(varGet('dist')), 8, 16),
        oledShape('BAR', 8, 42, val(mapRange(val(varGet('dist')), 0, 100, 0, 100))),
        ifElse(
          compare('LT', val(varGet('dist')), num(20)),
          [led('13', 'HIGH'), led('12', 'LOW'), led('11', 'LOW'), buzzerMelody('BEEP', '8')],
          [
            ifElse(
              compare('LT', val(varGet('dist')), num(45)),
              [led('13', 'LOW'), led('12', 'HIGH'), led('11', 'LOW')],
              [led('13', 'LOW'), led('12', 'LOW'), led('11', 'HIGH')],
            ),
          ],
        ),
        waitSec(0.2),
      ],
    }),
  },
  {
    id: 'c9-electronic-dice',
    name: 'Electronic Dice Roller',
    subtitle: 'Press Button D2 to roll a random 1–6 on 7-Segment D12 + fanfare',
    classId: 'class-9',
    classLabel: 'Class 9',
    difficulty: 'Intermediate',
    tags: ['Random', '7-Segment', 'Button'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [sevenSegDigit('12', num(0))],
      forever: [
        ifElse(buttonEdge('2'), [
          repeatTimes(4, [
            sevenSegDigit('12', val(randomInt(1, 6))),
            buzzerNote('330', '8', 0.08),
            waitSec(0.08),
          ]),
          varSet('roll', val(randomInt(1, 6))),
          sevenSegDigit('12', val(varGet('roll'))),
          serialPrint('Dice Roll', val(varGet('roll'))),
          buzzerNote('494', '8', 0.2),
        ]),
        waitSec(0.05),
      ],
    }),
  },
  {
    id: 'c9-smart-greenhouse',
    name: 'Automated Greenhouse',
    subtitle: 'Uses AND/OR logic on Temp D7 & Light A1 to control Fan & LCD',
    classId: 'class-9',
    classLabel: 'Class 9',
    difficulty: 'Advanced',
    tags: ['AND/OR Logic', 'DHT11', 'LDR', 'Motor'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [lcdClear()],
      forever: [
        varSet('temp', val(dhtRead('TEMP', '7'))),
        varSet('light', val(ldrRead('A1'))),
        lcdPrint('T:', val(varGet('temp')), '0', 0),
        lcdPrint('L%:', val(varGet('light')), '1', 0),
        ifElse(
          logicOp(
            'OR',
            compare('GT', val(varGet('temp')), num(30)),
            compare('LT', val(varGet('light')), num(30)),
          ),
          [dcMotor('4', '5', 'FORWARD', num(190)), led('13', 'HIGH')],
          [dcMotor('4', '5', 'FORWARD', num(0)), led('13', 'LOW')],
        ),
        waitSec(0.4),
      ],
    }),
  },

  // --------------------------------------------------------------------------
  // CLASS 10 — Functions, Robotics & Automation
  // --------------------------------------------------------------------------
  {
    id: 'c10-dual-key-vault',
    name: 'Dual-Key Security Vault',
    subtitle: 'Requires Switch D3 AND Button D2 to unlock Servo D6 with custom functions',
    classId: 'class-10',
    classLabel: 'Class 10',
    difficulty: 'Advanced',
    tags: ['Functions', 'AND Logic', 'Servo'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [fnCall('lockVault')],
      forever: [
        ifElse(
          logicOp('AND', slideSwitchOn('3'), buttonPressed('2')),
          [fnCall('unlockVault'), waitSec(2)],
          [fnCall('lockVault')],
        ),
        waitSec(0.15),
      ],
      functions: [
        {
          name: 'unlockVault',
          body: [
            servoMove('6', num(90)),
            led('11', 'HIGH'),
            led('13', 'LOW'),
            buzzerMelody('VICTORY', '8'),
          ],
        },
        {
          name: 'lockVault',
          body: [servoMove('6', num(0)), led('11', 'LOW'), led('13', 'HIGH')],
        },
      ],
    }),
  },
  {
    id: 'c10-dual-mode-fan',
    name: 'Dual-Mode Climate Controller',
    subtitle: 'Switch D3 toggles Auto DHT11 speed vs Manual Potentiometer A0 on OLED',
    classId: 'class-10',
    classLabel: 'Class 10',
    difficulty: 'Advanced',
    tags: ['OLED', 'DC Motor', 'Dual Mode'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      forever: [
        oledClear(),
        ifElse(
          slideSwitchOn('3'),
          [
            varSet('speed', val(mapRange(val(analogRead('A0')), 0, 1023, 0, 255))),
            dcMotor('4', '5', 'FORWARD', val(varGet('speed'))),
            oledText('MANUAL: ', val(varGet('speed')), 6, 16),
          ],
          [
            varSet('temp', val(dhtRead('TEMP', '7'))),
            varSet('speed', val(mapRange(val(varGet('temp')), 20, 40, 0, 255))),
            dcMotor('4', '5', 'FORWARD', val(varGet('speed'))),
            oledText('AUTO C: ', val(varGet('temp')), 6, 16),
          ],
        ),
        oledShape('BAR', 8, 42, val(mapRange(val(varGet('speed')), 0, 255, 0, 100))),
        waitSec(0.25),
      ],
    }),
  },
  {
    id: 'c10-radar-scanner',
    name: 'Ultrasonic Radar Sweeper',
    subtitle: 'Sweeps Servo D6 (0°→90°→180°) logging HC-SR04 scans to OLED & Serial',
    classId: 'class-10',
    classLabel: 'Class 10',
    difficulty: 'Advanced',
    tags: ['Functions', 'Servo', 'OLED', 'Serial'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [varSet('angle', num(0)), servoMove('6', num(0))],
      forever: [
        varSet('angle', num(0)),
        fnCall('scanStep'),
        varSet('angle', num(90)),
        fnCall('scanStep'),
        varSet('angle', num(180)),
        fnCall('scanStep'),
        varSet('angle', num(90)),
        fnCall('scanStep'),
      ],
      functions: [
        {
          name: 'scanStep',
          body: [
            servoMove('6', val(varGet('angle'))),
            waitSec(0.35),
            varSet('dist', val(ultrasonicRead('9', '10'))),
            oledClear(),
            oledText('Angle: ', val(varGet('angle')), 6, 14),
            oledText('Dist:  ', val(varGet('dist')), 6, 36),
            serialPrint('Radar cm', val(varGet('dist'))),
          ],
        },
      ],
    }),
  },
  {
    id: 'c10-countdown-timer',
    name: 'Lab Countdown Timer',
    subtitle: 'Press Button D2 to count 9→0 with While loop on 7-Segment D12 + Alarm',
    classId: 'class-10',
    classLabel: 'Class 10',
    difficulty: 'Advanced',
    tags: ['While Loop', '7-Segment', 'Alarm'],
    recommendedBoard: 'uno-hc05',
    workspaceState: buildWorkspace({
      onStart: [varSet('sec', num(9)), sevenSegDigit('12', num(9))],
      forever: [
        ifElse(buttonEdge('2'), [
          varSet('sec', num(9)),
          whileDo(compare('GTE', val(varGet('sec')), num(0)), [
            sevenSegDigit('12', val(varGet('sec'))),
            serialPrint('Countdown', val(varGet('sec'))),
            waitSec(0.6),
            varChange('sec', num(-1)),
          ]),
          buzzerMelody('ALARM', '8'),
          ledBlink('13', 3, 0.2),
        ]),
        waitSec(0.05),
      ],
    }),
  },
];

export const FEATURED_STARTER_PROJECTS: StarterProject[] = STARTER_PROJECTS.filter(
  (p) => p.featured,
);
