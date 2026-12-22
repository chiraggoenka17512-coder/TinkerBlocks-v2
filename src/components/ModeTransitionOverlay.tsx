import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Activity, Cpu } from 'lucide-react';
import { THEME_TOKENS } from '../theme/tokens';

const HARDWARE_TIPS = [
  'Warming up the soldering iron…',
  'Checking breadboard continuity…',
  'Syncing 3D viewport lighting…',
  'Calibrating ultrasonic sonar…',
  'Verifying jumper wire routing…',
  'Initializing physics engine…',
];

const LED_COLORS = [
  THEME_TOKENS.accent,
  THEME_TOKENS.accentGreen,
  THEME_TOKENS.accentAmber,
];

interface TransitionContextValue {
  runTransition: (label: string, action: () => void) => void;
}

const TransitionContext = createContext<TransitionContextValue>({
  runTransition: (_label, action) => action(),
});

export function useTransitionLoader() {
  return useContext(TransitionContext);
}

/**
 * Global navigation loader mounted ABOVE all early returns.
 * Paints the glassmorphic overlay BEFORE executing heavy Three.js / Blockly mounts.
 */
export function TransitionProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const [label, setLabel] = useState('Studio');
  const [tipIndex, setTipIndex] = useState(0);
  const [litLeds, setLitLeds] = useState<boolean[]>([true, false, true]);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  const runTransition = useCallback((nextLabel: string, action: () => void) => {
    clearTimers();
    setLabel(nextLabel);
    setTipIndex((prev) => (prev + 1) % HARDWARE_TIPS.length);
    setVisible(true);
    setFading(false);

    requestAnimationFrame(() => {
      const mountTimer = window.setTimeout(() => {
        action();
        requestAnimationFrame(() => {
          const fadeTimer = window.setTimeout(() => setFading(true), 220);
          const hideTimer = window.setTimeout(() => setVisible(false), 440);
          timersRef.current.push(fadeTimer, hideTimer);
        });
      }, 28);
      timersRef.current.push(mountTimer);
    });
  }, []);

  const toggleLed = (idx: number) => {
    setLitLeds((prev) => prev.map((on, i) => (i === idx ? !on : on)));
  };

  return (
    <TransitionContext.Provider value={{ runTransition }}>
      {children}
      {visible && (
        <div
          role="status"
          aria-live="polite"
          style={{ backgroundColor: 'rgba(9, 11, 14, 0.86)' }}
          className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center backdrop-blur-md transition-opacity duration-200 ${
            fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="tb-glass flex flex-col items-center gap-4 px-8 py-6">
            <div className="flex items-center gap-2" style={{ color: THEME_TOKENS.accent }}>
              <Cpu className="w-5 h-5" strokeWidth={1.5} />
              <Activity className="w-5 h-5 animate-pulse" strokeWidth={1.5} />
            </div>

            <div className="text-center">
              <div
                className="font-semibold tracking-tight"
                style={{ fontSize: '13px', color: THEME_TOKENS.textPrimary }}
              >
                Opening {label}
              </div>
              <div
                className="mt-1 tb-numeric"
                style={{ fontSize: '12px', color: THEME_TOKENS.textMuted }}
              >
                {HARDWARE_TIPS[tipIndex]}
              </div>
            </div>

            <div className="flex items-center gap-3 mt-1" title="Toggle LEDs while loading">
              {LED_COLORS.map((color, idx) => {
                const on = litLeds[idx];
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => toggleLed(idx)}
                    className="w-3.5 h-3.5 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: on ? color : THEME_TOKENS.bgElevated,
                      border: `1px solid ${THEME_TOKENS.borderHairline}`,
                      boxShadow: on ? `0 0 10px ${color}` : 'none',
                    }}
                    aria-label={`Toggle loader LED ${idx + 1}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </TransitionContext.Provider>
  );
}
