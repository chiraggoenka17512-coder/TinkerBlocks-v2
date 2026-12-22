import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FlipHorizontal2,
  RotateCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { BOARD_PROFILES, type AnalogPinName, type BoardId } from '../../arduino/types';
import type { CircuitAssemblyPlan } from './autoAssembler';
import { getCompatiblePartsForContext } from './componentBlueprints';
import { formatResistorLabel } from './parts3D';
import {
  BB_MAX_COLS,
  BB_MIN_COLS,
  getBbRailHoleCount,
} from './socketRegistry';
import {
  LED_COLOR_OPTIONS,
  MULTIMETER_MODE_OPTIONS,
  PSU_VOLTAGE_OPTIONS,
  RESISTOR_OHM_OPTIONS,
  type ElectricalNetSolveResult,
  type LedColorName,
  type PsuVoltageValue,
  type ResistorOhmValue,
  type StudentPart,
  type StudentPartKind,
  type WorkbenchMode,
} from './studentCircuitTypes';
import type { ExtraSensorSimValues } from './Workbench3DCanvas';

export type CustomPartKind = StudentPartKind;
export type CustomPlacedPart = StudentPart;

export interface CustomPartDragPayload {
  kind: CustomPartKind;
  boardId?: BoardId;
  colorName?: LedColorName;
  resistorOhms?: ResistorOhmValue;
  psuVoltage?: PsuVoltageValue;
  capacitorUf?: number;
}

export const CUSTOM_PART_DRAG_MIME = 'application/x-tinkerblocks-part';

type PaletteCategory = 'power' | 'boards' | 'passive' | 'ics_sw' | 'outputs' | 'sensors';

interface PaletteItem {
  key: string;
  label: string;
  shortLabel: string;
  spec: string;
  kind: CustomPartKind;
  category: PaletteCategory;
  boardId?: BoardId;
  colorName?: LedColorName;
}

const PALETTE_ITEMS: PaletteItem[] = [
  // Power & Instruments
  { key: 'battery9v', label: '9V Battery', shortLabel: '9V Battery', spec: '9V DC · Desk', kind: 'battery9v', category: 'power' },
  { key: 'lipo-battery', label: '7.4V 2S LiPo Battery Pack', shortLabel: '7.4V LiPo Pack', spec: '7.4V 2S · Desk', kind: 'lipo_battery', category: 'power' },
  { key: 'battery-aa', label: '2×AA Battery Pack', shortLabel: '3V AA Pack', spec: '2×1.5V · Desk', kind: 'battery_aa', category: 'power' },
  { key: 'psu', label: 'DC Power Supply', shortLabel: 'DC Supply', spec: '3.3–12V · Desk', kind: 'psu', category: 'power' },
  { key: 'multimeter', label: 'Digital Multimeter', shortLabel: 'Multimeter', spec: 'Live V/mA/Ω', kind: 'multimeter', category: 'power' },

  // Boards & Prototyping (Arduino, ESP32, Raspberry Pi)
  { key: 'breadboard', label: 'Solderless Breadboard', shortLabel: 'Breadboard', spec: 'Tie-Points', kind: 'breadboard', category: 'boards' },
  { key: 'board-uno-r4-wifi', label: 'Arduino UNO R4 WiFi', shortLabel: 'UNO R4 WiFi', spec: '5V · LED Matrix', kind: 'arduino', boardId: 'uno-hc05', category: 'boards' },
  { key: 'board-uno-r4-minima', label: 'Arduino UNO R4 Minima', shortLabel: 'UNO R4 Minima', spec: '5V · USB-C', kind: 'arduino', boardId: 'nano', category: 'boards' },
  { key: 'board-esp32-devkit', label: 'ESP32 DevKit V1', shortLabel: 'ESP32 DevKit', spec: '3.3V · WiFi/BLE', kind: 'arduino', boardId: 'esp32-ble', category: 'boards' },
  { key: 'board-esp32-s3', label: 'ESP32-S3 DevKitC', shortLabel: 'ESP32-S3', spec: '3.3V · Dual USB-C', kind: 'arduino', boardId: 'esp32-s3', category: 'boards' },
  { key: 'board-esp32-c3', label: 'ESP32-C3 SuperMini', shortLabel: 'ESP32-C3 Mini', spec: '3.3V · RISC-V', kind: 'arduino', boardId: 'esp32-c3', category: 'boards' },
  { key: 'board-rpi-pico', label: 'Raspberry Pi Pico (RP2040)', shortLabel: 'RPi Pico', spec: '3.3V · RP2040', kind: 'arduino', boardId: 'rpi-pico', category: 'boards' },
  { key: 'board-rpi-pico-w', label: 'Raspberry Pi Pico W', shortLabel: 'RPi Pico W', spec: '3.3V · WiFi/BT', kind: 'arduino', boardId: 'rpi-pico-w', category: 'boards' },
  { key: 'board-rpi-zero-2w', label: 'Raspberry Pi Zero 2 W', shortLabel: 'RPi Zero 2 W', spec: '3.3V · 40-Pin', kind: 'arduino', boardId: 'rpi-zero-2w', category: 'boards' },
  { key: 'board-rpi-4b', label: 'Raspberry Pi 4 Model B', shortLabel: 'Raspberry Pi 4B', spec: '3.3V · Quad-Core', kind: 'arduino', boardId: 'rpi-4b', category: 'boards' },
  { key: 'board-rpi-5', label: 'Raspberry Pi 5', shortLabel: 'Raspberry Pi 5', spec: '3.3V · PCIe + RP1', kind: 'arduino', boardId: 'rpi-5', category: 'boards' },

  // Passive & Semiconductors
  { key: 'resistor-220', label: 'Axial Resistor', shortLabel: 'Resistor', spec: '100Ω–10kΩ · BB', kind: 'resistor', category: 'passive' },
  { key: 'capacitor', label: 'Electrolytic Capacitor', shortLabel: 'Capacitor', spec: '100µF Pol. · BB', kind: 'capacitor', category: 'passive' },
  { key: 'ceramic-cap', label: 'Ceramic Disc Capacitor', shortLabel: 'Ceramic 104', spec: '0.1µF Non-Pol · BB', kind: 'ceramic_cap', category: 'passive' },
  { key: 'inductor', label: 'Toroid Inductor Coil', shortLabel: 'Inductor', spec: '100µH Copper · BB', kind: 'inductor', category: 'passive' },
  { key: 'diode', label: 'Rectifier Diode', shortLabel: '1N4007 Diode', spec: 'One-Way · BB', kind: 'diode', category: 'passive' },
  { key: 'transistor', label: 'NPN Transistor', shortLabel: '2N2222 NPN', spec: 'C · B · E · BB', kind: 'transistor', category: 'passive' },
  { key: 'mosfet', label: 'IRFZ44N N-Channel MOSFET', shortLabel: 'IRFZ44N FET', spec: 'G · D · S · TO-220', kind: 'mosfet', category: 'passive' },
  { key: 'vreg7805', label: 'LM7805 5V Voltage Regulator', shortLabel: 'LM7805 5V Reg', spec: 'IN · GND · 5V OUT', kind: 'vreg7805', category: 'passive' },

  // ICs & Switches
  { key: 'l298n', label: 'L298N Dual H-Bridge Driver', shortLabel: 'L298N Driver', spec: 'Dual Motor · Desk', kind: 'l298n', category: 'ics_sw' },
  { key: 'relay5v', label: '5V Songle Relay Module', shortLabel: '5V Relay', spec: 'COM/NO/NC · Desk', kind: 'relay5v', category: 'ics_sw' },
  { key: 'ic555', label: 'NE555 Timer IC', shortLabel: '555 Timer IC', spec: 'DIP-8 Pulse · BB', kind: 'ic555', category: 'ics_sw' },
  { key: 'toggleswitch', label: 'Bench Toggle Switch', shortLabel: 'Toggle Switch', spec: 'SPDT · Desk', kind: 'toggleswitch', category: 'ics_sw' },
  { key: 'pushbutton', label: 'Tactile Pushbutton', shortLabel: 'Pushbutton', spec: 'Momentary · BB', kind: 'button', category: 'ics_sw' },
  { key: 'slideswitch', label: 'Slide Switch', shortLabel: 'Slide Switch', spec: 'SPDT · BB', kind: 'slideswitch', category: 'ics_sw' },

  // Outputs & Displays
  { key: 'bulb', label: 'Incandescent Light Bulb', shortLabel: 'Light Bulb', spec: 'Filament · Desk', kind: 'bulb', category: 'outputs' },
  { key: 'led-red', label: 'Red LED (5mm)', shortLabel: 'Red LED', spec: '2V / 20mA · BB', kind: 'led', category: 'outputs', colorName: 'red' },
  { key: 'led-green', label: 'Green LED (5mm)', shortLabel: 'Green LED', spec: '2.2V / 20mA · BB', kind: 'led', category: 'outputs', colorName: 'green' },
  { key: 'led-blue', label: 'Blue LED (5mm)', shortLabel: 'Blue LED', spec: '3.2V / 20mA · BB', kind: 'led', category: 'outputs', colorName: 'blue' },
  { key: 'led-yellow', label: 'Yellow LED (5mm)', shortLabel: 'Yellow LED', spec: '2.1V / 20mA · BB', kind: 'led', category: 'outputs', colorName: 'yellow' },
  { key: 'rgb-led', label: 'RGB LED (4-Pin)', shortLabel: 'RGB LED', spec: 'Common Cath. · BB', kind: 'rgb', category: 'outputs' },
  { key: 'led-bargraph', label: '10-Segment LED Bar Graph', shortLabel: 'LED Bar Graph', spec: '10-Seg Meter · BB', kind: 'led_bargraph', category: 'outputs' },
  { key: 'buzzer', label: 'Piezo Buzzer', shortLabel: 'Piezo Buzzer', spec: 'Audio Tone · BB', kind: 'buzzer', category: 'outputs' },
  { key: 'dcmotor', label: 'Yellow BO DC Geared Motor', shortLabel: 'BO Geared Motor', spec: 'Gearbox · Desk', kind: 'dcmotor', category: 'outputs' },
  { key: 'stepper', label: '28BYJ-48 Stepper Motor', shortLabel: 'Stepper Motor', spec: '5V Geared · Desk', kind: 'stepper', category: 'outputs' },
  { key: 'servo', label: 'SG90 Micro Servo', shortLabel: 'SG90 Servo', spec: '0°–180° · Desk', kind: 'servo', category: 'outputs' },
  { key: 'lcd1602', label: '16×2 I2C LCD Screen', shortLabel: '16×2 LCD', spec: 'I2C · Desk', kind: 'lcd1602', category: 'outputs' },
  { key: 'oled', label: '0.96" OLED Display', shortLabel: 'OLED 128×64', spec: 'SSD1306 · Hybrid', kind: 'oled', category: 'outputs' },
  { key: 'sevenseg', label: '7-Segment Display', shortLabel: '7-Segment', spec: 'LED Digit · BB', kind: 'sevenseg', category: 'outputs' },

  // Sensors & Inputs
  { key: 'potentiometer', label: '10kΩ Potentiometer', shortLabel: 'Potentiometer', spec: 'Rotary · Hybrid', kind: 'pot', category: 'sensors' },
  { key: 'joystick', label: 'KY-023 Dual-Axis Joystick', shortLabel: 'XY Joystick', spec: 'VRx/VRy/SW · Desk', kind: 'joystick', category: 'sensors' },
  { key: 'ldr', label: 'Photoresistor (LDR)', shortLabel: 'LDR Light', spec: 'Light · BB', kind: 'ldr', category: 'sensors' },
  { key: 'dht11', label: 'DHT11 Temp & Humidity', shortLabel: 'DHT11', spec: 'Temp/Hum · BB', kind: 'dht11', category: 'sensors' },
  { key: 'dht22', label: 'DHT22 Precision Temp & Humidity', shortLabel: 'DHT22 Pro', spec: 'High-Acc · BB', kind: 'dht22', category: 'sensors' },
  { key: 'ultrasonic', label: 'HC-SR04 Ultrasonic', shortLabel: 'HC-SR04', spec: 'Sonar · Hybrid', kind: 'ultrasonic', category: 'sensors' },
  { key: 'gas-mq2', label: 'MQ-2 Gas & Smoke Sensor', shortLabel: 'MQ-2 Gas', spec: 'LPG/Smoke · Desk', kind: 'gas_mq2', category: 'sensors' },
  { key: 'flame-sensor', label: 'IR Fire / Flame Detector', shortLabel: 'Flame Sensor', spec: '760–1100nm · Desk', kind: 'flame_sensor', category: 'sensors' },
  { key: 'pir-motion', label: 'HC-SR501 PIR Motion Sensor', shortLabel: 'PIR Motion', spec: 'Fresnel IR · Desk', kind: 'pir_motion', category: 'sensors' },
  { key: 'gyro-mpu6050', label: 'MPU-6050 6-Axis Gyroscope', shortLabel: 'MPU-6050 Gyro', spec: 'I2C 6-DOF · Desk', kind: 'gyro_mpu6050', category: 'sensors' },
  { key: 'soil-moisture', label: 'Capacitive Soil Moisture', shortLabel: 'Soil Moisture', spec: 'Humidity · Desk', kind: 'soil_moisture', category: 'sensors' },
  { key: 'sound-sensor', label: 'KY-037 Microphone Sound Sensor', shortLabel: 'Sound Mic', spec: 'Audio AO/DO · Desk', kind: 'sound_sensor', category: 'sensors' },
  { key: 'ir-obstacle', label: 'IR Obstacle Avoidance Sensor', shortLabel: 'IR Obstacle', spec: 'Dual LED · Desk', kind: 'ir_obstacle', category: 'sensors' },
];

