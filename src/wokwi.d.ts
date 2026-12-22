import type React from 'react';
import type {
  ArduinoUnoElement,
  BuzzerElement,
  HCSR04Element,
  LEDElement,
  PotentiometerElement,
  PushbuttonElement,
  RGBLedElement,
  ServoElement,
} from '@wokwi/elements';

type CustomElementProps<T> = React.DetailedHTMLProps<React.HTMLAttributes<T>, T> & Partial<T>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'wokwi-arduino-uno': CustomElementProps<ArduinoUnoElement>;
      'wokwi-led': CustomElementProps<LEDElement>;
      'wokwi-pushbutton': CustomElementProps<PushbuttonElement>;
      'wokwi-hc-sr04': CustomElementProps<HCSR04Element>;
      'wokwi-servo': CustomElementProps<ServoElement>;
      'wokwi-potentiometer': CustomElementProps<PotentiometerElement>;
      'wokwi-buzzer': CustomElementProps<BuzzerElement>;
      'wokwi-rgb-led': CustomElementProps<RGBLedElement>;
    }
  }
}
