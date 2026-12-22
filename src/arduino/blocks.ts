import * as Blockly from 'blockly';

const DIGITAL_PINS: [string, string][] = Array.from({ length: 12 }, (_, idx) => {
  const pin = String(idx + 2);
  return [`Pin ${pin}`, pin];
});

const PWM_PINS: [string, string][] = [3, 5, 6, 9, 10, 11].map((p) => [
  `Pin ${p} (~PWM)`,
  String(p),
]);

const ANALOG_PINS: [string, string][] = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((p) => [
  p,
  p,
]);

const MUSICAL_NOTES: [string, string][] = [
  ['C4 (262 Hz)', '262'],
  ['D4 (294 Hz)', '294'],
  ['E4 (330 Hz)', '330'],
  ['F4 (349 Hz)', '349'],
  ['G4 (392 Hz)', '392'],
  ['A4 (440 Hz)', '440'],
  ['B4 (494 Hz)', '494'],
];

const RGB_COLORS: [string, string][] = [
  ['Red (#FF0000)', '#FF0000'],
  ['Green (#00FF00)', '#00FF00'],
  ['Blue (#0066FF)', '#0066FF'],
  ['Yellow (#FFD000)', '#FFD000'],
  ['Cyan (#00E5FF)', '#00E5FF'],
  ['Magenta (#D946EF)', '#D946EF'],
  ['Orange (#FF6B00)', '#FF6B00'],
  ['White (#FFFFFF)', '#FFFFFF'],
  ['Off (#000000)', '#000000'],
];

let blocksRegistered = false;