const CATEGORY_TABS: Array<{ id: PaletteCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'power', label: 'Power' },
  { id: 'boards', label: 'Boards' },
  { id: 'passive', label: 'Passive' },
  { id: 'ics_sw', label: 'ICs & Sw' },
  { id: 'outputs', label: 'Outputs' },
  { id: 'sensors', label: 'Sensors' },
];

const LED_ICON_PALETTE: Record<string, { body: string; rim: string; shine: string }> = {
  red: { body: '#E11D48', rim: '#9F1239', shine: '#FDA4AF' },
  yellow: { body: '#F59E0B', rim: '#B45309', shine: '#FDE68A' },
  green: { body: '#16A34A', rim: '#166534', shine: '#86EFAC' },
  blue: { body: '#2563EB', rim: '#1E40AF', shine: '#93C5FD' },
  orange: { body: '#F97316', rim: '#C2410C', shine: '#FDBA74' },
  white: { body: '#CBD5E1', rim: '#64748B', shine: '#FFFFFF' },
};

function PartVisualArtwork({
  kind,
  boardId,
  colorName = 'red',
  sizeClass = 'w-11 h-11',
}: {
  kind: CustomPartKind;
  boardId?: BoardId;
  colorName?: LedColorName;
  sizeClass?: string;
}) {
  switch (kind) {
    case 'battery9v':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="15" y="5" width="6" height="5" rx="1.5" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
          <rect x="27" y="5" width="6" height="5" rx="1.5" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />
          <rect x="10" y="9" width="28" height="34" rx="3.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="10" y="9" width="28" height="12" rx="3" fill="#D97706" />
          <rect x="10" y="18" width="28" height="3.5" fill="#B45309" />
          <text x="24" y="34" textAnchor="middle" fontSize="11" fontWeight="800" fill="#F8FAFC" fontFamily="monospace">9V</text>
          <text x="18" y="17" textAnchor="middle" fontSize="8" fontWeight="800" fill="#0F172A">+</text>
          <text x="30" y="17" textAnchor="middle" fontSize="9" fontWeight="800" fill="#0F172A">-</text>
        </svg>
      );
    case 'lipo_battery':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="6" y="13" width="32" height="24" rx="4" fill="#1D4ED8" stroke="#1E3A8A" strokeWidth="1.3" />
          <rect x="9" y="16" width="26" height="18" rx="2" fill="#2563EB" />
          <path d="M38 20 H44 M38 28 H44" stroke="#DC2626" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M38 28 H44" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="42" y="17.5" width="4" height="13" rx="1" fill="#F59E0B" />
          <text x="22" y="26" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#FDE047" fontFamily="monospace">7.4V</text>
          <text x="22" y="32" textAnchor="middle" fontSize="6" fontWeight="700" fill="#E0F2FE" fontFamily="monospace">2S LiPo</text>
        </svg>
      );
    case 'battery_aa':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="7" y="10" width="34" height="29" rx="3" fill="#334155" stroke="#1E293B" strokeWidth="1.2" />
          <rect x="11" y="14" width="11" height="21" rx="2" fill="#0EA5E9" />
          <rect x="11" y="14" width="11" height="6" rx="1.5" fill="#F59E0B" />
          <rect x="26" y="14" width="11" height="21" rx="2" fill="#0EA5E9" />
          <rect x="26" y="14" width="11" height="6" rx="1.5" fill="#F59E0B" />
          <path d="M16 10 V5 H12 M32 10 V5 H36" stroke="#DC2626" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M32 10 V5 H36" stroke="#0F172A" strokeWidth="2" fill="none" strokeLinecap="round" />
          <text x="24" y="31" textAnchor="middle" fontSize="8" fontWeight="800" fill="#FFFFFF" fontFamily="monospace">3V</text>
        </svg>
      );
    case 'psu':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="4" y="9" width="40" height="30" rx="3.5" fill="#334155" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="8" y="13" width="21" height="12" rx="2" fill="#020617" stroke="#475569" strokeWidth="1" />
          <text x="18.5" y="22" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#22C55E" fontFamily="monospace">5.0V</text>
          <circle cx="36" cy="19" r="4.5" fill="#CBD5E1" stroke="#475569" strokeWidth="1.2" />
          <line x1="36" y1="19" x2="39" y2="16" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="13" cy="32" r="3.4" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1" />
          <circle cx="24" cy="32" r="3.4" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="36" cy="32" r="2.2" fill="#22C55E" />
        </svg>
      );
    case 'multimeter':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="10" y="4" width="28" height="40" rx="4" fill="#F59E0B" stroke="#B45309" strokeWidth="1.3" />
          <rect x="14" y="8" width="20" height="11" rx="1.5" fill="#D9F99D" stroke="#3F6212" strokeWidth="1" />
          <text x="24" y="16" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#14532D" fontFamily="monospace">5.00V</text>
          <circle cx="24" cy="27.5" r="6" fill="#1E293B" stroke="#475569" strokeWidth="1.2" />
          <line x1="24" y1="27.5" x2="20" y2="23.5" stroke="#F8FAFC" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="17" cy="39" r="2.6" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1" />
          <circle cx="31" cy="39" r="2.6" fill="#0F172A" stroke="#475569" strokeWidth="1" />
        </svg>
      );
    case 'breadboard':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="4" y="10" width="40" height="28" rx="3" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.4" />
          <line x1="7" y1="13.5" x2="41" y2="13.5" stroke="#EF4444" strokeWidth="1.3" />
          <line x1="7" y1="16" x2="41" y2="16" stroke="#2563EB" strokeWidth="1.3" />
          <line x1="7" y1="32" x2="41" y2="32" stroke="#EF4444" strokeWidth="1.3" />
          <line x1="7" y1="34.5" x2="41" y2="34.5" stroke="#2563EB" strokeWidth="1.3" />
          <rect x="4" y="23" width="40" height="2" fill="#CBD5E1" />
          {[10, 15, 20, 25, 30, 35, 38].map((x) => (
            <g key={x} fill="#334155">
              <circle cx={x} cy="19.5" r="1" />
              <circle cx={x} cy="21.5" r="1" />
              <circle cx={x} cy="26.5" r="1" />
              <circle cx={x} cy="28.5" r="1" />
            </g>
          ))}
        </svg>
      );
    case 'arduino': {
      // ESP32 DevKit / S3 / C3
      if (boardId === 'esp32-ble' || boardId === 'esp32-s3' || boardId === 'esp32-c3') {
        const isS3 = boardId === 'esp32-s3';
        const isC3 = boardId === 'esp32-c3';
        return (
          <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
            <rect
              x={isC3 ? 11 : 7}
              y={isC3 ? 12 : 10}
              width={isC3 ? 26 : 34}
              height={isC3 ? 24 : 28}
              rx="3"
              fill={isS3 ? '#102A43' : '#1E293B'}
              stroke="#0F172A"
              strokeWidth="1.3"
            />
            {/* Dual edge pin rows */}
            <rect x={isC3 ? 13 : 9} y={isC3 ? 13 : 11} width={isC3 ? 22 : 30} height="2.6" rx="0.6" fill="#D4AF37" />
            <rect x={isC3 ? 13 : 9} y={isC3 ? 32.4 : 34.4} width={isC3 ? 22 : 30} height="2.6" rx="0.6" fill="#D4AF37" />
            {isC3 ? (
              <>
                <rect x="19" y="18.5" width="9" height="9" rx="1.2" fill="#0F172A" stroke="#64748B" strokeWidth="0.9" />
                <rect x="30" y="19" width="5" height="8" rx="1" fill="#DC2626" />
                <rect x="9" y="21" width="5" height="6" rx="1" fill="#CBD5E1" />
                <text x="23.5" y="25" textAnchor="middle" fontSize="5.8" fontWeight="800" fill="#7DD3FC" fontFamily="monospace">C3</text>
              </>
            ) : (
              <>
                <rect x="24" y="16" width="13" height="16" rx="1.5" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
                <text x="30.5" y="26" textAnchor="middle" fontSize="6.2" fontWeight="800" fill="#0F172A" fontFamily="monospace">
                  {isS3 ? 'S3' : 'ESP'}
                </text>
                {isS3 ? (
                  <>
                    <rect x="5" y="17" width="5" height="5" rx="1" fill="#CBD5E1" />
                    <rect x="5" y="26" width="5" height="5" rx="1" fill="#CBD5E1" />
                    <circle cx="16" cy="24" r="2.2" fill="#38BDF8" />
                  </>
                ) : (
                  <>
                    <rect x="5" y="21" width="5" height="6" rx="1" fill="#CBD5E1" />
                    <circle cx="16" cy="24" r="2" fill="#3B82F6" />
                  </>
                )}
              </>
            )}
          </svg>
        );
      }

      // Raspberry Pi Pico / Pico W
      if (boardId === 'rpi-pico' || boardId === 'rpi-pico-w') {
        const isW = boardId === 'rpi-pico-w';
        return (
          <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
            <rect x="5" y="13" width="38" height="22" rx="2.8" fill="#15803D" stroke="#14532D" strokeWidth="1.3" />
            <rect x="7" y="14.2" width="34" height="2.4" rx="0.5" fill="#EAB308" />
            <rect x="7" y="31.4" width="34" height="2.4" rx="0.5" fill="#EAB308" />
            <rect x="3" y="21" width="5.5" height="6" rx="1" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.8" />
            <rect x="19" y="19.5" width="9" height="9" rx="1.2" fill="#0F172A" stroke="#64748B" strokeWidth="0.9" />
            <circle cx="13.5" cy="24" r="2.1" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="0.7" />
            {isW ? (
              <>
                <rect x="31" y="19" width="9" height="10" rx="1" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.9" />
                <text x="35.5" y="26" textAnchor="middle" fontSize="6" fontWeight="800" fill="#15803D" fontFamily="monospace">W</text>
              </>
            ) : (
              <text x="23.5" y="26" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#86EFAC" fontFamily="monospace">RP</text>
            )}
          </svg>
        );
      }

      // Raspberry Pi Zero 2 W
      if (boardId === 'rpi-zero-2w') {
        return (
          <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
            <rect x="5" y="11" width="38" height="26" rx="3.5" fill="#15803D" stroke="#14532D" strokeWidth="1.3" />
            <rect x="9" y="12.5" width="30" height="3.8" rx="0.8" fill="#0F172A" />
            <rect x="10" y="13.5" width="28" height="1.8" fill="#EAB308" />
            <rect x="15" y="19.5" width="11" height="10" rx="1.4" fill="#1E293B" stroke="#94A3B8" strokeWidth="0.8" />
            <rect x="30" y="20" width="8" height="8" rx="1" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.8" />
            <rect x="11" y="34" width="6" height="4" rx="0.8" fill="#CBD5E1" />
            <rect x="23" y="34" width="5" height="4" rx="0.8" fill="#CBD5E1" />
            <rect x="31" y="34" width="5" height="4" rx="0.8" fill="#CBD5E1" />
          </svg>
        );
      }

      // Raspberry Pi 4B / Pi 5
      if (boardId === 'rpi-4b' || boardId === 'rpi-5') {
        const isPi5 = boardId === 'rpi-5';
        return (
          <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
            <rect x="4" y="9" width="38" height="30" rx="3" fill="#15803D" stroke="#14532D" strokeWidth="1.3" />
            {/* 40-pin GPIO header */}
            <rect x="8" y="10.5" width="26" height="4" rx="0.7" fill="#0F172A" />
            <rect x="9" y="11.6" width="24" height="1.8" fill="#EAB308" />
            {/* Broadcom metallic SoC */}
            <rect x="14" y="18.5" width="11" height="11" rx="1.4" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
            <text x="19.5" y="26" textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#0F172A" fontFamily="monospace">
              {isPi5 ? 'Pi5' : 'Pi4'}
            </text>
            {/* Right-edge USB + Ethernet silver blocks */}
            <rect x="35" y="12" width="9" height="7" rx="1" fill="#CBD5E1" stroke="#475569" strokeWidth="0.9" />
            <rect x="35" y="20.5" width="9" height="7" rx="1" fill={isPi5 ? '#2563EB' : '#CBD5E1'} stroke="#475569" strokeWidth="0.9" />
            <rect x="35" y="29" width="9" height="7.5" rx="1" fill={isPi5 ? '#CBD5E1' : '#2563EB'} stroke="#475569" strokeWidth="0.9" />
            <circle cx="9.5" cy="34" r="1.8" fill="#EF4444" />
          </svg>
        );
      }

      // Arduino UNO R4 WiFi / Minima (default)
      const isMinima = boardId === 'nano';
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="5" y="10" width="38" height="28" rx="3" fill="#006D77" stroke="#004E56" strokeWidth="1.3" />
          <rect x="3" y="14" width="7" height="7" rx="1" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.9" />
          <rect x="3" y="27" width="7" height="6" rx="1" fill="#1E293B" />
          <rect x="13" y="11" width="24" height="3.2" rx="0.8" fill="#0F172A" />
          <rect x="13" y="33.8" width="24" height="3.2" rx="0.8" fill="#0F172A" />
          <rect x="17" y="18" width="15" height="11" rx="1.5" fill={isMinima ? '#1E293B' : '#0F172A'} stroke="#94A3B8" strokeWidth="0.8" />
          {!isMinima ? (
            <g fill="#F43F5E">
              {[20, 23, 26, 29].map((x) => (
                <g key={x}>
                  <circle cx={x} cy="21.5" r="0.95" />
                  <circle cx={x} cy="25.2" r="0.95" />
                </g>
              ))}
            </g>
          ) : (
            <text x="24.5" y="25.5" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#7DD3FC" fontFamily="monospace">R4</text>
          )}
          <circle cx="37" cy="21" r="2" fill="#EF4444" />
        </svg>
      );
    }
    case 'bulb':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <circle cx="24" cy="18" r="11" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.4" />
          <path d="M19 22 C20 14, 28 14, 29 22" fill="none" stroke="#EA580C" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="21" y1="27" x2="21" y2="21" stroke="#92400E" strokeWidth="1.2" />
          <line x1="27" y1="27" x2="27" y2="21" stroke="#92400E" strokeWidth="1.2" />
          <rect x="17" y="27" width="14" height="8" rx="2" fill="#94A3B8" stroke="#475569" strokeWidth="1.1" />
          <line x1="17" y1="30" x2="31" y2="30" stroke="#475569" strokeWidth="1" />
          <line x1="17" y1="33" x2="31" y2="33" stroke="#475569" strokeWidth="1" />
          <rect x="11" y="35" width="26" height="6" rx="2" fill="#1E293B" />
          <circle cx="15" cy="38" r="1.8" fill="#F59E0B" />
          <circle cx="33" cy="38" r="1.8" fill="#F59E0B" />
        </svg>
      );
    case 'toggleswitch':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="9" y="26" width="30" height="14" rx="2.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="19" y="21" width="10" height="6" rx="1" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
          <line x1="24" y1="22" x2="31" y2="8" stroke="#CBD5E1" strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="31.5" cy="8" r="2.6" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
          <circle cx="15" cy="33" r="2.2" fill="#F59E0B" />
          <circle cx="24" cy="33" r="2.2" fill="#38BDF8" />
          <circle cx="33" cy="33" r="2.2" fill="#22C55E" />
        </svg>
      );
    case 'capacitor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M19 32 V43 M29 32 V40" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="14" y="10" width="20" height="23" rx="3" fill="#1D4ED8" stroke="#1E3A8A" strokeWidth="1.2" />
          <rect x="27" y="10" width="6" height="23" rx="1" fill="#E2E8F0" />
          <ellipse cx="24" cy="10" rx="10" ry="2.6" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          <text x="30" y="24" textAnchor="middle" fontSize="9" fontWeight="900" fill="#1E293B">-</text>
          <text x="20" y="24" textAnchor="middle" fontSize="7" fontWeight="700" fill="#FFFFFF" fontFamily="monospace">µF</text>
        </svg>
      );
    case 'diode':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M4 24 H13 M35 24 H44" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="12" y="16" width="24" height="16" rx="3" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="29" y="16.5" width="4.5" height="15" fill="#CBD5E1" />
          <polygon points="16,20 24,24 16,28" fill="#64748B" />
        </svg>
      );
    case 'transistor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 29 V42 M24 29 V42 M32 29 V42" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M13 28 V14 A11 8 0 0 1 35 14 V28 Z" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <text x="24" y="23" textAnchor="middle" fontSize="7" fontWeight="800" fill="#E2E8F0" fontFamily="monospace">NPN</text>
          <text x="16" y="38" textAnchor="middle" fontSize="6" fontWeight="700" fill="#475569">C</text>
          <text x="24" y="38" textAnchor="middle" fontSize="6" fontWeight="700" fill="#475569">B</text>
          <text x="32" y="38" textAnchor="middle" fontSize="6" fontWeight="700" fill="#475569">E</text>
        </svg>
      );
    case 'ic555':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          {[12, 20, 28, 36].map((x) => (
            <g key={x} stroke="#64748B" strokeWidth="2.2" strokeLinecap="round">
              <line x1={x} y1="9" x2={x} y2="15" />
              <line x1={x} y1="33" x2={x} y2="39" />
            </g>
          ))}
          <rect x="7" y="14" width="34" height="20" rx="2.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="11.5" cy="24" r="2.2" fill="#475569" />
          <text x="26" y="27" textAnchor="middle" fontSize="9" fontWeight="800" fill="#E2E8F0" fontFamily="monospace">555</text>
        </svg>
      );
    case 'led': {
      const pal = LED_ICON_PALETTE[colorName] ?? LED_ICON_PALETTE.red;
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M19 30 V43 M29 30 V39" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="24" cy="29" rx="11" ry="3.5" fill={pal.rim} />
          <rect x="13" y="26.5" width="22" height="3" fill={pal.rim} />
          <path d="M15 27 V16 A9 9 0 0 1 33 16 V27 Z" fill={pal.body} />
          <rect x="18.5" y="13" width="4.5" height="9" rx="2" fill={pal.shine} opacity="0.65" />
        </svg>
      );
    }
    case 'resistor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M4 34 V23 H11 M37 23 H44 V34" fill="none" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="10.5" y="16" width="27" height="14" rx="5" fill="#E2B986" stroke="#B08956" strokeWidth="1.2" />
          <rect x="15" y="16.5" width="3" height="13" fill="#DC2626" />
          <rect x="20" y="16.5" width="3" height="13" fill="#DC2626" />
          <rect x="25" y="16.5" width="3" height="13" fill="#78350F" />
          <rect x="31" y="16.5" width="2.6" height="13" fill="#D97706" />
        </svg>
      );
    case 'button':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M12 12 H6 M12 36 H6 M36 12 H42 M36 36 H42" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="11" y="10" width="26" height="28" rx="3" fill="#E2E8F0" stroke="#475569" strokeWidth="1.4" />
          <circle cx="24" cy="24" r="8" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="24" cy="24" r="5" fill="#334155" />
        </svg>
      );
    case 'slideswitch':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M14 33 V42 M24 33 V42 M34 33 V42" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="8" y="19" width="32" height="14" rx="2.5" fill="#334155" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="23" y="10" width="11" height="10" rx="1.8" fill="#007C88" stroke="#005F6B" strokeWidth="1.2" />
        </svg>
      );
    case 'pot':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 34 V43 M24 34 V44 M32 34 V43" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="10" y="23" width="28" height="12" rx="2.5" fill="#0284C7" stroke="#0369A1" strokeWidth="1.2" />
          <circle cx="24" cy="17" r="9" fill="#1E293B" stroke="#475569" strokeWidth="1.3" />
          <line x1="24" y1="17" x2="29" y2="11" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'ldr':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M18 30 V43 M30 30 V43" stroke="#64748B" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="24" cy="19" r="12" fill="#F59E0B" stroke="#B45309" strokeWidth="1.3" />
          <path d="M15 15 H33 L15 19 H33 L15 23 H33" fill="none" stroke="#991B1B" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'dht11':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 34 V43 M24 34 V43 M32 34 V43" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="11" y="7" width="26" height="27" rx="3" fill="#0EA5E9" stroke="#0369A1" strokeWidth="1.2" />
          <path d="M15 13 H33 M15 19 H33 M15 25 H33 M19 13 V29 M29 13 V29" stroke="#0369A1" strokeWidth="1.6" />
        </svg>
      );
    case 'lcd1602':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="3" y="11" width="42" height="26" rx="3" fill="#065F46" stroke="#064E3B" strokeWidth="1.3" />
          <rect x="7" y="15" width="34" height="18" rx="1.5" fill="#84CC16" stroke="#365314" strokeWidth="1" />
          <path d="M11 21 H31 M11 27 H25" stroke="#14532D" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'oled':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="6" y="9" width="36" height="30" rx="3" fill="#1E3A8A" stroke="#172554" strokeWidth="1.3" />
          <rect x="9" y="13" width="30" height="20" rx="1.5" fill="#020617" />
          <path d="M13 19 H32 M13 26 H25" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'sevenseg':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="11" y="5" width="26" height="38" rx="3" fill="#1E293B" stroke="#0F172A" strokeWidth="1.3" />
          <path d="M18 11 H30 M18 24 H30 M18 37 H30 M16.5 13 V22 M31.5 13 V22 M16.5 26 V35 M31.5 26 V35" stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'buzzer':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <circle cx="24" cy="24" r="15" fill="#1E293B" stroke="#0F172A" strokeWidth="1.4" />
          <circle cx="24" cy="24" r="5" fill="#D4AF37" />
          <text x="15" y="19" fontSize="9" fontWeight="800" fill="#EF4444">+</text>
        </svg>
      );
    case 'rgb':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M15 30 V42 M21 30 V44 M27 30 V42 M33 30 V40" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
          <path d="M14 29 V17 A10 10 0 0 1 34 17 V29 Z" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.3" />
          <circle cx="20" cy="20" r="3.2" fill="#EF4444" />
          <circle cx="28" cy="20" r="3.2" fill="#3B82F6" />
          <circle cx="24" cy="14.5" r="3.2" fill="#22C55E" />
        </svg>
      );
    case 'servo':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="10" y="17" width="28" height="23" rx="3" fill="#2563EB" stroke="#1E40AF" strokeWidth="1.3" />
          <rect x="6" y="21" width="36" height="4" rx="1" fill="#1D4ED8" />
          <rect x="17" y="7" width="20" height="5.5" rx="2.5" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.1" />
          <circle cx="21" cy="9.8" r="1.8" fill="#334155" />
        </svg>
      );
    case 'l298n':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="6" y="6" width="36" height="36" rx="3" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.3" />
          {/* Extruded black heatsink fins */}
          <rect x="15" y="10" width="18" height="14" rx="1.5" fill="#0F172A" stroke="#334155" strokeWidth="1" />
          <line x1="19" y1="10" x2="19" y2="24" stroke="#475569" strokeWidth="1" />
          <line x1="24" y1="10" x2="24" y2="24" stroke="#475569" strokeWidth="1" />
          <line x1="29" y1="10" x2="29" y2="24" stroke="#475569" strokeWidth="1" />
          {/* Blue screw terminals */}
          <rect x="7.5" y="16" width="5.5" height="12" rx="1" fill="#0284C7" />
          <rect x="35" y="16" width="5.5" height="12" rx="1" fill="#0284C7" />
          <rect x="11" y="34" width="11" height="6" rx="1" fill="#0284C7" />
          {/* Gold logic header pins */}
          <rect x="25" y="35" width="13" height="4" rx="0.8" fill="#1E293B" />
          <rect x="26.5" y="36.2" width="10" height="1.6" fill="#EAB308" />
        </svg>
      );
    case 'dcmotor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          {/* Yellow ribbed BO gearbox */}
          <rect x="6" y="16" width="24" height="16" rx="3" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.3" />
          <line x1="12" y1="16" x2="12" y2="32" stroke="#EAB308" strokeWidth="1.2" />
          <line x1="23" y1="16" x2="23" y2="32" stroke="#EAB308" strokeWidth="1.2" />
          {/* White D-shaft */}
          <circle cx="16" cy="24" r="4.5" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
          <rect x="14" y="22.5" width="4" height="3" fill="#CBD5E1" />
          {/* Brushed aluminum motor can */}
          <rect x="30" y="17.5" width="12" height="13" rx="2.5" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.2" />
          {/* Red & Black silicone jumper leads */}
          <path d="M42 21 H46 V13" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" />
          <path d="M42 27 H46 V35" fill="none" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'gas_mq2':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="6" y="10" width="36" height="28" rx="3" fill="#0369A1" stroke="#0C4A6E" strokeWidth="1.2" />
          <circle cx="21" cy="24" r="10" fill="#CBD5E1" stroke="#475569" strokeWidth="1.4" />
          <circle cx="21" cy="24" r="6.8" fill="#64748B" stroke="#94A3B8" strokeWidth="1" strokeDasharray="2 1.5" />
          <rect x="33" y="16" width="5" height="6" rx="1" fill="#38BDF8" />
          <circle cx="35.5" cy="30" r="2" fill="#EF4444" />
        </svg>
      );
    case 'flame_sensor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="10" y="10" width="28" height="28" rx="3" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.2" />
          <path d="M24 14 C27 19, 30 22, 28 27 C27 30, 21 30, 20 27 C18 22, 21 19, 24 14 Z" fill="#F97316" />
          <path d="M24 19 C25.8 22, 26.8 24, 25.5 26.5 C24.8 28, 23.2 28, 22.5 26.5 C21.2 24, 22.2 22, 24 19 Z" fill="#FDE047" />
          <circle cx="15" cy="33" r="2" fill="#22C55E" />
        </svg>
      );
    case 'pir_motion':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="8" y="8" width="32" height="32" rx="3" fill="#15803D" stroke="#14532D" strokeWidth="1.2" />
          <circle cx="24" cy="24" r="11.5" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.3" />
          <path d="M16 24 H32 M24 16 V32 M18 18 L30 30 M30 18 L18 30" stroke="#CBD5E1" strokeWidth="0.9" />
          <circle cx="24" cy="24" r="5" fill="none" stroke="#94A3B8" strokeWidth="0.9" />
        </svg>
      );
    case 'gyro_mpu6050':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="8" y="10" width="32" height="28" rx="3" fill="#1D4ED8" stroke="#1E3A8A" strokeWidth="1.2" />
          <rect x="19" y="19" width="10" height="10" rx="1.2" fill="#0F172A" stroke="#94A3B8" strokeWidth="0.9" />
          <ellipse cx="24" cy="24" rx="12" ry="5" fill="none" stroke="#38BDF8" strokeWidth="1.2" />
          <ellipse cx="24" cy="24" rx="5" ry="12" fill="none" stroke="#4ADE80" strokeWidth="1.2" />
        </svg>
      );
    case 'dht22':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 34 V43 M24 34 V43 M32 34 V43" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="10" y="6" width="28" height="28" rx="3" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="1.3" />
          <path d="M14 13 H34 M14 19 H34 M14 25 H34 M19 13 V29 M29 13 V29" stroke="#64748B" strokeWidth="1.4" />
        </svg>
      );
    case 'soil_moisture':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="12" y="6" width="24" height="11" rx="2" fill="#1E293B" stroke="#475569" strokeWidth="1.2" />
          <path d="M15 17 V39 L19 43 L22 39 V17 Z" fill="#B45309" stroke="#F59E0B" strokeWidth="1" />
          <path d="M26 17 V39 L29 43 L33 39 V17 Z" fill="#B45309" stroke="#F59E0B" strokeWidth="1" />
          <circle cx="24" cy="11.5" r="2.2" fill="#38BDF8" />
        </svg>
      );
    case 'sound_sensor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="6" y="12" width="36" height="24" rx="3" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.2" />
          <circle cx="16" cy="24" r="6.5" fill="#CBD5E1" stroke="#475569" strokeWidth="1.2" />
          <circle cx="16" cy="24" r="3.5" fill="#1E293B" />
          <rect x="27" y="16" width="8" height="9" rx="1" fill="#0284C7" />
          <circle cx="31" cy="20.5" r="2" fill="#FACC15" />
          <circle cx="31" cy="31" r="2" fill="#22C55E" />
        </svg>
      );
    case 'ir_obstacle':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="11" y="12" width="30" height="24" rx="3" fill="#0284C7" stroke="#0369A1" strokeWidth="1.2" />
          <circle cx="9" cy="18" r="4.2" fill="#E0F2FE" stroke="#64748B" strokeWidth="1" />
          <circle cx="9" cy="30" r="4.2" fill="#0F172A" stroke="#64748B" strokeWidth="1" />
          <rect x="22" y="18" width="9" height="10" rx="1" fill="#1D4ED8" />
          <circle cx="26.5" cy="23" r="2.2" fill="#E2E8F0" />
        </svg>
      );
    case 'relay5v':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="5" y="10" width="38" height="28" rx="3" fill="#065F46" stroke="#064E3B" strokeWidth="1.2" />
          <rect x="13" y="13" width="18" height="22" rx="2" fill="#0284C7" stroke="#0369A1" strokeWidth="1.2" />
          <text x="22" y="26" textAnchor="middle" fontSize="6" fontWeight="800" fill="#FFFFFF" fontFamily="monospace">5V</text>
          <rect x="33" y="15" width="7" height="18" rx="1" fill="#16A34A" />
          <circle cx="36.5" cy="19" r="1.4" fill="#CBD5E1" />
          <circle cx="36.5" cy="24" r="1.4" fill="#CBD5E1" />
          <circle cx="36.5" cy="29" r="1.4" fill="#CBD5E1" />
        </svg>
      );
    case 'inductor':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M15 32 V42 M33 32 V42" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="24" cy="21" r="12" fill="none" stroke="#334155" strokeWidth="6" />
          <circle cx="24" cy="21" r="12" fill="none" stroke="#D97706" strokeWidth="5" strokeDasharray="3.2 2.2" />
        </svg>
      );
    case 'ceramic_cap':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M19 30 V42 M29 30 V42" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="24" cy="20" r="11" fill="#EA580C" stroke="#9A3412" strokeWidth="1.3" />
          <text x="24" y="23" textAnchor="middle" fontSize="8" fontWeight="800" fill="#FEF3C7" fontFamily="monospace">104</text>
        </svg>
      );
    case 'mosfet':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 32 V43 M24 32 V43 M32 32 V43" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="13" y="6" width="22" height="9" rx="1.5" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          <circle cx="24" cy="10.5" r="2.6" fill="#0F172A" />
          <rect x="13" y="15" width="22" height="17" rx="1.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <text x="24" y="26" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#7DD3FC" fontFamily="monospace">FET</text>
        </svg>
      );
    case 'vreg7805':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <path d="M16 32 V43 M24 32 V43 M32 32 V43" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="13" y="6" width="22" height="9" rx="1.5" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          <circle cx="24" cy="10.5" r="2.6" fill="#0F172A" />
          <rect x="13" y="15" width="22" height="17" rx="1.5" fill="#0F172A" stroke="#475569" strokeWidth="1.2" />
          <text x="24" y="26" textAnchor="middle" fontSize="6.2" fontWeight="800" fill="#4ADE80" fontFamily="monospace">7805</text>
        </svg>
      );
    case 'stepper':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="5" y="19" width="38" height="10" rx="2" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
          <circle cx="24" cy="24" r="13" fill="#CBD5E1" stroke="#475569" strokeWidth="1.4" />
          <circle cx="24" cy="18" r="3.6" fill="#EAB308" stroke="#A16207" strokeWidth="1" />
          <rect x="19" y="34" width="10" height="7" rx="1.5" fill="#2563EB" />
        </svg>
      );
    case 'joystick':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="7" y="9" width="34" height="30" rx="3" fill="#1E293B" stroke="#0F172A" strokeWidth="1.3" />
          <circle cx="24" cy="24" r="11" fill="#334155" stroke="#64748B" strokeWidth="1.2" />
          <circle cx="24" cy="24" r="6.5" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.2" />
        </svg>
      );
    case 'led_bargraph':
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="5" y="15" width="38" height="18" rx="2.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect
              key={i}
              x={8 + i * 4.2}
              y="18.5"
              width="2.8"
              height="11"
              rx="0.6"
              fill={i < 4 ? '#22C55E' : i < 6 ? '#FACC15' : '#EF4444'}
            />
          ))}
        </svg>
      );
    case 'ultrasonic':
    default:
      return (
        <svg viewBox="0 0 48 48" className={`${sizeClass} shrink-0`} aria-hidden="true">
          <rect x="5" y="13" width="38" height="22" rx="3" fill="#0284C7" stroke="#0369A1" strokeWidth="1.3" />
          <circle cx="15.5" cy="24" r="6.5" fill="#E2E8F0" stroke="#475569" strokeWidth="1.2" />
          <circle cx="15.5" cy="24" r="4" fill="#0F172A" />
          <circle cx="32.5" cy="24" r="6.5" fill="#E2E8F0" stroke="#475569" strokeWidth="1.2" />
          <circle cx="32.5" cy="24" r="4" fill="#0F172A" />
        </svg>
      );
  }
}

