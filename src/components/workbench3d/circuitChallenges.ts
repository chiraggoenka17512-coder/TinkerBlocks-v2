import type { BoardId } from '../../arduino/types';
import { STARTER_PROJECTS } from '../../arduino/starterProjects';
import type {
  ElectricalNetSolveResult,
  StudentPart,
  StudentWire,
} from './studentCircuitTypes';

export interface ChallengeEvalContext {
  parts: StudentPart[];
  wires: StudentWire[];
  solve: ElectricalNetSolveResult;
  isRunning: boolean;
}

export interface ChallengeStep {
  id: string;
  title: string;
  instruction: string;
  hint: string;
  highlightSockets?: string[];
  verify: (ctx: ChallengeEvalContext) => boolean;
}

export interface CircuitChallenge {
  id: string;
  number: number;
  title: string;
  boardId?: BoardId;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  summary: string;
  starterTitle: string;
  starterWorkspaceState: Record<string, unknown>;
  steps: ChallengeStep[];
}

const BLINK_WORKSPACE = STARTER_PROJECTS.find((s) => s.id === 'blinking-led')!.workspaceState;
const ULTRASONIC_WORKSPACE = STARTER_PROJECTS.find((s) => s.id === 'ultrasonic-alarm')!.workspaceState;

const BUTTON_LED_WORKSPACE: Record<string, unknown> = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'arduino_forever',
        id: 'ch2_loop',
        x: 42,
        y: 36,
        inputs: {
          DO: {
            block: {
              type: 'arduino_if_else',
              id: 'ch2_if',
              inputs: {
                CONDITION: {
                  block: {
                    type: 'arduino_button_pressed',
                    id: 'ch2_btn',
                    fields: { PIN: '2' },
                  },
                },
                THEN: {
                  block: {
                    type: 'arduino_led_digital',
                    id: 'ch2_on',
                    fields: { PIN: '13', STATE: 'HIGH' },
                  },
                },
                ELSE: {
                  block: {
                    type: 'arduino_led_digital',
                    id: 'ch2_off',
                    fields: { PIN: '13', STATE: 'LOW' },
                  },
                },
              },
              next: {
                block: {
                  type: 'arduino_wait',
                  id: 'ch2_wait',
                  inputs: {
                    SECONDS: {
                      shadow: { type: 'math_number', id: 'ch2_n', fields: { NUM: 0.08 } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

const POT_DIMMER_WORKSPACE: Record<string, unknown> = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'arduino_forever',
        id: 'ch3_loop',
        x: 42,
        y: 36,
        inputs: {
          DO: {
            block: {
              type: 'arduino_pwm_write',
              id: 'ch3_pwm',
              fields: { PIN: '9' },
              inputs: {
                VALUE: {
                  block: {
                    type: 'arduino_map_range',
                    id: 'ch3_map',
                    fields: { FROM_LOW: 0, FROM_HIGH: 1023, TO_LOW: 0, TO_HIGH: 255 },
                    inputs: {
                      VALUE: {
                        block: {
                          type: 'arduino_analog_read',
                          id: 'ch3_a0',
                          fields: { PIN: 'A0' },
                        },
                      },
                    },
                  },
                },
              },
              next: {
                block: {
                  type: 'arduino_wait',
                  id: 'ch3_wait',
                  inputs: {
                    SECONDS: {
                      shadow: { type: 'math_number', id: 'ch3_n', fields: { NUM: 0.08 } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

const RGB_BUZZER_WORKSPACE: Record<string, unknown> = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'arduino_forever',
        id: 'ch4_loop',
        x: 42,
        y: 36,
        inputs: {
          DO: {
            block: {
              type: 'arduino_rgb_led',
              id: 'ch4_rgb1',
              fields: { R_PIN: '9', G_PIN: '10', B_PIN: '11', COLOR: '#FF2D55' },
              next: {
                block: {
                  type: 'arduino_buzzer_note',
                  id: 'ch4_tone1',
                  fields: { NOTE: '523', PIN: '8' },
                  inputs: {
                    DURATION: {
                      shadow: { type: 'math_number', id: 'ch4_d1', fields: { NUM: 0.35 } },
                    },
                  },
                  next: {
                    block: {
                      type: 'arduino_wait',
                      id: 'ch4_w1',
                      inputs: {
                        SECONDS: {
                          shadow: { type: 'math_number', id: 'ch4_wn1', fields: { NUM: 0.35 } },
                        },
                      },
                      next: {
                        block: {
                          type: 'arduino_rgb_led',
                          id: 'ch4_rgb2',
                          fields: { R_PIN: '9', G_PIN: '10', B_PIN: '11', COLOR: '#00E5FF' },
                          next: {
                            block: {
                              type: 'arduino_buzzer_note',
                              id: 'ch4_tone2',
                              fields: { NOTE: '659', PIN: '8' },
                              inputs: {
                                DURATION: {
                                  shadow: { type: 'math_number', id: 'ch4_d2', fields: { NUM: 0.35 } },
                                },
                              },
                              next: {
                                block: {
                                  type: 'arduino_wait',
                                  id: 'ch4_w2',
                                  inputs: {
                                    SECONDS: {
                                      shadow: { type: 'math_number', id: 'ch4_wn2', fields: { NUM: 0.35 } },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
};

export const CIRCUIT_CHALLENGES: CircuitChallenge[] = [
  {
    id: 'ch1-first-blink',
    number: 1,
    title: 'First Blink (LED + 220Ω)',
    difficulty: 'Beginner',
    summary: 'Wire a safe, resistor-protected LED circuit driven by Arduino Pin D13.',
    starterTitle: 'Blinking LED (D13)',
    starterWorkspaceState: BLINK_WORKSPACE,
    steps: [
      {
        id: 'ch1-s1',
        title: 'Ground the Breadboard Rail',
        instruction: 'Use the Wire Tool to connect Arduino GND to the blue (-) rail.',
        hint: 'Click UNO GND (top header next to D13), then click any hole along the blue (-) rail.',
        highlightSockets: ['uno:GND_TOP', 'bb:topGnd:0'],
        verify: ({ solve }) => solve.hasGndRail && !solve.hasShortCircuit,
      },
      {
        id: 'ch1-s2',
        title: 'Place an LED & 220Ω Resistor',
        instruction: 'Drag any LED and a 220Ω Resistor from the Parts Tray onto the breadboard.',
        hint: 'Place the LED on rows d–e and the 220Ω resistor bridging the center gap (d–g) or in series on a separate column.',
        verify: ({ parts }) =>
          parts.some((p) => p.kind === 'led') && parts.some((p) => p.kind === 'resistor'),
      },
      {
        id: 'ch1-s3',
        title: 'Complete the Protected D13 Loop',
        instruction: 'Wire Arduino D13 → 220Ω Resistor → LED Anode (+) → LED Cathode (-) → GND rail.',
        hint: 'Remember: 5 holes vertically (a–e) share copper! Connect D13 to one side of the resistor, share the other resistor strip with the LED Anode, and wire the LED Cathode strip to the blue (-) rail.',
        highlightSockets: ['uno:13'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) =>
              b.kind === 'led' &&
              b.signalPin === 13 &&
              b.grounded &&
              b.hasResistor &&
              !b.reversed,
          ),
      },
      {
        id: 'ch1-s4',
        title: 'Run the Blink Sketch',
        instruction: 'Click "Load Blocks" (if needed) and make sure simulation is Playing.',
        hint: 'Hit the Play button in the top-right bar to see your wired LED blink in sync with D13!',
        verify: ({ solve, isRunning }) =>
          isRunning &&
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'led' && b.signalPin === 13 && b.grounded && b.hasResistor && !b.reversed,
          ),
      },
    ],
  },
  {
    id: 'ch2-pushbutton-led',
    number: 2,
    title: 'Pushbutton Switch',
    difficulty: 'Beginner',
    summary: 'Wire a tactile pushbutton across the center gap to control an LED via Pin D2.',
    starterTitle: 'Pushbutton LED (D2 → D13)',
    starterWorkspaceState: BUTTON_LED_WORKSPACE,
    steps: [
      {
        id: 'ch2-s1',
        title: 'Place a Pushbutton Across the Center Gap',
        instruction: 'Drag a Pushbutton onto the center trench (rows e–f) and connect UNO GND to a blue (-) rail.',
        hint: 'Pushbuttons automatically straddle the center trench so top (e) and bottom (f) pins stay isolated until pressed.',
        highlightSockets: ['uno:GND_TOP', 'bb:topGnd:0'],
        verify: ({ parts, solve }) =>
          solve.hasGndRail && parts.some((p) => p.kind === 'button') && !solve.hasShortCircuit,
      },
      {
        id: 'ch2-s2',
        title: 'Wire Button Between D2 and GND',
        instruction: 'Connect one side of the button to Arduino D2 and the opposite side across the gap to GND.',
        hint: 'Wire a hole in the same column above the button (rows a–d) to UNO D2, and a hole below the button (rows g–j) to the blue (-) GND rail.',
        highlightSockets: ['uno:2'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'button' && b.signalPin === 2 && b.valid,
          ),
      },
      {
        id: 'ch2-s3',
        title: 'Add a Protected Output LED on D13',
        instruction: 'Wire an LED + 220Ω Resistor between D13 and GND, then press the 3D button!',
        hint: 'Switch to Select tool (V) and hold down the 3D pushbutton after clicking "Load Blocks" to test your circuit.',
        highlightSockets: ['uno:13'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'button' && b.signalPin === 2 && b.valid,
          ) &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'led' && b.signalPin === 13 && b.grounded && b.hasResistor && !b.reversed,
          ),
      },
    ],
  },
  {
    id: 'ch3-analog-dimmer',
    number: 3,
    title: 'Analog Dimmer (Potentiometer)',
    difficulty: 'Intermediate',
    summary: 'Build a voltage divider with a rotary potentiometer on A0 to dim a PWM LED on D9.',
    starterTitle: 'Potentiometer Dimmer (A0 → D9)',
    starterWorkspaceState: POT_DIMMER_WORKSPACE,
    steps: [
      {
        id: 'ch3-s1',
        title: 'Power Both +5V and GND Rails',
        instruction: 'Wire Arduino 5V to a red (+) rail and Arduino GND to a blue (-) rail.',
        hint: 'Use a red jumper from UNO 5V to the red (+) rail and a black jumper from UNO GND to the blue (-) rail.',
        highlightSockets: ['uno:5V', 'uno:GND_BOT'],
        verify: ({ solve }) => solve.has5vRail && solve.hasGndRail && !solve.hasShortCircuit,
      },
      {
        id: 'ch3-s2',
        title: 'Wire the 3-Pin Potentiometer to A0',
        instruction: 'Place a Potentiometer, wire its outer pins to +5V and GND, and wire its middle wiper pin to UNO A0.',
        hint: 'The middle leg is the variable wiper—connect its vertical strip directly to Arduino A0.',
        highlightSockets: ['uno:A0'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'pot' && b.analogPin === 'A0' && b.valid,
          ),
      },
      {
        id: 'ch3-s3',
        title: 'Wire a PWM LED on D9',
        instruction: 'Wire an LED + 220Ω resistor to PWM Pin D9 and GND, then drag the 3D dial!',
        hint: 'Click "Load Blocks", switch to Select tool, and drag left/right on the potentiometer knob to fade the LED.',
        highlightSockets: ['uno:9'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'pot' && b.analogPin === 'A0' && b.valid,
          ) &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'led' && b.signalPin === 9 && b.grounded && b.hasResistor && !b.reversed,
          ),
      },
    ],
  },
  {
    id: 'ch4-rgb-buzzer',
    number: 4,
    title: 'RGB Color Mixer & Piezo Alarm',
    difficulty: 'Intermediate',
    summary: 'Wire a 4-leg Common-Cathode RGB LED with 3 resistors and a Piezo Buzzer on D8.',
    starterTitle: 'RGB + Buzzer Chime',
    starterWorkspaceState: RGB_BUZZER_WORKSPACE,
    steps: [
      {
        id: 'ch4-s1',
        title: 'Place RGB LED & Ground Its Common Cathode',
        instruction: 'Drag an RGB LED onto the breadboard and wire its 2nd leg (Common Cathode) to GND.',
        hint: 'RGB pin order left-to-right is R, Cathode (-), G, B. Connect the 2nd leg strip to the blue (-) GND rail.',
        highlightSockets: ['uno:GND_TOP'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some((b) => b.kind === 'rgb' && b.cathodeGrounded),
      },
      {
        id: 'ch4-s2',
        title: 'Wire R, G, B Channels Through 220Ω Resistors',
        instruction: 'Connect R → D9, G → D10, and B → D11, each in series with a 220Ω resistor.',
        hint: 'Bridge each RGB color leg across the center gap with a 220Ω resistor, then run jumpers to D9, D10, and D11.',
        highlightSockets: ['uno:9', 'uno:10', 'uno:11'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) =>
              b.kind === 'rgb' &&
              b.cathodeGrounded &&
              b.rPin === 9 &&
              b.gPin === 10 &&
              b.bPin === 11 &&
              b.missingResistorChannels.length === 0,
          ),
      },
      {
        id: 'ch4-s3',
        title: 'Add a Piezo Buzzer on D8',
        instruction: 'Place a Piezo Buzzer, wire (+) to D8 and (-) to GND, then Load Blocks to hear it!',
        hint: 'Check polarity if a warning appears—select the buzzer and click Flip +/-.',
        highlightSockets: ['uno:8'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'buzzer' && b.signalPin === 8 && b.grounded && !b.reversed,
          ),
      },
    ],
  },
  {
    id: 'ch5-radar-gate',
    number: 5,
    title: 'Smart Radar Gate (HC-SR04 + Servo)',
    difficulty: 'Advanced',
    summary: 'Wire an Ultrasonic distance sensor and tabletop SG90 Micro Servo for an automated gate.',
    starterTitle: 'Ultrasonic Servo Gate',
    starterWorkspaceState: ULTRASONIC_WORKSPACE,
    steps: [
      {
        id: 'ch5-s1',
        title: 'Power the Breadboard (+5V & GND)',
        instruction: 'Connect Arduino 5V to the red (+) rail and Arduino GND to the blue (-) rail.',
        hint: 'Both the HC-SR04 sensor and SG90 Servo need clean 5V power and shared GND.',
        highlightSockets: ['uno:5V', 'uno:GND_BOT'],
        verify: ({ solve }) => solve.has5vRail && solve.hasGndRail && !solve.hasShortCircuit,
      },
      {
        id: 'ch5-s2',
        title: 'Wire the HC-SR04 Ultrasonic Sensor',
        instruction: 'Place an HC-SR04 on row j and wire VCC → 5V, TRIG → D9, ECHO → D10, GND → GND.',
        hint: 'Left-to-right legs on the HC-SR04 are VCC, TRIG, ECHO, GND. Wire each strip above row j (rows f–i).',
        highlightSockets: ['uno:9', 'uno:10'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'ultrasonic' && b.valid && b.trigPin === 9 && b.echoPin === 10,
          ),
      },
      {
        id: 'ch5-s3',
        title: 'Wire the Tabletop SG90 Servo to D6',
        instruction: 'Add an SG90 Servo and wire its 3 side sockets: VCC → 5V, GND → GND, SIG → D6.',
        hint: 'Hover over the 3 sockets on the left edge of the blue Servo to see VCC, GND, and SIG labels. Load Blocks & drag the orange obstacle closer than 20 cm!',
        highlightSockets: ['uno:6'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'servo' && b.powered && b.grounded && b.signalPin === 6,
          ) &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'ultrasonic' && b.valid && b.trigPin === 9 && b.echoPin === 10,
          ),
      },
    ],
  },
  {
    id: 'ch6-nano-night-lamp',
    number: 6,
    title: 'UNO R4 Minima Night Lamp (LDR + LED)',
    boardId: 'nano',
    difficulty: 'Intermediate',
    summary: 'Build an Arduino UNO R4 Minima automatic lamp that turns ON an LED when ambient light drops.',
    starterTitle: 'UNO R4 Night Lamp (LDR A1 → D13)',
    starterWorkspaceState: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'arduino_forever',
            id: 'ch6_loop',
            x: 42,
            y: 36,
            inputs: {
              DO: {
                block: {
                  type: 'arduino_if_else',
                  id: 'ch6_if',
                  inputs: {
                    CONDITION: {
                      block: {
                        type: 'arduino_compare',
                        id: 'ch6_cmp',
                        fields: { OP: 'LT' },
                        inputs: {
                          LEFT: { block: { type: 'arduino_ldr_read', id: 'ch6_ldr', fields: { PIN: 'A1' } } },
                          RIGHT: { shadow: { type: 'math_number', id: 'ch6_thr', fields: { NUM: 40 } } },
                        },
                      },
                    },
                    THEN: { block: { type: 'arduino_led_digital', id: 'ch6_on', fields: { PIN: '13', STATE: 'HIGH' } } },
                    ELSE: { block: { type: 'arduino_led_digital', id: 'ch6_off', fields: { PIN: '13', STATE: 'LOW' } } },
                  },
                },
              },
            },
          },
        ],
      },
    },
    steps: [
      {
        id: 'ch6-s1',
        title: 'Power Rails on Arduino UNO R4 Minima',
        instruction: 'Wire UNO R4 5V to the red (+) rail and UNO R4 GND to the blue (-) rail.',
        hint: 'Switch your board to Arduino UNO R4 Minima, then connect 5V and GND from the POWER header.',
        highlightSockets: ['uno:5V', 'uno:GND_BOT'],
        verify: ({ solve }) => solve.has5vRail && solve.hasGndRail && !solve.hasShortCircuit,
      },
      {
        id: 'ch6-s2',
        title: 'Wire Photoresistor (LDR) to A1',
        instruction: 'Place an LDR photoresistor, wire one leg to +5V and the other to UNO R4 A1 (with a pull-down resistor to GND).',
        hint: 'Drag the Photoresistor from Sensors, wire one leg to +5V, and wire the second leg to A1.',
        highlightSockets: ['uno:A1'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'ldr' && b.analogPin === 'A1' && b.valid,
          ),
      },
      {
        id: 'ch6-s3',
        title: 'Add a Protected Night-Lamp LED on D13',
        instruction: 'Wire an LED + 220Ω resistor on D13 to GND, then lower the Ambient Light slider below 40%!',
        hint: 'Click Load Blocks, hit Play, and slide Ambient Light into darkness to watch your lamp turn on.',
        highlightSockets: ['uno:13'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'led' && b.signalPin === 13 && b.grounded && b.hasResistor && !b.reversed,
          ),
      },
    ],
  },
  {
    id: 'ch7-esp32-climate-oled',
    number: 7,
    title: 'ESP32 Climate Station (DHT11 + OLED)',
    boardId: 'esp32-ble',
    difficulty: 'Advanced',
    summary: 'Wire a 3.3V ESP32 DevKit with a DHT11 climate sensor and 128×64 OLED display.',
    starterTitle: 'ESP32 DHT11 + OLED Monitor',
    starterWorkspaceState: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'arduino_forever',
            id: 'ch7_loop',
            x: 42,
            y: 36,
            inputs: {
              DO: {
                block: {
                  type: 'arduino_oled_clear',
                  id: 'ch7_clr',
                  next: {
                    block: {
                      type: 'arduino_oled_text',
                      id: 'ch7_t',
                      fields: { TEXT: 'Temp C: ' },
                      inputs: {
                        VALUE: { block: { type: 'arduino_dht_read', id: 'ch7_dht', fields: { METRIC: 'TEMP', PIN: '7' } } },
                        X: { shadow: { type: 'math_number', id: 'ch7_x', fields: { NUM: 6 } } },
                        Y: { shadow: { type: 'math_number', id: 'ch7_y', fields: { NUM: 16 } } },
                      },
                      next: {
                        block: {
                          type: 'arduino_wait',
                          id: 'ch7_w',
                          inputs: {
                            SECONDS: { shadow: { type: 'math_number', id: 'ch7_wn', fields: { NUM: 0.4 } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
    steps: [
      {
        id: 'ch7-s1',
        title: 'Place & Wire DHT11 on D7',
        instruction: 'Place a DHT11 sensor and wire VCC → 3.3V/5V, DATA → D7 (G19), and GND → GND.',
        hint: 'DHT11 pins left-to-right are VCC, DATA, GND.',
        highlightSockets: ['uno:7', 'uno:GND_BOT'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some(
            (b) => b.kind === 'dht11' && b.dataPin === 7 && b.valid,
          ),
      },
      {
        id: 'ch7-s2',
        title: 'Connect the 128×64 OLED Display over I2C',
        instruction: 'Place an OLED display and wire VCC → power, GND → GND, SDA → SDA (G21), SCL → SCL (G22).',
        hint: 'Hover the 4 front sockets on the OLED dock to see VCC, GND, SCL, and SDA.',
        highlightSockets: ['uno:SDA', 'uno:SCL'],
        verify: ({ solve }) =>
          !solve.hasShortCircuit &&
          Object.values(solve.partBindings).some((b) => b.kind === 'oled' && b.active),
      },
    ],
  },
];

export const COMPLETED_CHALLENGES_STORAGE_KEY = 'tinkerblocks_completed_challenges_v1';
export const SANDBOX_CIRCUIT_STORAGE_KEY = 'tinkerblocks_student_sandbox_v1';

export function loadCompletedChallengeIds(): string[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_CHALLENGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCompletedChallengeIds(ids: string[]): void {
  try {
    window.localStorage.setItem(COMPLETED_CHALLENGES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}
