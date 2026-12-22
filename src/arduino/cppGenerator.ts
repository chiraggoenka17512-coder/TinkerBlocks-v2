import {
  MELODY_PRESETS,
  type BooleanExpr,
  type CompareOperator,
  type MathOperator,
  type NumericExpr,
  type ProgramAst,
  type StatementNode,
} from './types';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 0, g: 229, b: 255 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function formatMathOp(op: MathOperator): string {
  switch (op) {
    case 'ADD':
      return '+';
    case 'SUB':
      return '-';
    case 'MUL':
      return '*';
    case 'DIV':
      return '/';
    case 'MOD':
      return '%';
  }
}

interface GenFlags {
  usesRandom: boolean;
  usesDebounce: boolean;
  usesEdge: boolean;
  usesSevenSeg: boolean;
}

function formatNumericExpr(
  expr: NumericExpr,
  clamp: [number, number] | undefined,
  flags: GenFlags,
): string {
  switch (expr.kind) {
    case 'ultrasonic':
      return `readUltrasonicCm(${expr.trigPin}, ${expr.echoPin})`;
    case 'analog_read':
      return `analogRead(${expr.pin})`;
    case 'ldr_read':
      return `map(analogRead(${expr.pin}), 0, 1023, 0, 100)`;
    case 'dht_read':
      return expr.metric === 'HUMIDITY'
        ? `(int)dht_pin${expr.pin}.readHumidity()`
        : `(int)dht_pin${expr.pin}.readTemperature()`;
    case 'millis':
      return `(long)millis()`;
    case 'map_range':
      return `map(${formatNumericExpr(expr.value, undefined, flags)}, ${expr.fromLow}, ${expr.fromHigh}, ${expr.toLow}, ${expr.toHigh})`;
    case 'math_op':
      return `(${formatNumericExpr(expr.left, undefined, flags)} ${formatMathOp(expr.op)} ${formatNumericExpr(expr.right, undefined, flags)})`;
    case 'constrain':
      return `constrain(${formatNumericExpr(expr.value, undefined, flags)}, ${formatNumericExpr(expr.min, undefined, flags)}, ${formatNumericExpr(expr.max, undefined, flags)})`;
    case 'math_abs':
      return `abs(${formatNumericExpr(expr.value, undefined, flags)})`;
    case 'random':
      flags.usesRandom = true;
      return `random(${formatNumericExpr(expr.min, undefined, flags)}, (${formatNumericExpr(expr.max, undefined, flags)}) + 1)`;
    case 'var_get':
      return expr.name;
    case 'number': {
      const num = clamp
        ? Math.max(clamp[0], Math.min(clamp[1], Math.round(expr.value)))
        : expr.value;
      return String(num);
    }
  }
}

function formatOperator(op: CompareOperator): string {
  switch (op) {
    case 'LT':
      return '<';
    case 'LTE':
      return '<=';
    case 'GT':
      return '>';
    case 'GTE':
      return '>=';
    case 'EQ':
      return '==';
    case 'NEQ':
      return '!=';
  }
}

function formatBooleanExpr(expr: BooleanExpr, flags: GenFlags): string {
  switch (expr.kind) {
    case 'boolean':
      return expr.value ? 'true' : 'false';
    case 'button_pressed':
      return `(digitalRead(${expr.pin}) == LOW)`;
    case 'button_debounced':
      flags.usesDebounce = true;
      return `readDebouncedButton(${expr.pin})`;
    case 'button_edge':
      flags.usesEdge = true;
      return `wasButtonNewlyPressed(${expr.pin})`;
    case 'slideswitch_on':
      return `(digitalRead(${expr.pin}) == LOW)`;
    case 'logic_op':
      return `(${formatBooleanExpr(expr.left, flags)} ${
        expr.op === 'AND' ? '&&' : '||'
      } ${formatBooleanExpr(expr.right, flags)})`;
    case 'logic_not':
      return `!(${formatBooleanExpr(expr.operand, flags)})`;
    case 'compare':
      return `(${formatNumericExpr(expr.left, undefined, flags)} ${formatOperator(
        expr.op,
      )} ${formatNumericExpr(expr.right, undefined, flags)})`;
  }
}

