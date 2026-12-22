import type { PinSimulationState } from '../../arduino/types';
import { getSocketCoord } from './socketRegistry';
import type {
  CircuitFault,
  MnaSolveTelemetry,
  StudentPart,
  StudentPartBinding,
  StudentWire,
  WireFlowTelemetry,
  WireSignalKind,
} from './studentCircuitTypes';

export interface HybridMnaInput {
  parts: StudentPart[];
  wires: StudentWire[];
  partBindings: Record<string, StudentPartBinding>;
  socketToNet: Map<string, string>;
  netSources: Map<string, Set<string>>;
  netOf: (socketId: string) => string;
  pinStates: Record<number, PinSimulationState>;
  isRunning: boolean;
  buzzerActive: boolean;
  logicVoltage: number;
  hasShortCircuit: boolean;
  shortSocketIds: string[];
  customPotValues?: Record<string, number>;
  ambientLightPct?: number;
}

/**
 * Lightweight Modified Nodal Analysis (MNA) linear solver using Gaussian elimination
 * with partial pivoting. Solves G * V = I for node voltages across passive/analog networks.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) continue;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const piv = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / piv;
      if (Math.abs(factor) < 1e-14) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const diag = M[i][i];
    x[i] = Math.abs(diag) > 1e-12 ? sum / diag : 0;
  }
  return x;
}

function getWorldAnchorForPart(part: StudentPart): { x: number; y: number; z: number } {
  if (part.placementMode === 'bench' || part.placementMode === 'chassis') {
    return {
      x: part.worldPos.x,
      y: Math.max(0.95, part.worldPos.y + 0.95),
      z: part.worldPos.z,
    };
  }
  if (part.socketIds.length > 0) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const sid of part.socketIds) {
      const p = getSocketCoord(sid).pos;
      sx += p.x;
      sy += p.y;
      sz += p.z;
    }
    const c = part.socketIds.length;
    return { x: sx / c, y: sy / c + 0.62, z: sz / c };
  }
  return { x: part.worldPos.x, y: part.worldPos.y + 0.7, z: part.worldPos.z };
}

function ledForwardVoltage(colorName?: string): number {
  switch (colorName) {
    case 'blue':
    case 'white':
      return 3.1;
    case 'green':
      return 2.2;
    case 'yellow':
    case 'orange':
      return 2.05;
    case 'red':
    default:
      return 1.9;
  }
}

/**
 * Hybrid MNA + Behavioral Diagnostics Engine:
 * 1. Builds a conductance matrix G·V = I for all nets, voltage sources, resistors, LEDs,
 *    potentiometers (live knob value), LDRs (live ambient light), bulbs, and motors.
 * 2. Computes real node voltages, branch currents, and per-wire electron flow vectors.
 * 3. Detects Magic Smoke fault conditions (short circuit, LED > 30mA overcurrent,
 *    reverse polarity on polarized components) and generates plain-language step-by-step fix previews.
 * 4. Pauses only the faulty branch without crashing the simulation.
 */
