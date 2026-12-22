import * as Blockly from 'blockly';
import type {
  AnalogPinName,
  BooleanExpr,
  CompareOperator,
  LogicOperator,
  MathOperator,
  MelodyPresetId,
  NumericExpr,
  OledShapeKind,
  ProgramAst,
  StatementNode,
} from './types';

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeIdent(raw: unknown, fallback = 'counter'): string {
  const cleaned = String(raw ?? fallback)
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/^(\d)/, '_$1')
    .slice(0, 32);
  return cleaned || fallback;
}

interface AstCollectors {
  digitalPins: Set<number>;
  pwmPins: Set<number>;
  servoPins: Set<number>;
  buzzerPins: Set<number>;
  buttonPins: Set<number>;
  slideSwitchPins: Set<number>;
  analogPins: Set<AnalogPinName>;
  ldrPins: Set<AnalogPinName>;
  dhtPins: Set<number>;
  sevenSegPins: Set<number>;
  rgbConfigs: Map<string, { rPin: number; gPin: number; bPin: number }>;
  motorConfigs: Map<string, { dirPin: number; pwmPin: number }>;
  ultrasonics: Map<string, { trigPin: number; echoPin: number }>;
  usesLcd: boolean;
  usesOled: boolean;
  variables: Set<string>;
  usesSerial: boolean;
}