function emitStatements(
  stmts: StatementNode[],
  indentLevel: number,
  loopVarDepth: number,
  flags: GenFlags,
): string[] {
  const pad = '  '.repeat(indentLevel);
  const lines: string[] = [];

  for (const stmt of stmts) {
    switch (stmt.kind) {
      case 'led_digital':
        lines.push(`${pad}digitalWrite(${stmt.pin}, ${stmt.state});`);
        break;

      case 'led_blink': {
        const count = formatNumericExpr(stmt.times, [1, 100], flags);
        const ms =
          stmt.intervalSec.kind === 'number'
            ? String(Math.max(20, Math.round(stmt.intervalSec.value * 500)))
            : `(unsigned long)(${formatNumericExpr(stmt.intervalSec, undefined, flags)} * 500)`;
        lines.push(`${pad}for (int _b = 0; _b < ${count}; _b++) {`);
        lines.push(`${pad}  digitalWrite(${stmt.pin}, HIGH); delay(${ms});`);
        lines.push(`${pad}  digitalWrite(${stmt.pin}, LOW); delay(${ms});`);
        lines.push(`${pad}}`);
        break;
      }

      case 'led_fade': {
        const fromV = formatNumericExpr(stmt.fromVal, [0, 255], flags);
        const toV = formatNumericExpr(stmt.toVal, [0, 255], flags);
        const stepMs =
          stmt.durationSec.kind === 'number'
            ? String(Math.max(5, Math.round((stmt.durationSec.value * 1000) / 25)))
            : `(unsigned long)((${formatNumericExpr(stmt.durationSec, undefined, flags)} * 1000) / 25)`;
        lines.push(`${pad}for (int _f = 0; _f <= 25; _f++) {`);
        lines.push(`${pad}  analogWrite(${stmt.pin}, map(_f, 0, 25, ${fromV}, ${toV}));`);
        lines.push(`${pad}  delay(${stepMs});`);
        lines.push(`${pad}}`);
        break;
      }

      case 'pwm_write': {
        const val = formatNumericExpr(stmt.value, [0, 255], flags);
        lines.push(`${pad}analogWrite(${stmt.pin}, constrain(${val}, 0, 255));`);
        break;
      }

      case 'rgb_led': {
        const { r, g, b } = hexToRgb(stmt.colorHex);
        lines.push(`${pad}analogWrite(${stmt.rPin}, ${r});`);
        lines.push(`${pad}analogWrite(${stmt.gPin}, ${g});`);
        lines.push(`${pad}analogWrite(${stmt.bPin}, ${b});`);
        break;
      }

      case 'dc_motor': {
        const speed = formatNumericExpr(stmt.speed, [0, 255], flags);
        lines.push(
          `${pad}digitalWrite(${stmt.dirPin}, ${
            stmt.direction === 'FORWARD' ? 'HIGH' : 'LOW'
          });`,
        );
        lines.push(`${pad}analogWrite(${stmt.pwmPin}, constrain(${speed}, 0, 255));`);
        break;
      }

      case 'servo_move': {
        const angle = formatNumericExpr(stmt.angle, [0, 180], flags);
        lines.push(`${pad}servo_pin${stmt.pin}.write(constrain(${angle}, 0, 180));`);
        break;
      }

      case 'buzzer_tone': {
        const freq = formatNumericExpr(stmt.frequency, [50, 4000], flags);
        if (stmt.durationSec === null) {
          lines.push(`${pad}tone(${stmt.pin}, ${freq});`);
        } else {
          const msExpr =
            stmt.durationSec.kind === 'number'
              ? String(Math.max(20, Math.round(stmt.durationSec.value * 1000)))
              : `(unsigned long)(${formatNumericExpr(stmt.durationSec, undefined, flags)} * 1000)`;
          lines.push(`${pad}tone(${stmt.pin}, ${freq}, ${msExpr});`);
          lines.push(`${pad}delay(${msExpr});`);
        }
        break;
      }

      case 'buzzer_melody': {
        const notes = MELODY_PRESETS[stmt.preset] ?? MELODY_PRESETS.VICTORY;
        for (const n of notes) {
          lines.push(`${pad}tone(${stmt.pin}, ${n.freq}, ${n.ms}); delay(${n.ms + 30});`);
        }
        break;
      }

      case 'buzzer_stop':
        lines.push(`${pad}noTone(${stmt.pin});`);
        break;

      case 'lcd_clear':
        lines.push(`${pad}lcd.clear();`);
        break;

      case 'lcd_print': {
        const safeText = stmt.text.replace(/"/g, '\\"');
        lines.push(`${pad}lcd.setCursor(${stmt.col}, ${stmt.row});`);
        if (safeText.length > 0) {
          lines.push(`${pad}lcd.print("${safeText}");`);
        }
        if (stmt.value) {
          lines.push(`${pad}lcd.print(${formatNumericExpr(stmt.value, undefined, flags)});`);
        }
        break;
      }

      case 'oled_clear':
        lines.push(`${pad}oled.clearDisplay();`);
        lines.push(`${pad}oled.display();`);
        break;

      case 'oled_text': {
        const safeText = stmt.text.replace(/"/g, '\\"');
        const xExpr = formatNumericExpr(stmt.x, [0, 127], flags);
        const yExpr = formatNumericExpr(stmt.y, [0, 63], flags);
        lines.push(`${pad}oled.setCursor(${xExpr}, ${yExpr});`);
        if (safeText.length > 0) {
          lines.push(`${pad}oled.print("${safeText}");`);
        }
        if (stmt.value) {
          lines.push(`${pad}oled.print(${formatNumericExpr(stmt.value, undefined, flags)});`);
        }
        lines.push(`${pad}oled.display();`);
        break;
      }

      case 'oled_shape': {
        const xExpr = formatNumericExpr(stmt.x, [0, 127], flags);
        const yExpr = formatNumericExpr(stmt.y, [0, 63], flags);
        const sizeExpr = formatNumericExpr(stmt.size, [0, 100], flags);
        if (stmt.shape === 'BAR') {
          lines.push(`${pad}oled.drawRect(${xExpr}, ${yExpr}, 104, 10, SSD1306_WHITE);`);
          lines.push(
            `${pad}oled.fillRect(${xExpr} + 2, ${yExpr} + 2, constrain(${sizeExpr}, 0, 100), 6, SSD1306_WHITE);`,
          );
        } else if (stmt.shape === 'CIRCLE') {
          lines.push(`${pad}oled.drawCircle(${xExpr}, ${yExpr}, ${sizeExpr}, SSD1306_WHITE);`);
        } else {
          lines.push(
            `${pad}oled.drawRect(${xExpr}, ${yExpr}, ${sizeExpr}, ${sizeExpr}, SSD1306_WHITE);`,
          );
        }
        lines.push(`${pad}oled.display();`);
        break;
      }

      case 'sevenseg_digit': {
        flags.usesSevenSeg = true;
        const valExpr = formatNumericExpr(stmt.value, undefined, flags);
        lines.push(`${pad}showSevenSegment(${stmt.pin}, ${valExpr});`);
        break;
      }

      case 'var_set':
        lines.push(`${pad}${stmt.name} = ${formatNumericExpr(stmt.value, undefined, flags)};`);
        break;

      case 'var_change':
        lines.push(`${pad}${stmt.name} += ${formatNumericExpr(stmt.delta, undefined, flags)};`);
        break;

      case 'serial_print': {
        const safeLabel = stmt.label.replace(/"/g, '\\"');
        lines.push(`${pad}Serial.print("${safeLabel}: ");`);
        lines.push(`${pad}Serial.println(${formatNumericExpr(stmt.value, undefined, flags)});`);
        break;
      }

      case 'wait_sec': {
        if (stmt.seconds.kind === 'number') {
          const ms = Math.max(0, Math.round(stmt.seconds.value * 1000));
          lines.push(`${pad}delay(${ms});`);
        } else {
          lines.push(
            `${pad}delay((unsigned long)(${formatNumericExpr(stmt.seconds, undefined, flags)} * 1000));`,
          );
        }
        break;
      }

      case 'wait_until':
        lines.push(`${pad}while (!(${formatBooleanExpr(stmt.condition, flags)})) { delay(10); }`);
        break;

      case 'repeat': {
        const varNames = ['i', 'j', 'k', 'm', 'n'];
        const varName = varNames[loopVarDepth] ?? `idx_${loopVarDepth}`;
        const count =
          stmt.times.kind === 'number'
            ? String(Math.max(0, Math.round(stmt.times.value)))
            : formatNumericExpr(stmt.times, undefined, flags);
        lines.push(`${pad}for (int ${varName} = 0; ${varName} < ${count}; ${varName}++) {`);
        lines.push(...emitStatements(stmt.body, indentLevel + 1, loopVarDepth + 1, flags));
        lines.push(`${pad}}`);
        break;
      }

      case 'while_loop': {
        lines.push(`${pad}while ${formatBooleanExpr(stmt.condition, flags)} {`);
        lines.push(...emitStatements(stmt.body, indentLevel + 1, loopVarDepth + 1, flags));
        lines.push(`${pad}}`);
        break;
      }

      case 'fn_call':
        lines.push(`${pad}fn_${stmt.name}();`);
        break;

      case 'if_else': {
        lines.push(`${pad}if ${formatBooleanExpr(stmt.condition, flags)} {`);
        lines.push(...emitStatements(stmt.thenBody, indentLevel + 1, loopVarDepth, flags));
        if (stmt.elseBody.length > 0) {
          lines.push(`${pad}} else {`);
          lines.push(...emitStatements(stmt.elseBody, indentLevel + 1, loopVarDepth, flags));
        }
        lines.push(`${pad}}`);
        break;
      }
    }
  }

  return lines;
}

export function generateArduinoCpp(ast: ProgramAst): string {
  const lines: string[] = [];
  const flags: GenFlags = {
    usesRandom: false,
    usesDebounce: false,
    usesEdge: false,
    usesSevenSeg: false,
  };

  const fnBlocks: Array<{ name: string; bodyLines: string[] }> = [];
  for (const [fnName, body] of Object.entries(ast.functions ?? {})) {
    fnBlocks.push({
      name: fnName,
      bodyLines: emitStatements(body, 1, 0, flags),
    });
  }

  const setupLines = emitStatements(ast.setupStatements, 1, 0, flags);
  const loopLines = emitStatements(ast.loopStatements, 1, 0, flags);

  if (ast.usesLcd || ast.usesOled) {
    lines.push('#include <Wire.h>');
  }
  if (ast.usesLcd) {
    lines.push('#include <LiquidCrystal_I2C.h>');
    lines.push('LiquidCrystal_I2C lcd(0x27, 16, 2);');
  }
  if (ast.usesOled) {
    lines.push('#include <Adafruit_GFX.h>');
    lines.push('#include <Adafruit_SSD1306.h>');
    lines.push('Adafruit_SSD1306 oled(128, 64, &Wire, -1);');
  }
  if (ast.dhtPins.length > 0) {
    lines.push('#include <DHT.h>');
    for (const pin of ast.dhtPins) {
      lines.push(`DHT dht_pin${pin}(${pin}, DHT11);`);
    }
  }
  if (ast.servoPins.length > 0) {
    lines.push('#include <Servo.h>');
    for (const pin of ast.servoPins) {
      lines.push(`Servo servo_pin${pin};`);
    }
  }
  if (lines.length > 0) lines.push('');

  if (ast.variables.length > 0) {
    for (const v of ast.variables) {
      lines.push(`int ${v} = 0;`);
    }
    lines.push('');
  }

  if (flags.usesDebounce) {
    lines.push('bool readDebouncedButton(int pin) {');
    lines.push('  if (digitalRead(pin) == LOW) { delay(30); return digitalRead(pin) == LOW; }');
    lines.push('  return false;');
    lines.push('}');
    lines.push('');
  }

  if (flags.usesEdge) {
    lines.push('bool _lastBtnState[20] = {false};');
    lines.push('bool wasButtonNewlyPressed(int pin) {');
    lines.push('  bool now = (digitalRead(pin) == LOW);');
    lines.push('  bool triggered = now && !_lastBtnState[pin];');
    lines.push('  _lastBtnState[pin] = now;');
    lines.push('  return triggered;');
    lines.push('}');
    lines.push('');
  }

  if (flags.usesSevenSeg) {
    lines.push('void showSevenSegment(int pin, int digit) {');
    lines.push('  // Encodes 0-9 digit to 7-segment driver module on pin');
    lines.push('  analogWrite(pin, constrain(digit, 0, 9) * 25);');
    lines.push('}');
    lines.push('');
  }

  if (ast.ultrasonicPairs.length > 0) {
    lines.push('long readUltrasonicCm(int trigPin, int echoPin) {');
    lines.push('  digitalWrite(trigPin, LOW);');
    lines.push('  delayMicroseconds(2);');
    lines.push('  digitalWrite(trigPin, HIGH);');
    lines.push('  delayMicroseconds(10);');
    lines.push('  digitalWrite(trigPin, LOW);');
    lines.push('  long duration = pulseIn(echoPin, HIGH, 30000);');
    lines.push('  if (duration == 0) return 400;');
    lines.push('  return duration / 58;');
    lines.push('}');
    lines.push('');
  }

  for (const fn of fnBlocks) {
    lines.push(`void fn_${fn.name}() {`);
    lines.push(...fn.bodyLines);
    lines.push('}');
    lines.push('');
  }

  lines.push('void setup() {');
  const setupPinsDone = new Set<string>();

  if (ast.usesSerial) {
    lines.push('  Serial.begin(115200);');
  }
  if (flags.usesRandom) {
    lines.push('  randomSeed(analogRead(A0));');
  }
  if (ast.usesLcd) {
    lines.push('  lcd.init();');
    lines.push('  lcd.backlight();');
  }
  if (ast.usesOled) {
    lines.push('  oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);');
    lines.push('  oled.setTextColor(SSD1306_WHITE);');
    lines.push('  oled.clearDisplay();');
  }
  for (const pin of ast.dhtPins) {
    lines.push(`  dht_pin${pin}.begin();`);
  }

  for (const pin of ast.digitalOutputPins) {
    lines.push(`  pinMode(${pin}, OUTPUT);`);
    setupPinsDone.add(`OUT:${pin}`);
  }
  for (const pin of ast.pwmPins) {
    if (!setupPinsDone.has(`OUT:${pin}`)) {
      lines.push(`  pinMode(${pin}, OUTPUT);`);
      setupPinsDone.add(`OUT:${pin}`);
    }
  }
  for (const pin of ast.buzzerPins) {
    if (!setupPinsDone.has(`OUT:${pin}`)) {
      lines.push(`  pinMode(${pin}, OUTPUT);`);
      setupPinsDone.add(`OUT:${pin}`);
    }
  }
  for (const pin of ast.sevenSegPins) {
    if (!setupPinsDone.has(`OUT:${pin}`)) {
      lines.push(`  pinMode(${pin}, OUTPUT);`);
      setupPinsDone.add(`OUT:${pin}`);
    }
  }
  for (const pin of [...ast.buttonPins, ...ast.slideSwitchPins]) {
    if (!setupPinsDone.has(`INP:${pin}`)) {
      lines.push(`  pinMode(${pin}, INPUT_PULLUP);`);
      setupPinsDone.add(`INP:${pin}`);
    }
  }
  for (const pair of ast.ultrasonicPairs) {
    if (!setupPinsDone.has(`OUT:${pair.trigPin}`)) {
      lines.push(`  pinMode(${pair.trigPin}, OUTPUT);`);
      setupPinsDone.add(`OUT:${pair.trigPin}`);
    }
    if (!setupPinsDone.has(`IN:${pair.echoPin}`)) {
      lines.push(`  pinMode(${pair.echoPin}, INPUT);`);
      setupPinsDone.add(`IN:${pair.echoPin}`);
    }
  }
  for (const pin of ast.servoPins) {
    lines.push(`  servo_pin${pin}.attach(${pin});`);
  }

  if (setupLines.length > 0) {
    lines.push('');
    lines.push(...setupLines);
  }
  lines.push('}');
  lines.push('');

  lines.push('void loop() {');
  if (loopLines.length > 0) {
    lines.push(...loopLines);
  } else {
    lines.push('  // Drag blocks inside "Forever (loop)" to run continuously');
  }
  lines.push('}');

  return lines.join('\n');
}