export function registerArduinoBlocks(): void {
  if (blocksRegistered) return;
  blocksRegistered = true;

  Blockly.defineBlocksWithJsonArray([
    // 1. Basics
    {
      type: 'arduino_on_start',
      message0: 'On Start (setup) %1 %2',
      args0: [
        { type: 'input_dummy' },
        { type: 'input_statement', name: 'DO' },
      ],
      colour: '#F59E0B',
      tooltip: 'Runs once when the Arduino powers on or resets.',
      helpUrl: '',
    },
    {
      type: 'arduino_forever',
      message0: 'Forever (loop) %1 %2',
      args0: [
        { type: 'input_dummy' },
        { type: 'input_statement', name: 'DO' },
      ],
      colour: '#F59E0B',
      tooltip: 'Repeats your Arduino instructions forever.',
      helpUrl: '',
    },

    // 2. Pins & LEDs
    {
      type: 'arduino_led_digital',
      message0: 'Turn LED on %1 %2',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
        {
          type: 'field_dropdown',
          name: 'STATE',
          options: [
            ['HIGH (ON)', 'HIGH'],
            ['LOW (OFF)', 'LOW'],
          ],
        },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0284C7',
      tooltip: 'Turns a digital pin ON (5V HIGH) or OFF (0V LOW).',
      helpUrl: '',
    },
    {
      type: 'arduino_pwm_write',
      message0: 'Set PWM %1 to %2',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: PWM_PINS },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0284C7',
      tooltip: 'Sets brightness or speed (0 to 255) on a PWM pin.',
      helpUrl: '',
    },

    // 3. Inputs & Sensors
    {
      type: 'arduino_button_pressed',
      message0: 'Read Pushbutton on %1 Pressed?',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS }],
      output: 'Boolean',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Returns true when a pushbutton connected to the pin is pressed.',
      helpUrl: '',
    },
    {
      type: 'arduino_analog_read',
      message0: 'Read Analog Pin %1 (0–1023)',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: ANALOG_PINS }],
      output: 'Number',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Reads analog voltage (0 to 1023) from pins A0–A5.',
      helpUrl: '',
    },
    {
      type: 'arduino_ultrasonic_read',
      message0: 'Read Ultrasonic Distance (cm)  Trig %1  Echo %2',
      args0: [
        { type: 'field_dropdown', name: 'TRIG', options: DIGITAL_PINS },
        { type: 'field_dropdown', name: 'ECHO', options: DIGITAL_PINS },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Measures distance in centimeters using an HC-SR04 ultrasonic sensor.',
      helpUrl: '',
    },

    // 4. Sound & Buzzer
    {
      type: 'arduino_buzzer_note',
      message0: 'Play Musical Note %1 on %2 for %3 sec',
      args0: [
        { type: 'field_dropdown', name: 'NOTE', options: MUSICAL_NOTES },
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
        { type: 'input_value', name: 'DURATION', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#8B5CF6',
      tooltip: 'Plays a musical note (C4–B4) on a piezo buzzer for the chosen duration.',
      helpUrl: '',
    },
    {
      type: 'arduino_buzzer_tone_continuous',
      message0: 'Play Tone %1 Hz on %2',
      args0: [
        { type: 'input_value', name: 'FREQ', check: 'Number' },
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#8B5CF6',
      tooltip: 'Starts playing a continuous frequency tone (Hz) on the pin.',
      helpUrl: '',
    },
    {
      type: 'arduino_buzzer_tone',
      message0: 'Play Buzzer on %1 at %2 Hz for %3 s',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
        { type: 'input_value', name: 'FREQ', check: 'Number' },
        { type: 'input_value', name: 'DURATION', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#8B5CF6',
      tooltip: 'Plays a tone on a piezo buzzer for a duration.',
      helpUrl: '',
    },
    {
      type: 'arduino_buzzer_stop',
      message0: 'Stop Tone on %1',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS }],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#8B5CF6',
      tooltip: 'Stops any tone currently playing on the pin (noTone).',
      helpUrl: '',
    },

    // 5. Motors & RGB
    {
      type: 'arduino_rgb_led',
      message0: 'Set RGB LED  R %1  G %2  B %3  to %4',
      args0: [
        { type: 'field_dropdown', name: 'R_PIN', options: PWM_PINS },
        { type: 'field_dropdown', name: 'G_PIN', options: PWM_PINS },
        { type: 'field_dropdown', name: 'B_PIN', options: PWM_PINS },
        { type: 'field_dropdown', name: 'COLOR', options: RGB_COLORS },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EC4899',
      tooltip: 'Lights an RGB LED connected to three PWM pins in the chosen color.',
      helpUrl: '',
    },
    {
      type: 'arduino_dc_motor',
      message0: 'Set DC Motor  Dir %1  PWM %2  %3  Speed %4',
      args0: [
        { type: 'field_dropdown', name: 'DIR_PIN', options: DIGITAL_PINS },
        { type: 'field_dropdown', name: 'PWM_PIN', options: PWM_PINS },
        {
          type: 'field_dropdown',
          name: 'DIRECTION',
          options: [
            ['Forward', 'FORWARD'],
            ['Backward', 'BACKWARD'],
          ],
        },
        { type: 'input_value', name: 'SPEED', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EC4899',
      tooltip: 'Drives a DC motor Forward or Backward at speed 0–255.',
      helpUrl: '',
    },
    {
      type: 'arduino_servo_move',
      message0: 'Move Servo on %1 to Angle %2 °',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
        { type: 'input_value', name: 'ANGLE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EC4899',
      tooltip: 'Rotates a servo motor to an angle between 0 and 180 degrees.',
      helpUrl: '',
    },

    // 6. Control
    {
      type: 'arduino_wait',
      message0: 'Wait %1 seconds',
      args0: [{ type: 'input_value', name: 'SECONDS', check: 'Number' }],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EA580C',
      tooltip: 'Pauses the program for the given number of seconds.',
      helpUrl: '',
    },
    {
      type: 'arduino_repeat',
      message0: 'Repeat %1 times %2 %3',
      args0: [
        { type: 'input_value', name: 'TIMES', check: 'Number' },
        { type: 'input_dummy' },
        { type: 'input_statement', name: 'DO' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EA580C',
      tooltip: 'Repeats the blocks inside a specific number of times.',
      helpUrl: '',
    },
    {
      type: 'arduino_if_else',
      message0: 'If %1 then %2 else %3',
      args0: [
        { type: 'input_value', name: 'CONDITION', check: 'Boolean' },
        { type: 'input_statement', name: 'THEN' },
        { type: 'input_statement', name: 'ELSE' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EA580C',
      tooltip: 'Runs the first branch if true, otherwise runs the else branch.',
      helpUrl: '',
    },

    // 7. Logic & Math
    {
      type: 'arduino_compare',
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'LEFT', check: 'Number' },
        {
          type: 'field_dropdown',
          name: 'OP',
          options: [
            ['=', 'EQ'],
            ['≠', 'NEQ'],
            ['<', 'LT'],
            ['>', 'GT'],
            ['≤', 'LTE'],
            ['≥', 'GTE'],
          ],
        },
        { type: 'input_value', name: 'RIGHT', check: 'Number' },
      ],
      output: 'Boolean',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Compares two numbers (=, ≠, <, >, ≤, ≥).',
      helpUrl: '',
    },
    {
      type: 'arduino_logic_op',
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'LEFT', check: 'Boolean' },
        {
          type: 'field_dropdown',
          name: 'OP',
          options: [
            ['AND', 'AND'],
            ['OR', 'OR'],
          ],
        },
        { type: 'input_value', name: 'RIGHT', check: 'Boolean' },
      ],
      output: 'Boolean',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Combines two true/false conditions with AND or OR.',
      helpUrl: '',
    },
    {
      type: 'arduino_logic_not',
      message0: 'NOT %1',
      args0: [{ type: 'input_value', name: 'OPERAND', check: 'Boolean' }],
      output: 'Boolean',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Flips true to false, or false to true.',
      helpUrl: '',
    },
    {
      type: 'arduino_math_op',
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'LEFT', check: 'Number' },
        {
          type: 'field_dropdown',
          name: 'OP',
          options: [
            ['+', 'ADD'],
            ['-', 'SUB'],
            ['×', 'MUL'],
            ['÷', 'DIV'],
          ],
        },
        { type: 'input_value', name: 'RIGHT', check: 'Number' },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Adds, subtracts, multiplies, or divides two numbers.',
      helpUrl: '',
    },
    {
      type: 'arduino_map_range',
      message0: 'Map %1 from %2–%3 to %4–%5',
      args0: [
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        { type: 'field_number', name: 'FROM_LOW', value: 0 },
        { type: 'field_number', name: 'FROM_HIGH', value: 1023 },
        { type: 'field_number', name: 'TO_LOW', value: 0 },
        { type: 'field_number', name: 'TO_HIGH', value: 180 },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Scales a number from one range (like 0–1023) to another (like 0–180).',
      helpUrl: '',
    },
    {
      type: 'arduino_map_analog',
      message0: 'Map %1 (0–1023) to 0–%2',
      args0: [
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        { type: 'field_number', name: 'MAX_OUT', value: 180, min: 1, max: 1023 },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Scales a 0–1023 analog reading to 0–180 or 0–255.',
      helpUrl: '',
    },
    {
      type: 'arduino_random',
      message0: 'Random %1 to %2',
      args0: [
        { type: 'input_value', name: 'MIN', check: 'Number' },
        { type: 'input_value', name: 'MAX', check: 'Number' },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Picks a random whole number between min and max.',
      helpUrl: '',
    },

    // 8. Variables & Serial
    {
      type: 'arduino_var_set',
      message0: 'Set %1 to %2',
      args0: [
        { type: 'field_input', name: 'VAR', text: 'counter' },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#E11D48',
      tooltip: 'Stores a number in a custom variable.',
      helpUrl: '',
    },
    {
      type: 'arduino_var_change',
      message0: 'Change %1 by %2',
      args0: [
        { type: 'field_input', name: 'VAR', text: 'counter' },
        { type: 'input_value', name: 'DELTA', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#E11D48',
      tooltip: 'Adds or subtracts a number from a custom variable.',
      helpUrl: '',
    },
    {
      type: 'arduino_var_get',
      message0: 'Get %1',
      args0: [{ type: 'field_input', name: 'VAR', text: 'counter' }],
      output: 'Number',
      inputsInline: true,
      colour: '#E11D48',
      tooltip: 'Reads the current value stored in a custom variable.',
      helpUrl: '',
    },
    {
      type: 'arduino_serial_print',
      message0: 'Serial Print Line %1 : %2',
      args0: [
        { type: 'field_input', name: 'LABEL', text: 'Value' },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#E11D48',
      tooltip: 'Prints a value to the Serial Monitor (Serial.println).',
      helpUrl: '',
    },

    // 9. New Pins & LED Helpers
    {
      type: 'arduino_led_blink',
      message0: 'Blink LED on %1  %2 times  every %3 sec',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
        { type: 'input_value', name: 'TIMES', check: 'Number' },
        { type: 'input_value', name: 'INTERVAL', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0284C7',
      tooltip: 'Blinks an LED on and off smoothly for a chosen count and interval.',
      helpUrl: '',
    },
    {
      type: 'arduino_led_fade',
      message0: 'Fade PWM %1  from %2 to %3  over %4 sec',
      args0: [
        { type: 'field_dropdown', name: 'PIN', options: PWM_PINS },
        { type: 'input_value', name: 'FROM', check: 'Number' },
        { type: 'input_value', name: 'TO', check: 'Number' },
        { type: 'input_value', name: 'DURATION', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0284C7',
      tooltip: 'Smoothly fades a PWM LED brightness between two values.',
      helpUrl: '',
    },

    // 10. New Sensors & Switches
    {
      type: 'arduino_ldr_read',
      message0: 'Read Light Sensor (LDR) %1 (0–100%)',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: ANALOG_PINS }],
      output: 'Number',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Reads ambient brightness percentage (0–100%) from a photoresistor.',
      helpUrl: '',
    },
    {
      type: 'arduino_dht_read',
      message0: 'Read DHT11 %1 on %2',
      args0: [
        {
          type: 'field_dropdown',
          name: 'METRIC',
          options: [
            ['Temperature (°C)', 'TEMP'],
            ['Humidity (%)', 'HUMIDITY'],
          ],
        },
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Reads temperature (°C) or relative humidity (%) from a DHT11 sensor.',
      helpUrl: '',
    },
    {
      type: 'arduino_slideswitch_on',
      message0: 'Slide Switch on %1 is ON?',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS }],
      output: 'Boolean',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Returns true when the slide switch connected to the pin is flipped ON.',
      helpUrl: '',
    },
    {
      type: 'arduino_button_debounced',
      message0: 'Debounced Button on %1 Pressed?',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS }],
      output: 'Boolean',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Reads a pushbutton with 30ms hardware bounce filtering.',
      helpUrl: '',
    },
    {
      type: 'arduino_button_edge',
      message0: 'Button on %1 Newly Pressed? (Edge)',
      args0: [{ type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS }],
      output: 'Boolean',
      inputsInline: true,
      colour: '#059669',
      tooltip: 'Returns true only once on the moment the button transitions from released to pressed.',
      helpUrl: '',
    },

    // 11. Melody Preset Helper
    {
      type: 'arduino_buzzer_melody',
      message0: 'Play Melody %1 on %2',
      args0: [
        {
          type: 'field_dropdown',
          name: 'PRESET',
          options: [
            ['Victory Fanfare', 'VICTORY'],
            ['Alert Alarm', 'ALARM'],
            ['Police Siren', 'SIREN'],
            ['Twinkle Star', 'TWINKLE'],
            ['Double Beep', 'BEEP'],
          ],
        },
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#8B5CF6',
      tooltip: 'Plays a built-in musical melody preset on the piezo buzzer.',
      helpUrl: '',
    },

    // 12. Displays (16x2 LCD, 128x64 OLED, 7-Segment)
    {
      type: 'arduino_lcd_clear',
      message0: 'LCD 16×2 Clear Screen',
      previousStatement: null,
      nextStatement: null,
      colour: '#0891B2',
      tooltip: 'Clears both rows of the 16×2 I2C LCD display.',
      helpUrl: '',
    },
    {
      type: 'arduino_lcd_print',
      message0: 'LCD Print %1  Val %2  Row %3 Col %4',
      args0: [
        { type: 'field_input', name: 'TEXT', text: 'Temp:' },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        {
          type: 'field_dropdown',
          name: 'ROW',
          options: [
            ['Row 0 (Top)', '0'],
            ['Row 1 (Bottom)', '1'],
          ],
        },
        { type: 'field_number', name: 'COL', value: 0, min: 0, max: 15 },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0891B2',
      tooltip: 'Prints text and optional numeric value onto the 16×2 I2C LCD screen.',
      helpUrl: '',
    },
    {
      type: 'arduino_oled_clear',
      message0: 'OLED 128×64 Clear Display',
      previousStatement: null,
      nextStatement: null,
      colour: '#0891B2',
      tooltip: 'Clears the 128×64 SSD1306 OLED mini display.',
      helpUrl: '',
    },
    {
      type: 'arduino_oled_text',
      message0: 'OLED Text %1  Val %2  X %3 Y %4',
      args0: [
        { type: 'field_input', name: 'TEXT', text: 'Lux:' },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        { type: 'input_value', name: 'X', check: 'Number' },
        { type: 'input_value', name: 'Y', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0891B2',
      tooltip: 'Draws crisp text at pixel coordinates (X, Y) on the OLED mini display.',
      helpUrl: '',
    },
    {
      type: 'arduino_oled_shape',
      message0: 'OLED Draw %1  at X %2 Y %3  Size %4',
      args0: [
        {
          type: 'field_dropdown',
          name: 'SHAPE',
          options: [
            ['Progress Bar (%)', 'BAR'],
            ['Rectangle', 'RECT'],
            ['Circle', 'CIRCLE'],
          ],
        },
        { type: 'input_value', name: 'X', check: 'Number' },
        { type: 'input_value', name: 'Y', check: 'Number' },
        { type: 'input_value', name: 'SIZE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0891B2',
      tooltip: 'Draws a progress bar, rectangle, or circle on the 128×64 OLED display.',
      helpUrl: '',
    },
    {
      type: 'arduino_sevenseg_digit',
      message0: '7-Segment Show Digit %1 on %2',
      args0: [
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        { type: 'field_dropdown', name: 'PIN', options: DIGITAL_PINS },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#0891B2',
      tooltip: 'Displays a digit (0–9, or -1 to blank) on the 7-segment LED display.',
      helpUrl: '',
    },

    // 13. Control Extras (While, Wait Until, Millis)
    {
      type: 'arduino_while',
      message0: 'While %1 do %2 %3',
      args0: [
        { type: 'input_value', name: 'CONDITION', check: 'Boolean' },
        { type: 'input_dummy' },
        { type: 'input_statement', name: 'DO' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EA580C',
      tooltip: 'Repeats the enclosed blocks while the condition stays true.',
      helpUrl: '',
    },
    {
      type: 'arduino_wait_until',
      message0: 'Wait Until %1',
      args0: [{ type: 'input_value', name: 'CONDITION', check: 'Boolean' }],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#EA580C',
      tooltip: 'Pauses execution until the condition becomes true.',
      helpUrl: '',
    },
    {
      type: 'arduino_millis',
      message0: 'Elapsed Time (ms)',
      output: 'Number',
      colour: '#EA580C',
      tooltip: 'Returns milliseconds since the program started (millis()).',
      helpUrl: '',
    },

    // 14. Math Extras (Constrain, Abs, Modulo)
    {
      type: 'arduino_constrain',
      message0: 'Constrain %1 between %2 and %3',
      args0: [
        { type: 'input_value', name: 'VALUE', check: 'Number' },
        { type: 'input_value', name: 'MIN', check: 'Number' },
        { type: 'input_value', name: 'MAX', check: 'Number' },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Clamps a number so it never goes below min or above max.',
      helpUrl: '',
    },
    {
      type: 'arduino_math_abs',
      message0: 'Abs %1',
      args0: [{ type: 'input_value', name: 'VALUE', check: 'Number' }],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Returns the positive absolute value of a number.',
      helpUrl: '',
    },
    {
      type: 'arduino_math_mod',
      message0: 'Remainder %1 % %2',
      args0: [
        { type: 'input_value', name: 'LEFT', check: 'Number' },
        { type: 'input_value', name: 'RIGHT', check: 'Number' },
      ],
      output: 'Number',
      inputsInline: true,
      colour: '#0D9488',
      tooltip: 'Returns the integer remainder (modulo) of dividing two numbers.',
      helpUrl: '',
    },

    // 15. Custom Functions
    {
      type: 'arduino_fn_define',
      message0: 'Define Function %1 %2 %3',
      args0: [
        { type: 'field_input', name: 'NAME', text: 'blinkAlert' },
        { type: 'input_dummy' },
        { type: 'input_statement', name: 'DO' },
      ],
      colour: '#4F46E5',
      tooltip: 'Defines a reusable custom Arduino void function you can call from anywhere.',
      helpUrl: '',
    },
    {
      type: 'arduino_fn_call',
      message0: 'Call Function %1',
      args0: [{ type: 'field_input', name: 'NAME', text: 'blinkAlert' }],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#4F46E5',
      tooltip: 'Runs your named custom function.',
      helpUrl: '',
    },
  ]);
}

export type ToolboxCategoryId =
  | 'basics'
  | 'pins'
  | 'inputs'
  | 'displays'
  | 'sound'
  | 'motors'
  | 'control'
  | 'logic'
  | 'variables'
  | 'functions';

export interface ToolboxBlockItem {
  categoryId: ToolboxCategoryId;
  title: string;
  keywords: string[];
  blockJson: Record<string, unknown>;
}

export interface ToolboxCategoryMeta {
  id: ToolboxCategoryId;
  name: string;
  colour: string;
  softBg: string;
  borderHex: string;
}

export const TOOLBOX_CATEGORIES: ToolboxCategoryMeta[] = [
  {
    id: 'basics',
    name: 'Basics',
    colour: '#D97706',
    softBg: '#FEF3C7',
    borderHex: '#F59E0B',
  },
  {
    id: 'pins',
    name: 'Pins & LEDs',
    colour: '#0284C7',
    softBg: '#E0F2FE',
    borderHex: '#38BDF8',
  },
  {
    id: 'inputs',
    name: 'Inputs & Sensors',
    colour: '#059669',
    softBg: '#D1FAE5',
    borderHex: '#10B981',
  },
  {
    id: 'displays',
    name: 'Displays',
    colour: '#0891B2',
    softBg: '#CFFAFE',
    borderHex: '#22D3EE',
  },
  {
    id: 'sound',
    name: 'Sound & Buzzer',
    colour: '#7C3AED',
    softBg: '#EDE9FE',
    borderHex: '#8B5CF6',
  },
  {
    id: 'motors',
    name: 'Motors & RGB',
    colour: '#DB2777',
    softBg: '#FCE7F3',
    borderHex: '#EC4899',
  },
  {
    id: 'control',
    name: 'Control',
    colour: '#EA580C',
    softBg: '#FFEDD5',
    borderHex: '#F97316',
  },
  {
    id: 'logic',
    name: 'Logic & Math',
    colour: '#0D9488',
    softBg: '#CCFBF1',
    borderHex: '#14B8A6',
  },
  {
    id: 'variables',
    name: 'Variables & Serial',
    colour: '#E11D48',
    softBg: '#FFE4E6',
    borderHex: '#F43F5E',
  },
  {
    id: 'functions',
    name: 'Functions',
    colour: '#4F46E5',
    softBg: '#E0E7FF',
    borderHex: '#6366F1',
  },
];

export const TOOLBOX_BLOCKS: ToolboxBlockItem[] = [
  // Basics
  {
    categoryId: 'basics',
    title: 'On Start (setup)',
    keywords: ['start', 'setup', 'begin', 'init', 'boot', 'basics'],
    blockJson: { kind: 'block', type: 'arduino_on_start' },
  },
  {
    categoryId: 'basics',
    title: 'Forever (loop)',
    keywords: ['forever', 'loop', 'always', 'basics'],
    blockJson: { kind: 'block', type: 'arduino_forever' },
  },

  // Pins & LEDs
  {
    categoryId: 'pins',
    title: 'Turn LED on Pin',
    keywords: ['led', 'light', 'digital', 'pin', 'high', 'low', 'blink'],
    blockJson: {
      kind: 'block',
      type: 'arduino_led_digital',
      fields: { PIN: '13', STATE: 'HIGH' },
    },
  },
  {
    categoryId: 'pins',
    title: 'Set PWM Pin',
    keywords: ['pwm', 'dim', 'brightness', 'fade', 'analogwrite', 'led'],
    blockJson: {
      kind: 'block',
      type: 'arduino_pwm_write',
      fields: { PIN: '9' },
      inputs: {
        VALUE: {
          shadow: { type: 'math_number', fields: { NUM: 128 } },
        },
      },
    },
  },

  // Inputs & Sensors
  {
    categoryId: 'inputs',
    title: 'Read Pushbutton on Pin',
    keywords: ['button', 'pushbutton', 'switch', 'press', 'input', 'digitalread'],
    blockJson: {
      kind: 'block',
      type: 'arduino_button_pressed',
      fields: { PIN: '2' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Read Analog Pin (A0–A5)',
    keywords: ['analog', 'potentiometer', 'knob', 'dial', 'light', 'sensor', 'a0', 'a5'],
    blockJson: {
      kind: 'block',
      type: 'arduino_analog_read',
      fields: { PIN: 'A0' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Read Ultrasonic Distance',
    keywords: ['ultrasonic', 'distance', 'sonar', 'hc-sr04', 'sensor', 'cm', 'trig', 'echo'],
    blockJson: {
      kind: 'block',
      type: 'arduino_ultrasonic_read',
      fields: { TRIG: '9', ECHO: '10' },
    },
  },

  // Sound & Buzzer
  {
    categoryId: 'sound',
    title: 'Play Musical Note (C4–B4)',
    keywords: ['note', 'music', 'c4', 'd4', 'e4', 'f4', 'g4', 'a4', 'b4', 'buzzer', 'song'],
    blockJson: {
      kind: 'block',
      type: 'arduino_buzzer_note',
      fields: { NOTE: '262', PIN: '8' },
      inputs: {
        DURATION: {
          shadow: { type: 'math_number', fields: { NUM: 0.5 } },
        },
      },
    },
  },
  {
    categoryId: 'sound',
    title: 'Play Tone (Hz)',
    keywords: ['tone', 'frequency', 'hz', 'buzzer', 'piezo', 'sound', 'theremin'],
    blockJson: {
      kind: 'block',
      type: 'arduino_buzzer_tone_continuous',
      fields: { PIN: '8' },
      inputs: {
        FREQ: {
          shadow: { type: 'math_number', fields: { NUM: 440 } },
        },
      },
    },
  },
  {
    categoryId: 'sound',
    title: 'Stop Tone',
    keywords: ['stop', 'notone', 'mute', 'silence', 'buzzer', 'sound'],
    blockJson: {
      kind: 'block',
      type: 'arduino_buzzer_stop',
      fields: { PIN: '8' },
    },
  },

  // Motors & RGB
  {
    categoryId: 'motors',
    title: 'Set RGB LED Color',
    keywords: ['rgb', 'color', 'led', 'red', 'green', 'blue', 'rainbow'],
    blockJson: {
      kind: 'block',
      type: 'arduino_rgb_led',
      fields: { R_PIN: '9', G_PIN: '10', B_PIN: '11', COLOR: '#00E5FF' },
    },
  },
  {
    categoryId: 'motors',
    title: 'Set DC Motor Speed',
    keywords: ['dc', 'motor', 'wheel', 'drive', 'forward', 'backward', 'speed', 'robot'],
    blockJson: {
      kind: 'block',
      type: 'arduino_dc_motor',
      fields: { DIR_PIN: '4', PWM_PIN: '5', DIRECTION: 'FORWARD' },
      inputs: {
        SPEED: {
          shadow: { type: 'math_number', fields: { NUM: 200 } },
        },
      },
    },
  },
  {
    categoryId: 'motors',
    title: 'Move Servo on Pin',
    keywords: ['servo', 'motor', 'angle', 'rotate', 'gate', 'degrees'],
    blockJson: {
      kind: 'block',
      type: 'arduino_servo_move',
      fields: { PIN: '6' },
      inputs: {
        ANGLE: {
          shadow: { type: 'math_number', fields: { NUM: 90 } },
        },
      },
    },
  },

  // Control
  {
    categoryId: 'control',
    title: 'Wait seconds',
    keywords: ['wait', 'delay', 'pause', 'sleep', 'seconds', 'time'],
    blockJson: {
      kind: 'block',
      type: 'arduino_wait',
      inputs: {
        SECONDS: {
          shadow: { type: 'math_number', fields: { NUM: 1 } },
        },
      },
    },
  },
  {
    categoryId: 'control',
    title: 'Repeat times',
    keywords: ['repeat', 'for', 'loop', 'times', 'count'],
    blockJson: {
      kind: 'block',
      type: 'arduino_repeat',
      inputs: {
        TIMES: {
          shadow: { type: 'math_number', fields: { NUM: 5 } },
        },
      },
    },
  },
  {
    categoryId: 'control',
    title: 'If / Else',
    keywords: ['if', 'else', 'condition', 'branch', 'decision'],
    blockJson: {
      kind: 'block',
      type: 'arduino_if_else',
      inputs: {
        CONDITION: {
          block: {
            type: 'arduino_compare',
            fields: { OP: 'LT' },
            inputs: {
              LEFT: {
                block: {
                  type: 'arduino_ultrasonic_read',
                  fields: { TRIG: '9', ECHO: '10' },
                },
              },
              RIGHT: {
                shadow: { type: 'math_number', fields: { NUM: 20 } },
              },
            },
          },
        },
      },
    },
  },

  // Logic & Math
  {
    categoryId: 'logic',
    title: 'Compare (=, !=, <, >)',
    keywords: ['compare', 'equal', 'less', 'greater', 'logic', 'threshold'],
    blockJson: {
      kind: 'block',
      type: 'arduino_compare',
      fields: { OP: 'LT' },
      inputs: {
        RIGHT: {
          shadow: { type: 'math_number', fields: { NUM: 20 } },
        },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'AND / OR',
    keywords: ['and', 'or', 'boolean', 'logic', 'both', 'either'],
    blockJson: {
      kind: 'block',
      type: 'arduino_logic_op',
      fields: { OP: 'AND' },
    },
  },
  {
    categoryId: 'logic',
    title: 'NOT',
    keywords: ['not', 'invert', 'boolean', 'logic'],
    blockJson: {
      kind: 'block',
      type: 'arduino_logic_not',
    },
  },
  {
    categoryId: 'logic',
    title: 'Math (+, -, *, /)',
    keywords: ['math', 'add', 'subtract', 'multiply', 'divide', 'calculate'],
    blockJson: {
      kind: 'block',
      type: 'arduino_math_op',
      fields: { OP: 'ADD' },
      inputs: {
        LEFT: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
        RIGHT: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'Map (0–1023 to 0–180)',
    keywords: ['map', 'scale', 'range', 'convert', 'servo', 'analog', 'potentiometer'],
    blockJson: {
      kind: 'block',
      type: 'arduino_map_range',
      fields: { FROM_LOW: 0, FROM_HIGH: 1023, TO_LOW: 0, TO_HIGH: 180 },
      inputs: {
        VALUE: {
          block: { type: 'arduino_analog_read', fields: { PIN: 'A0' } },
        },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'Random min to max',
    keywords: ['random', 'dice', 'luck', 'number', 'chance'],
    blockJson: {
      kind: 'block',
      type: 'arduino_random',
      inputs: {
        MIN: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
        MAX: { shadow: { type: 'math_number', fields: { NUM: 10 } } },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'Number',
    keywords: ['number', 'value', 'math', 'constant'],
    blockJson: {
      kind: 'block',
      type: 'math_number',
      fields: { NUM: 10 },
    },
  },

  // Variables & Serial
  {
    categoryId: 'variables',
    title: 'Set Variable',
    keywords: ['variable', 'set', 'store', 'assign', 'counter'],
    blockJson: {
      kind: 'block',
      type: 'arduino_var_set',
      fields: { VAR: 'counter' },
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
      },
    },
  },
  {
    categoryId: 'variables',
    title: 'Change Variable by',
    keywords: ['variable', 'change', 'increment', 'add', 'counter'],
    blockJson: {
      kind: 'block',
      type: 'arduino_var_change',
      fields: { VAR: 'counter' },
      inputs: {
        DELTA: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
      },
    },
  },
  {
    categoryId: 'variables',
    title: 'Get Variable',
    keywords: ['variable', 'get', 'read', 'counter'],
    blockJson: {
      kind: 'block',
      type: 'arduino_var_get',
      fields: { VAR: 'counter' },
    },
  },
  {
    categoryId: 'variables',
    title: 'Serial Print Line',
    keywords: ['serial', 'println', 'print', 'monitor', 'log', 'debug'],
    blockJson: {
      kind: 'block',
      type: 'arduino_serial_print',
      fields: { LABEL: 'Value' },
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
      },
    },
  },

  // New LED Helpers (Pins & LEDs)
  {
    categoryId: 'pins',
    title: 'Blink LED (Times & Interval)',
    keywords: ['blink', 'flash', 'led', 'pin', 'helper'],
    blockJson: {
      kind: 'block',
      type: 'arduino_led_blink',
      fields: { PIN: '13' },
      inputs: {
        TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } },
        INTERVAL: { shadow: { type: 'math_number', fields: { NUM: 0.3 } } },
      },
    },
  },
  {
    categoryId: 'pins',
    title: 'Fade PWM LED Smoothly',
    keywords: ['fade', 'pwm', 'dim', 'breathe', 'led', 'brightness'],
    blockJson: {
      kind: 'block',
      type: 'arduino_led_fade',
      fields: { PIN: '9' },
      inputs: {
        FROM: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
        TO: { shadow: { type: 'math_number', fields: { NUM: 255 } } },
        DURATION: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
      },
    },
  },

  // New Inputs & Sensors
  {
    categoryId: 'inputs',
    title: 'Read Light Sensor (LDR)',
    keywords: ['ldr', 'light', 'photoresistor', 'lux', 'brightness', 'sensor', 'night'],
    blockJson: {
      kind: 'block',
      type: 'arduino_ldr_read',
      fields: { PIN: 'A1' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Read DHT11 Temp / Humidity',
    keywords: ['dht11', 'temperature', 'humidity', 'climate', 'weather', 'sensor', 'celsius'],
    blockJson: {
      kind: 'block',
      type: 'arduino_dht_read',
      fields: { METRIC: 'TEMP', PIN: '7' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Read Slide Switch ON?',
    keywords: ['slide', 'switch', 'toggle', 'input', 'on', 'off'],
    blockJson: {
      kind: 'block',
      type: 'arduino_slideswitch_on',
      fields: { PIN: '3' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Debounced Button Pressed?',
    keywords: ['button', 'debounce', 'filter', 'clean', 'press'],
    blockJson: {
      kind: 'block',
      type: 'arduino_button_debounced',
      fields: { PIN: '2' },
    },
  },
  {
    categoryId: 'inputs',
    title: 'Button Newly Pressed? (Edge)',
    keywords: ['button', 'edge', 'trigger', 'click', 'rising', 'once'],
    blockJson: {
      kind: 'block',
      type: 'arduino_button_edge',
      fields: { PIN: '2' },
    },
  },

  // Displays Category
  {
    categoryId: 'displays',
    title: 'LCD 16×2 Print',
    keywords: ['lcd', '16x2', 'i2c', 'screen', 'display', 'text', 'print'],
    blockJson: {
      kind: 'block',
      type: 'arduino_lcd_print',
      fields: { TEXT: 'Temp: ', ROW: '0', COL: 0 },
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 24 } } },
      },
    },
  },
  {
    categoryId: 'displays',
    title: 'LCD 16×2 Clear',
    keywords: ['lcd', 'clear', 'erase', 'screen', 'display'],
    blockJson: {
      kind: 'block',
      type: 'arduino_lcd_clear',
    },
  },
  {
    categoryId: 'displays',
    title: 'OLED 128×64 Print Text',
    keywords: ['oled', 'ssd1306', 'screen', 'display', 'text', 'mini'],
    blockJson: {
      kind: 'block',
      type: 'arduino_oled_text',
      fields: { TEXT: 'Lux: ' },
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 75 } } },
        X: { shadow: { type: 'math_number', fields: { NUM: 6 } } },
        Y: { shadow: { type: 'math_number', fields: { NUM: 16 } } },
      },
    },
  },
  {
    categoryId: 'displays',
    title: 'OLED Draw Bar / Shape',
    keywords: ['oled', 'draw', 'bar', 'progress', 'rect', 'circle', 'shape'],
    blockJson: {
      kind: 'block',
      type: 'arduino_oled_shape',
      fields: { SHAPE: 'BAR' },
      inputs: {
        X: { shadow: { type: 'math_number', fields: { NUM: 8 } } },
        Y: { shadow: { type: 'math_number', fields: { NUM: 40 } } },
        SIZE: { shadow: { type: 'math_number', fields: { NUM: 70 } } },
      },
    },
  },
  {
    categoryId: 'displays',
    title: 'OLED 128×64 Clear',
    keywords: ['oled', 'clear', 'display', 'screen'],
    blockJson: {
      kind: 'block',
      type: 'arduino_oled_clear',
    },
  },
  {
    categoryId: 'displays',
    title: '7-Segment Show Digit',
    keywords: ['7-segment', 'seven', 'segment', 'digit', 'number', 'display', 'counter'],
    blockJson: {
      kind: 'block',
      type: 'arduino_sevenseg_digit',
      fields: { PIN: '12' },
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 7 } } },
      },
    },
  },

  // Sound Melody Preset
  {
    categoryId: 'sound',
    title: 'Play Melody Preset',
    keywords: ['melody', 'song', 'victory', 'alarm', 'siren', 'twinkle', 'buzzer', 'preset'],
    blockJson: {
      kind: 'block',
      type: 'arduino_buzzer_melody',
      fields: { PRESET: 'VICTORY', PIN: '8' },
    },
  },

  // Control Extras
  {
    categoryId: 'control',
    title: 'While condition do',
    keywords: ['while', 'loop', 'condition', 'repeat', 'control'],
    blockJson: {
      kind: 'block',
      type: 'arduino_while',
    },
  },
  {
    categoryId: 'control',
    title: 'Wait Until condition',
    keywords: ['wait', 'until', 'pause', 'trigger', 'control'],
    blockJson: {
      kind: 'block',
      type: 'arduino_wait_until',
    },
  },
  {
    categoryId: 'control',
    title: 'Elapsed Time (millis)',
    keywords: ['millis', 'timer', 'clock', 'time', 'elapsed', 'stopwatch'],
    blockJson: {
      kind: 'block',
      type: 'arduino_millis',
    },
  },

  // Logic & Math Extras
  {
    categoryId: 'logic',
    title: 'Constrain (clamp value)',
    keywords: ['constrain', 'clamp', 'limit', 'range', 'math'],
    blockJson: {
      kind: 'block',
      type: 'arduino_constrain',
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: 50 } } },
        MIN: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
        MAX: { shadow: { type: 'math_number', fields: { NUM: 100 } } },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'Absolute Value (abs)',
    keywords: ['abs', 'absolute', 'positive', 'math'],
    blockJson: {
      kind: 'block',
      type: 'arduino_math_abs',
      inputs: {
        VALUE: { shadow: { type: 'math_number', fields: { NUM: -5 } } },
      },
    },
  },
  {
    categoryId: 'logic',
    title: 'Remainder (modulo %)',
    keywords: ['modulo', 'remainder', 'mod', 'percent', 'even', 'odd', 'math'],
    blockJson: {
      kind: 'block',
      type: 'arduino_math_mod',
      inputs: {
        LEFT: { shadow: { type: 'math_number', fields: { NUM: 10 } } },
        RIGHT: { shadow: { type: 'math_number', fields: { NUM: 3 } } },
      },
    },
  },

  // Custom Functions Category
  {
    categoryId: 'functions',
    title: 'Define Function',
    keywords: ['function', 'define', 'procedure', 'void', 'subroutine', 'reusable'],
    blockJson: {
      kind: 'block',
      type: 'arduino_fn_define',
      fields: { NAME: 'blinkAlert' },
    },
  },
  {
    categoryId: 'functions',
    title: 'Call Function',
    keywords: ['function', 'call', 'run', 'invoke', 'procedure'],
    blockJson: {
      kind: 'block',
      type: 'arduino_fn_call',
      fields: { NAME: 'blinkAlert' },
    },
  },
];

export function getFlyoutBlocksForCategory(
  categoryId: ToolboxCategoryId,
): Record<string, unknown>[] {
  return TOOLBOX_BLOCKS.filter((b) => b.categoryId === categoryId).map((b) => b.blockJson);
}

export function searchToolboxBlocks(query: string): Record<string, unknown>[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return TOOLBOX_BLOCKS.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q)),
  ).map((b) => b.blockJson);
}

export function getFullCategoryToolboxConfig() {
  return {
    kind: 'categoryToolbox',
    contents: TOOLBOX_CATEGORIES.map((cat) => ({
      kind: 'category',
      name: cat.name,
      colour: cat.colour,
      contents: getFlyoutBlocksForCategory(cat.id),
    })),
  };
}
