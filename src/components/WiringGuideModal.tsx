import {
  Cable,
  X,
  Lightbulb,
  Cpu,
  Radio,
  CircleDot,
  Sliders,
  Volume2,
  Palette,
  Cog,
} from 'lucide-react';
import { BOARD_PROFILES, type BoardId, type ProgramAst } from '../arduino/types';

interface WiringGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  ast: ProgramAst;
  boardId: BoardId;
}

interface WiringItem {
  id: string;
  component: string;
  pins: string;
  wiringTip: string;
  wireColor: string;
  category: 'led' | 'servo' | 'ultrasonic' | 'button' | 'analog' | 'buzzer' | 'rgb' | 'motor';
}

export function WiringGuideModal({
  isOpen,
  onClose,
  ast,
  boardId,
}: WiringGuideModalProps) {
  if (!isOpen) return null;

  const items: WiringItem[] = [];
  const usedDigitalPins = new Set<number>();

  for (const pin of ast.digitalOutputPins) {
    usedDigitalPins.add(pin);
    items.push({
      id: `led_${pin}`,
      component: `LED on Pin D${pin}`,
      pins: `D${pin} & GND`,
      wiringTip:
        pin === 13
          ? 'Uses onboard "L" LED automatically, or wire an external LED (+) via a 220Ω resistor to D13 and (-) to GND.'
          : `Connect LED long leg (+) through a 220Ω resistor to Pin D${pin}, and short leg (-) to GND.`,
      wireColor: '#0284C7',
      category: 'led',
    });
  }

  for (const pin of ast.pwmPins) {
    usedDigitalPins.add(pin);
    items.push({
      id: `pwm_${pin}`,
      component: `PWM Dimmer / LED on Pin D${pin}~`,
      pins: `D${pin}~ & GND`,
      wiringTip: `Connect LED (+) through a 220Ω resistor to PWM Pin D${pin}~ (marked with ~) and (-) to GND.`,
      wireColor: '#0EA5E9',
      category: 'led',
    });
  }

  for (const rgb of ast.rgbConfigs) {
    usedDigitalPins.add(rgb.rPin);
    usedDigitalPins.add(rgb.gPin);
    usedDigitalPins.add(rgb.bPin);
    items.push({
      id: `rgb_${rgb.rPin}_${rgb.gPin}_${rgb.bPin}`,
      component: `Common-Cathode RGB LED`,
      pins: `R D${rgb.rPin}~, G D${rgb.gPin}~, B D${rgb.bPin}~, GND`,
      wiringTip: `Connect Red leg -> 220Ω resistor -> D${rgb.rPin}~, Green leg -> 220Ω -> D${rgb.gPin}~, Blue leg -> 220Ω -> D${rgb.bPin}~, and longest Common Cathode leg -> GND.`,
      wireColor: '#EC4899',
      category: 'rgb',
    });
  }

  for (const motor of ast.motorConfigs) {
    usedDigitalPins.add(motor.dirPin);
    usedDigitalPins.add(motor.pwmPin);
    items.push({
      id: `motor_${motor.dirPin}_${motor.pwmPin}`,
      component: `DC Motor (via L298N / Driver)`,
      pins: `Dir D${motor.dirPin}, PWM D${motor.pwmPin}~, GND`,
      wiringTip: `Connect motor driver Direction input -> Pin D${motor.dirPin} and Speed (ENA/PWM) -> Pin D${motor.pwmPin}~. Connect driver GND to Arduino GND and power motor via external battery pack.`,
      wireColor: '#DB2777',
      category: 'motor',
    });
  }

  for (const pin of ast.servoPins) {
    usedDigitalPins.add(pin);
    items.push({
      id: `servo_${pin}`,
      component: `Servo Motor (Pin D${pin})`,
      pins: `D${pin}, 5V, GND`,
      wiringTip: `Orange/Yellow Signal wire -> Pin D${pin}; Red wire -> 5V; Brown/Black wire -> GND.`,
      wireColor: '#059669',
      category: 'servo',
    });
  }

  for (const pair of ast.ultrasonicPairs) {
    usedDigitalPins.add(pair.trigPin);
    usedDigitalPins.add(pair.echoPin);
    items.push({
      id: `us_${pair.trigPin}_${pair.echoPin}`,
      component: 'HC-SR04 Ultrasonic Sensor',
      pins: `Trig D${pair.trigPin}, Echo D${pair.echoPin}, 5V, GND`,
      wiringTip: `VCC -> 5V, GND -> GND, Trig -> Pin D${pair.trigPin}, Echo -> Pin D${pair.echoPin}.`,
      wireColor: '#10B981',
      category: 'ultrasonic',
    });
  }

  for (const pin of ast.buttonPins) {
    usedDigitalPins.add(pin);
    items.push({
      id: `btn_${pin}`,
      component: `Pushbutton on Pin D${pin}`,
      pins: `D${pin} & GND`,
      wiringTip: `Connect one side of the pushbutton to Pin D${pin} and the opposite side to GND (uses built-in INPUT_PULLUP).`,
      wireColor: '#F59E0B',
      category: 'button',
    });
  }

  for (const pin of ast.analogPins) {
    items.push({
      id: `pot_${pin}`,
      component: `Potentiometer Knob on ${pin}`,
      pins: `${pin}, 5V, GND`,
      wiringTip: `Outer pin 1 -> 5V, middle wiper pin -> ${pin}, outer pin 3 -> GND.`,
      wireColor: '#EA580C',
      category: 'analog',
    });
  }

  for (const pin of ast.buzzerPins) {
    usedDigitalPins.add(pin);
    items.push({
      id: `buz_${pin}`,
      component: `Piezo Buzzer on Pin D${pin}`,
      pins: `D${pin} & GND`,
      wiringTip: `Connect the positive (+) leg of the piezo buzzer to Pin D${pin} and the negative (-) leg to GND.`,
      wireColor: '#8B5CF6',
      category: 'buzzer',
    });
  }

  const renderIcon = (cat: WiringItem['category']) => {
    switch (cat) {
      case 'led':
        return <Lightbulb className="w-4 h-4" />;
      case 'rgb':
        return <Palette className="w-4 h-4" />;
      case 'motor':
        return <Cog className="w-4 h-4" />;
      case 'servo':
        return <Cpu className="w-4 h-4" />;
      case 'ultrasonic':
        return <Radio className="w-4 h-4" />;
      case 'button':
        return <CircleDot className="w-4 h-4" />;
      case 'analog':
        return <Sliders className="w-4 h-4" />;
      case 'buzzer':
        return <Volume2 className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wiring-guide-title"
    >
      <div className="w-full max-w-2xl bg-white border border-[#E2DDD3] rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2DDD3] bg-[#FAF8F4]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EEF6FF] text-[#0284C7] flex items-center justify-center">
              <Cable className="w-4 h-4" />
            </div>
            <div>
              <h2 id="wiring-guide-title" className="font-display text-lg font-bold text-[#1E293B]">
                Wiring Guide
              </h2>
              <p className="text-xs text-[#64748B]">
                Physical pin connections for your current blocks · {BOARD_PROFILES[boardId].label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wiring guide"
            className="p-2 rounded-lg text-[#64748B] hover:bg-[#EAE4D7] hover:text-[#1E293B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Active Pin Map Summary */}
          <div className="bg-[#FAF8F4] border border-[#E2DDD3] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
              <span>Active Pins Highlighted on Your Board</span>
              <span className="tabular-nums">
                {usedDigitalPins.size + ast.analogPins.length} pins in use
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((pin) => {
                const active = usedDigitalPins.has(pin);
                return (
                  <div
                    key={pin}
                    className={`px-2.5 py-1.5 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors ${
                      active
                        ? 'bg-[#0284C7] text-white border-[#0284C7]'
                        : 'bg-white text-[#94A3B8] border-[#E2DDD3]'
                    }`}
                  >
                    D{pin}
                  </div>
                );
              })}
              {(['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] as const).map((apin) => {
                const active = ast.analogPins.includes(apin);
                return (
                  <div
                    key={apin}
                    className={`px-2.5 py-1.5 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors ${
                      active
                        ? 'bg-[#EA580C] text-white border-[#EA580C]'
                        : 'bg-white text-[#94A3B8] border-[#E2DDD3]'
                    }`}
                  >
                    {apin}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dynamic Wiring Instructions */}
          {items.length === 0 ? (
            <div className="text-center py-8 px-4 border border-dashed border-[#CBD5E1] rounded-xl bg-[#FAF8F4]">
              <p className="text-sm font-semibold text-[#1E293B]">
                No hardware pin blocks detected yet
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                Drag an LED, Servo, Ultrasonic, Button, Potentiometer, or Buzzer block inside On Start or Forever to see its exact wiring steps here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3.5 p-4 rounded-xl border border-[#E2DDD3] bg-white"
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 mt-0.5"
                    style={{ backgroundColor: item.wireColor }}
                  >
                    {renderIcon(item.category)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#1E293B]">{item.component}</h3>
                      <span className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums">
                        {item.pins}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed mt-1">
                      {item.wiringTip}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* HC-05 Bluetooth Reminder when Uno HC-05 selected */}
          {boardId === 'uno-hc05' && (
            <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-1">
              <p className="font-bold">HC-05 Bluetooth Module Tip</p>
              <p>
                Wire HC-05 VCC to 5V, GND to GND, TXD to Arduino Pin 0 (RX), and RXD to Arduino Pin 1 (TX). Unplug TX/RX if flashing over USB, or press Reset on the Uno right as you click Upload via Bluetooth.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