export function runHybridMnaSolver(input: HybridMnaInput): MnaSolveTelemetry {
  const {
    parts,
    wires,
    partBindings,
    netSources,
    netOf,
    pinStates,
    isRunning,
    buzzerActive,
    logicVoltage,
    hasShortCircuit,
    shortSocketIds,
    customPotValues = {},
    ambientLightPct = 55,
  } = input;

  // 1. Collect all unique electrical nets
  const netSet = new Set<string>();
  const gndNet = netOf('uno:GND_BOT');
  netSet.add(gndNet);

  for (const w of wires) {
    netSet.add(netOf(w.fromSocketId));
    netSet.add(netOf(w.toSocketId));
  }
  for (const p of parts) {
    for (const sid of p.socketIds) {
      netSet.add(netOf(sid));
    }
  }

  // Assign matrix indices (ground net = -1, reference 0V)
  const netList: string[] = [];
  const netIdx = new Map<string, number>();
  for (const net of netSet) {
    const tags = netSources.get(net);
    const isGround = net === gndNet || Boolean(tags?.has('GND'));
    if (isGround) {
      netIdx.set(net, -1);
    } else {
      netIdx.set(net, netList.length);
      netList.push(net);
    }
  }

  const N = netList.length;
  const G: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  const I: number[] = new Array<number>(N).fill(0);

  // Small GMIN leakage to prevent singular matrices on floating breadboard islands
  for (let i = 0; i < N; i++) {
    G[i][i] += 1e-8;
  }

  const stampConductance = (netA: string, netB: string, g: number) => {
    const ia = netIdx.get(netA) ?? -1;
    const ib = netIdx.get(netB) ?? -1;
    if (ia === ib || g <= 0) return;
    if (ia >= 0) G[ia][ia] += g;
    if (ib >= 0) G[ib][ib] += g;
    if (ia >= 0 && ib >= 0) {
      G[ia][ib] -= g;
      G[ib][ia] -= g;
    }
  };

  // Norton-equivalent voltage source stamp (source voltage V with small internal resistance Rint)
  const stampVoltageSource = (net: string, volts: number, rInternal = 1.0) => {
    const idx = netIdx.get(net) ?? -1;
    if (idx < 0) return;
    const g = 1 / Math.max(0.05, rInternal);
    G[idx][idx] += g;
    I[idx] += volts * g;
  };

  // Stamp active voltage sources when running
  const sourceVoltages = new Map<string, number>();
  if (isRunning) {
    const tagVolts = (tag: string): number | null => {
      if (tag === 'GND') return 0;
      if (tag === 'V12') return 12;
      if (tag === 'V9') return 9;
      if (tag === 'V7_4') return 7.4;
      if (tag === '5V' || tag === 'V5') return 5;
      if (tag === '3.3V' || tag === 'V3_3') return 3.3;
      if (tag === 'V3') return 3;
      if (tag === '555_HIGH') return 5;
      const m = /^D(\d+)$/.exec(tag);
      if (m) {
        const pin = Number(m[1]);
        const st = pinStates[pin];
        if (!st) return null;
        if (st.mode === 'digital') return st.value > 0 ? logicVoltage : 0;
        if (st.mode === 'pwm') return (Math.max(0, Math.min(255, st.value)) / 255) * logicVoltage;
        if (st.mode === 'buzzer') return buzzerActive ? logicVoltage : 0;
        if (st.mode === 'servo') return 2.5;
      }
      return null;
    };

    for (const [net, tags] of netSources.entries()) {
      if (netIdx.get(net) === -1) continue;
      let highestV: number | null = null;
      for (const tag of tags) {
        const v = tagVolts(tag);
        if (v !== null && (highestV === null || v > highestV)) {
          highestV = v;
        }
      }
      if (highestV !== null) {
        sourceVoltages.set(net, highestV);
        // Microcontroller pins have ~25 ohm output impedance; rails/batteries ~0.6 ohm
        const isRail = tags.has('5V') || tags.has('3.3V') || tags.has('V9') || tags.has('V7_4') || tags.has('V12');
        stampVoltageSource(net, highestV, isRail ? 0.6 : 22);
      }
    }
  }

  // Stamp passive & analog component branches
  for (const part of parts) {
    if (part.kind === 'resistor' && part.socketIds.length >= 2) {
      const ohms = Math.max(1, part.resistorOhms ?? 220);
      stampConductance(netOf(part.socketIds[0]), netOf(part.socketIds[1]), 1 / ohms);
    } else if (part.kind === 'pot' && part.socketIds.length >= 3) {
      // 10kOhm potentiometer split dynamically by knob position (0..1023)
      const val = customPotValues[part.id] ?? 512;
      const ratio = Math.max(0.02, Math.min(0.98, val / 1023));
      const totalOhms = 10000;
      const rA = totalOhms * ratio;
      const rB = totalOhms * (1 - ratio);
      const nA = netOf(part.socketIds[0]);
      const nW = netOf(part.socketIds[1]);
      const nB = netOf(part.socketIds[2]);
      stampConductance(nA, nW, 1 / rA);
      stampConductance(nW, nB, 1 / rB);
    } else if (part.kind === 'ldr' && part.socketIds.length >= 2) {
      // Photoresistor dynamic resistance: ~500 Ohms in bright light -> ~45 kOhms in darkness
      const norm = Math.max(0, Math.min(1, ambientLightPct / 100));
      const rLdr = 500 + Math.pow(1 - norm, 2) * 44500;
      stampConductance(netOf(part.socketIds[0]), netOf(part.socketIds[1]), 1 / rLdr);
    } else if (part.kind === 'bulb' && part.socketIds.length >= 2) {
      stampConductance(netOf(part.socketIds[0]), netOf(part.socketIds[1]), 1 / 48);
    } else if (part.kind === 'led' && part.socketIds.length >= 2) {
      const b = partBindings[part.id];
      if (b?.kind === 'led' && !b.reversed && b.signalPin !== null && b.grounded) {
        const anodeSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
        const cathodeSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
        // Forward-biased LED dynamic resistance ~18 Ohms (after Vf drop)
        stampConductance(netOf(anodeSock), netOf(cathodeSock), 1 / 18);
      }
    } else if (part.kind === 'buzzer' && part.socketIds.length >= 2) {
      const b = partBindings[part.id];
      if (b?.kind === 'buzzer' && !b.reversed && b.grounded) {
        stampConductance(netOf(part.socketIds[0]), netOf(part.socketIds[1]), 1 / 160);
      }
    } else if (part.kind === 'dcmotor' && part.socketIds.length >= 2) {
      const b = partBindings[part.id];
      if (b?.kind === 'dcmotor' && b.active) {
        stampConductance(netOf(part.socketIds[1]), netOf(part.socketIds[2] ?? part.socketIds[0]), 1 / 24);
      }
    }
  }

  // Solve G * V = I
  const solvedV = N > 0 ? solveLinearSystem(G, I) : [];
  const nodeVoltages: Record<string, number> = {};
  for (const [net, idx] of netIdx.entries()) {
    nodeVoltages[net] = idx === -1 ? 0 : Number((solvedV[idx] ?? 0).toFixed(3));
  }

  const getNetVoltage = (net: string): number => nodeVoltages[net] ?? 0;

  // 2. Compute Branch Currents + Magic Smoke Faults
  const branchCurrents: Record<string, number> = {};
  const faults: CircuitFault[] = [];
  const pausedBranchPartIds = new Set<string>();

  // Fault Check A: Direct Short Circuit
  if (hasShortCircuit && isRunning) {
    const shortSet = new Set(shortSocketIds);
    const shortWireIds = wires
      .filter((w) => shortSet.has(w.fromSocketId) || shortSet.has(w.toSocketId))
      .map((w) => w.id);

    // Find a supply part or first shorted wire anchor for the 3D Magic Smoke burst
    const shortedSupply = parts.find(
      (p) =>
        (p.kind === 'battery9v' ||
          p.kind === 'battery_aa' ||
          p.kind === 'lipo_battery' ||
          p.kind === 'psu') &&
        p.socketIds.some((s) => shortSet.has(s)),
    );
    const anchor = shortedSupply
      ? getWorldAnchorForPart(shortedSupply)
      : shortSocketIds.length > 0
        ? {
            x: getSocketCoord(shortSocketIds[0]).pos.x,
            y: getSocketCoord(shortSocketIds[0]).pos.y + 0.55,
            z: getSocketCoord(shortSocketIds[0]).pos.z,
          }
        : { x: -4.2, y: 1.25, z: 1.2 };

    faults.push({
      id: 'fault-short-circuit',
      partId: shortedSupply?.id,
      faultKind: 'short_circuit',
      severity: 'error',
      title: 'Short Circuit! (+V straight to GND)',
      plainExplanation:
        'Power (+) is wired directly to Ground (0V) with almost zero resistance, causing a huge surge of current.',
      worldAnchor: anchor,
      branchSocketIds: shortSocketIds.slice(0, 6),
      measuredMa: 1800,
      fixPreview: {
        summary: 'Remove the short-circuiting jumper wire(s) bridging Power directly to GND.',
        steps: [
          `Identify ${Math.max(1, shortWireIds.length)} jumper wire(s) directly shorting +V to GND.`,
          'Disconnect the offending short wire(s) so power only flows through your load components.',
          'Keep your remaining components and safe wiring intact.',
        ],
        actionKind: 'remove_short_wire',
        targetWireIds: shortWireIds,
      },
    });
  }

  // Fault Check B & C: LED Overcurrent (> 30mA) & Reverse Polarity on Polarized Parts
  for (const part of parts) {
    const binding = partBindings[part.id];
    if (!binding) continue;

    if (part.kind === 'resistor' && part.socketIds.length >= 2) {
      const ohms = Math.max(1, part.resistorOhms ?? 220);
      const dv = Math.abs(getNetVoltage(netOf(part.socketIds[0])) - getNetVoltage(netOf(part.socketIds[1])));
      branchCurrents[part.id] = dv / ohms;
    } else if (part.kind === 'led' && binding.kind === 'led' && part.socketIds.length >= 2) {
      const anodeSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
      const cathodeSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
      const vA = getNetVoltage(netOf(anodeSock));
      const vK = getNetVoltage(netOf(cathodeSock));
      const vf = ledForwardVoltage(part.colorName);

      if (binding.reversed && isRunning && !hasShortCircuit) {
        pausedBranchPartIds.add(part.id);
        branchCurrents[part.id] = 0;
        faults.push({
          id: `fault-rev-${part.id}`,
          partId: part.id,
          faultKind: 'reverse_polarity',
          severity: 'warning',
          title: 'LED Connected Backwards',
          plainExplanation:
            'LEDs are one-way electrical valves! The longer (+) Anode leg must face positive voltage and the (-) Cathode must face Ground.',
          worldAnchor: getWorldAnchorForPart(part),
          branchSocketIds: [anodeSock, cathodeSock],
          fixPreview: {
            summary: 'Flip the LED polarity so (+) Anode faces the signal/power side.',
            steps: [
              'Rotate the LED legs 180° in place (Anode + swaps with Cathode -).',
              'Verify current flows cleanly from (+) to GND through your series resistor.',
            ],
            actionKind: 'flip_polarity',
            targetPartId: part.id,
          },
        });
      } else if (binding.energized && isRunning && !hasShortCircuit) {
        const seriesOhms = binding.hasResistor ? (binding.resistorOhms ?? 220) : 16;
        const supplyV = Math.max(vA - vK, binding.signalPin === '5V' ? 5 : logicVoltage);
        const effDriveV = Math.max(0, supplyV - vf);
        const currentAmps = effDriveV / Math.max(14, seriesOhms);
        const currentMa = currentAmps * 1000;
        branchCurrents[part.id] = currentAmps;

        // Trigger safe Magic Smoke when LED exceeds 30mA (e.g., missing series resistor)
        if (!binding.hasResistor || currentMa > 30) {
          pausedBranchPartIds.add(part.id);
          faults.push({
            id: `fault-overcurrent-${part.id}`,
            partId: part.id,
            faultKind: 'led_overcurrent',
            severity: 'error',
            title: `LED Overcurrent (${Math.round(currentMa)} mA!)`,
            plainExplanation: `This LED got ${Math.round(currentMa)} mA (safe limit is 20–30 mA)! Add a 220Ω resistor in series to limit the current.`,
            worldAnchor: getWorldAnchorForPart(part),
            branchSocketIds: [anodeSock, cathodeSock],
            measuredMa: Math.round(currentMa),
            fixPreview: {
              summary: 'Insert a 220Ω current-limiting resistor in series with this LED.',
              steps: [
                'Place a 220Ω resistor on a free neighboring breadboard strip.',
                'Re-route the LED anode wire through the 220Ω resistor so current drops safely to ~14 mA.',
                'Resume the LED branch automatically with zero short circuits.',
              ],
              actionKind: 'insert_resistor',
              targetPartId: part.id,
              recommendedOhms: 220,
            },
          });
        }
      } else {
        branchCurrents[part.id] = 0;
      }
    } else if (part.kind === 'capacitor' && binding.kind === 'capacitor') {
      if (binding.reversed && isRunning && !hasShortCircuit) {
        pausedBranchPartIds.add(part.id);
        faults.push({
          id: `fault-rev-${part.id}`,
          partId: part.id,
          faultKind: 'reverse_polarity',
          severity: 'error',
          title: 'Capacitor Polarity Reversed!',
          plainExplanation:
            'Electrolytic capacitors are polarized. Connecting the (-) white-stripe leg to positive voltage can pop the can!',
          worldAnchor: getWorldAnchorForPart(part),
          branchSocketIds: part.socketIds,
          fixPreview: {
            summary: 'Flip the electrolytic capacitor so (+) connects to positive voltage and (-) to GND.',
            steps: [
              'Invert the capacitor orientation in place.',
              'Align the (-) stripe leg with the Ground strip.',
            ],
            actionKind: 'flip_polarity',
            targetPartId: part.id,
          },
        });
      }
    } else if (part.kind === 'buzzer' && binding.kind === 'buzzer') {
      if (binding.reversed && isRunning && !hasShortCircuit) {
        pausedBranchPartIds.add(part.id);
        faults.push({
          id: `fault-rev-${part.id}`,
          partId: part.id,
          faultKind: 'reverse_polarity',
          severity: 'warning',
          title: 'Buzzer Polarity Reversed',
          plainExplanation:
            'Active buzzers require (+) connected to signal/power and (-) connected to GND to vibrate properly.',
          worldAnchor: getWorldAnchorForPart(part),
          branchSocketIds: part.socketIds,
          fixPreview: {
            summary: 'Flip the Piezo Buzzer orientation so (+) faces the signal pin.',
            steps: ['Swap the (+) and (-) legs of the buzzer in place.'],
            actionKind: 'flip_polarity',
            targetPartId: part.id,
          },
        });
      } else if (binding.active) {
        branchCurrents[part.id] = 0.028;
      }
    } else if (part.kind === 'l298n' && binding.kind === 'l298n') {
      if (binding.reversed && isRunning && !hasShortCircuit) {
        pausedBranchPartIds.add(part.id);
        faults.push({
          id: `fault-rev-${part.id}`,
          partId: part.id,
          faultKind: 'reverse_polarity',
          severity: 'error',
          title: 'L298N Power Reversed!',
          plainExplanation:
            'The L298N Motor Driver has GND connected to +12V and Power connected to GND, which overheats the H-Bridge IC.',
          worldAnchor: getWorldAnchorForPart(part),
          branchSocketIds: part.socketIds.slice(0, 3),
          fixPreview: {
            summary: 'Swap the L298N 12V and GND supply wires so polarity is correct.',
            steps: [
              'Swap the connections on the L298N 12V and GND blue screw terminals.',
              'Re-enable motor outputs safely.',
            ],
            actionKind: 'flip_polarity',
            targetPartId: part.id,
          },
        });
      } else if (binding.active) {
        const avgLoad = (Math.abs(binding.motorALeftRpm) + Math.abs(binding.motorBRightRpm)) / 360;
        branchCurrents[part.id] = 0.08 + avgLoad * 0.45;
      }
    } else if (part.kind === 'bulb' && binding.kind === 'bulb' && binding.energized) {
      branchCurrents[part.id] = Math.max(0.05, binding.voltage / 48);
    } else if (part.kind === 'dcmotor' && binding.kind === 'dcmotor' && binding.active) {
      branchCurrents[part.id] = 0.12 + (binding.speed / 255) * 0.32;
    }
  }

  // 3. Build Per-Wire Live Electron Flow Telemetry for X-Ray Mode
  const wireFlows: Record<string, WireFlowTelemetry> = {};

  // Aggregate current demand on each net so wires feeding active loads carry realistic current magnitudes
  const netCurrentAmps = new Map<string, number>();
  for (const part of parts) {
    const amps = branchCurrents[part.id] ?? 0;
    if (amps <= 0.0005 || pausedBranchPartIds.has(part.id)) continue;
    for (const sid of part.socketIds) {
      const n = netOf(sid);
      netCurrentAmps.set(n, Math.max(netCurrentAmps.get(n) ?? 0, amps));
    }
  }

  for (const w of wires) {
    const net = netOf(w.fromSocketId);
    const tags = netSources.get(net) ?? new Set<string>();
    const volts = getNetVoltage(net);

    let signalKind: WireSignalKind = 'idle';
    let currentAmps = 0;
    let direction: 1 | -1 | 0 = 0;

    if (isRunning && !hasShortCircuit) {
      const isPowerTag =
        tags.has('5V') ||
        tags.has('3.3V') ||
        tags.has('V5') ||
        tags.has('V3_3') ||
        tags.has('V3') ||
        tags.has('V7_4') ||
        tags.has('V9') ||
        tags.has('V12');
      const isGndTag = tags.has('GND') || net === gndNet;
      let isPwmOrSignal = false;
      let activeSignal = false;

      for (const t of tags) {
        const dm = /^D(\d+)$/.exec(t);
        if (dm) {
          const pin = Number(dm[1]);
          const st = pinStates[pin];
          isPwmOrSignal = true;
          if (
            st &&
            ((st.mode === 'digital' && st.value > 0) ||
              (st.mode === 'pwm' && st.value > 0) ||
              st.mode === 'servo' ||
              (st.mode === 'buzzer' && buzzerActive))
          ) {
            activeSignal = true;
          }
        } else if (/^A[0-5]$/.test(t) || t === 'SDA' || t === 'SCL' || t === '555_HIGH') {
          isPwmOrSignal = true;
          activeSignal = true;
        }
      }

      const solvedBranchAmps = netCurrentAmps.get(net) ?? 0;

      if (isPowerTag) {
        signalKind = 'power';
        currentAmps = Math.max(0.015, solvedBranchAmps);
        // Conventional current flows FROM supply/board OUT toward breadboard/offboard loads
        const fromIsSource =
          w.fromSocketId.startsWith('uno:') ||
          w.fromSocketId.includes(':pos') ||
          w.fromSocketId.includes('Vcc');
        direction = fromIsSource ? 1 : -1;
      } else if (isGndTag) {
        signalKind = 'ground';
        currentAmps = Math.max(0.012, solvedBranchAmps);
        // Return current flows INTO GND terminal / board GND
        const toIsGndSink =
          w.toSocketId.startsWith('uno:') ||
          w.toSocketId.includes(':neg') ||
          w.toSocketId.includes('Gnd');
        direction = toIsGndSink ? 1 : -1;
      } else if (isPwmOrSignal && activeSignal) {
        signalKind = 'pwm';
        currentAmps = Math.max(0.018, solvedBranchAmps);
        direction = w.fromSocketId.startsWith('uno:') ? 1 : -1;
      } else if (volts > 0.35 || solvedBranchAmps > 0.001) {
        signalKind = volts >= 3.0 ? 'power' : 'signal';
        currentAmps = Math.max(0.01, solvedBranchAmps);
        direction = 1;
      }
    }

    wireFlows[w.id] = {
      wireId: w.id,
      currentAmps,
      direction,
      signalKind,
      voltage: volts,
    };
  }

  return {
    nodeVoltages,
    branchCurrents,
    wireFlows,
    faults,
    pausedBranchPartIds: Array.from(pausedBranchPartIds),
  };
}