function describePartBinding(
  part: StudentPart,
  solveResult?: ElectricalNetSolveResult,
): { text: string; tone: 'ok' | 'warn' | 'muted' } | null {
  if (!solveResult) return null;
  const b = solveResult.partBindings[part.id];
  if (!b) return null;

  switch (b.kind) {
    case 'arduino':
      return b.powered ? { text: 'Board Powered', tone: 'ok' } : { text: 'Standby', tone: 'muted' };
    case 'breadboard':
      return b.hasPowerRail && b.hasGndRail
        ? { text: 'Power & GND Rails Active', tone: 'ok' }
        : { text: 'Ready for Wiring', tone: 'muted' };
    case 'battery9v':
      if (b.shorted) return { text: 'Shorted (+ to -)!', tone: 'warn' };
      return b.supplying ? { text: 'Supplying 9.0V DC', tone: 'ok' } : { text: '9V Ready (+ / -)', tone: 'muted' };
    case 'lipo_battery':
      if (b.shorted) return { text: 'Shorted (+ to -)!', tone: 'warn' };
      return b.supplying ? { text: 'Supplying 7.4V LiPo', tone: 'ok' } : { text: '7.4V Ready (+ / -)', tone: 'muted' };
    case 'battery_aa':
      if (b.shorted) return { text: 'Shorted (+ to -)!', tone: 'warn' };
      return b.supplying ? { text: 'Supplying 3.0V DC', tone: 'ok' } : { text: '3V Ready (+ / -)', tone: 'muted' };
    case 'psu':
      if (b.shorted) return { text: 'Shorted (+ to -)!', tone: 'warn' };
      return b.supplying
        ? { text: `Outputting ${b.voltage}V DC`, tone: 'ok' }
        : { text: `${b.voltage}V Ready (+ / -)`, tone: 'muted' };
    case 'l298n':
      if (b.reversed) return { text: 'Reversed Power (+/-)!', tone: 'warn' };
      if ((!b.powered12v && !b.powered5v) || !b.grounded) {
        return { text: 'Wire 12V (+) & GND', tone: 'muted' };
      }
      return {
        text: `L ${Math.round(b.motorALeftRpm)} · R ${Math.round(b.motorBRightRpm)} RPM`,
        tone:
          Math.abs(b.motorALeftRpm) > 0 || Math.abs(b.motorBRightRpm) > 0 ? 'ok' : 'muted',
      };
    case 'multimeter': {
      if (b.mode === 'OFF') return { text: 'Meter OFF · Click dial to turn on', tone: 'muted' };
      if (!b.connected) return { text: `${b.mode} · Wire Red (+) & Black (-)`, tone: 'muted' };
      if (b.mode === 'DCA') return { text: `Current ${b.currentMa.toFixed(1)} mA DC`, tone: 'ok' };
      if (b.mode === 'OHM') {
        const ohmTxt =
          b.resistanceOhms === null
            ? 'OL (Open)'
            : b.resistanceOhms >= 1000
              ? `${(b.resistanceOhms / 1000).toFixed(2)} kΩ`
              : `${b.resistanceOhms.toFixed(1)} Ω`;
        return { text: `Resistance ${ohmTxt}`, tone: b.resistanceOhms !== null ? 'ok' : 'muted' };
      }
      if (b.mode === 'CONT') {
        return b.continuity
          ? { text: 'Continuity BEEP (<50 Ω)', tone: 'ok' }
          : { text: 'Continuity: OPEN (OL)', tone: 'muted' };
      }
      return { text: `Reading ${b.voltage.toFixed(2)}V DC`, tone: 'ok' };
    }
    case 'bulb':
      return b.energized
        ? { text: `Glowing · ${b.voltage.toFixed(1)}V`, tone: 'ok' }
        : { text: 'Wire Power + GND', tone: 'muted' };
    case 'toggleswitch':
      return b.connected
        ? { text: b.closed ? 'Closed (ON · COM→NO)' : 'Open (OFF · COM→NC)', tone: 'ok' }
        : { text: 'Wire COM & NO/NC', tone: 'muted' };
    case 'capacitor':
      if (b.reversed) return { text: 'Reversed +/-', tone: 'warn' };
      return b.charged
        ? { text: `Charged ${b.voltage.toFixed(1)}V (${b.capacitanceUf}µF)`, tone: 'ok' }
        : { text: `${b.capacitanceUf}µF Uncharged`, tone: 'muted' };
    case 'diode':
      if (b.reversed) return { text: 'Reverse-Biased (Blocked)', tone: 'warn' };
      return b.conducting ? { text: 'Forward Conducting', tone: 'ok' } : { text: '1N4007 Ready', tone: 'muted' };
    case 'transistor':
      return b.conducting
        ? { text: 'ON (C → E Conducting)', tone: 'ok' }
        : b.baseDriven
          ? { text: 'Base Driven · Wire E→GND', tone: 'warn' }
          : { text: 'OFF (C · B · E)', tone: 'muted' };
    case 'ic555':
      return b.powered && b.grounded
        ? { text: b.outputHigh ? 'Pin 3 Pulse: HIGH (5V)' : 'Pin 3 Pulse: LOW (0V)', tone: 'ok' }
        : { text: 'Wire Pin 8 (+V) & Pin 1 (GND)', tone: 'muted' };
    case 'led':
      if (b.reversed) return { text: 'Reversed +/-', tone: 'warn' };
      if (b.signalPin !== null && b.grounded) {
        const pinTxt = b.signalPin === '5V' ? 'PWR' : `D${b.signalPin}`;
        return b.hasResistor
          ? { text: `→ ${pinTxt} · ${b.resistorOhms ?? 220}Ω`, tone: 'ok' }
          : { text: `→ ${pinTxt} · No Res!`, tone: 'warn' };
      }
      return { text: 'Unwired', tone: 'muted' };
    case 'resistor':
      if (b.shortedAcrossSameStrip) return { text: 'Same strip!', tone: 'warn' };
      return b.connected
        ? { text: `${b.ohms >= 1000 ? `${b.ohms / 1000}kΩ` : `${b.ohms}Ω`} In Circuit`, tone: 'ok' }
        : { text: 'Unwired', tone: 'muted' };
    case 'button':
      return b.valid && b.signalPin !== null
        ? { text: `→ D${b.signalPin} (${b.reference})`, tone: 'ok' }
        : { text: 'Unwired', tone: 'muted' };
    case 'slideswitch':
      return b.valid && b.signalPin !== null
        ? { text: `→ D${b.signalPin} (${b.reference})`, tone: 'ok' }
        : { text: 'Wire COM + Throw', tone: 'muted' };
    case 'pot':
      return b.valid && b.analogPin
        ? { text: `→ ${b.analogPin}`, tone: 'ok' }
        : { text: 'Need +V · A# · GND', tone: 'muted' };
    case 'ldr':
      return b.valid && b.analogPin
        ? { text: `→ ${b.analogPin} Light`, tone: 'ok' }
        : { text: 'Need +V · A#', tone: 'muted' };
    case 'dht11':
      return b.valid && b.dataPin !== null
        ? { text: `→ D${b.dataPin} Temp/Hum`, tone: 'ok' }
        : { text: 'Need +V · DATA · GND', tone: 'muted' };
    case 'buzzer':
      if (b.reversed) return { text: 'Reversed +/-', tone: 'warn' };
      return b.signalPin !== null && b.grounded
        ? { text: `→ ${b.signalPin === '5V' ? 'PWR' : `D${b.signalPin}`}`, tone: 'ok' }
        : { text: 'Unwired', tone: 'muted' };
    case 'rgb': {
      const pins = [
        b.rPin ? `R:${b.rPin === '5V' ? 'PWR' : `D${b.rPin}`}` : null,
        b.gPin ? `G:${b.gPin === '5V' ? 'PWR' : `D${b.gPin}`}` : null,
        b.bPin ? `B:${b.bPin === '5V' ? 'PWR' : `D${b.bPin}`}` : null,
      ].filter(Boolean);
      if (b.missingResistorChannels.length > 0) {
        return { text: `No Res (${b.missingResistorChannels.join('/')})`, tone: 'warn' };
      }
      return b.cathodeGrounded && pins.length > 0
        ? { text: pins.join(' '), tone: 'ok' }
        : { text: 'Unwired', tone: 'muted' };
    }
    case 'servo':
      return b.powered && b.grounded && b.signalPin !== null
        ? { text: `→ D${b.signalPin} (${b.angle}°)`, tone: 'ok' }
        : { text: 'Need +V · GND · SIG', tone: 'muted' };
    case 'ultrasonic':
      return b.valid
        ? { text: `→ D${b.trigPin}/D${b.echoPin}`, tone: 'ok' }
        : { text: 'Need +V · T · E · GND', tone: 'muted' };
    case 'lcd1602':
    case 'oled':
      return b.powered && b.grounded && b.sdaConnected && b.sclConnected
        ? { text: 'I2C Connected', tone: 'ok' }
        : { text: 'Need VCC · GND · SDA · SCL', tone: 'muted' };
    case 'sevenseg':
      return b.grounded && b.signalPin !== null
        ? { text: `→ ${b.signalPin === '5V' ? 'PWR' : `D${b.signalPin}`}`, tone: 'ok' }
        : { text: 'Need SIG + GND', tone: 'muted' };
    case 'dcmotor':
      return b.grounded && b.pwmPin !== null
        ? { text: `Drive ${b.pwmPin === '5V' ? 'PWR' : `D${b.pwmPin}`} (${b.speed})`, tone: 'ok' }
        : { text: 'Need PWM/PWR + GND', tone: 'muted' };
    case 'gas_mq2':
    case 'flame_sensor':
    case 'sound_sensor':
    case 'soil_moisture':
      return b.powered && b.grounded
        ? {
            text:
              b.analogPin || b.signalPin !== null
                ? `Active (${b.analogPin ?? `D${b.signalPin}`})`
                : 'Powered · Wire AO/DO',
            tone: b.analogPin || b.signalPin !== null ? 'ok' : 'muted',
          }
        : { text: 'Need VCC + GND', tone: 'muted' };
    case 'pir_motion':
    case 'ir_obstacle':
      return b.powered && b.grounded
        ? {
            text: b.signalPin !== null ? `Active → D${b.signalPin}` : 'Powered · Wire OUT',
            tone: b.signalPin !== null ? 'ok' : 'muted',
          }
        : { text: 'Need VCC + GND + OUT', tone: 'muted' };
    case 'gyro_mpu6050':
      return b.powered && b.grounded && b.sdaConnected && b.sclConnected
        ? { text: 'I2C 6-Axis Active', tone: 'ok' }
        : { text: 'Need VCC · GND · SCL · SDA', tone: 'muted' };
    case 'dht22':
      return b.valid && b.dataPin !== null
        ? { text: `→ D${b.dataPin} Temp/Hum`, tone: 'ok' }
        : { text: 'Need VCC · DATA · GND', tone: 'muted' };
    case 'relay5v':
      return b.energized
        ? { text: 'Coil Energized (NO Closed)', tone: 'ok' }
        : b.powered && b.grounded
          ? { text: 'Standby (NC Closed)', tone: 'muted' }
          : { text: 'Need VCC · GND · IN', tone: 'muted' };
    case 'inductor':
      return b.connected ? { text: `${b.inductanceUh}µH In Circuit`, tone: 'ok' } : { text: 'Unwired', tone: 'muted' };
    case 'ceramic_cap':
      return b.connected ? { text: '0.1µF Decoupling', tone: 'ok' } : { text: 'Unwired', tone: 'muted' };
    case 'mosfet':
      return b.conducting
        ? { text: 'Gate HIGH (D→S ON)', tone: 'ok' }
        : b.gateDriven
          ? { text: 'Gate Driven · Wire S→GND', tone: 'warn' }
          : { text: 'OFF (G · D · S)', tone: 'muted' };
    case 'vreg7805':
      return b.regulating
        ? { text: `Regulating ${b.outputVolts.toFixed(1)}V Out`, tone: 'ok' }
        : { text: 'Wire IN (>6V) & GND', tone: 'muted' };
    case 'stepper':
      return b.powered && b.activePins > 0
        ? { text: `Stepping (${b.activePins} coils)`, tone: 'ok' }
        : { text: 'Need 5V · GND · IN1–4', tone: 'muted' };
    case 'joystick':
      return b.powered && b.grounded
        ? {
            text:
              b.vrxPin || b.vryPin
                ? `Active (${[b.vrxPin, b.vryPin].filter(Boolean).join('/')})`
                : 'Powered · Wire VRx/VRy',
            tone: b.vrxPin || b.vryPin ? 'ok' : 'muted',
          }
        : { text: 'Need +5V · GND · VRx/VRy', tone: 'muted' };
    case 'led_bargraph':
      return b.grounded && b.litSegments > 0
        ? { text: `${b.litSegments}/10 Bars Lit`, tone: 'ok' }
        : { text: 'Wire IN + GND', tone: 'muted' };
  }
}