function parseAnalogPin(raw: unknown): AnalogPinName {
  const s = String(raw || 'A0');
  return (['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].includes(s) ? s : 'A0') as AnalogPinName;
}

function parseNumericExpr(
  block: Blockly.Block | null,
  fallback: number,
  collectors: AstCollectors,
): NumericExpr {
  if (!block) return { kind: 'number', value: fallback };

  switch (block.type) {
    case 'math_number': {
      const raw = Number(block.getFieldValue('NUM'));
      return { kind: 'number', value: Number.isFinite(raw) ? raw : fallback };
    }

    case 'arduino_ultrasonic_read': {
      const trigPin = clampInt(block.getFieldValue('TRIG'), 9, 2, 13);
      const echoPin = clampInt(block.getFieldValue('ECHO'), 10, 2, 13);
      collectors.ultrasonics.set(`${trigPin}:${echoPin}`, { trigPin, echoPin });
      return { kind: 'ultrasonic', trigPin, echoPin };
    }

    case 'arduino_analog_read': {
      const pin = parseAnalogPin(block.getFieldValue('PIN'));
      collectors.analogPins.add(pin);
      return { kind: 'analog_read', pin };
    }

    case 'arduino_ldr_read': {
      const pin = parseAnalogPin(block.getFieldValue('PIN'));
      collectors.ldrPins.add(pin);
      return { kind: 'ldr_read', pin };
    }

    case 'arduino_dht_read': {
      const pin = clampInt(block.getFieldValue('PIN'), 7, 2, 13);
      const metric = block.getFieldValue('METRIC') === 'HUMIDITY' ? 'HUMIDITY' : 'TEMP';
      collectors.dhtPins.add(pin);
      return { kind: 'dht_read', pin, metric };
    }

    case 'arduino_millis':
      return { kind: 'millis' };

    case 'arduino_map_range': {
      const value = parseNumericExpr(block.getInputTargetBlock('VALUE'), 0, collectors);
      const fromLow = Number(block.getFieldValue('FROM_LOW')) || 0;
      const fromHigh = Number(block.getFieldValue('FROM_HIGH')) || 1023;
      const toLow = Number(block.getFieldValue('TO_LOW')) || 0;
      const toHigh = Number(block.getFieldValue('TO_HIGH')) || 180;
      return { kind: 'map_range', value, fromLow, fromHigh, toLow, toHigh };
    }

    case 'arduino_map_analog': {
      const value = parseNumericExpr(block.getInputTargetBlock('VALUE'), 0, collectors);
      const maxOut = clampInt(block.getFieldValue('MAX_OUT'), 180, 1, 1023);
      return {
        kind: 'map_range',
        value,
        fromLow: 0,
        fromHigh: 1023,
        toLow: 0,
        toHigh: maxOut,
      };
    }

    case 'arduino_math_op': {
      const op = (block.getFieldValue('OP') as MathOperator) || 'ADD';
      const left = parseNumericExpr(block.getInputTargetBlock('LEFT'), 0, collectors);
      const right = parseNumericExpr(block.getInputTargetBlock('RIGHT'), 1, collectors);
      return { kind: 'math_op', left, op, right };
    }

    case 'arduino_math_mod': {
      const left = parseNumericExpr(block.getInputTargetBlock('LEFT'), 10, collectors);
      const right = parseNumericExpr(block.getInputTargetBlock('RIGHT'), 3, collectors);
      return { kind: 'math_op', left, op: 'MOD', right };
    }

    case 'arduino_constrain': {
      const value = parseNumericExpr(block.getInputTargetBlock('VALUE'), 50, collectors);
      const min = parseNumericExpr(block.getInputTargetBlock('MIN'), 0, collectors);
      const max = parseNumericExpr(block.getInputTargetBlock('MAX'), 100, collectors);
      return { kind: 'constrain', value, min, max };
    }

    case 'arduino_math_abs': {
      const value = parseNumericExpr(block.getInputTargetBlock('VALUE'), 0, collectors);
      return { kind: 'math_abs', value };
    }

    case 'arduino_random': {
      const min = parseNumericExpr(block.getInputTargetBlock('MIN'), 1, collectors);
      const max = parseNumericExpr(block.getInputTargetBlock('MAX'), 10, collectors);
      return { kind: 'random', min, max };
    }

    case 'arduino_var_get': {
      const name = sanitizeIdent(block.getFieldValue('VAR'), 'counter');
      collectors.variables.add(name);
      return { kind: 'var_get', name };
    }

    default:
      return { kind: 'number', value: fallback };
  }
}

function parseBooleanExpr(
  block: Blockly.Block | null,
  collectors: AstCollectors,
): BooleanExpr {
  if (!block) return { kind: 'boolean', value: true };

  switch (block.type) {
    case 'arduino_compare': {
      const op = (block.getFieldValue('OP') as CompareOperator) || 'LT';
      const left = parseNumericExpr(block.getInputTargetBlock('LEFT'), 0, collectors);
      const right = parseNumericExpr(block.getInputTargetBlock('RIGHT'), 20, collectors);
      return { kind: 'compare', left, op, right };
    }

    case 'arduino_logic_op': {
      const op = (block.getFieldValue('OP') as LogicOperator) || 'AND';
      const left = parseBooleanExpr(block.getInputTargetBlock('LEFT'), collectors);
      const right = parseBooleanExpr(block.getInputTargetBlock('RIGHT'), collectors);
      return { kind: 'logic_op', left, op, right };
    }

    case 'arduino_logic_not': {
      const operand = parseBooleanExpr(block.getInputTargetBlock('OPERAND'), collectors);
      return { kind: 'logic_not', operand };
    }

    case 'arduino_button_pressed': {
      const pin = clampInt(block.getFieldValue('PIN'), 2, 2, 13);
      collectors.buttonPins.add(pin);
      return { kind: 'button_pressed', pin };
    }

    case 'arduino_button_debounced': {
      const pin = clampInt(block.getFieldValue('PIN'), 2, 2, 13);
      collectors.buttonPins.add(pin);
      return { kind: 'button_debounced', pin };
    }

    case 'arduino_button_edge': {
      const pin = clampInt(block.getFieldValue('PIN'), 2, 2, 13);
      collectors.buttonPins.add(pin);
      return { kind: 'button_edge', pin };
    }

    case 'arduino_slideswitch_on': {
      const pin = clampInt(block.getFieldValue('PIN'), 3, 2, 13);
      collectors.slideSwitchPins.add(pin);
      return { kind: 'slideswitch_on', pin };
    }

    default:
      return { kind: 'boolean', value: true };
  }
}

function parseStatementChain(
  firstBlock: Blockly.Block | null,
  collectors: AstCollectors,
): StatementNode[] {
  const result: StatementNode[] = [];
  let current = firstBlock;

  while (current) {
    switch (current.type) {
      case 'arduino_led_digital': {
        const pin = clampInt(current.getFieldValue('PIN'), 13, 2, 13);
        const state = current.getFieldValue('STATE') === 'LOW' ? 'LOW' : 'HIGH';
        collectors.digitalPins.add(pin);
        result.push({ kind: 'led_digital', pin, state, blockId: current.id });
        break;
      }

      case 'arduino_led_blink': {
        const pin = clampInt(current.getFieldValue('PIN'), 13, 2, 13);
        const times = parseNumericExpr(current.getInputTargetBlock('TIMES'), 3, collectors);
        const intervalSec = parseNumericExpr(
          current.getInputTargetBlock('INTERVAL'),
          0.3,
          collectors,
        );
        collectors.digitalPins.add(pin);
        result.push({ kind: 'led_blink', pin, times, intervalSec, blockId: current.id });
        break;
      }

      case 'arduino_led_fade': {
        const pin = clampInt(current.getFieldValue('PIN'), 9, 3, 11);
        const fromVal = parseNumericExpr(current.getInputTargetBlock('FROM'), 0, collectors);
        const toVal = parseNumericExpr(current.getInputTargetBlock('TO'), 255, collectors);
        const durationSec = parseNumericExpr(
          current.getInputTargetBlock('DURATION'),
          1,
          collectors,
        );
        collectors.pwmPins.add(pin);
        result.push({
          kind: 'led_fade',
          pin,
          fromVal,
          toVal,
          durationSec,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_pwm_write': {
        const pin = clampInt(current.getFieldValue('PIN'), 9, 3, 11);
        const value = parseNumericExpr(
          current.getInputTargetBlock('VALUE'),
          128,
          collectors,
        );
        collectors.pwmPins.add(pin);
        result.push({ kind: 'pwm_write', pin, value, blockId: current.id });
        break;
      }

      case 'arduino_rgb_led': {
        const rPin = clampInt(current.getFieldValue('R_PIN'), 9, 3, 11);
        const gPin = clampInt(current.getFieldValue('G_PIN'), 10, 3, 11);
        const bPin = clampInt(current.getFieldValue('B_PIN'), 11, 3, 11);
        const colorHex = String(current.getFieldValue('COLOR') || '#00E5FF');
        collectors.pwmPins.add(rPin);
        collectors.pwmPins.add(gPin);
        collectors.pwmPins.add(bPin);
        collectors.rgbConfigs.set(`${rPin}:${gPin}:${bPin}`, { rPin, gPin, bPin });
        result.push({
          kind: 'rgb_led',
          rPin,
          gPin,
          bPin,
          colorHex,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_dc_motor': {
        const dirPin = clampInt(current.getFieldValue('DIR_PIN'), 4, 2, 13);
        const pwmPin = clampInt(current.getFieldValue('PWM_PIN'), 5, 3, 11);
        const direction =
          current.getFieldValue('DIRECTION') === 'BACKWARD' ? 'BACKWARD' : 'FORWARD';
        const speed = parseNumericExpr(
          current.getInputTargetBlock('SPEED'),
          200,
          collectors,
        );
        collectors.digitalPins.add(dirPin);
        collectors.pwmPins.add(pwmPin);
        collectors.motorConfigs.set(`${dirPin}:${pwmPin}`, { dirPin, pwmPin });
        result.push({
          kind: 'dc_motor',
          dirPin,
          pwmPin,
          direction,
          speed,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_servo_move': {
        const pin = clampInt(current.getFieldValue('PIN'), 6, 2, 13);
        const angle = parseNumericExpr(
          current.getInputTargetBlock('ANGLE'),
          90,
          collectors,
        );
        collectors.servoPins.add(pin);
        result.push({ kind: 'servo_move', pin, angle, blockId: current.id });
        break;
      }

      case 'arduino_buzzer_note': {
        const pin = clampInt(current.getFieldValue('PIN'), 8, 2, 13);
        const freq = clampInt(current.getFieldValue('NOTE'), 262, 80, 4000);
        const durationSec = parseNumericExpr(
          current.getInputTargetBlock('DURATION'),
          0.5,
          collectors,
        );
        collectors.buzzerPins.add(pin);
        result.push({
          kind: 'buzzer_tone',
          pin,
          frequency: { kind: 'number', value: freq },
          durationSec,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_buzzer_tone_continuous': {
        const pin = clampInt(current.getFieldValue('PIN'), 8, 2, 13);
        const frequency = parseNumericExpr(
          current.getInputTargetBlock('FREQ'),
          440,
          collectors,
        );
        collectors.buzzerPins.add(pin);
        result.push({
          kind: 'buzzer_tone',
          pin,
          frequency,
          durationSec: null,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_buzzer_tone': {
        const pin = clampInt(current.getFieldValue('PIN'), 8, 2, 13);
        const frequency = parseNumericExpr(
          current.getInputTargetBlock('FREQ'),
          523,
          collectors,
        );
        const durationSec = parseNumericExpr(
          current.getInputTargetBlock('DURATION'),
          0.25,
          collectors,
        );
        collectors.buzzerPins.add(pin);
        result.push({
          kind: 'buzzer_tone',
          pin,
          frequency,
          durationSec,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_buzzer_melody': {
        const pin = clampInt(current.getFieldValue('PIN'), 8, 2, 13);
        const preset = (current.getFieldValue('PRESET') as MelodyPresetId) || 'VICTORY';
        collectors.buzzerPins.add(pin);
        result.push({ kind: 'buzzer_melody', pin, preset, blockId: current.id });
        break;
      }

      case 'arduino_buzzer_stop': {
        const pin = clampInt(current.getFieldValue('PIN'), 8, 2, 13);
        collectors.buzzerPins.add(pin);
        result.push({ kind: 'buzzer_stop', pin, blockId: current.id });
        break;
      }

      case 'arduino_lcd_clear': {
        collectors.usesLcd = true;
        result.push({ kind: 'lcd_clear', blockId: current.id });
        break;
      }

      case 'arduino_lcd_print': {
        collectors.usesLcd = true;
        const text = String(current.getFieldValue('TEXT') ?? '').slice(0, 16);
        const row = clampInt(current.getFieldValue('ROW'), 0, 0, 1);
        const col = clampInt(current.getFieldValue('COL'), 0, 0, 15);
        const valBlock = current.getInputTargetBlock('VALUE');
        const value = valBlock ? parseNumericExpr(valBlock, 0, collectors) : null;
        result.push({ kind: 'lcd_print', row, col, text, value, blockId: current.id });
        break;
      }

      case 'arduino_oled_clear': {
        collectors.usesOled = true;
        result.push({ kind: 'oled_clear', blockId: current.id });
        break;
      }

      case 'arduino_oled_text': {
        collectors.usesOled = true;
        const text = String(current.getFieldValue('TEXT') ?? '').slice(0, 21);
        const valBlock = current.getInputTargetBlock('VALUE');
        const value = valBlock ? parseNumericExpr(valBlock, 0, collectors) : null;
        const x = parseNumericExpr(current.getInputTargetBlock('X'), 4, collectors);
        const y = parseNumericExpr(current.getInputTargetBlock('Y'), 12, collectors);
        result.push({ kind: 'oled_text', x, y, text, value, blockId: current.id });
        break;
      }

      case 'arduino_oled_shape': {
        collectors.usesOled = true;
        const shape = (current.getFieldValue('SHAPE') as OledShapeKind) || 'BAR';
        const x = parseNumericExpr(current.getInputTargetBlock('X'), 6, collectors);
        const y = parseNumericExpr(current.getInputTargetBlock('Y'), 40, collectors);
        const size = parseNumericExpr(current.getInputTargetBlock('SIZE'), 65, collectors);
        result.push({ kind: 'oled_shape', shape, x, y, size, blockId: current.id });
        break;
      }

      case 'arduino_sevenseg_digit': {
        const pin = clampInt(current.getFieldValue('PIN'), 12, 2, 13);
        const value = parseNumericExpr(current.getInputTargetBlock('VALUE'), 0, collectors);
        collectors.sevenSegPins.add(pin);
        result.push({ kind: 'sevenseg_digit', pin, value, blockId: current.id });
        break;
      }

      case 'arduino_var_set': {
        const name = sanitizeIdent(current.getFieldValue('VAR'), 'counter');
        const value = parseNumericExpr(
          current.getInputTargetBlock('VALUE'),
          0,
          collectors,
        );
        collectors.variables.add(name);
        result.push({ kind: 'var_set', name, value, blockId: current.id });
        break;
      }

      case 'arduino_var_change': {
        const name = sanitizeIdent(current.getFieldValue('VAR'), 'counter');
        const delta = parseNumericExpr(
          current.getInputTargetBlock('DELTA'),
          1,
          collectors,
        );
        collectors.variables.add(name);
        result.push({ kind: 'var_change', name, delta, blockId: current.id });
        break;
      }

      case 'arduino_serial_print': {
        const label = String(current.getFieldValue('LABEL') || 'Value').slice(0, 40);
        const value = parseNumericExpr(
          current.getInputTargetBlock('VALUE'),
          0,
          collectors,
        );
        collectors.usesSerial = true;
        result.push({ kind: 'serial_print', label, value, blockId: current.id });
        break;
      }

      case 'arduino_wait': {
        const seconds = parseNumericExpr(
          current.getInputTargetBlock('SECONDS'),
          1,
          collectors,
        );
        result.push({ kind: 'wait_sec', seconds, blockId: current.id });
        break;
      }

      case 'arduino_wait_until': {
        const condition = parseBooleanExpr(
          current.getInputTargetBlock('CONDITION'),
          collectors,
        );
        result.push({ kind: 'wait_until', condition, blockId: current.id });
        break;
      }

      case 'arduino_repeat': {
        const times = parseNumericExpr(
          current.getInputTargetBlock('TIMES'),
          5,
          collectors,
        );
        const body = parseStatementChain(current.getInputTargetBlock('DO'), collectors);
        result.push({ kind: 'repeat', times, body, blockId: current.id });
        break;
      }

      case 'arduino_while': {
        const condition = parseBooleanExpr(
          current.getInputTargetBlock('CONDITION'),
          collectors,
        );
        const body = parseStatementChain(current.getInputTargetBlock('DO'), collectors);
        result.push({ kind: 'while_loop', condition, body, blockId: current.id });
        break;
      }

      case 'arduino_if_else': {
        const condition = parseBooleanExpr(
          current.getInputTargetBlock('CONDITION'),
          collectors,
        );
        const thenBody = parseStatementChain(current.getInputTargetBlock('THEN'), collectors);
        const elseBody = parseStatementChain(current.getInputTargetBlock('ELSE'), collectors);
        result.push({
          kind: 'if_else',
          condition,
          thenBody,
          elseBody,
          blockId: current.id,
        });
        break;
      }

      case 'arduino_fn_call': {
        const name = sanitizeIdent(current.getFieldValue('NAME'), 'blinkAlert');
        result.push({ kind: 'fn_call', name, blockId: current.id });
        break;
      }

      default:
        break;
    }

    current = current.getNextBlock();
  }

  return result;
}

export function parseWorkspaceToAst(workspace: Blockly.Workspace): ProgramAst {
  const collectors: AstCollectors = {
    digitalPins: new Set<number>(),
    pwmPins: new Set<number>(),
    servoPins: new Set<number>(),
    buzzerPins: new Set<number>(),
    buttonPins: new Set<number>(),
    slideSwitchPins: new Set<number>(),
    analogPins: new Set<AnalogPinName>(),
    ldrPins: new Set<AnalogPinName>(),
    dhtPins: new Set<number>(),
    sevenSegPins: new Set<number>(),
    rgbConfigs: new Map(),
    motorConfigs: new Map(),
    ultrasonics: new Map(),
    usesLcd: false,
    usesOled: false,
    variables: new Set<string>(),
    usesSerial: false,
  };

  const setupStatements: StatementNode[] = [];
  const loopStatements: StatementNode[] = [];
  const functions: Record<string, StatementNode[]> = {};

  const topBlocks = workspace.getTopBlocks(true);
  for (const block of topBlocks) {
    if (block.type === 'arduino_on_start') {
      setupStatements.push(
        ...parseStatementChain(block.getInputTargetBlock('DO'), collectors),
      );
    } else if (block.type === 'arduino_forever') {
      loopStatements.push(
        ...parseStatementChain(block.getInputTargetBlock('DO'), collectors),
      );
    } else if (block.type === 'arduino_fn_define') {
      const fnName = sanitizeIdent(block.getFieldValue('NAME'), 'blinkAlert');
      functions[fnName] = parseStatementChain(
        block.getInputTargetBlock('DO'),
        collectors,
      );
    }
  }

  return {
    setupStatements,
    loopStatements,
    functions,
    digitalOutputPins: Array.from(collectors.digitalPins).sort((a, b) => a - b),
    pwmPins: Array.from(collectors.pwmPins).sort((a, b) => a - b),
    servoPins: Array.from(collectors.servoPins).sort((a, b) => a - b),
    buzzerPins: Array.from(collectors.buzzerPins).sort((a, b) => a - b),
    buttonPins: Array.from(collectors.buttonPins).sort((a, b) => a - b),
    slideSwitchPins: Array.from(collectors.slideSwitchPins).sort((a, b) => a - b),
    analogPins: Array.from(collectors.analogPins).sort(),
    ldrPins: Array.from(collectors.ldrPins).sort(),
    dhtPins: Array.from(collectors.dhtPins).sort((a, b) => a - b),
    sevenSegPins: Array.from(collectors.sevenSegPins).sort((a, b) => a - b),
    rgbConfigs: Array.from(collectors.rgbConfigs.values()),
    motorConfigs: Array.from(collectors.motorConfigs.values()),
    ultrasonicPairs: Array.from(collectors.ultrasonics.values()),
    usesLcd: collectors.usesLcd,
    usesOled: collectors.usesOled,
    variables: Array.from(collectors.variables).sort(),
    usesSerial: collectors.usesSerial,
  };
}
