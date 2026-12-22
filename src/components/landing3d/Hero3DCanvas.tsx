import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createSharedMaterialLibrary } from './materials';
import { createStudioPipeline } from './studioPipeline';
import { buildProceduralArduinoUno } from './arduinoUnoProcedural';
import { createWireframeField } from './wireframeField';
import { buildLandingCircuitExtension } from './circuitExtensionProcedural';
import type { StudioSoundEngine } from './soundEngine';

export interface IntroHudProgress {
  titleOpacity: number; // Fades in 0.0 - 0.8s
  secondaryHudOpacity: number; // Mission + Scroll prompt + Controls fade in 6.4 - 7.0s
  activeAct: number; // 0..4 corresponding to the 5 continuous scroll acts
}

export interface LiveCircuitTelemetry {
  red: number;
  amber: number;
  emerald: number;
  unoLedOn: boolean;
  timeSec: number;
}

interface Hero3DCanvasProps {
  scrollProgressRef: React.MutableRefObject<number>;
  soundEngineRef: React.MutableRefObject<StudioSoundEngine | null>;
  liveCircuitRef?: React.MutableRefObject<LiveCircuitTelemetry>;
  prefersReducedMotion: boolean;
  onHudProgressChange: (hud: IntroHudProgress) => void;
}

interface CalloutSpec {
  world: [number, number, number];
  elbowDx: number;
  elbowDy: number;
  shelfDx: number;
  label: string;
  sublabel: string;
  accent?: string;
}

interface CalloutDomRefs {
  group: SVGGElement | null;
  line: SVGPolylineElement | null;
  dot: SVGCircleElement | null;
  ring: SVGCircleElement | null;
  label: SVGTextElement | null;
  sublabel: SVGTextElement | null;
}

// Stage-specific hardware callouts (Acts 2, 3, 4, 5 — 3 clean architectural pins per stage)
const STAGE_CALLOUTS: Record<number, readonly CalloutSpec[]> = {
  1: [
    {
      world: [-3.02, 0.35, -0.86],
      elbowDx: -28,
      elbowDy: -118,
      shelfDx: 118,
      label: 'USB-C · ESP32-S3',
      sublabel: 'WI-FI / BLE 5.0 + SERIAL',
    },
    {
      world: [0.45, 0.85, -2.35],
      elbowDx: 26,
      elbowDy: -62,
      shelfDx: 122,
      label: 'DIGITAL GPIO · D0–D13',
      sublabel: '5V TTL / 6× PWM / CAN',
    },
    {
      world: [1.48, 0.25, 0.38],
      elbowDx: -28,
      elbowDy: 192,
      shelfDx: -124,
      label: 'RA4M1 · 12×8 MATRIX',
      sublabel: '48 MHZ ARM CORTEX-M4',
      accent: '#DC2626',
    },
  ],
  2: [
    {
      world: [-0.75, 1.3, -2.38],
      elbowDx: -48,
      elbowDy: -28,
      shelfDx: -116,
      label: 'D13 · RED SIGNAL',
      sublabel: 'SYNCED TO ONBOARD L',
      accent: '#DC2626',
    },
    {
      world: [-1.45, 1.72, 2.55],
      elbowDx: -56,
      elbowDy: 6,
      shelfDx: -118,
      label: 'DUPONT HARNESS',
      sublabel: 'D13 · D11 · D9 · 5V · GND',
    },
    {
      world: [0.75, 1.15, 2.38],
      elbowDx: 42,
      elbowDy: 132,
      shelfDx: 114,
      label: '5V & GND BUS',
      sublabel: 'REGULATED RAIL FEED',
    },
  ],
  3: [
    {
      world: [-2.16, 0.52, 5.42],
      elbowDx: -36,
      elbowDy: -94,
      shelfDx: -114,
      label: 'POWER & GND RAILS',
      sublabel: 'CONTINUOUS BUS STRIPS',
    },
    {
      world: [-2.16, 0.65, 7.38],
      elbowDx: -26,
      elbowDy: 224,
      shelfDx: -118,
      label: '220Ω LIMITING',
      sublabel: '14 mA SAFE LED DRIVE',
    },
    {
      world: [0.42, 1.05, 8.25],
      elbowDx: 30,
      elbowDy: 178,
      shelfDx: 122,
      label: '5MM LED ARRAY',
      sublabel: 'CH 1–3 PHASE CHASE',
      accent: '#D97706',
    },
  ],
  4: [
    {
      world: [2.45, 0.55, -0.25],
      elbowDx: -24,
      elbowDy: -56,
      shelfDx: -112,
      label: 'ARDUINO UNO R4',
      sublabel: 'RA4M1 · 48 MHZ ARM',
    },
    {
      world: [1.55, 1.85, 3.65],
      elbowDx: 22,
      elbowDy: -70,
      shelfDx: 120,
      label: '5-CHANNEL BUS',
      sublabel: 'LIVE VOLTAGE TRACE',
    },
    {
      world: [3.35, 0.52, 7.65],
      elbowDx: 24,
      elbowDy: -54,
      shelfDx: 122,
      label: '30-COL BREADBOARD',
      sublabel: 'REAL-TIME NET SOLVER',
    },
  ],
};