export function partDisplayName(part: StudentPart, boardId?: BoardId): string {
  switch (part.kind) {
    case 'arduino':
      return (boardId ? BOARD_PROFILES[boardId]?.shortLabel : null) ?? 'MCU Board';
    case 'breadboard':
      return 'Breadboard';
    case 'battery9v':
      return '9V Battery';
    case 'lipo_battery':
      return '7.4V LiPo Pack';
    case 'battery_aa':
      return '3V AA Pack';
    case 'l298n':
      return 'L298N Driver';
    case 'psu':
      return `DC Supply (${part.psuVoltage ?? 5}V)`;
    case 'multimeter': {
      const m = part.multimeterMode ?? 'DCV';
      const tag = m === 'DCV' ? 'V⎓' : m === 'DCA' ? 'mA' : m === 'OHM' ? 'Ω' : m === 'CONT' ? 'Cont' : 'OFF';
      return `Multimeter (${tag})`;
    }
    case 'bulb':
      return 'Light Bulb';
    case 'toggleswitch':
      return 'Toggle Switch';
    case 'capacitor':
      return `${part.capacitorUf ?? 100}µF Capacitor`;
    case 'diode':
      return '1N4007 Diode';
    case 'transistor':
      return '2N2222 NPN';
    case 'ic555':
      return 'NE555 Timer';
    case 'led':
      return `${(part.colorName ?? 'red').toUpperCase()} LED`;
    case 'resistor':
      return formatResistorLabel(part.resistorOhms ?? 220);
    case 'pot':
      return 'Potentiometer';
    case 'button':
      return 'Pushbutton';
    case 'slideswitch':
      return 'Slide Switch';
    case 'buzzer':
      return 'Piezo Buzzer';
    case 'rgb':
      return 'RGB LED';
    case 'servo':
      return 'SG90 Servo';
    case 'ultrasonic':
      return 'HC-SR04';
    case 'lcd1602':
      return '16×2 LCD';
    case 'oled':
      return '128×64 OLED';
    case 'ldr':
      return 'LDR Sensor';
    case 'dht11':
      return 'DHT11 Sensor';
    case 'sevenseg':
      return '7-Segment';
    case 'dcmotor':
      return 'BO Geared Motor';
    case 'gas_mq2':
      return 'MQ-2 Gas Sensor';
    case 'flame_sensor':
      return 'IR Flame Sensor';
    case 'pir_motion':
      return 'PIR Motion Sensor';
    case 'gyro_mpu6050':
      return 'MPU-6050 Gyro';
    case 'dht22':
      return 'DHT22 Sensor';
    case 'soil_moisture':
      return 'Soil Moisture';
    case 'sound_sensor':
      return 'Sound Mic Sensor';
    case 'ir_obstacle':
      return 'IR Obstacle Sensor';
    case 'relay5v':
      return '5V Relay Module';
    case 'inductor':
      return '100µH Inductor';
    case 'ceramic_cap':
      return '0.1µF Ceramic Cap';
    case 'mosfet':
      return 'IRFZ44N MOSFET';
    case 'vreg7805':
      return 'LM7805 5V Reg';
    case 'stepper':
      return '28BYJ-48 Stepper';
    case 'joystick':
      return 'XY Joystick';
    case 'led_bargraph':
      return '10-LED Bar Graph';
  }
}

