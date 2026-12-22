import type { CircuitAssemblyPlan } from './autoAssembler';

export interface CircuitContinuityReport {
  has5vTop: boolean;
  hasGndTop: boolean;
  has5vBot: boolean;
  hasGndBot: boolean;
  ledOk: Record<number, boolean>;
  rgbOk: { r: boolean; g: boolean; b: boolean };
  buttonOk: boolean;
  potOk: boolean;
  buzzerOk: boolean;
  ultrasonicOk: boolean;
  servoOk: boolean;
  motorOk: boolean;
  lcdOk: boolean;
  oledOk: boolean;
  ldrOk: boolean;
  dhtOk: boolean;
  sevenSegOk: boolean;
  slideSwitchOk: boolean;
}

/**
 * Validates whether each component's electrical circuit loop (Pin -> Component -> Rail -> GND)
 * is intact given the set of student-toggled open-circuit wire IDs.
 */
export function evaluateCircuitContinuity(
  plan: CircuitAssemblyPlan,
  disconnectedWireIds: Set<string>,
): CircuitContinuityReport {
  const up = (id: string) => !disconnectedWireIds.has(id);

  const has5vTop = up('pwr_5v');
  const hasGndTop = up('pwr_gnd');
  const has5vBot = has5vTop && up('rail_vcc_bridge');
  const hasGndBot = hasGndTop && up('rail_gnd_bridge');

  const ledOk: Record<number, boolean> = {};
  plan.leds.forEach((led) => {
    ledOk[led.pin] = up(led.sigWireId) && up(led.gndWireId) && hasGndTop;
  });

  const rgbOk = plan.rgb
    ? {
        r: up(plan.rgb.wireIds.r) && up(plan.rgb.wireIds.gnd) && hasGndTop,
        g: up(plan.rgb.wireIds.g) && up(plan.rgb.wireIds.gnd) && hasGndTop,
        b: up(plan.rgb.wireIds.b) && up(plan.rgb.wireIds.gnd) && hasGndTop,
      }
    : { r: false, g: false, b: false };

  const buttonOk = plan.button
    ? has5vTop && up(plan.button.vccWireId) && up(plan.button.sigWireId)
    : false;

  const potOk = plan.pot
    ? has5vBot && hasGndBot && up(plan.pot.vccWireId) && up(plan.pot.gndWireId) && up(plan.pot.sigWireId)
    : false;

  const buzzerOk = plan.buzzer
    ? hasGndBot && up(plan.buzzer.sigWireId) && up(plan.buzzer.gndWireId)
    : false;

  const ultrasonicOk = plan.ultrasonic
    ? has5vBot &&
      hasGndBot &&
      up(plan.ultrasonic.vccWireId) &&
      up(plan.ultrasonic.gndWireId) &&
      up(plan.ultrasonic.trigWireId) &&
      up(plan.ultrasonic.echoWireId)
    : false;

  const servoOk = plan.servo
    ? has5vTop &&
      hasGndTop &&
      up(plan.servo.vccWireId) &&
      up(plan.servo.gndWireId) &&
      up(plan.servo.sigWireId)
    : false;

  const motorOk = plan.motor
    ? hasGndBot &&
      up(plan.motor.dirWireId) &&
      up(plan.motor.pwmWireId) &&
      up(plan.motor.gndWireId)
    : false;

  const lcdOk = plan.lcd
    ? has5vTop &&
      hasGndTop &&
      up(plan.lcd.vccWireId) &&
      up(plan.lcd.gndWireId) &&
      up(plan.lcd.sdaWireId) &&
      up(plan.lcd.sclWireId)
    : false;

  const oledOk = plan.oled
    ? has5vTop &&
      hasGndTop &&
      up(plan.oled.vccWireId) &&
      up(plan.oled.gndWireId) &&
      up(plan.oled.sdaWireId) &&
      up(plan.oled.sclWireId)
    : false;

  const ldrOk = plan.ldr
    ? has5vBot && up(plan.ldr.vccWireId) && up(plan.ldr.sigWireId)
    : false;

  const dhtOk = plan.dht11
    ? has5vTop &&
      hasGndTop &&
      up(plan.dht11.vccWireId) &&
      up(plan.dht11.sigWireId) &&
      up(plan.dht11.gndWireId)
    : false;

  const sevenSegOk = plan.sevenSeg
    ? hasGndTop && up(plan.sevenSeg.sigWireId) && up(plan.sevenSeg.gndWireId)
    : false;

  const slideSwitchOk = plan.slideSwitch
    ? hasGndTop && up(plan.slideSwitch.sigWireId) && up(plan.slideSwitch.gndWireId)
    : false;

  return {
    has5vTop,
    hasGndTop,
    has5vBot,
    hasGndBot,
    ledOk,
    rgbOk,
    buttonOk,
    potOk,
    buzzerOk,
    ultrasonicOk,
    servoOk,
    motorOk,
    lcdOk,
    oledOk,
    ldrOk,
    dhtOk,
    sevenSegOk,
    slideSwitchOk,
  };
}