// Module-scope reusable scratch vectors (zero GC allocations in animation loop)
const _v1 = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function segment(scroll: number, start: number, end: number): number {
  return clamp01((scroll - start) / Math.max(0.0001, end - start));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function evalQuadraticBezier(
  out: THREE.Vector3,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  t: number,
): THREE.Vector3 {
  const inv = 1 - t;
  out.set(
    inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
    inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
    inv * inv * p0.z + 2 * inv * t * p1.z + t * t * p2.z,
  );
  return out;
}

export function Hero3DCanvas({
  scrollProgressRef,
  soundEngineRef,
  liveCircuitRef,
  prefersReducedMotion,
  onHudProgressChange,
}: Hero3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hudCallbackRef = useRef(onHudProgressChange);
  hudCallbackRef.current = onHudProgressChange;

  const calloutSvgRef = useRef<SVGSVGElement | null>(null);
  const calloutDomRefs = useRef<CalloutDomRefs[]>([
    { group: null, line: null, dot: null, ring: null, label: null, sublabel: null },
    { group: null, line: null, dot: null, ring: null, label: null, sublabel: null },
    { group: null, line: null, dot: null, ring: null, label: null, sublabel: null },
  ]);

  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let viewportW = container.clientWidth || window.innerWidth;
    let viewportH = container.clientHeight || window.innerHeight;

    let pipeline: ReturnType<typeof createStudioPipeline>;
    let materials: ReturnType<typeof createSharedMaterialLibrary>;
    let uno: ReturnType<typeof buildProceduralArduinoUno>;
    let wireField: ReturnType<typeof createWireframeField>;
    let circuitExt: ReturnType<typeof buildLandingCircuitExtension>;
    try {
      pipeline = createStudioPipeline(container, viewportW, viewportH);
      materials = createSharedMaterialLibrary(viewportW, viewportH);
      const maxAniso = pipeline.renderer.capabilities.getMaxAnisotropy();
      uno = buildProceduralArduinoUno(materials, maxAniso);
      wireField = createWireframeField(materials);
      circuitExt = buildLandingCircuitExtension(materials, maxAniso);

      pipeline.scene.add(wireField.group);
      pipeline.scene.add(uno.root);
      pipeline.scene.add(circuitExt.root);

      // Pre-compile shaders on hardware GPU so the intro & scroll transitions play cleanly
      if (!pipeline.isSoftwareGl) {
        pipeline.renderer.compile(pipeline.scene, pipeline.camera);
      }
    } catch {
      setContextLost(true);
      hudCallbackRef.current({ titleOpacity: 1, secondaryHudOpacity: 1, activeAct: 0 });
      return;
    }

    // Desktop cursor tilt tracking (±2° subtle tilt)
    const pointer = { targetX: 0, targetY: 0, smoothX: 0, smoothY: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    const domEl = pipeline.renderer.domElement;
    domEl.addEventListener('webglcontextlost', handleContextLost, false);
    domEl.addEventListener('webglcontextrestored', handleContextRestored, false);

    const handleResize = () => {
      viewportW = container.clientWidth || window.innerWidth;
      viewportH = container.clientHeight || window.innerHeight;
      pipeline.resize(viewportW, viewportH);
      materials.updateResolution(viewportW, viewportH);
    };
    window.addEventListener('resize', handleResize);

    // Timeline & damped scroll state
    const introStartMs = performance.now();
    let lastFrameMs = introStartMs;
    let smoothScroll = scrollProgressRef.current;
    let introTimeBoost = 0;
    let bloomSpikeUntilSec = -1;
    let lastPinChimeBucket = -1;
    let circuitPoweredAudioPlayed = false;
    let lastTitleOp = -1;
    let lastSecondaryOp = -1;
    let lastActiveAct = -1;
    let disposed = false;
    let frameId = 0;

    // Software WebGL GPU-fence pacing helper per Three.js skill
    const afterDraw = (cb: () => void) => {
      const gl = pipeline.renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const nowMs = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      const rawScroll = clamp01(scrollProgressRef.current);
      if (prefersReducedMotion) {
        smoothScroll = rawScroll;
      } else {
        smoothScroll = THREE.MathUtils.damp(smoothScroll, rawScroll, 6.2, dt);
      }

      const rawElapsed = (nowMs - introStartMs) / 1000;
      // If a user scrolls immediately past Act 1 before the 7s intro ends, fast-forward cleanly so Uno is fully built
      if (smoothScroll > 0.08 && rawElapsed + introTimeBoost < 7.1) {
        introTimeBoost = THREE.MathUtils.damp(introTimeBoost, 7.2 - rawElapsed, 8.0, dt);
      }
      const t = prefersReducedMotion ? 7.2 + rawElapsed : rawElapsed + introTimeBoost;

      // =========================================================================
      // 7-SECOND INTRO TIMELINE CHOREOGRAPHY (PRESERVED INTACT AT TOP OF PAGE)
      // =========================================================================

      // 1) 0.0 - 0.8s: Fog clears from white while wordmark stays crisp & readable
      const whiteClear = 1 - easeOutCubic(Math.min(1, t / 0.8));
      pipeline.backdropUniforms.uWhiteFade.value = whiteClear;
      const titleOpacity = 1;

      // 2) 0.8 - 2.2s: Wireframe field boxes & vertex labels draw in
      const fieldDraw = clamp01((t - 0.8) / 1.4);

      // 3) 2.2 - 3.4s: Boxes drift inward and merge into glowing Uno wireframe outline
      const mergeProgress = clamp01((t - 2.2) / 1.2);

      // Wireframe floor field fades gently as we scroll into Act 2 so the studio floor stays crisp around breadboard
      const fieldScrollFade = easeInOutCubic(segment(smoothScroll, 0.06, 0.24));
      let floorLatticeOpacity = 0.78;
      if (t >= 3.4) {
        const settleK = easeInOutCubic(Math.min(1, (t - 3.4) / 2.2));
        floorLatticeOpacity = THREE.MathUtils.lerp(0.78, 0.3, settleK);
      }
      wireField.update(t, fieldDraw, mergeProgress, floorLatticeOpacity, fieldScrollFade);

      // Central PCB wireframe outline & studio base bloom halo
      const unoWireAppear = easeOutCubic(clamp01((t - 1.55) / 1.1));
      const unoWireSettle = easeInOutCubic(clamp01((t - 3.6) / 2.2));
      const pcbWireOp =
        THREE.MathUtils.lerp(unoWireAppear * 0.92, 0.24, unoWireSettle) *
        (1 - fieldScrollFade * 0.65);
      uno.setPcbWireframeOpacity(pcbWireOp);

      const haloBuild = easeOutCubic(clamp01((t - 1.6) / 1.3));
      const haloSubside = easeInOutCubic(clamp01((t - 3.5) / 1.5));
      const haloIntensity =
        THREE.MathUtils.lerp(haloBuild * 1.45, 0.2, haloSubside) * (1 - fieldScrollFade * 0.65);
      uno.setBaseHaloIntensity(haloIntensity);

      // 4) 3.4 - 4.2s: PCB solder mask fills in from edges to center (stays 100% solid throughout scroll!)
      const pcbFill = easeInOutCubic(clamp01((t - 3.4) / 0.8));
      materials.solderMaskUniforms.uFillProgress.value = pcbFill;
      materials.solderMaskUniforms.uEdgeGlowStrength.value = THREE.MathUtils.lerp(
        1.35,
        0.55,
        clamp01((t - 4.2) / 1.4),
      );
      uno.silkscreenMat.opacity = pcbFill > 0.01 ? 1.0 : 0.0;
      uno.pcbSolidGroup.visible = pcbFill > 0.01;
      uno.setDissolve(0.0);

      // 5) 4.0 - 5.6s: Component wireframe twins rise, then solid components fly in along Bézier curves & snap
      for (let idx = 0; idx < uno.components.length; idx++) {
        const comp = uno.components[idx];
        const riseP = easeOutCubic(clamp01((t - comp.riseStart) / 0.42));
        const flyP = clamp01((t - comp.flyStart) / (comp.flyEnd - comp.flyStart));
        const easedFly = easeOutCubic(flyP);

        if (t >= comp.riseStart) {
          comp.wireframeGroup.visible = true;
          comp.wireframeGroup.scale.set(1, Math.max(0.02, riseP), 1);
          comp.wireframeGroup.position.copy(comp.restPos);
          comp.wireframeGroup.rotation.set(0, 0, 0);

          const wfFadeAfterSnap = 1 - easeOutCubic(clamp01((flyP - 0.75) / 0.25));
          comp.wireframeMat.opacity =
            THREE.MathUtils.lerp(riseP * 0.85, 0.1, 1 - wfFadeAfterSnap) *
            (1 - fieldScrollFade * 0.8);
          if (comp.wireframeMat.opacity < 0.01) comp.wireframeGroup.visible = false;
        } else {
          comp.wireframeGroup.visible = false;
        }

        if (t >= comp.flyStart) {
          comp.solidGroup.visible = true;
          if (flyP < 1.0) {
            evalQuadraticBezier(_v1, comp.startPos, comp.controlPos, comp.restPos, easedFly);
            comp.solidGroup.position.copy(_v1);
            const rotRemaining = 1 - easedFly;
            comp.solidGroup.rotation.set(
              comp.startRot.x * rotRemaining,
              comp.startRot.y * rotRemaining,
              comp.startRot.z * rotRemaining,
            );
            comp.solidGroup.scale.setScalar(0.65 + 0.35 * easedFly);
          } else {
            if (!comp.snapped) {
              comp.snapped = true;
              if (!prefersReducedMotion) {
                bloomSpikeUntilSec = t + 0.12;
                soundEngineRef.current?.playSnapPulse(0.88 + idx * 0.06);
              }
            }
            comp.solidGroup.position.copy(comp.restPos);
            comp.solidGroup.rotation.set(0, 0, 0);
            comp.solidGroup.scale.setScalar(1);
          }
        } else {
          comp.solidGroup.visible = false;
        }
      }

      // 6) 5.6 - 6.4s: Header pins light up left-to-right; gentle shimmer again as Uno flips into top view
      const introPinSweep = clamp01((t - 5.6) / 0.8);
      uno.setPinSweepProgress(introPinSweep, t);

      if (!prefersReducedMotion && introPinSweep > 0 && introPinSweep < 1) {
        const bucket = Math.floor(introPinSweep * 8);
        if (bucket !== lastPinChimeBucket) {
          lastPinChimeBucket = bucket;
          soundEngineRef.current?.playPinChime(bucket);
        }
      }

      // =========================================================================
      // 5-ACT CONTINUOUS SCROLL CHOREOGRAPHY WITH LOCKED DWELL STOPS (0.0 -> 1.0)
      // Synced 1:1 with LandingPage sticky sections (total 790vh, maxScroll 690vh):
      //   0.000 - 0.145: Transition 1 -> 2 (Uno flips & glides right into near-2D top view)
      //   0.145 - 0.275: STOP 1 — Act 2 Top View Uno (parked right, text pinned left)
      //   0.275 - 0.420: Transition 2 -> 3 (Camera shifts down to header/wire junction)
      //   0.420 - 0.565: STOP 2 — Act 3 Wires Pin & Route (parked right, text pinned left)
      //   0.565 - 0.710: Transition 3 -> 4 (Follow wires down into solderless breadboard)
      //   0.710 - 0.855: STOP 3 — Act 4 Breadboard Circuit Alive (parked right, text pinned left)
      //   0.855 - 1.000: Transition 4 -> 5 — Full Live Circuit Overview above Launch Bay
      // =========================================================================

      const act2T = easeInOutCubic(segment(smoothScroll, 0.015, 0.145));
      const act3T = easeInOutCubic(segment(smoothScroll, 0.275, 0.420));
      const act4T = easeInOutCubic(segment(smoothScroll, 0.565, 0.710));
      const act5T = easeInOutCubic(segment(smoothScroll, 0.855, 0.990));

      // Uno aerial 360° flip completes cleanly right as Act 2 reaches its sticky stop
      const flipProgress = segment(smoothScroll, 0.015, 0.140);
      if (prefersReducedMotion) {
        uno.root.rotation.set(0, 0, 0);
        uno.root.position.set(0, 0, 0);
      } else {
        const flipEased = easeInOutCubic(flipProgress);
        uno.root.rotation.x = flipEased * Math.PI * 2;
        uno.root.rotation.z = Math.sin(flipProgress * Math.PI) * 0.14;
        uno.root.position.y = Math.sin(flipProgress * Math.PI) * 1.25;
      }

      // Circuit extension timeline signals aligned to the Act 3 & Act 4 stops (fully reversible)
      const pinDrop01 = segment(smoothScroll, 0.31, 0.44);
      // Stage 1 grows wires ~58% out from Uno during Act 3 stop & holds cleanly;
      // Stage 2 completes the run down into breadboard sockets as you scroll into Act 4.
      const wireGrow01 =
        easeInOutCubic(segment(smoothScroll, 0.38, 0.495)) * 0.58 +
        easeInOutCubic(segment(smoothScroll, 0.565, 0.725)) * 0.42;
      const wireCure01 =
        easeInOutCubic(segment(smoothScroll, 0.415, 0.525)) * 0.76 +
        easeInOutCubic(segment(smoothScroll, 0.585, 0.745)) * 0.24;
      const breadboardWireframe01 = segment(smoothScroll, 0.585, 0.705);
      const breadboardCure01 = segment(smoothScroll, 0.68, 0.77);
      const circuitPower01 = easeOutCubic(segment(smoothScroll, 0.735, 0.805));

      // Choreographed 3-LED sequential chase + warm breathing wave synchronized with Uno Pin 13 'L' LED
      const wavePhase = t * 2.4;
      const redLevel = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(wavePhase), 1.6);
      const amberLevel = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(wavePhase - 2.094), 1.6);
      const emeraldLevel = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(wavePhase - 4.188), 1.6);

      if (circuitPower01 > 0.55 && !circuitPoweredAudioPlayed) {
        circuitPoweredAudioPlayed = true;
        if (!prefersReducedMotion) {
          soundEngineRef.current?.playPinChime(5);
        }
      } else if (circuitPower01 < 0.15) {
        circuitPoweredAudioPlayed = false;
      }

      circuitExt.update({
        elapsedSeconds: t,
        pinDrop01,
        wireGrow01,
        wireCure01,
        breadboardWireframe01,
        breadboardCure01,
        circuitPower01,
        ledLevels: [redLevel, amberLevel, emeraldLevel],
        onWirePinSnap: (wireIdx) => {
          if (!prefersReducedMotion) {
            bloomSpikeUntilSec = t + 0.08;
            soundEngineRef.current?.playSnapPulse(1.05 + wireIdx * 0.08);
          }
        },
      });

      // Onboard Uno R4 LEDs & 12x8 LED Matrix stay alive throughout the scroll journey
      let unoLedIntensity = 0.05;
      if (t < 5.65) {
        materials.leds.pwr.setIntensity(0.05);
        materials.leds.l.setIntensity(0.05);
        materials.leds.tx.setIntensity(0.05);
        materials.leds.rx.setIntensity(0.05);
        uno.setMatrixAnimation(t, 0);
      } else {
        const pwrRamp = Math.min(1, (t - 5.65) / 0.25);
        materials.leds.pwr.setIntensity(0.05 + 1.15 * pwrRamp);
        uno.setMatrixAnimation(t, pwrRamp);

        unoLedIntensity =
          circuitPower01 > 0.1
            ? 0.12 + redLevel * 1.1
            : Math.sin(t * Math.PI * 1.6) > 0.15
              ? 1.2
              : 0.05;
        materials.leds.l.setIntensity(unoLedIntensity);

        if (t < 6.45) {
          const txBurst = Math.sin(t * 36.0) > 0.0;
          const rxBurst = Math.cos(t * 32.0 + 0.8) > 0.15;
          materials.leds.tx.setIntensity(txBurst ? 1.2 : 0.05);
          materials.leds.rx.setIntensity(rxBurst ? 1.2 : 0.05);
        } else {
          const txActive =
            circuitPower01 > 0.2
              ? Math.sin(t * 7.5) > 0.35
              : Math.sin(t * 2.1) > 0.86;
          const rxIdle = Math.sin(t * 1.7 + 1.9) > 0.89;
          materials.leds.tx.setIntensity(txActive ? 1.1 : 0.05);
          materials.leds.rx.setIntensity(rxIdle ? 1.1 : 0.05);
        }
      }

      // Publish live hardware telemetry to ref (zero React re-renders) for synced C++ blink & scope visuals
      if (liveCircuitRef) {
        liveCircuitRef.current.red = redLevel;
        liveCircuitRef.current.amber = amberLevel;
        liveCircuitRef.current.emerald = emeraldLevel;
        liveCircuitRef.current.unoLedOn = unoLedIntensity > 0.55;
        liveCircuitRef.current.timeSec = t;
      }

      // Keep HUD controls & wordmark immediately visible (never gated behind WebGL intro timing)
      const secondaryHudOpacity = 1;

      // =========================================================================
      // POST-PROCESSING DYNAMICS (CRISP STUDIO LIGHTING ACROSS ALL 5 ACTS)
      // =========================================================================
      const inSnapSpike = t <= bloomSpikeUntilSec;
      const inWireframeBloomPhase = t >= 1.6 && t <= 3.7 && smoothScroll < 0.06;

      const targetBloomThreshold = inSnapSpike
        ? 0.62
        : inWireframeBloomPhase
          ? 0.72
          : circuitPower01 > 0.3
            ? 0.86
            : 0.88;
      const targetBloomStrength = inSnapSpike
        ? 0.76
        : inWireframeBloomPhase
          ? THREE.MathUtils.lerp(0.55, 0.92, haloBuild * (1 - haloSubside))
          : THREE.MathUtils.lerp(0.48, 0.56, circuitPower01);

      pipeline.bloomPass.threshold = THREE.MathUtils.damp(
        pipeline.bloomPass.threshold,
        targetBloomThreshold,
        16,
        dt,
      );
      pipeline.bloomPass.strength = THREE.MathUtils.damp(
        pipeline.bloomPass.strength,
        targetBloomStrength,
        10,
        dt,
      );

      // Subtle chromatic aberration pulse only on snap or peak aerial flip
      const flipPeak = Math.sin(flipProgress * Math.PI);
      const targetChroma = inSnapSpike
        ? 0.0016
        : !prefersReducedMotion && flipPeak > 0.1
          ? 0.0011 * flipPeak
          : 0.0;
      pipeline.chromaticPass.uniforms.uAmount.value = THREE.MathUtils.damp(
        pipeline.chromaticPass.uniforms.uAmount.value,
        targetChroma,
        12,
        dt,
      );

      // Keep telephoto overhead acts crystal clear and bring drafting floor grid crisply into focus
      pipeline.fog.density = THREE.MathUtils.lerp(0.032, 0.006, act2T);
      pipeline.floorGridUniforms.uOpacity.value = THREE.MathUtils.lerp(0.085, 0.135, act2T);

      // =========================================================================
      // 5-ACT CAMERA CHOREOGRAPHY (NEAR-2D TELEPHOTO OVERHEAD + RIGHT-SIDE FRAMING)
      // =========================================================================
      pointer.smoothX = THREE.MathUtils.damp(pointer.smoothX, pointer.targetX, 5.5, dt);
      pointer.smoothY = THREE.MathUtils.damp(pointer.smoothY, pointer.targetY, 5.5, dt);

      const camDescend = easeInOutCubic(clamp01((t - 3.2) / 3.2));
      const idleWeight = easeInOutCubic(clamp01((t - 6.0) / 1.4));

      const rawAspect = viewportW / Math.max(1, viewportH);
      const aspect = Math.max(0.6, rawAspect);
      // Desktop side-by-side kicks in cleanly above 960px; narrower screens stay centered above bottom cards
      const desktopFactor = clamp01((viewportW - 920) / 160);
      // Slight extra zoom-out on squarer desktop windows (e.g. 1024x768) so hardware stays strictly clear of left text
      const narrowDesktopBoost = desktopFactor * clamp01((1.58 - aspect) / 0.45) * 4.8;
      // Portrait phone & tablet framing boost (strictly 0 on laptop/desktop >= 1024px)
      const mobilePortraitFactor =
        viewportW < 1024 ? clamp01((1.25 - Math.min(1.25, rawAspect)) / 0.78) : 0;

      // Keyframe 1: Hero Arrival (preserves exact existing 30° FOV intro -> settled 3/4 view)
      const k1Az = THREE.MathUtils.lerp(Math.PI * 0.25, Math.PI * 0.16, camDescend);
      const k1El = THREE.MathUtils.lerp(
        THREE.MathUtils.degToRad(40),
        THREE.MathUtils.degToRad(23),
        camDescend,
      );
      const k1Rad = THREE.MathUtils.lerp(18.5, 13.8, camDescend) + mobilePortraitFactor * 7.5;
      const k1Fov = 30.0;
      const k1ShiftNdc = 0.0;
      const k1LookY = THREE.MathUtils.lerp(0.15, 0.42, camDescend) - mobilePortraitFactor * 0.45;
      const k1LookZ = 0.0;

      // Keyframe 2: Mostly-2D Overhead Top View (20° telephoto FOV, 82.5° elevation) on center-right
      // shiftNdc = 0.40 with closer radius eliminates empty middle gap while keeping a crisp gutter after left editorial copy
      const k2Az = 0.0;
      const k2El = THREE.MathUtils.degToRad(82.5);
      const k2Rad = 25.0 + narrowDesktopBoost + mobilePortraitFactor * 9.5;
      const k2Fov = 20.0 + mobilePortraitFactor * 4.0;
      const k2ShiftNdc = 0.40 * desktopFactor;
      const k2LookY = 0.25;
      const k2LookZ = 0.0 + mobilePortraitFactor * 2.2;

      // Keyframe 3: Mostly-2D Overhead Follow watching DuPont wires pin into Uno & emerge downward (+Z)
      const k3Az = THREE.MathUtils.degToRad(1.8);
      const k3El = THREE.MathUtils.degToRad(79.5);
      const k3Rad = 28.4 + narrowDesktopBoost + mobilePortraitFactor * 10.5;
      const k3Fov = 20.0 + mobilePortraitFactor * 4.0;
      const k3ShiftNdc = 0.39 * desktopFactor;
      const k3LookY = 0.42;
      const k3LookZ = 2.8 + mobilePortraitFactor * 2.3;

      // Keyframe 4: Mostly-2D Overhead over Curing Solderless Breadboard & 3 Glowing LEDs (center-right)
      const k4Az = THREE.MathUtils.degToRad(2.2);
      const k4El = THREE.MathUtils.degToRad(78.5);
      const k4Rad = 29.0 + narrowDesktopBoost + mobilePortraitFactor * 10.5;
      const k4Fov = 20.0 + mobilePortraitFactor * 4.0;
      const k4ShiftNdc = 0.385 * desktopFactor;
      const k4LookY = 0.35;
      const k4LookZ = 7.35 + mobilePortraitFactor * 2.4;

      // Keyframe 5: Horizontal Panoramic Finale (-90° azimuth -> Uno on LEFT, wires flowing horizontally,
      // glowing 3-LED Breadboard on RIGHT) lifted into the upper ~66% cleanly above the finale CTA strip
      const k5Az = -Math.PI / 2;
      const k5El = THREE.MathUtils.degToRad(60.0);
      const k5Rad = 29.2 + narrowDesktopBoost * 0.45 + mobilePortraitFactor * 21.5;
      const k5Fov = 23.0 + mobilePortraitFactor * 8.5;
      const k5ShiftNdc = 0.0;
      const k5LookX = -1.62 - mobilePortraitFactor * 2.35;
      const k5LookY = 0.35;
      const k5LookZ = 3.65;

      // Chain smooth keyframe blends Act 1 -> Act 2 -> Act 3 -> Act 4 -> Act 5
      let az = THREE.MathUtils.lerp(k1Az, k2Az, act2T);
      let el = THREE.MathUtils.lerp(k1El, k2El, act2T);
      let rad = THREE.MathUtils.lerp(k1Rad, k2Rad, act2T);
      let fov = THREE.MathUtils.lerp(k1Fov, k2Fov, act2T);
      let shiftNdc = THREE.MathUtils.lerp(k1ShiftNdc, k2ShiftNdc, act2T);
      let lookY = THREE.MathUtils.lerp(k1LookY, k2LookY, act2T);
      let lookZ = THREE.MathUtils.lerp(k1LookZ, k2LookZ, act2T);

      az = THREE.MathUtils.lerp(az, k3Az, act3T);
      el = THREE.MathUtils.lerp(el, k3El, act3T);
      rad = THREE.MathUtils.lerp(rad, k3Rad, act3T);
      fov = THREE.MathUtils.lerp(fov, k3Fov, act3T);
      shiftNdc = THREE.MathUtils.lerp(shiftNdc, k3ShiftNdc, act3T);
      lookY = THREE.MathUtils.lerp(lookY, k3LookY, act3T);
      lookZ = THREE.MathUtils.lerp(lookZ, k3LookZ, act3T);

      az = THREE.MathUtils.lerp(az, k4Az, act4T);
      el = THREE.MathUtils.lerp(el, k4El, act4T);
      rad = THREE.MathUtils.lerp(rad, k4Rad, act4T);
      fov = THREE.MathUtils.lerp(fov, k4Fov, act4T);
      shiftNdc = THREE.MathUtils.lerp(shiftNdc, k4ShiftNdc, act4T);
      lookY = THREE.MathUtils.lerp(lookY, k4LookY, act4T);
      lookZ = THREE.MathUtils.lerp(lookZ, k4LookZ, act4T);

      az = THREE.MathUtils.lerp(az, k5Az, act5T);
      el = THREE.MathUtils.lerp(el, k5El, act5T);
      rad = THREE.MathUtils.lerp(rad, k5Rad, act5T);
      fov = THREE.MathUtils.lerp(fov, k5Fov, act5T);
      shiftNdc = THREE.MathUtils.lerp(shiftNdc, k5ShiftNdc, act5T);
      lookY = THREE.MathUtils.lerp(lookY, k5LookY, act5T);
      lookZ = THREE.MathUtils.lerp(lookZ, k5LookZ, act5T);

      // Update camera projection when dolly-zooming between 30° hero and 20° near-2D overhead view
      if (Math.abs(pipeline.camera.fov - fov) > 0.01) {
        pipeline.camera.fov = fov;
        pipeline.camera.updateProjectionMatrix();
      }

      // Compute world-space horizontal frustum half-width for Acts 2-4 right-side framing,
      // and blend cleanly into Act 5's vertical lift (at az=-90°, negative X shifts the horizontal circuit UP on screen)
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(fov * 0.5)) * rad;
      const halfWidth = halfHeight * aspect;
      const lookX = -shiftNdc * halfWidth + THREE.MathUtils.lerp(0, k5LookX, act5T);

      // Restrained idle & cursor motion in overhead Acts 2-4 so each stop feels crisp, flat-lay, and rock-steady
      const topDownCalm = act2T * (1 - act5T * 0.35);
      const idleOrbitAmp = THREE.MathUtils.lerp(
        THREE.MathUtils.degToRad(10),
        THREE.MathUtils.degToRad(0.85),
        topDownCalm,
      );
      const idleOrbitRad = prefersReducedMotion
        ? 0
        : Math.sin(Math.max(0, t - 6.0) * 0.24) * idleOrbitAmp * idleWeight;

      const cursorScale = THREE.MathUtils.lerp(1.0, 0.38, topDownCalm);
      const cursorAzimuth = pointer.smoothX * THREE.MathUtils.degToRad(2.0) * cursorScale;
      const cursorPolar = pointer.smoothY * THREE.MathUtils.degToRad(1.4) * cursorScale;

      const finalAz = az + idleOrbitRad + cursorAzimuth;
      const finalEl = Math.max(
        THREE.MathUtils.degToRad(14),
        Math.min(THREE.MathUtils.degToRad(85), el + cursorPolar),
      );

      _lookAt.set(lookX, lookY, lookZ);
      _camPos.set(
        lookX + Math.sin(finalAz) * Math.cos(finalEl) * rad,
        lookY + Math.sin(finalEl) * rad + 0.35,
        lookZ + Math.cos(finalAz) * Math.cos(finalEl) * rad,
      );
      pipeline.camera.position.copy(_camPos);
      pipeline.camera.lookAt(_lookAt);

      // Discrete act index (0..4) for React HUD sync aligned with sticky stop midpoints
      const activeAct =
        smoothScroll < 0.11
          ? 0
          : smoothScroll < 0.35
            ? 1
            : smoothScroll < 0.64
              ? 2
              : smoothScroll < 0.91
                ? 3
                : 4;

      const roundedTitle = Math.round(titleOpacity * 100) / 100;
      const roundedSecondary = Math.round(secondaryHudOpacity * 100) / 100;
      if (
        roundedTitle !== lastTitleOp ||
        roundedSecondary !== lastSecondaryOp ||
        activeAct !== lastActiveAct
      ) {
        lastTitleOp = roundedTitle;
        lastSecondaryOp = roundedSecondary;
        lastActiveAct = activeAct;
        hudCallbackRef.current({
          titleOpacity: roundedTitle,
          secondaryHudOpacity: roundedSecondary,
          activeAct,
        });
      }

      // =========================================================================
      // 3D-PROJECTED TECHNICAL LEADER CALLOUTS (ZERO REACT RE-RENDERS, DESKTOP ONLY)
      // Projects world anchors directly through pipeline.camera into SVG coordinates
      // =========================================================================
      const calloutSvg = calloutSvgRef.current;
      if (calloutSvg) {
        const showCallouts = viewportW >= 1024;
        // Clean dwell opacity envelopes matching the 4 hardware stops (Acts 2, 3, 4, 5)
        let calloutStage = -1;
        let calloutOpacity = 0;
        if (showCallouts) {
          const env2 =
            segment(smoothScroll, 0.13, 0.165) * (1 - segment(smoothScroll, 0.265, 0.305));
          const env3 =
            segment(smoothScroll, 0.405, 0.445) * (1 - segment(smoothScroll, 0.555, 0.595));
          const env4 =
            segment(smoothScroll, 0.695, 0.735) * (1 - segment(smoothScroll, 0.84, 0.878));
          const env5 = segment(smoothScroll, 0.935, 0.975);

          if (env2 > 0.01) {
            calloutStage = 1;
            calloutOpacity = easeOutCubic(env2);
          } else if (env3 > 0.01) {
            calloutStage = 2;
            calloutOpacity = easeOutCubic(env3);
          } else if (env4 > 0.01) {
            calloutStage = 3;
            calloutOpacity = easeOutCubic(env4);
          } else if (env5 > 0.01) {
            calloutStage = 4;
            calloutOpacity = easeOutCubic(env5);
          }
        }

        if (calloutStage < 0 || calloutOpacity < 0.01) {
          calloutSvg.style.opacity = '0';
        } else {
          pipeline.camera.updateMatrixWorld();
          calloutSvg.style.opacity = calloutOpacity.toFixed(3);
          const specs = STAGE_CALLOUTS[calloutStage];
          const slots = calloutDomRefs.current;
          const minX = calloutStage === 4 ? 72 : Math.max(540, viewportW * 0.42);
          const maxX = viewportW - 64;
          const minY = 92;
          const maxY = viewportH - 102;

          for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];
            const spec = specs?.[i];
            if (!slot?.group || !spec) {
              if (slot?.group) slot.group.style.display = 'none';
              continue;
            }
            _projVec.set(spec.world[0], spec.world[1], spec.world[2]).project(pipeline.camera);
            if (_projVec.z > 1) {
              slot.group.style.display = 'none';
              continue;
            }
            const ax = (_projVec.x * 0.5 + 0.5) * viewportW;
            const ay = (-_projVec.y * 0.5 + 0.5) * viewportH;

            let ex = ax + spec.elbowDx;
            let ey = ay + spec.elbowDy;
            ey = Math.max(minY, Math.min(maxY, ey));
            ex = Math.max(minX + 18, Math.min(maxX - 18, ex));

            let sx = ex + spec.shelfDx;
            sx = Math.max(minX, Math.min(maxX, sx));
            const goingLeft = sx < ex;

            slot.group.style.display = '';
            if (slot.line) {
              slot.line.setAttribute(
                'points',
                `${ax.toFixed(1)},${ay.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} ${sx.toFixed(1)},${ey.toFixed(1)}`,
              );
            }
            if (slot.ring) {
              slot.ring.setAttribute('cx', ax.toFixed(1));
              slot.ring.setAttribute('cy', ay.toFixed(1));
              slot.ring.setAttribute('stroke', spec.accent ?? '#1A2232');
            }
            if (slot.dot) {
              slot.dot.setAttribute('cx', ax.toFixed(1));
              slot.dot.setAttribute('cy', ay.toFixed(1));
              slot.dot.setAttribute('fill', spec.accent ?? '#1A2232');
            }
            const textX = goingLeft ? sx : sx;
            const anchor = goingLeft ? 'start' : 'end';
            if (slot.label) {
              slot.label.setAttribute('x', textX.toFixed(1));
              slot.label.setAttribute('y', (ey - 6).toFixed(1));
              slot.label.setAttribute('text-anchor', anchor);
              if (slot.label.textContent !== spec.label) {
                slot.label.textContent = spec.label;
              }
            }
            if (slot.sublabel) {
              slot.sublabel.setAttribute('x', textX.toFixed(1));
              slot.sublabel.setAttribute('y', (ey + 13).toFixed(1));
              slot.sublabel.setAttribute('text-anchor', anchor);
              if (slot.sublabel.textContent !== spec.sublabel) {
                slot.sublabel.textContent = spec.sublabel;
              }
            }
          }
        }
      }

      pipeline.renderFrame(t);

      if (pipeline.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('webglcontextlost', handleContextLost);
      domEl.removeEventListener('webglcontextrestored', handleContextRestored);
      circuitExt.dispose();
      wireField.dispose();
      uno.dispose();
      materials.dispose();
      pipeline.dispose();
    };
  }, [liveCircuitRef, prefersReducedMotion, scrollProgressRef, soundEngineRef]);

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden select-none"
      style={{
        background: 'radial-gradient(circle at 50% 48%, #C9CED7 0%, #8F97A6 100%)',
      }}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* 3D-Projected Architectural Hardware Leader Callouts (Desktop Only, 60fps DOM-driven) */}
      <svg
        ref={calloutSvgRef}
        aria-hidden="true"
        className="hidden lg:block fixed inset-0 z-[5] pointer-events-none w-full h-full"
        style={{ opacity: 0 }}
      >
        {[0, 1, 2].map((idx) => (
          <g
            key={idx}
            ref={(el) => {
              calloutDomRefs.current[idx].group = el;
            }}
          >
            <polyline
              ref={(el) => {
                calloutDomRefs.current[idx].line = el;
              }}
              fill="none"
              stroke="rgba(20, 25, 35, 0.42)"
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              ref={(el) => {
                calloutDomRefs.current[idx].ring = el;
              }}
              r="5.5"
              fill="none"
              stroke="#1A2232"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            <circle
              ref={(el) => {
                calloutDomRefs.current[idx].dot = el;
              }}
              r="2.2"
              fill="#1A2232"
            />
            <text
              ref={(el) => {
                calloutDomRefs.current[idx].label = el;
              }}
              fill="#111622"
              fontSize="10.5"
              fontWeight="600"
              letterSpacing="0.06em"
              style={{ fontFamily: 'var(--font-mono), ui-monospace, monospace' }}
            />
            <text
              ref={(el) => {
                calloutDomRefs.current[idx].sublabel = el;
              }}
              fill="rgba(42, 50, 66, 0.78)"
              fontSize="9.5"
              letterSpacing="0.04em"
              style={{ fontFamily: 'var(--font-mono), ui-monospace, monospace' }}
            />
          </g>
        ))}
      </svg>

      {contextLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#B5BCC7] text-[#141923] font-mono px-6 text-center">
          <div className="text-lg font-bold tracking-[0.22em] uppercase">TINKERBLOCKS</div>
          <p className="mt-2 text-xs text-[#384152] max-w-sm">
            WebGL2 viewport paused. Reload or jump straight into the Coding Studio or 3D Circuit Lab below.
          </p>
        </div>
      )}
    </div>
  );
}