export interface PartsTrayProps {
  boardId: BoardId;
  workbenchMode: WorkbenchMode;
  showBreadboard?: boolean;
  bbCols: number;
  minBbCols?: number;
  onBbColsChange: (cols: number) => void;
  assemblyPlan: CircuitAssemblyPlan;
  pressedButtons: Record<number, boolean>;
  analogValues: Record<AnalogPinName, number>;
  ultrasonicCm: number;
  ambientLightPct: number;
  onAmbientLightChange: (pct: number) => void;
  dhtTempC: number;
  onDhtTempChange: (tempC: number) => void;
  dhtHumidityPct: number;
  onDhtHumidityChange: (humPct: number) => void;
  slideSwitchStates: Record<string, boolean>;
  onToggleSlideSwitch: (idOrPin: string) => void;
  customParts: CustomPlacedPart[];
  customLedLit: Record<string, boolean>;
  customPressedButtons: Record<string, boolean>;
  customPotValues: Record<string, number>;
  selectedPartId?: string | null;
  solveResult?: ElectricalNetSolveResult;
  onSelectPart?: (id: string | null) => void;
  onFlipPartPolarity?: (id: string) => void;
  onRotateResistor?: (id: string) => void;
  onUpdateStudentPart?: (id: string, patch: Partial<StudentPart>) => void;
  onQuickAddCustomPart: (payload: CustomPartDragPayload) => void;
  onRemoveCustomPart: (id: string) => void;
  onClearCustomParts: () => void;
  onToggleCustomLed: (id: string) => void;
  onCustomButtonChange: (id: string, pressed: boolean) => void;
  onCustomPotChange: (id: string, value: number) => void;
  onButtonChange: (pin: number, pressed: boolean) => void;
  onPotChange: (analogPin: AnalogPinName, value: number) => void;
  onUltrasonicDistanceChange: (cm: number) => void;
  onDragPayloadChange?: (payload: CustomPartDragPayload | null) => void;
  extraSensors?: ExtraSensorSimValues;
  onExtraSensorsChange?: (patch: Partial<ExtraSensorSimValues>) => void;
}

