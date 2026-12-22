import { useRef } from 'react';
import { Download, X } from 'lucide-react';
import { BOARD_PROFILES, type BoardId } from '../../arduino/types';
import type { CircuitAssemblyPlan } from './autoAssembler';
import { formatResistorLabel } from './parts3D';
import { formatSocketShortLabel } from './socketRegistry';
import type {
  ElectricalNetSolveResult,
  StudentPart,
  StudentWire,
  WorkbenchMode,
} from './studentCircuitTypes';

export interface SchematicViewerModalProps {
  open: boolean;
  onClose: () => void;
  boardId: BoardId;
  workbenchMode: WorkbenchMode;
  assemblyPlan: CircuitAssemblyPlan;
  studentParts: StudentPart[];
  studentWires: StudentWire[];
  solveResult: ElectricalNetSolveResult;
  circuitName?: string;
}

interface SchematicNode {
  id: string;
  label: string;
  sublabel: string;
  symbol:
    | 'led'
    | 'resistor'
    | 'button'
    | 'slideswitch'
    | 'pot'
    | 'ldr'
    | 'dht11'
    | 'buzzer'
    | 'rgb'
    | 'servo'
    | 'ultrasonic'
    | 'lcd1602'
    | 'oled'
    | 'sevenseg'
    | 'dcmotor'
    | 'power'
    | 'bulb'
    | 'capacitor'
    | 'diode'
    | 'transistor'
    | 'ic555'
    | 'multimeter';
  accent: string;
  pins: Array<{ name: string; targetPin: string; color: string }>;
}

const LED_SCHEMATIC_COLOR: Record<string, string> = {
  red: '#E11D48',
  yellow: '#F59E0B',
  green: '#16A34A',
  blue: '#2563EB',
  orange: '#F97316',
  white: '#94A3B8',
};