/**
 * Visual Electronics Parts Tray matching TinkerBlocks' crisp dark studio UI
 */
export function PartsTray({
  boardId,
  workbenchMode,
  showBreadboard = true,
  bbCols,
  minBbCols = BB_MIN_COLS,
  onBbColsChange,
  assemblyPlan,
  pressedButtons,
  analogValues,
  ultrasonicCm,
  ambientLightPct,
  onAmbientLightChange,
  dhtTempC,
  onDhtTempChange,
  dhtHumidityPct,
  onDhtHumidityChange,
  slideSwitchStates,
  onToggleSlideSwitch,
  customParts,
  customPressedButtons,
  customPotValues,
  selectedPartId,
  solveResult,
  onSelectPart,
  onFlipPartPolarity,
  onRotateResistor,
  onUpdateStudentPart,
  onQuickAddCustomPart,
  onRemoveCustomPart,
  onClearCustomParts,
  onCustomButtonChange,
  onCustomPotChange,
  onButtonChange,
  onPotChange,
  onUltrasonicDistanceChange,
  onDragPayloadChange,
  extraSensors,
  onExtraSensorsChange,
}: PartsTrayProps) {
  const [trayOpen, setTrayOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [activeCategory, setActiveCategory] = useState<PaletteCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const boardProfile = BOARD_PROFILES[boardId] ?? BOARD_PROFILES['uno-hc05'];
  const effectiveMinCols = Math.max(BB_MIN_COLS, Math.min(BB_MAX_COLS, minBbCols));

  const handleDragStart = (e: React.DragEvent<HTMLButtonElement>, item: PaletteItem) => {
    const payload: CustomPartDragPayload = {
      kind: item.kind,
      boardId: item.boardId,
      colorName: item.colorName,
    };
    const json = JSON.stringify(payload);
    e.dataTransfer.setData(CUSTOM_PART_DRAG_MIME, json);
    e.dataTransfer.setData('text/plain', json);
    e.dataTransfer.effectAllowed = 'copy';
    onDragPayloadChange?.(payload);
  };

  const handleDragEnd = () => {
    onDragPayloadChange?.(null);
  };

  const selectedPart = selectedPartId
    ? customParts.find((p) => p.id === selectedPartId) ?? null
    : null;

  const compat = getCompatiblePartsForContext({
    workbenchMode: workbenchMode === 'robotics' ? 'robotics' : 'build',
    selectedPartKind: workbenchMode === 'build' ? selectedPart?.kind ?? null : null,
    activeBoardId: boardId,
  });

  const compatiblePalette = PALETTE_ITEMS.filter((item) =>
    compat.allowedKinds.includes(item.kind),
  );

  const visibleCategoryTabs = CATEGORY_TABS.filter(
    (tab) =>
      tab.id === 'all' || compatiblePalette.some((item) => item.category === tab.id),
  );
  const effectiveCategory = visibleCategoryTabs.some((t) => t.id === activeCategory)
    ? activeCategory
    : 'all';

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredPalette = compatiblePalette.filter((item) => {
    if (effectiveCategory !== 'all' && item.category !== effectiveCategory) return false;
    if (!normalizedQuery) return true;
    return (
      item.label.toLowerCase().includes(normalizedQuery) ||
      item.shortLabel.toLowerCase().includes(normalizedQuery) ||
      item.spec.toLowerCase().includes(normalizedQuery)
    );
  });

  const isInteractiveBuild = workbenchMode === 'build' || workbenchMode === 'robotics';
  const isRobotics = workbenchMode === 'robotics';
  const hasBuildUltrasonic =
    isInteractiveBuild && customParts.some((p) => p.kind === 'ultrasonic');
  const hasBuildLdr = isInteractiveBuild && customParts.some((p) => p.kind === 'ldr');
  const hasBuildDht =
    isInteractiveBuild && customParts.some((p) => p.kind === 'dht11' || p.kind === 'dht22');
  const hasGasSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'gas_mq2');
  const hasFlameSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'flame_sensor');
  const hasPirSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'pir_motion');
  const hasGyroSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'gyro_mpu6050');
  const hasSoilSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'soil_moisture');
  const hasSoundSensor = isInteractiveBuild && customParts.some((p) => p.kind === 'sound_sensor');
  const hasIrObstacle = isInteractiveBuild && customParts.some((p) => p.kind === 'ir_obstacle');
  const hasJoystick = isInteractiveBuild && customParts.some((p) => p.kind === 'joystick');

  const showLdrSlider = isInteractiveBuild ? hasBuildLdr : Boolean(assemblyPlan.ldr);
  const showDhtSlider = isInteractiveBuild ? hasBuildDht : Boolean(assemblyPlan.dht11);

  return (
    <div
      className={`absolute bottom-3 left-3 rounded-[10px] bg-[#0B1218] border border-white/12 shadow-[0_18px_44px_rgba(2,6,23,0.68)] overflow-hidden lg:z-10 lg:w-[350px] lg:max-w-[calc(100vw-250px)] ${
        trayOpen ? 'z-30 w-[calc(100vw-24px)] sm:w-[360px]' : 'z-10 w-auto max-w-[60vw]'
      }`}
    >
      {/* Obsidian Hardware Studio Header Bar */}
      <button
        type="button"
        onClick={() => setTrayOpen((v) => !v)}
        aria-expanded={trayOpen}
        aria-label={trayOpen ? 'Collapse parts tray' : 'Expand parts tray'}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 lg:py-2 bg-[#0F1923] hover:bg-[#142230] border-b border-white/10 text-white transition-colors cursor-pointer text-left"
      >
        <div className="flex items-center gap-2 text-xs font-bold min-w-0">
          <SlidersHorizontal
            className={`w-3.5 h-3.5 shrink-0 ${isRobotics ? 'text-[#2DD4BF]' : 'text-[#38BDF8]'}`}
          />
          <span className="truncate font-['Outfit',sans-serif] tracking-tight">
            {isRobotics
              ? 'Robot Parts & Chassis'
              : workbenchMode === 'build'
                ? 'Electronics Parts'
                : 'Workbench Controls'}
          </span>
          {isInteractiveBuild && customParts.length > 0 && (
            <span className="font-mono text-[10.5px] font-semibold text-[#7DD3FC] tabular-nums shrink-0">
              ({customParts.length})
            </span>
          )}
        </div>
        <span className="p-0.5 text-[#94A3B8] shrink-0">
          {trayOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </span>
      </button>

      {trayOpen && (
        <div className="p-3 space-y-3 text-xs text-[#CBD5E1] max-h-[54dvh] lg:max-h-[60vh] overflow-y-auto bg-[#0B1218]">
          {/* BUILD / ROBOTICS MODE: Compatibility Banner + Search + Category Tabs + Visual Hardware Cards */}
          {isInteractiveBuild && (
            <>
              <div className="space-y-2">
                {/* Strict Context Compatibility Filter Banner */}
                {compat.filterTitle && (
                  <div
                    className={`rounded-lg px-2.5 py-2 border space-y-1 ${
                      isRobotics
                        ? 'bg-[#082426] border-[#0D9488]/60 text-[#CCFBF1]'
                        : 'bg-[#0C2133] border-[#38BDF8]/45 text-[#E0F2FE]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ShieldCheck
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isRobotics ? 'text-[#2DD4BF]' : 'text-[#38BDF8]'
                          }`}
                        />
                        <span className="text-[10.5px] font-bold truncate">
                          {compat.filterTitle}
                        </span>
                      </div>
                      {!isRobotics && selectedPartId && onSelectPart ? (
                        <button
                          type="button"
                          onClick={() => onSelectPart(null)}
                          className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/18 text-[9.5px] font-semibold text-white cursor-pointer shrink-0 transition-colors"
                        >
                          Show All
                        </button>
                      ) : (
                        <span className="font-mono text-[9.5px] font-semibold text-[#94A3B8] tabular-nums shrink-0">
                          {compatiblePalette.length} parts
                        </span>
                      )}
                    </div>
                    {compat.filterSubtitle && (
                      <div className="text-[10px] text-[#94A3B8] leading-snug">
                        {compat.filterSubtitle}
                      </div>
                    )}
                  </div>
                )}

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isRobotics
                        ? 'Search UNO, L298N, BO motor, LiPo, HC-SR04...'
                        : 'Search battery, ESP32, Raspberry Pi, LED...'
                    }
                    aria-label="Search electronics components"
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#111B26] border border-white/12 focus:border-[#38BDF8] text-[11.5px] text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Category Tabs (only non-empty compatible categories shown) */}
                {visibleCategoryTabs.length > 2 && (
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                    {visibleCategoryTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveCategory(tab.id)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                          effectiveCategory === tab.id
                            ? isRobotics
                              ? 'bg-[#0D9488] border-[#2DD4BF]/60 text-white'
                              : 'bg-[#0284C7] border-[#38BDF8]/60 text-white'
                            : 'bg-[#111B26] border-white/10 text-[#94A3B8] hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Large Visual Component Cards */}
                {filteredPalette.length === 0 ? (
                  <div className="py-5 px-3 text-center rounded-lg border border-dashed border-white/15 bg-[#111B26] text-[11px] text-[#94A3B8] space-y-1.5">
                    <div>
                      No compatible components match &ldquo;{searchQuery}&rdquo;
                    </div>
                    {!isRobotics && selectedPartId && onSelectPart && (
                      <button
                        type="button"
                        onClick={() => onSelectPart(null)}
                        className="text-[10.5px] font-semibold text-[#38BDF8] hover:text-white underline cursor-pointer"
                      >
                        Clear selection filter
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 max-h-[228px] overflow-y-auto pr-0.5">
                    {filteredPalette.map((item) => {
                      const isActiveBoardCard =
                        item.kind === 'arduino' &&
                        item.boardId === boardId &&
                        customParts.some((p) => p.kind === 'arduino');
                      return (
                        <button
                          key={item.key}
                          type="button"
                          draggable
                          onDragStart={(e) => handleDragStart(e, item)}
                          onDragEnd={handleDragEnd}
                          onClick={() =>
                            onQuickAddCustomPart({
                              kind: item.kind,
                              boardId: item.boardId,
                              colorName: item.colorName,
                            })
                          }
                          title={`Drag ${item.label} onto canvas or click to add`}
                          className={`group flex flex-col items-center gap-1 p-2 rounded-lg text-center transition-all cursor-grab active:cursor-grabbing border ${
                            isActiveBoardCard
                              ? 'bg-[#0E2434] border-[#38BDF8] ring-1 ring-[#38BDF8]/30'
                              : 'bg-[#111B26] hover:bg-[#162434] border-white/10 hover:border-[#38BDF8]/65'
                          }`}
                        >
                          <div className="w-full h-12 rounded-md bg-[#090F16] group-hover:bg-[#0D1620] border border-white/8 flex items-center justify-center">
                            <PartVisualArtwork
                              kind={item.kind}
                              boardId={item.boardId}
                              colorName={item.colorName}
                              sizeClass="w-11 h-11"
                            />
                          </div>
                          <span className="text-[11px] font-bold text-[#F1F5F9] leading-tight truncate w-full">
                            {item.shortLabel}
                          </span>
                          <span className="text-[9.5px] font-mono text-[#94A3B8] leading-none truncate w-full">
                            {item.spec}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Breadboard Size Slider — only shown when a breadboard is on the canvas */}
              {showBreadboard && !isRobotics && (
                <div className="pt-2.5 border-t border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">Breadboard Size</span>
                    <span className="font-bold text-[#38BDF8] tabular-nums">
                      {bbCols} cols · {bbCols * 10 + getBbRailHoleCount(bbCols) * 4}pt
                    </span>
                  </div>
                  <input
                    type="range"
                    min={effectiveMinCols}
                    max={BB_MAX_COLS}
                    step={2}
                    value={Math.max(effectiveMinCols, bbCols)}
                    onChange={(e) => onBbColsChange(Number(e.target.value))}
                    aria-label="Breadboard size in columns"
                    className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                  />
                </div>
              )}

              {/* Placed Parts Inspector */}
              {customParts.length > 0 && (
                <div className="pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#94A3B8]">
                      {isRobotics ? `Mounted on Rover (${customParts.length})` : `On Workbench (${customParts.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={onClearCustomParts}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#94A3B8] hover:text-[#FCA5A5] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[176px] overflow-y-auto pr-0.5">
                    {customParts.map((part) => {
                      const isSelected = selectedPartId === part.id;
                      const locLabel =
                        part.placementMode === 'chassis'
                          ? 'Chassis'
                          : part.kind === 'arduino' || part.kind === 'breadboard'
                            ? 'Board'
                            : part.placementMode === 'bench'
                              ? 'Desk'
                              : part.socketIds && part.socketIds.length >= 2
                                ? (() => {
                                    const p0 = part.socketIds[0].split(':');
                                    const pLast = part.socketIds[part.socketIds.length - 1].split(':');
                                    return `${p0[1]}${Number(p0[2]) + 1}-${pLast[1]}${Number(pLast[2]) + 1}`;
                                  })()
                                : 'BB';

                      const partTitle = partDisplayName(part, boardId);
                      const bindingInfo = describePartBinding(part, solveResult);
                      const canFlip =
                        part.kind === 'led' ||
                        part.kind === 'buzzer' ||
                        part.kind === 'capacitor' ||
                        part.kind === 'diode';

                      return (
                        <div
                          key={part.id}
                          onClick={() => onSelectPart?.(isSelected ? null : part.id)}
                          className={`px-2.5 py-2 rounded-lg border space-y-1.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#0E2434] border-[#38BDF8] ring-1 ring-[#38BDF8]/25'
                              : 'bg-[#111B26] border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <PartVisualArtwork
                                kind={part.kind}
                                boardId={part.kind === 'arduino' ? boardId : undefined}
                                colorName={part.colorName}
                                sizeClass="w-5 h-5"
                              />
                              <span className="text-[11px] font-bold text-[#F1F5F9] truncate">
                                {partTitle}
                              </span>
                              <span className="text-[9.5px] font-mono text-[#94A3B8] shrink-0">
                                {locLabel}
                              </span>
                            </div>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {canFlip && onFlipPartPolarity && (
                                <button
                                  type="button"
                                  onClick={() => onFlipPartPolarity(part.id)}
                                  title="Flip polarity (+/-)"
                                  className="p-1 rounded text-[#94A3B8] hover:text-[#38BDF8] hover:bg-white/10 cursor-pointer"
                                >
                                  <FlipHorizontal2 className="w-3 h-3" />
                                </button>
                              )}

                              {part.kind === 'resistor' && onRotateResistor && (
                                <button
                                  type="button"
                                  onClick={() => onRotateResistor(part.id)}
                                  title="Rotate resistor"
                                  className="p-1 rounded text-[#94A3B8] hover:text-[#38BDF8] hover:bg-white/10 cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                </button>
                              )}

                              {part.kind === 'button' && (
                                <button
                                  type="button"
                                  onPointerDown={() => onCustomButtonChange(part.id, true)}
                                  onPointerUp={() => onCustomButtonChange(part.id, false)}
                                  onPointerLeave={() => onCustomButtonChange(part.id, false)}
                                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold border cursor-pointer ${
                                    customPressedButtons[part.id]
                                      ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                                      : 'bg-[#182534] border-white/15 text-[#CBD5E1]'
                                  }`}
                                >
                                  {customPressedButtons[part.id] ? 'Down' : 'Press'}
                                </button>
                              )}

                              {(part.kind === 'slideswitch' || part.kind === 'toggleswitch') && (
                                <button
                                  type="button"
                                  onClick={() => onToggleSlideSwitch(part.id)}
                                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold border cursor-pointer ${
                                    slideSwitchStates[part.id]
                                      ? 'bg-[#10B981] border-[#34D399] text-[#052E16]'
                                      : 'bg-[#182534] border-white/15 text-[#CBD5E1]'
                                  }`}
                                >
                                  {slideSwitchStates[part.id] ? 'ON' : 'OFF'}
                                </button>
                              )}

                              {part.kind === 'pot' && (
                                <span className="font-mono text-[10px] font-bold text-[#38BDF8] tabular-nums">
                                  {customPotValues[part.id] ?? 512}
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() => onRemoveCustomPart(part.id)}
                                aria-label={`Remove ${partTitle}`}
                                className="p-1 rounded text-[#64748B] hover:text-[#FCA5A5] hover:bg-red-500/15 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {bindingInfo && (
                            <div
                              className={`font-mono text-[10px] font-medium ${
                                bindingInfo.tone === 'ok'
                                  ? 'text-[#4ADE80]'
                                  : bindingInfo.tone === 'warn'
                                    ? 'text-[#FBBF24]'
                                    : 'text-[#94A3B8]'
                              }`}
                            >
                              {bindingInfo.text}
                            </div>
                          )}

                          {/* PSU Voltage Selector */}
                          {part.kind === 'psu' && onUpdateStudentPart && (
                            <div
                              className="flex items-center gap-1 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {PSU_VOLTAGE_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => onUpdateStudentPart(part.id, { psuVoltage: opt.value })}
                                  className={`flex-1 py-0.5 rounded font-mono text-[9.5px] font-bold border cursor-pointer ${
                                    (part.psuVoltage ?? 5) === opt.value
                                      ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                                      : 'bg-[#0D1620] border-white/12 text-[#94A3B8] hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Multimeter Mode Dial Selector */}
                          {part.kind === 'multimeter' && onUpdateStudentPart && (
                            <div
                              className="flex items-center gap-1 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {MULTIMETER_MODE_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  title={opt.label}
                                  onClick={() =>
                                    onUpdateStudentPart(part.id, { multimeterMode: opt.value })
                                  }
                                  className={`flex-1 py-0.5 rounded font-mono text-[9.5px] font-bold border cursor-pointer ${
                                    (part.multimeterMode ?? 'DCV') === opt.value
                                      ? 'bg-[#EAB308] border-[#FACC15] text-[#0F172A]'
                                      : 'bg-[#0D1620] border-white/12 text-[#94A3B8] hover:text-white'
                                  }`}
                                >
                                  {opt.shortLabel}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Component Value Editor: Resistor Ohm Value */}
                          {isSelected && part.kind === 'resistor' && onUpdateStudentPart && (
                            <div
                              className="flex flex-wrap gap-1 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {RESISTOR_OHM_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() =>
                                    onUpdateStudentPart(part.id, { resistorOhms: opt.value })
                                  }
                                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold border cursor-pointer ${
                                    (part.resistorOhms ?? 220) === opt.value
                                      ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                                      : 'bg-[#0D1620] border-white/12 text-[#94A3B8] hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Component Value Editor: LED Color */}
                          {isSelected && part.kind === 'led' && onUpdateStudentPart && (
                            <div
                              className="flex items-center gap-1.5 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="font-mono text-[9.5px] text-[#94A3B8]">Color:</span>
                              {LED_COLOR_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  title={opt.label}
                                  aria-label={`Set LED color ${opt.label}`}
                                  onClick={() =>
                                    onUpdateStudentPart(part.id, { colorName: opt.value })
                                  }
                                  className={`w-4 h-4 rounded-full cursor-pointer ${
                                    (part.colorName ?? 'red') === opt.value
                                      ? 'ring-2 ring-white scale-110'
                                      : 'ring-1 ring-white/30'
                                  }`}
                                  style={{ backgroundColor: opt.hex }}
                                />
                              ))}
                            </div>
                          )}

                          {part.kind === 'pot' && (
                            <input
                              type="range"
                              min={0}
                              max={1023}
                              value={customPotValues[part.id] ?? 512}
                              onChange={(e) => onCustomPotChange(part.id, Number(e.target.value))}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Adjust potentiometer ${locLabel}`}
                              className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {hasBuildUltrasonic && (
                <div className="pt-2.5 border-t border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">HC-SR04 Target</span>
                    <span className="font-bold text-[#FB923C] tabular-nums">{ultrasonicCm} cm</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={200}
                    value={ultrasonicCm}
                    onChange={(e) => onUltrasonicDistanceChange(Number(e.target.value))}
                    aria-label="Ultrasonic target distance"
                    className="w-full h-1.5 accent-[#FB923C] cursor-pointer"
                  />
                </div>
              )}
            </>
          )}

          {/* AUTO-WIRE MODE ONLY: Active Board & Auto-Assembled Kit Inventory */}
          {workbenchMode === 'autowire' && (
            <div className="space-y-2.5">
              <div className="pb-2 border-b border-white/10 space-y-1">
                <div className="flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-semibold text-[#CBD5E1]">Breadboard Size</span>
                  <span className="font-bold text-[#38BDF8] tabular-nums">
                    {bbCols} cols · {bbCols * 10 + getBbRailHoleCount(bbCols) * 4}pt
                  </span>
                </div>
                <input
                  type="range"
                  min={effectiveMinCols}
                  max={BB_MAX_COLS}
                  step={2}
                  value={Math.max(effectiveMinCols, bbCols)}
                  onChange={(e) => onBbColsChange(Number(e.target.value))}
                  aria-label="Breadboard size in columns"
                  className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-[#94A3B8]">
                <span className="text-white font-bold">{boardProfile.shortLabel}</span>
                {assemblyPlan.leds.map((l) => (
                  <span key={l.pin} className="text-[#FBBF24]">
                    · LED D{l.pin}
                  </span>
                ))}
                {assemblyPlan.rgb && (
                  <span className="text-[#C4B5FD]">
                    · RGB D{assemblyPlan.rgb.rPin}/{assemblyPlan.rgb.gPin}/{assemblyPlan.rgb.bPin}
                  </span>
                )}
                {assemblyPlan.buzzer && (
                  <span className="text-[#A78BFA]">· Buzzer D{assemblyPlan.buzzer.pin}</span>
                )}
                {assemblyPlan.servo && (
                  <span className="text-[#38BDF8]">· Servo D{assemblyPlan.servo.pin}</span>
                )}
                {assemblyPlan.motor && (
                  <span className="text-[#F472B6]">
                    · Fan D{assemblyPlan.motor.dirPin}/D{assemblyPlan.motor.pwmPin}
                  </span>
                )}
                {assemblyPlan.lcd && <span className="text-[#34D399]">· 16×2 LCD</span>}
                {assemblyPlan.oled && <span className="text-[#38BDF8]">· OLED</span>}
                {assemblyPlan.sevenSeg && <span className="text-[#F87171]">· 7-Seg</span>}
              </div>

              {assemblyPlan.button && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] font-semibold text-white">
                    Button D{assemblyPlan.button.pin}
                  </span>
                  <button
                    type="button"
                    onPointerDown={() => onButtonChange(assemblyPlan.button!.pin, true)}
                    onPointerUp={() => onButtonChange(assemblyPlan.button!.pin, false)}
                    onPointerLeave={() => onButtonChange(assemblyPlan.button!.pin, false)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[10.5px] font-bold border transition-colors cursor-pointer ${
                      pressedButtons[assemblyPlan.button.pin]
                        ? 'bg-[#DC2626] border-[#F87171] text-white'
                        : 'bg-[#111B26] border-white/15 text-[#E2E8F0] hover:bg-[#1B2B3C]'
                    }`}
                  >
                    {pressedButtons[assemblyPlan.button.pin] ? 'Pressed (HIGH)' : 'Hold to Press'}
                  </button>
                </div>
              )}

              {assemblyPlan.slideSwitch && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] font-semibold text-white">
                    Slide Switch D{assemblyPlan.slideSwitch.pin}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleSlideSwitch(`pin:${assemblyPlan.slideSwitch!.pin}`)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[10.5px] font-bold border transition-colors cursor-pointer ${
                      slideSwitchStates[`pin:${assemblyPlan.slideSwitch.pin}`]
                        ? 'bg-[#0284C7] border-[#38BDF8] text-white'
                        : 'bg-[#111B26] border-white/15 text-[#E2E8F0]'
                    }`}
                  >
                    {slideSwitchStates[`pin:${assemblyPlan.slideSwitch.pin}`] ? 'ON (HIGH)' : 'OFF (LOW)'}
                  </button>
                </div>
              )}

              {assemblyPlan.pot && (
                <div className="pt-1 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">Pot {assemblyPlan.pot.analogPin}</span>
                    <span className="font-bold text-[#38BDF8] tabular-nums">
                      {analogValues[assemblyPlan.pot.analogPin] ?? 512}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1023}
                    value={analogValues[assemblyPlan.pot.analogPin] ?? 512}
                    onChange={(e) => onPotChange(assemblyPlan.pot!.analogPin, Number(e.target.value))}
                    aria-label={`Potentiometer ${assemblyPlan.pot.analogPin}`}
                    className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                  />
                </div>
              )}

              {assemblyPlan.ultrasonic && (
                <div className="pt-1 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">HC-SR04 Target</span>
                    <span className="font-bold text-[#FB923C] tabular-nums">{ultrasonicCm} cm</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={200}
                    value={ultrasonicCm}
                    onChange={(e) => onUltrasonicDistanceChange(Number(e.target.value))}
                    aria-label="Ultrasonic target distance"
                    className="w-full h-1.5 accent-[#FB923C] cursor-pointer"
                  />
                </div>
              )}
            </div>
          )}

          {/* Shared Environment Sensor Sliders */}
          {showLdrSlider && (
            <div className="pt-2.5 border-t border-white/10 space-y-1">
              <div className="flex items-center justify-between font-mono text-[10.5px]">
                <span className="font-semibold text-[#CBD5E1]">Ambient Light (LDR)</span>
                <span className="font-bold text-[#FBBF24] tabular-nums">{ambientLightPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={ambientLightPct}
                onChange={(e) => onAmbientLightChange(Number(e.target.value))}
                aria-label="Ambient light percentage for LDR"
                className="w-full h-1.5 accent-[#FBBF24] cursor-pointer"
              />
            </div>
          )}

          {showDhtSlider && (
            <div className="pt-2.5 border-t border-white/10 space-y-1.5">
              <div className="space-y-0.5">
                <div className="flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-semibold text-[#CBD5E1]">DHT11 Temp</span>
                  <span className="font-bold text-[#38BDF8] tabular-nums">{dhtTempC}°C</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={dhtTempC}
                  onChange={(e) => onDhtTempChange(Number(e.target.value))}
                  aria-label="DHT11 temperature in Celsius"
                  className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-semibold text-[#CBD5E1]">DHT11 Humidity</span>
                  <span className="font-bold text-[#2DD4BF] tabular-nums">{dhtHumidityPct}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={90}
                  value={dhtHumidityPct}
                  onChange={(e) => onDhtHumidityChange(Number(e.target.value))}
                  aria-label="DHT humidity percentage"
                  className="w-full h-1.5 accent-[#2DD4BF] cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Live Environment Controls for Expanded Sensors */}
          {extraSensors && onExtraSensorsChange && (
            <>
              {hasGasSensor && (
                <div className="pt-2.5 border-t border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">MQ-2 Gas / Smoke</span>
                    <span className="font-bold text-[#F97316] tabular-nums">{extraSensors.gasPpm} ppm</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={1000}
                    value={extraSensors.gasPpm}
                    onChange={(e) => onExtraSensorsChange({ gasPpm: Number(e.target.value) })}
                    aria-label="MQ-2 gas concentration in ppm"
                    className="w-full h-1.5 accent-[#F97316] cursor-pointer"
                  />
                </div>
              )}

              {hasFlameSensor && (
                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold text-[#CBD5E1]">
                    IR Flame Source
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onExtraSensorsChange({ flameDetected: !extraSensors.flameDetected })
                    }
                    className={`px-2.5 py-1 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                      extraSensors.flameDetected
                        ? 'bg-[#EA580C] border-[#FB923C] text-white'
                        : 'bg-[#111B26] border-white/15 text-[#94A3B8]'
                    }`}
                  >
                    {extraSensors.flameDetected ? 'FIRE DETECTED' : 'No Flame'}
                  </button>
                </div>
              )}

              {hasPirSensor && (
                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold text-[#CBD5E1]">
                    PIR Motion Trigger
                  </span>
                  <button
                    type="button"
                    onClick={() => onExtraSensorsChange({ pirMotion: !extraSensors.pirMotion })}
                    className={`px-2.5 py-1 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                      extraSensors.pirMotion
                        ? 'bg-[#10B981] border-[#34D399] text-[#052E16]'
                        : 'bg-[#111B26] border-white/15 text-[#94A3B8]'
                    }`}
                  >
                    {extraSensors.pirMotion ? 'MOTION HIGH' : 'Idle'}
                  </button>
                </div>
              )}

              {hasIrObstacle && (
                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-semibold text-[#CBD5E1]">
                    IR Obstacle Target
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onExtraSensorsChange({ irObstacle: !extraSensors.irObstacle })
                    }
                    className={`px-2.5 py-1 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                      extraSensors.irObstacle
                        ? 'bg-[#EF4444] border-[#FCA5A5] text-white'
                        : 'bg-[#111B26] border-white/15 text-[#94A3B8]'
                    }`}
                  >
                    {extraSensors.irObstacle ? 'BLOCKED' : 'Clear'}
                  </button>
                </div>
              )}

              {hasGyroSensor && (
                <div className="pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="font-semibold text-[#CBD5E1]">MPU-6050 Pitch (X)</span>
                      <span className="font-bold text-[#38BDF8] tabular-nums">{extraSensors.gyroTiltX}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={extraSensors.gyroTiltX}
                      onChange={(e) => onExtraSensorsChange({ gyroTiltX: Number(e.target.value) })}
                      aria-label="MPU-6050 pitch angle"
                      className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="font-semibold text-[#CBD5E1]">MPU-6050 Roll (Y)</span>
                      <span className="font-bold text-[#4ADE80] tabular-nums">{extraSensors.gyroTiltY}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={extraSensors.gyroTiltY}
                      onChange={(e) => onExtraSensorsChange({ gyroTiltY: Number(e.target.value) })}
                      aria-label="MPU-6050 roll angle"
                      className="w-full h-1.5 accent-[#4ADE80] cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {hasSoilSensor && (
                <div className="pt-2.5 border-t border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">Soil Moisture</span>
                    <span className="font-bold text-[#2DD4BF] tabular-nums">{extraSensors.soilMoisturePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={extraSensors.soilMoisturePct}
                    onChange={(e) =>
                      onExtraSensorsChange({ soilMoisturePct: Number(e.target.value) })
                    }
                    aria-label="Soil moisture percentage"
                    className="w-full h-1.5 accent-[#2DD4BF] cursor-pointer"
                  />
                </div>
              )}

              {hasSoundSensor && (
                <div className="pt-2.5 border-t border-white/10 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className="font-semibold text-[#CBD5E1]">Mic Sound Level</span>
                    <span className="font-bold text-[#FACC15] tabular-nums">{extraSensors.soundLevelPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={extraSensors.soundLevelPct}
                    onChange={(e) =>
                      onExtraSensorsChange({ soundLevelPct: Number(e.target.value) })
                    }
                    aria-label="Sound sensor loudness percentage"
                    className="w-full h-1.5 accent-[#FACC15] cursor-pointer"
                  />
                </div>
              )}

              {hasJoystick && (
                <div className="pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="font-semibold text-[#CBD5E1]">Joystick X</span>
                      <span className="font-bold text-[#38BDF8] tabular-nums">{extraSensors.joystickX}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={extraSensors.joystickX}
                      onChange={(e) => onExtraSensorsChange({ joystickX: Number(e.target.value) })}
                      aria-label="Joystick X axis"
                      className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="font-semibold text-[#CBD5E1]">Joystick Y</span>
                      <span className="font-bold text-[#A78BFA] tabular-nums">{extraSensors.joystickY}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={extraSensors.joystickY}
                      onChange={(e) => onExtraSensorsChange({ joystickY: Number(e.target.value) })}
                      aria-label="Joystick Y axis"
                      className="w-full h-1.5 accent-[#A78BFA] cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