function buildSchematicNodes(
  workbenchMode: WorkbenchMode,
  assemblyPlan: CircuitAssemblyPlan,
  studentParts: StudentPart[],
  solveResult: ElectricalNetSolveResult,
): SchematicNode[] {
  const nodes: SchematicNode[] = [];

  if (workbenchMode === 'autowire') {
    assemblyPlan.leds.forEach((led) => {
      nodes.push({
        id: `aw-led-${led.pin}`,
        label: `${led.colorName.toUpperCase()} LED`,
        sublabel: 'with 220Ω series R',
        symbol: 'led',
        accent: LED_SCHEMATIC_COLOR[led.colorName] ?? '#E11D48',
        pins: [
          { name: 'ANODE (+)', targetPin: `D${led.pin}`, color: '#F59E0B' },
          { name: 'CATHODE (-)', targetPin: 'GND', color: '#475569' },
        ],
      });
    });
    if (assemblyPlan.rgb) {
      nodes.push({
        id: 'aw-rgb',
        label: 'RGB LED (CC)',
        sublabel: '3× 220Ω series R',
        symbol: 'rgb',
        accent: '#A855F7',
        pins: [
          { name: 'R', targetPin: `D${assemblyPlan.rgb.rPin}`, color: '#EF4444' },
          { name: 'G', targetPin: `D${assemblyPlan.rgb.gPin}`, color: '#22C55E' },
          { name: 'B', targetPin: `D${assemblyPlan.rgb.bPin}`, color: '#3B82F6' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.button) {
      nodes.push({
        id: 'aw-btn',
        label: 'Pushbutton',
        sublabel: 'INPUT_PULLUP',
        symbol: 'button',
        accent: '#38BDF8',
        pins: [
          { name: 'SIG', targetPin: `D${assemblyPlan.button.pin}`, color: '#38BDF8' },
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
        ],
      });
    }
    if (assemblyPlan.slideSwitch) {
      nodes.push({
        id: 'aw-sw',
        label: 'Slide Switch',
        sublabel: 'SPDT Toggle',
        symbol: 'slideswitch',
        accent: '#06B6D4',
        pins: [
          { name: 'COM', targetPin: `D${assemblyPlan.slideSwitch.pin}`, color: '#06B6D4' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.pot) {
      nodes.push({
        id: 'aw-pot',
        label: '10kΩ Potentiometer',
        sublabel: 'Analog Divider',
        symbol: 'pot',
        accent: '#0EA5E9',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'WIPER', targetPin: assemblyPlan.pot.analogPin, color: '#F59E0B' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.ldr) {
      nodes.push({
        id: 'aw-ldr',
        label: 'LDR Photoresistor',
        sublabel: 'Light Sensor + 10kΩ',
        symbol: 'ldr',
        accent: '#F59E0B',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'SIG', targetPin: assemblyPlan.ldr.analogPin, color: '#F59E0B' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.dht11) {
      nodes.push({
        id: 'aw-dht',
        label: 'DHT11 Sensor',
        sublabel: 'Temp & Humidity',
        symbol: 'dht11',
        accent: '#38BDF8',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'DATA', targetPin: `D${assemblyPlan.dht11.pin}`, color: '#10B981' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.buzzer) {
      nodes.push({
        id: 'aw-buz',
        label: 'Piezo Buzzer',
        sublabel: 'Audio Tone',
        symbol: 'buzzer',
        accent: '#8B5CF6',
        pins: [
          { name: '(+)', targetPin: `D${assemblyPlan.buzzer.pin}`, color: '#8B5CF6' },
          { name: '(-)', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.ultrasonic) {
      nodes.push({
        id: 'aw-us',
        label: 'HC-SR04 Ultrasonic',
        sublabel: 'Distance Sonar',
        symbol: 'ultrasonic',
        accent: '#0284C7',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'TRIG', targetPin: `D${assemblyPlan.ultrasonic.trigPin}`, color: '#F59E0B' },
          { name: 'ECHO', targetPin: `D${assemblyPlan.ultrasonic.echoPin}`, color: '#38BDF8' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.servo) {
      nodes.push({
        id: 'aw-srv',
        label: 'SG90 Micro Servo',
        sublabel: 'PWM 0°–180°',
        symbol: 'servo',
        accent: '#2563EB',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'SIG', targetPin: `D${assemblyPlan.servo.pin}`, color: '#F59E0B' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.motor) {
      nodes.push({
        id: 'aw-mtr',
        label: 'Mini DC Fan',
        sublabel: 'PWM Speed + Dir',
        symbol: 'dcmotor',
        accent: '#06B6D4',
        pins: [
          { name: 'DIR', targetPin: `D${assemblyPlan.motor.dirPin}`, color: '#EC4899' },
          { name: 'PWM', targetPin: `D${assemblyPlan.motor.pwmPin}`, color: '#F59E0B' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    if (assemblyPlan.lcd) {
      nodes.push({
        id: 'aw-lcd',
        label: '16×2 I2C LCD',
        sublabel: 'Addr 0x27',
        symbol: 'lcd1602',
        accent: '#22C55E',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
          { name: 'SDA', targetPin: 'SDA', color: '#16A34A' },
          { name: 'SCL', targetPin: 'SCL', color: '#2563EB' },
        ],
      });
    }
    if (assemblyPlan.oled) {
      nodes.push({
        id: 'aw-oled',
        label: '128×64 OLED',
        sublabel: 'SSD1306 0x3C',
        symbol: 'oled',
        accent: '#38BDF8',
        pins: [
          { name: 'VCC', targetPin: '5V', color: '#DC2626' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
          { name: 'SDA', targetPin: 'SDA', color: '#16A34A' },
          { name: 'SCL', targetPin: 'SCL', color: '#2563EB' },
        ],
      });
    }
    if (assemblyPlan.sevenSeg) {
      nodes.push({
        id: 'aw-7seg',
        label: '7-Segment Display',
        sublabel: 'Common Cathode',
        symbol: 'sevenseg',
        accent: '#EF4444',
        pins: [
          { name: 'SIG', targetPin: `D${assemblyPlan.sevenSeg.pin}`, color: '#EF4444' },
          { name: 'GND', targetPin: 'GND', color: '#475569' },
        ],
      });
    }
    return nodes;
  }

  // Build Mode: derive nodes directly from studentParts & solved electrical bindings
  studentParts.forEach((p, idx) => {
    const b = solveResult.partBindings[p.id];
    const loc = p.socketIds[0] ? formatSocketShortLabel(p.socketIds[0]) : `#${idx + 1}`;
    if (p.kind === 'led') {
      const sig =
        b?.kind === 'led' && b.signalPin !== null
          ? b.signalPin === '5V'
            ? '5V'
            : `D${b.signalPin}`
          : 'NC';
      const gnd = b?.kind === 'led' && b.grounded ? 'GND' : 'NC';
      nodes.push({
        id: p.id,
        label: `${(p.colorName ?? 'red').toUpperCase()} LED`,
        sublabel: b?.kind === 'led' && b.resistorOhms ? `${b.resistorOhms}Ω series` : loc,
        symbol: 'led',
        accent: LED_SCHEMATIC_COLOR[p.colorName ?? 'red'] ?? '#E11D48',
        pins: [
          { name: 'A (+)', targetPin: sig, color: '#F59E0B' },
          { name: 'K (-)', targetPin: gnd, color: '#475569' },
        ],
      });
    } else if (p.kind === 'resistor') {
      nodes.push({
        id: p.id,
        label: formatResistorLabel(p.resistorOhms ?? 220),
        sublabel: loc,
        symbol: 'resistor',
        accent: '#D97706',
        pins: [
          { name: 'T1', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#D97706' },
          { name: 'T2', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#D97706' },
        ],
      });
    } else if (p.kind === 'button') {
      const sig = b?.kind === 'button' && b.signalPin !== null ? `D${b.signalPin}` : 'NC';
      const ref = b?.kind === 'button' && b.reference ? b.reference : 'NC';
      nodes.push({
        id: p.id,
        label: 'Pushbutton',
        sublabel: loc,
        symbol: 'button',
        accent: '#38BDF8',
        pins: [
          { name: 'SIG', targetPin: sig, color: '#38BDF8' },
          { name: 'REF', targetPin: ref, color: ref === '5V' ? '#DC2626' : '#475569' },
        ],
      });
    } else if (p.kind === 'slideswitch') {
      const sig = b?.kind === 'slideswitch' && b.signalPin !== null ? `D${b.signalPin}` : 'NC';
      const ref = b?.kind === 'slideswitch' && b.reference ? b.reference : 'NC';
      nodes.push({
        id: p.id,
        label: 'Slide Switch',
        sublabel: loc,
        symbol: 'slideswitch',
        accent: '#06B6D4',
        pins: [
          { name: 'COM', targetPin: sig, color: '#06B6D4' },
          { name: 'REF', targetPin: ref, color: ref === '5V' ? '#DC2626' : '#475569' },
        ],
      });
    } else if (p.kind === 'pot') {
      const ana = b?.kind === 'pot' && b.analogPin ? b.analogPin : 'NC';
      nodes.push({
        id: p.id,
        label: '10kΩ Potentiometer',
        sublabel: loc,
        symbol: 'pot',
        accent: '#0EA5E9',
        pins: [
          { name: 'VCC', targetPin: b?.kind === 'pot' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'WIPER', targetPin: ana, color: '#F59E0B' },
          { name: 'GND', targetPin: b?.kind === 'pot' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'ldr') {
      const ana = b?.kind === 'ldr' && b.analogPin ? b.analogPin : 'NC';
      nodes.push({
        id: p.id,
        label: 'LDR Light Sensor',
        sublabel: loc,
        symbol: 'ldr',
        accent: '#F59E0B',
        pins: [
          { name: 'VCC', targetPin: b?.kind === 'ldr' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'SIG', targetPin: ana, color: '#F59E0B' },
        ],
      });
    } else if (p.kind === 'dht11') {
      const dPin = b?.kind === 'dht11' && b.dataPin !== null ? `D${b.dataPin}` : 'NC';
      nodes.push({
        id: p.id,
        label: 'DHT11 Sensor',
        sublabel: loc,
        symbol: 'dht11',
        accent: '#38BDF8',
        pins: [
          { name: 'VCC', targetPin: b?.kind === 'dht11' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'DATA', targetPin: dPin, color: '#10B981' },
          { name: 'GND', targetPin: b?.kind === 'dht11' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'buzzer') {
      const sig = b?.kind === 'buzzer' && b.signalPin !== null ? `D${b.signalPin}` : 'NC';
      nodes.push({
        id: p.id,
        label: 'Piezo Buzzer',
        sublabel: loc,
        symbol: 'buzzer',
        accent: '#8B5CF6',
        pins: [
          { name: '(+)', targetPin: sig, color: '#8B5CF6' },
          { name: '(-)', targetPin: b?.kind === 'buzzer' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'rgb') {
      nodes.push({
        id: p.id,
        label: 'RGB LED (CC)',
        sublabel: loc,
        symbol: 'rgb',
        accent: '#A855F7',
        pins: [
          { name: 'R', targetPin: b?.kind === 'rgb' && b.rPin ? (b.rPin === '5V' ? '5V' : `D${b.rPin}`) : 'NC', color: '#EF4444' },
          { name: 'G', targetPin: b?.kind === 'rgb' && b.gPin ? (b.gPin === '5V' ? '5V' : `D${b.gPin}`) : 'NC', color: '#22C55E' },
          { name: 'B', targetPin: b?.kind === 'rgb' && b.bPin ? (b.bPin === '5V' ? '5V' : `D${b.bPin}`) : 'NC', color: '#3B82F6' },
          { name: 'GND', targetPin: b?.kind === 'rgb' && b.cathodeGrounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'servo') {
      nodes.push({
        id: p.id,
        label: 'SG90 Servo',
        sublabel: 'Tabletop',
        symbol: 'servo',
        accent: '#2563EB',
        pins: [
          { name: 'VCC', targetPin: b?.kind === 'servo' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'SIG', targetPin: b?.kind === 'servo' && b.signalPin !== null ? `D${b.signalPin}` : 'NC', color: '#F59E0B' },
          { name: 'GND', targetPin: b?.kind === 'servo' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'ultrasonic') {
      nodes.push({
        id: p.id,
        label: 'HC-SR04 Ultrasonic',
        sublabel: loc,
        symbol: 'ultrasonic',
        accent: '#0284C7',
        pins: [
          { name: 'VCC', targetPin: b?.kind === 'ultrasonic' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'TRIG', targetPin: b?.kind === 'ultrasonic' && b.trigPin !== null ? `D${b.trigPin}` : 'NC', color: '#F59E0B' },
          { name: 'ECHO', targetPin: b?.kind === 'ultrasonic' && b.echoPin !== null ? `D${b.echoPin}` : 'NC', color: '#38BDF8' },
          { name: 'GND', targetPin: b?.kind === 'ultrasonic' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'lcd1602' || p.kind === 'oled') {
      const ok = b?.kind === p.kind ? b : null;
      nodes.push({
        id: p.id,
        label: p.kind === 'lcd1602' ? '16×2 I2C LCD' : '128×64 OLED',
        sublabel: p.kind === 'lcd1602' ? 'I2C 0x27' : 'SSD1306 0x3C',
        symbol: p.kind,
        accent: p.kind === 'lcd1602' ? '#22C55E' : '#38BDF8',
        pins: [
          { name: 'VCC', targetPin: ok?.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'GND', targetPin: ok?.grounded ? 'GND' : 'NC', color: '#475569' },
          { name: 'SDA', targetPin: ok?.sdaConnected ? 'SDA' : 'NC', color: '#16A34A' },
          { name: 'SCL', targetPin: ok?.sclConnected ? 'SCL' : 'NC', color: '#2563EB' },
        ],
      });
    } else if (p.kind === 'sevenseg') {
      nodes.push({
        id: p.id,
        label: '7-Segment Digit',
        sublabel: loc,
        symbol: 'sevenseg',
        accent: '#EF4444',
        pins: [
          { name: 'SIG', targetPin: b?.kind === 'sevenseg' && b.signalPin ? (b.signalPin === '5V' ? '5V' : `D${b.signalPin}`) : 'NC', color: '#EF4444' },
          { name: 'GND', targetPin: b?.kind === 'sevenseg' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'dcmotor') {
      nodes.push({
        id: p.id,
        label: 'Mini DC Fan',
        sublabel: 'Tabletop',
        symbol: 'dcmotor',
        accent: '#06B6D4',
        pins: [
          { name: 'DIR', targetPin: b?.kind === 'dcmotor' && b.dirPin !== null ? `D${b.dirPin}` : 'NC', color: '#EC4899' },
          { name: 'PWM', targetPin: b?.kind === 'dcmotor' && b.pwmPin ? (b.pwmPin === '5V' ? '5V' : `D${b.pwmPin}`) : 'NC', color: '#F59E0B' },
          { name: 'GND', targetPin: b?.kind === 'dcmotor' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'battery9v' || p.kind === 'battery_aa' || p.kind === 'psu') {
      const volts = p.kind === 'battery9v' ? '9V' : p.kind === 'battery_aa' ? '3V' : `${p.psuVoltage ?? 5}V`;
      nodes.push({
        id: p.id,
        label: p.kind === 'battery9v' ? '9V Battery' : p.kind === 'battery_aa' ? '3V AA Battery Pack' : `DC Power Supply (${volts})`,
        sublabel: `${volts} DC Source`,
        symbol: 'power',
        accent: '#DC2626',
        pins: [
          { name: '(+) POS', targetPin: volts, color: '#DC2626' },
          { name: '(-) NEG', targetPin: 'GND', color: '#475569' },
        ],
      });
    } else if (p.kind === 'bulb') {
      nodes.push({
        id: p.id,
        label: 'Incandescent Bulb',
        sublabel: b?.kind === 'bulb' && b.energized ? `${b.voltage.toFixed(1)}V ON` : 'Lamp Load',
        symbol: 'bulb',
        accent: '#F59E0B',
        pins: [
          { name: 'TERM A', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#F59E0B' },
          { name: 'TERM B', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#475569' },
        ],
      });
    } else if (p.kind === 'toggleswitch') {
      nodes.push({
        id: p.id,
        label: 'SPDT Toggle Switch',
        sublabel: b?.kind === 'toggleswitch' && b.closed ? 'ON (COM→NO)' : 'OFF (COM→NC)',
        symbol: 'slideswitch',
        accent: '#06B6D4',
        pins: [
          { name: 'NC', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#94A3B8' },
          { name: 'COM', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#06B6D4' },
          { name: 'NO', targetPin: formatSocketShortLabel(p.socketIds[2] ?? ''), color: '#22C55E' },
        ],
      });
    } else if (p.kind === 'capacitor') {
      nodes.push({
        id: p.id,
        label: `${p.capacitorUf ?? 100}µF Capacitor`,
        sublabel: loc,
        symbol: 'capacitor',
        accent: '#3B82F6',
        pins: [
          { name: '(+) ANODE', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#DC2626' },
          { name: '(-) CATH', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#475569' },
        ],
      });
    } else if (p.kind === 'diode') {
      nodes.push({
        id: p.id,
        label: '1N4007 Diode',
        sublabel: loc,
        symbol: 'diode',
        accent: '#94A3B8',
        pins: [
          { name: 'ANODE', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#F59E0B' },
          { name: 'CATHODE', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#94A3B8' },
        ],
      });
    } else if (p.kind === 'transistor') {
      nodes.push({
        id: p.id,
        label: '2N2222 NPN Transistor',
        sublabel: loc,
        symbol: 'transistor',
        accent: '#10B981',
        pins: [
          { name: 'COLLECTOR', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#F59E0B' },
          { name: 'BASE', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#38BDF8' },
          { name: 'EMITTER', targetPin: formatSocketShortLabel(p.socketIds[2] ?? ''), color: '#475569' },
        ],
      });
    } else if (p.kind === 'ic555') {
      nodes.push({
        id: p.id,
        label: 'NE555 Timer IC',
        sublabel: loc,
        symbol: 'ic555',
        accent: '#A855F7',
        pins: [
          { name: 'PIN 8 VCC', targetPin: b?.kind === 'ic555' && b.powered ? '5V' : 'NC', color: '#DC2626' },
          { name: 'PIN 3 OUT', targetPin: 'PULSE', color: '#A855F7' },
          { name: 'PIN 1 GND', targetPin: b?.kind === 'ic555' && b.grounded ? 'GND' : 'NC', color: '#475569' },
        ],
      });
    } else if (p.kind === 'multimeter') {
      nodes.push({
        id: p.id,
        label: 'Digital Multimeter',
        sublabel: b?.kind === 'multimeter' && b.connected ? `${b.voltage.toFixed(2)}V DC` : 'Voltmeter',
        symbol: 'multimeter',
        accent: '#F59E0B',
        pins: [
          { name: 'RED (+)', targetPin: formatSocketShortLabel(p.socketIds[0] ?? ''), color: '#DC2626' },
          { name: 'BLK (-)', targetPin: formatSocketShortLabel(p.socketIds[1] ?? ''), color: '#475569' },
        ],
      });
    }
  });

  return nodes;
}

function renderIeeeSymbol(symbol: SchematicNode['symbol'], accent: string) {
  switch (symbol) {
    case 'led':
    case 'rgb':
      return (
        <g stroke={accent} strokeWidth="2" fill="none">
          <polygon points="10,8 26,18 10,28" fill={accent} fillOpacity="0.18" />
          <line x1="26" y1="8" x2="26" y2="28" />
          <line x1="2" y1="18" x2="10" y2="18" />
          <line x1="26" y1="18" x2="34" y2="18" />
          <path d="M18,6 L24,1 M23,9 L29,4" strokeWidth="1.5" />
        </g>
      );
    case 'resistor':
      return (
        <g stroke={accent} strokeWidth="2" fill="none" strokeLinejoin="round">
          <polyline points="2,18 7,18 10,11 14,25 18,11 22,25 26,11 29,18 34,18" />
        </g>
      );
    case 'button':
    case 'slideswitch':
      return (
        <g stroke={accent} strokeWidth="2" fill="none">
          <line x1="2" y1="22" x2="11" y2="22" />
          <circle cx="12" cy="22" r="2.2" fill={accent} />
          <line x1="12" y1="22" x2="24" y2="13" />
          <circle cx="25" cy="22" r="2.2" fill={accent} />
          <line x1="26" y1="22" x2="34" y2="22" />
        </g>
      );
    case 'pot':
      return (
        <g stroke={accent} strokeWidth="2" fill="none">
          <polyline points="2,20 7,20 10,14 14,26 18,14 22,26 26,14 29,20 34,20" />
          <line x1="18" y1="4" x2="18" y2="13" />
          <polyline points="14,9 18,13 22,9" />
        </g>
      );
    case 'ldr':
      return (
        <g stroke={accent} strokeWidth="1.8" fill="none">
          <circle cx="18" cy="19" r="11" />
          <polyline points="9,19 13,15 16,23 20,15 23,23 27,19" />
          <path d="M6,5 L12,10 M11,2 L17,7" strokeWidth="1.4" />
        </g>
      );
    case 'buzzer':
      return (
        <g stroke={accent} strokeWidth="2" fill="none">
          <circle cx="18" cy="18" r="11" fill={accent} fillOpacity="0.14" />
          <circle cx="18" cy="18" r="4" />
          <text x="18" y="13" textAnchor="middle" fontSize="8" fill={accent} stroke="none">
            +
          </text>
        </g>
      );
    case 'dcmotor':
    case 'servo':
      return (
        <g stroke={accent} strokeWidth="2" fill="none">
          <circle cx="18" cy="18" r="11" fill={accent} fillOpacity="0.14" />
          <text x="18" y="22" textAnchor="middle" fontSize="11" fontWeight="700" fill={accent} stroke="none">
            M
          </text>
        </g>
      );
    default:
      return (
        <g stroke={accent} strokeWidth="1.8" fill="none">
          <rect x="4" y="6" width="28" height="24" rx="3" fill={accent} fillOpacity="0.14" />
          <line x1="9" y1="13" x2="27" y2="13" strokeWidth="1.4" />
          <line x1="9" y1="19" x2="22" y2="19" strokeWidth="1.4" />
        </g>
      );
  }
}

export function SchematicViewerModal({
  open,
  onClose,
  boardId,
  workbenchMode,
  assemblyPlan,
  studentParts,
  studentWires,
  solveResult,
  circuitName,
}: SchematicViewerModalProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  if (!open) return null;

  const boardProfile = BOARD_PROFILES[boardId] ?? BOARD_PROFILES['uno-hc05'];
  const nodes = buildSchematicNodes(workbenchMode, assemblyPlan, studentParts, solveResult);

  // Gather unique MCU pins referenced by components so traces connect cleanly
  const mcuPins: string[] = ['5V', '3.3V', 'GND', 'SDA', 'SCL'];
  const addPin = (p: string) => {
    if (!p || p === 'NC' || p.startsWith('BB')) return;
    if (!mcuPins.includes(p)) mcuPins.push(p);
  };
  nodes.forEach((n) => n.pins.forEach((pin) => addPin(pin.targetPin)));

  const mcuX = 48;
  const mcuW = 190;
  const pinRowH = 26;
  const mcuTop = 64;
  const mcuH = Math.max(240, 56 + mcuPins.length * pinRowH);

  const compX = 480;
  const compW = 280;
  const compGap = 18;
  let curY = 64;
  const nodeLayouts = nodes.map((n) => {
    const h = Math.max(66, 36 + n.pins.length * 20);
    const y = curY;
    curY += h + compGap;
    return { node: n, y, h };
  });

  const svgWidth = 820;
  const svgHeight = Math.max(420, Math.max(mcuTop + mcuH + 40, curY + 32));

  const mcuPinY = (pinName: string): number | null => {
    const idx = mcuPins.indexOf(pinName);
    if (idx === -1) return null;
    return mcuTop + 46 + idx * pinRowH;
  };

  const handleDownloadSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (circuitName || 'tinkerblocks-circuit')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    a.download = `${safeName}-schematic.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  let traceIdx = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="2D Circuit Schematic Diagram"
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-[10px] bg-[#0F172A] border border-[#243447] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#243447] bg-[#131C28]">
          <div>
            <h2 className="text-sm font-bold text-white">
              2D Circuit Schematic — {circuitName || (workbenchMode === 'autowire' ? 'Auto-Wired Circuit' : 'Build Mode Circuit')}
            </h2>
            <p className="text-[11px] font-mono text-[#94A3B8]">
              {boardProfile.label} ({boardProfile.mcuLabel}, {boardProfile.logicVoltage}V) · {nodes.length}{' '}
              {nodes.length === 1 ? 'component' : 'components'}
              {workbenchMode === 'build' ? ` · ${studentWires.length} jumper wires` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#0284C7] hover:bg-[#0369A1] text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export SVG</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close schematic"
              className="p-1.5 rounded-[6px] text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#0B121D] p-4">
          {nodes.length === 0 ? (
            <div className="py-16 text-center text-xs font-mono text-[#94A3B8]">
              Place components and wire them to the board to generate a 2D engineering schematic.
            </div>
          ) : (
            <svg
              ref={svgRef}
              xmlns="http://www.w3.org/2000/svg"
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto rounded-[8px] border border-[#1E293B] bg-[#0B121D]"
            >
              {/* Subtle Blueprint Grid */}
              <defs>
                <pattern id="schem-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>
              <rect width={svgWidth} height={svgHeight} fill="#0B121D" />
              <rect width={svgWidth} height={svgHeight} fill="url(#schem-grid)" />

              {/* Title Block */}
              <text
                x="48"
                y="34"
                fill="#E2E8F0"
                fontFamily="JetBrains Mono, monospace"
                fontSize="13"
                fontWeight="700"
              >
                SCHEMATIC · {boardProfile.label.toUpperCase()} ({boardProfile.logicVoltage}V LOGIC)
              </text>

              {/* Microcontroller IC Block */}
              <rect
                x={mcuX}
                y={mcuTop}
                width={mcuW}
                height={mcuH}
                rx="8"
                fill="#111C2D"
                stroke="#38BDF8"
                strokeWidth="2"
              />
              <rect
                x={mcuX}
                y={mcuTop}
                width={mcuW}
                height="30"
                rx="8"
                fill="#0C4A6E"
              />
              <text
                x={mcuX + mcuW / 2}
                y={mcuTop + 19}
                textAnchor="middle"
                fill="#F8FAFC"
                fontFamily="JetBrains Mono, monospace"
                fontSize="11"
                fontWeight="700"
              >
                {boardProfile.shortLabel} ({boardProfile.mcuLabel})
              </text>

              {mcuPins.map((pin) => {
                const py = mcuPinY(pin)!;
                const pinCol =
                  pin === '5V' || pin === '3.3V'
                    ? '#EF4444'
                    : pin === 'GND'
                      ? '#64748B'
                      : pin === 'SDA' || pin === 'SCL'
                        ? '#22C55E'
                        : '#38BDF8';
                return (
                  <g key={pin}>
                    <line
                      x1={mcuX + mcuW}
                      y1={py}
                      x2={mcuX + mcuW + 14}
                      y2={py}
                      stroke={pinCol}
                      strokeWidth="2"
                    />
                    <circle cx={mcuX + mcuW + 14} cy={py} r="3.5" fill={pinCol} />
                    <text
                      x={mcuX + mcuW - 10}
                      y={py + 4}
                      textAnchor="end"
                      fill="#E2E8F0"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="11"
                      fontWeight="600"
                    >
                      {pin}
                    </text>
                  </g>
                );
              })}

              {/* Component Blocks + Orthogonal Connection Traces */}
              {nodeLayouts.map(({ node, y, h }) => (
                <g key={node.id}>
                  <rect
                    x={compX}
                    y={y}
                    width={compW}
                    height={h}
                    rx="7"
                    fill="#131E2E"
                    stroke="#334155"
                    strokeWidth="1.5"
                  />
                  <g transform={`translate(${compX + compW - 46}, ${y + 12})`}>
                    {renderIeeeSymbol(node.symbol, node.accent)}
                  </g>
                  <text
                    x={compX + 14}
                    y={y + 20}
                    fill="#F8FAFC"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="11.5"
                    fontWeight="700"
                  >
                    {node.label}
                  </text>
                  <text
                    x={compX + 14}
                    y={y + 34}
                    fill="#94A3B8"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9.5"
                  >
                    {node.sublabel}
                  </text>

                  {node.pins.map((pin, pIdx) => {
                    const py = y + 48 + pIdx * 18;
                    const srcY = mcuPinY(pin.targetPin);
                    const laneX = mcuX + mcuW + 30 + ((traceIdx++ * 14) % 185);
                    return (
                      <g key={`${node.id}-${pin.name}-${pIdx}`}>
                        <circle cx={compX} cy={py} r="3.5" fill={pin.color} />
                        <text
                          x={compX + 10}
                          y={py + 3.5}
                          fill="#CBD5E1"
                          fontFamily="JetBrains Mono, monospace"
                          fontSize="10"
                        >
                          {pin.name}
                        </text>
                        <text
                          x={compX + 90}
                          y={py + 3.5}
                          fill={pin.targetPin === 'NC' ? '#64748B' : '#7DD3FC'}
                          fontFamily="JetBrains Mono, monospace"
                          fontSize="9.5"
                        >
                          → {pin.targetPin}
                        </text>
                        {srcY !== null && (
                          <polyline
                            points={`${mcuX + mcuW + 14},${srcY} ${laneX},${srcY} ${laneX},${py} ${compX},${py}`}
                            fill="none"
                            stroke={pin.color}
                            strokeWidth="1.8"
                            strokeOpacity="0.88"
                            strokeLinejoin="round"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              ))}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
