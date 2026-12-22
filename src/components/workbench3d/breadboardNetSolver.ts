import { BOARD_PROFILES, type AnalogPinName, type BoardId, type PinSimulationState } from '../../arduino/types';
import { runHybridMnaSolver } from './mnaSolver';
import { formatResistorLabel } from './parts3D';
import { formatSocketShortLabel, getBbCols, getBbRailHoleCount } from './socketRegistry';
import type {
  CircuitDiagnostic,
  ElectricalNetSolveResult,
  MultimeterMode,
  StudentPart,
  StudentPartBinding,
  StudentWire,
} from './studentCircuitTypes';

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    let p = this.parent.get(x);
    if (!p) {
      this.parent.set(x, x);
      return x;
    }
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(ra, rb);
    }
  }
}

/**
 * Maps any socket ID to its canonical internal breadboard/board copper bus key.
 * - 5-hole vertical terminal strips (a-e, f-j) share a bus per column half.
 * - Each of the 4 horizontal power rails shares a single bus across the board.
 * - All board GND headers are internally tied together on the PCB.
 */
export function canonicalBusForSocket(socketId: string): string {
  if (socketId === 'uno:GND_TOP' || socketId === 'uno:GND_BOT' || socketId === 'uno:GND_BOT2') {
    return 'uno:GND';
  }
  const mainMatch = /^bb:([a-j]):(\d+)$/.exec(socketId);
  if (mainMatch) {
    const half = mainMatch[1] <= 'e' ? 'top' : 'bot';
    return `bb:strip:${half}:${mainMatch[2]}`;
  }
  const railMatch = /^bb:(topVcc|topGnd|botVcc|botGnd):(\d+)$/.exec(socketId);
  if (railMatch) {
    return `bb:rail:${railMatch[1]}`;
  }
  return socketId;
}

function sourceTagForBus(bus: string): string | null {
  if (bus === 'uno:5V') return '5V';
  if (bus === 'uno:3.3V') return '3.3V';
  if (bus === 'uno:GND') return 'GND';
  if (bus === 'uno:SDA') return 'SDA';
  if (bus === 'uno:SCL') return 'SCL';
  const dig = /^uno:(\d+)$/.exec(bus);
  if (dig) return `D${dig[1]}`;
  const ana = /^uno:(A[0-5])$/.exec(bus);
  if (ana) return ana[1];
  return null;
}

function parseDigitalPinTag(tag: string): number | null {
  const m = /^D(\d+)$/.exec(tag);
  return m ? Number(m[1]) : null;
}

function parseAnalogPinTag(tag: string): AnalogPinName | null {
  if (/^A[0-5]$/.test(tag)) return tag as AnalogPinName;
  return null;
}

function isDcPowerTag(tag: string): boolean {
  return (
    tag === '5V' ||
    tag === '3.3V' ||
    tag === 'V3' ||
    tag === 'V3_3' ||
    tag === 'V5' ||
    tag === 'V7_4' ||
    tag === 'V9' ||
    tag === 'V12'
  );
}

function psuVoltageToTag(v: number): string {
  if (v <= 3.5) return 'V3_3';
  if (v <= 6) return 'V5';
  if (v <= 10) return 'V9';
  return 'V12';
}

interface ReachableSource {
  tag: string;
  viaResistor: boolean;
  totalOhms: number;
}

interface ResistiveEdge {
  net: string;
  ohms: number;
  isResistor: boolean;
}

/**
 * Full Electronics & Breadboard Electrical Net Solver (Ohm-aware, general electronics + MCU).
 * Supports standalone DC electronics (9V/AA batteries, Bench PSU, Light Bulbs, Toggle Switches,
 * Diodes, Capacitors, NPN Transistors, 555 Timer ICs, Digital Multimeters) WITH OR WITHOUT
 * an Arduino or Breadboard, as well as full microcontroller circuits.
 */
export function solveBreadboardCircuit(params: {
  parts: StudentPart[];
  wires: StudentWire[];
  pinStates: Record<number, PinSimulationState>;
  isRunning: boolean;
  buzzerActive: boolean;
  pressedCustomButtons: Record<string, boolean>;
  slideSwitchStates?: Record<string, boolean>;
  sevenSegDigit?: string;
  boardId?: BoardId;
  clock555High?: boolean;
  customPotValues?: Record<string, number>;
  ambientLightPct?: number;
}): ElectricalNetSolveResult {
  const {
    parts,
    wires,
    pinStates,
    isRunning,
    buzzerActive,
    pressedCustomButtons,
    slideSwitchStates = {},
    sevenSegDigit = '8',
    boardId = 'uno-hc05',
    clock555High = true,
    customPotValues,
    ambientLightPct,
  } = params;

  const logicV = BOARD_PROFILES[boardId]?.logicVoltage ?? 5;
  const ufDirect = new UnionFind();

  // Register all known board header buses
  const knownUnoBuses = [
    'uno:5V',
    'uno:3.3V',
    'uno:GND',
    'uno:SDA',
    'uno:SCL',
    ...Array.from({ length: 14 }, (_, i) => `uno:${i}`),
    'uno:A0',
    'uno:A1',
    'uno:A2',
    'uno:A3',
    'uno:A4',
    'uno:A5',
  ];
  knownUnoBuses.forEach((b) => ufDirect.find(b));

  // Register breadboard rails
  const railBuses = ['bb:rail:topVcc', 'bb:rail:topGnd', 'bb:rail:botVcc', 'bb:rail:botGnd'];
  railBuses.forEach((r) => ufDirect.find(r));

  // Union all student jumper wires
  for (const w of wires) {
    const ba = canonicalBusForSocket(w.fromSocketId);
    const bb = canonicalBusForSocket(w.toSocketId);
    ufDirect.union(ba, bb);
  }

  // Pushbuttons bridge all 4 legs while pressed; slide switches & toggle switches bridge COM to active throw
  for (const part of parts) {
    if (part.kind === 'button' && part.socketIds.length >= 4) {
      if (pressedCustomButtons[part.id]) {
        const b0 = canonicalBusForSocket(part.socketIds[0]);
        for (let i = 1; i < 4; i++) {
          ufDirect.union(b0, canonicalBusForSocket(part.socketIds[i]));
        }
      }
    } else if (
      (part.kind === 'slideswitch' || part.kind === 'toggleswitch') &&
      part.socketIds.length >= 3
    ) {
      const isOn = Boolean(slideSwitchStates[part.id]);
      const commonBus = canonicalBusForSocket(part.socketIds[1]);
      const activeThrowBus = canonicalBusForSocket(isOn ? part.socketIds[2] : part.socketIds[0]);
      ufDirect.union(commonBus, activeThrowBus);
    }
  }

  // Map every direct root -> set of voltage/signal sources
  const netSources = new Map<string, Set<string>>();
  const addSource = (root: string, tag: string) => {
    let s = netSources.get(root);
    if (!s) {
      s = new Set();
      netSources.set(root, s);
    }
    s.add(tag);
  };

  for (const bus of knownUnoBuses) {
    const tag = sourceTagForBus(bus);
    if (tag) addSource(ufDirect.find(bus), tag);
  }

  const netOf = (socketId: string) => ufDirect.find(canonicalBusForSocket(socketId));
  const sourcesOf = (net: string): Set<string> => netSources.get(net) ?? new Set();

  // Register standalone DC Power Sources (9V Battery, 2xAA 3V Pack, 7.4V LiPo Pack, Bench Variable PSU)
  for (const part of parts) {
    if (part.kind === 'battery9v' && part.socketIds.length >= 2) {
      addSource(netOf(part.socketIds[0]), 'V9');
      addSource(netOf(part.socketIds[1]), 'GND');
    } else if (part.kind === 'battery_aa' && part.socketIds.length >= 2) {
      addSource(netOf(part.socketIds[0]), 'V3');
      addSource(netOf(part.socketIds[1]), 'GND');
    } else if (part.kind === 'lipo_battery' && part.socketIds.length >= 2) {
      addSource(netOf(part.socketIds[0]), 'V7_4');
      addSource(netOf(part.socketIds[1]), 'GND');
    } else if (part.kind === 'psu' && part.socketIds.length >= 2) {
      const v = part.psuVoltage ?? 5;
      addSource(netOf(part.socketIds[0]), psuVoltageToTag(v));
      addSource(netOf(part.socketIds[1]), 'GND');
    }
  }

  // Build quick socket -> net map for UI & diagnostics
  const socketToNet = new Map<string, string>();
  const registerSocket = (sid: string) => {
    socketToNet.set(sid, ufDirect.find(canonicalBusForSocket(sid)));
  };
  for (const w of wires) {
    registerSocket(w.fromSocketId);
    registerSocket(w.toSocketId);
  }
  for (const p of parts) {
    p.socketIds.forEach(registerSocket);
  }
  const cols = getBbCols();
  const railCount = getBbRailHoleCount(cols);
  for (let i = 0; i < railCount; i++) {
    registerSocket(`bb:topVcc:${i}`);
    registerSocket(`bb:topGnd:${i}`);
    registerSocket(`bb:botVcc:${i}`);
    registerSocket(`bb:botGnd:${i}`);
  }

  // Check power rail status (accept any DC supply tag as rail supply)
  const topVccSources = sourcesOf(ufDirect.find('bb:rail:topVcc'));
  const botVccSources = sourcesOf(ufDirect.find('bb:rail:botVcc'));
  const topGndSources = sourcesOf(ufDirect.find('bb:rail:topGnd'));
  const botGndSources = sourcesOf(ufDirect.find('bb:rail:botGnd'));
  const hasPowerTag = (s: Set<string>) => {
    for (const t of s) {
      if (isDcPowerTag(t)) return true;
    }
    return false;
  };
  const has5vRail = hasPowerTag(topVccSources) || hasPowerTag(botVccSources);
  const hasGndRail = topGndSources.has('GND') || botGndSources.has('GND');

  // Build resistive & semiconductor adjacency graph between direct copper nets
  const resistorAdj = new Map<string, ResistiveEdge[]>();
  const addResEdge = (na: string, nb: string, ohms: number, isResistor = true) => {
    let la = resistorAdj.get(na);
    if (!la) {
      la = [];
      resistorAdj.set(na, la);
    }
    la.push({ net: nb, ohms, isResistor });
  };

  const diagnostics: CircuitDiagnostic[] = [];
  const shortSocketIds = new Set<string>();
  let hasShortCircuit = false;

  const collectWiresOnNet = (targetNet: string): string[] => {
    const out: string[] = [];
    for (const w of wires) {
      if (netOf(w.fromSocketId) === targetNet || netOf(w.toSocketId) === targetNet) {
        out.push(w.fromSocketId, w.toSocketId);
      }
    }
    return out;
  };

  // 1. Detect direct copper Short Circuits (Board 5V/3.3V <-> GND, Batteries/PSU + <-> -, active HIGH pin <-> GND)
  const gndNet = ufDirect.find('uno:GND');
  const v5Net = ufDirect.find('uno:5V');
  const v33Net = ufDirect.find('uno:3.3V');

  if (v5Net === gndNet) {
    hasShortCircuit = true;
    collectWiresOnNet(gndNet).forEach((s) => shortSocketIds.add(s));
    diagnostics.push({
      id: 'short-5v-gnd',
      severity: 'error',
      title: 'Short Circuit: 5V connected directly to GND',
      detail: 'Remove the jumper bridging 5V and GND before powering the board.',
      socketIds: ['uno:5V', 'uno:GND_BOT'],
    });
  } else if (v33Net === gndNet) {
    hasShortCircuit = true;
    collectWiresOnNet(gndNet).forEach((s) => shortSocketIds.add(s));
    diagnostics.push({
      id: 'short-3v3-gnd',
      severity: 'error',
      title: 'Short Circuit: 3.3V connected directly to GND',
      detail: 'Disconnect the direct wire between 3.3V and Ground.',
      socketIds: ['uno:3.3V', 'uno:GND_BOT'],
    });
  }

  const shortedSupplyPartIds = new Set<string>();
  for (const part of parts) {
    if (
      (part.kind === 'battery9v' ||
        part.kind === 'battery_aa' ||
        part.kind === 'lipo_battery' ||
        part.kind === 'psu') &&
      part.socketIds.length >= 2
    ) {
      const posNet = netOf(part.socketIds[0]);
      const negNet = netOf(part.socketIds[1]);
      if (posNet === negNet) {
        hasShortCircuit = true;
        shortedSupplyPartIds.add(part.id);
        shortSocketIds.add(part.socketIds[0]);
        shortSocketIds.add(part.socketIds[1]);
        collectWiresOnNet(posNet).forEach((s) => shortSocketIds.add(s));
        const label =
          part.kind === 'battery9v'
            ? '9V Battery'
            : part.kind === 'battery_aa'
              ? '3V AA Battery Pack'
              : part.kind === 'lipo_battery'
                ? '7.4V LiPo Battery Pack'
                : `DC Power Supply (${part.psuVoltage ?? 5}V)`;
        diagnostics.push({
          id: `short-supply-${part.id}`,
          severity: 'error',
          title: `Short Circuit on ${label}`,
          detail: 'Positive (+) is shorted directly to Negative (-). Add a load or resistor in series.',
          partId: part.id,
          socketIds: [part.socketIds[0], part.socketIds[1]],
        });
      }
    }
  }

  // Check if any actively driven HIGH digital pin is directly shorted to GND (without a resistor)
  for (let pin = 2; pin <= 13; pin++) {
    const pinNet = ufDirect.find(`uno:${pin}`);
    const st = pinStates[pin];
    const isDrivingHigh =
      isRunning &&
      st &&
      ((st.mode === 'digital' && st.value > 0) ||
        (st.mode === 'pwm' && st.value > 0) ||
        (st.mode === 'buzzer' && buzzerActive));
    if (pinNet === gndNet && isDrivingHigh) {
      hasShortCircuit = true;
      shortSocketIds.add(`uno:${pin}`);
      diagnostics.push({
        id: `short-pin-${pin}-gnd`,
        severity: 'error',
        title: `Short Circuit on Pin D${pin}`,
        detail: `D${pin} is driving HIGH directly into GND with no load or resistor.`,
        socketIds: [`uno:${pin}`, 'uno:GND_TOP'],
      });
    }
  }

  // Register resistor edges & check for resistors plugged into the same 5-hole strip
  const partBindings: Record<string, StudentPartBinding> = {};
  for (const part of parts) {
    if (part.kind !== 'resistor' || part.socketIds.length < 2) continue;
    const ohms = part.resistorOhms ?? 220;
    const na = netOf(part.socketIds[0]);
    const nb = netOf(part.socketIds[1]);
    const shortedAcrossSameStrip = na === nb;
    if (!shortedAcrossSameStrip) {
      addResEdge(na, nb, ohms, true);
      addResEdge(nb, na, ohms, true);
    } else {
      diagnostics.push({
        id: `res-same-strip-${part.id}`,
        severity: 'warning',
        title: 'Resistor legs share the same breadboard strip',
        detail: `Rotate or move the ${formatResistorLabel(ohms)} at ${formatSocketShortLabel(part.socketIds[0])} so its two legs sit in separate columns or across the center gap.`,
        partId: part.id,
        socketIds: part.socketIds,
      });
    }
    partBindings[part.id] = {
      kind: 'resistor',
      shortedAcrossSameStrip,
      connected: !shortedAcrossSameStrip && (sourcesOf(na).size > 0 || sourcesOf(nb).size > 0),
      ohms,
    };
  }

  // Helper: BFS from a direct net through 0 or more resistive/semiconductor edges to find reachable voltage/pin sources
  const findReachableSources = (startNet: string, maxResHops = 3): ReachableSource[] => {
    const visited = new Map<string, number>();
    const queue: Array<{ net: string; hops: number; resHops: number; ohms: number }> = [
      { net: startNet, hops: 0, resHops: 0, ohms: 0 },
    ];
    visited.set(startNet, 0);

    const bestByTag = new Map<string, { hops: number; resHops: number; ohms: number }>();

    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const tag of sourcesOf(cur.net)) {
        const prev = bestByTag.get(tag);
        if (!prev || cur.hops < prev.hops) {
          bestByTag.set(tag, { hops: cur.hops, resHops: cur.resHops, ohms: cur.ohms });
        }
      }
      if (cur.hops >= maxResHops) continue;
      const neighbors = resistorAdj.get(cur.net);
      if (!neighbors) continue;
      for (const edge of neighbors) {
        const prevHops = visited.get(edge.net);
        if (prevHops === undefined || cur.hops + 1 < prevHops) {
          visited.set(edge.net, cur.hops + 1);
          queue.push({
            net: edge.net,
            hops: cur.hops + 1,
            resHops: cur.resHops + (edge.isResistor ? 1 : 0),
            ohms: cur.ohms + (edge.isResistor ? edge.ohms : 0),
          });
        }
      }
    }

    const res: ReachableSource[] = [];
    bestByTag.forEach(({ resHops, ohms }, tag) =>
      res.push({ tag, viaResistor: resHops > 0, totalOhms: ohms }),
    );
    return res;
  };

  const voltageForTag = (tag: string): number | null => {
    if (tag === 'GND') return 0;
    if (hasShortCircuit || !isRunning) return 0;
    if (tag === 'V12') return 12;
    if (tag === 'V9') return 9;
    if (tag === 'V7_4') return 7.4;
    if (tag === '5V' || tag === 'V5') return 5;
    if (tag === '3.3V' || tag === 'V3_3') return 3.3;
    if (tag === 'V3') return 3;
    if (tag === '555_HIGH') return clock555High ? 5 : 0;
    const d = parseDigitalPinTag(tag);
    if (d !== null) {
      const st = pinStates[d];
      if (!st) return 0;
      if (st.mode === 'digital') return st.value > 0 ? logicV : 0;
      if (st.mode === 'pwm') return Math.max(0, Math.min(1, st.value / 255)) * logicV;
      if (st.mode === 'buzzer' && buzzerActive) return logicV;
      return 0;
    }
    return null;
  };

  const evalPinDriveLevel = (pin: number | '5V'): number => {
    if (hasShortCircuit || !isRunning) return 0;
    if (pin === '5V') return 1;
    const st = pinStates[pin];
    if (!st) return 0;
    if (st.mode === 'digital') return st.value > 0 ? 1 : 0;
    if (st.mode === 'pwm') return Math.max(0, Math.min(1, st.value / 255));
    if (st.mode === 'buzzer' && buzzerActive) return 1;
    return 0;
  };

  const highestVoltageIn = (list: ReachableSource[]): { volts: number; tag: string } | null => {
    let best: { volts: number; tag: string } | null = null;
    for (const item of list) {
      const v = voltageForTag(item.tag);
      if (v === null) continue;
      if (!best || v > best.volts) {
        best = { volts: v, tag: item.tag };
      }
    }
    return best;
  };

  const hasSupplySource = (list: ReachableSource[]) =>
    list.some((s) => isDcPowerTag(s.tag));

  const findGroundSource = (
    list: ReachableSource[],
  ): { viaResistor: boolean; ohms: number } | null => {
    for (const item of list) {
      if (item.tag === 'GND') return { viaResistor: item.viaResistor, ohms: item.totalOhms };
    }
    return null;
  };

  const pickSignalSource = (
    list: ReachableSource[],
  ): { pin: number | '5V'; viaResistor: boolean; ohms: number; volts: number } | null => {
    let bestDig: { pin: number; viaResistor: boolean; ohms: number; volts: number } | null = null;
    let best555: { pin: '5V'; viaResistor: boolean; ohms: number; volts: number } | null = null;
    let bestDc: { pin: '5V'; viaResistor: boolean; ohms: number; volts: number } | null = null;
    for (const item of list) {
      const d = parseDigitalPinTag(item.tag);
      if (d !== null) {
        if (!bestDig || (item.viaResistor && !bestDig.viaResistor)) {
          bestDig = {
            pin: d,
            viaResistor: item.viaResistor,
            ohms: item.totalOhms,
            volts: voltageForTag(item.tag) ?? 0,
          };
        }
      } else if (item.tag === '555_HIGH') {
        if (clock555High) {
          best555 = { pin: '5V', viaResistor: item.viaResistor, ohms: item.totalOhms, volts: 5 };
        }
      } else if (isDcPowerTag(item.tag)) {
        const v = voltageForTag(item.tag) ?? 5;
        if (!bestDc || (item.viaResistor && !bestDc.viaResistor) || v > bestDc.volts) {
          bestDc = { pin: '5V', viaResistor: item.viaResistor, ohms: item.totalOhms, volts: v };
        }
      }
    }
    return bestDig ?? best555 ?? bestDc;
  };

  // Pre-pass A: Active semiconductors & ICs that inject/bridge nets for downstream loads
  // 1) NE555 Timer IC (DIP-8: Pin 1 = GND, Pin 3 = OUT, Pin 8 = VCC)
  for (const part of parts) {
    if (part.kind !== 'ic555' || part.socketIds.length < 8) continue;
    const gndReach = findReachableSources(netOf(part.socketIds[0]), 1);
    const vccReach = findReachableSources(netOf(part.socketIds[7]), 1);
    const powered = hasSupplySource(vccReach);
    const grounded = gndReach.some((s) => s.tag === 'GND');
    const outputHigh = powered && grounded && isRunning && !hasShortCircuit && clock555High;
    if (outputHigh) {
      addSource(netOf(part.socketIds[2]), '555_HIGH');
    }
    partBindings[part.id] = {
      kind: 'ic555',
      powered,
      grounded,
      outputHigh,
    };
  }

  // 2) Rectifier Diode (1N4007): conducts forward Anode -> Cathode, blocks reverse
  for (const part of parts) {
    if (part.kind !== 'diode' || part.socketIds.length < 2) continue;
    const anodeSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
    const cathodeSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
    const aNet = netOf(anodeSock);
    const kNet = netOf(cathodeSock);
    const aReach = findReachableSources(aNet, 2);
    const kReach = findReachableSources(kNet, 2);
    const aPos = pickSignalSource(aReach);
    const kPos = pickSignalSource(kReach);
    const aGnd = findGroundSource(aReach);
    const kGnd = findGroundSource(kReach);

    const reversed = Boolean(kPos && aGnd && !aPos);
    const forwardBiased = !reversed && Boolean(aPos || kGnd);
    if (forwardBiased && aNet !== kNet) {
      addResEdge(aNet, kNet, 1, false);
      addResEdge(kNet, aNet, 1, false);
    }
    const conducting = !hasShortCircuit && isRunning && Boolean(aPos && aPos.volts > 0 && !reversed);
    if (reversed) {
      diagnostics.push({
        id: `diode-rev-${part.id}`,
        severity: 'warning',
        title: '1N4007 Diode is Reverse-Biased',
        detail: 'Current is blocked because cathode (silver band) faces positive voltage. Click Flip +/- to allow flow.',
        partId: part.id,
        socketIds: [anodeSock, cathodeSock],
      });
    }
    partBindings[part.id] = {
      kind: 'diode',
      conducting,
      reversed,
    };
  }

  // 3) 2N2222 NPN Transistor (C = 0, B = 1, E = 2): Base > 0.5V + Emitter at GND saturates Collector to GND
  for (const part of parts) {
    if (part.kind !== 'transistor' || part.socketIds.length < 3) continue;
    const cNet = netOf(part.socketIds[0]);
    const bNet = netOf(part.socketIds[1]);
    const eNet = netOf(part.socketIds[2]);
    const bReach = findReachableSources(bNet, 2);
    const eReach = findReachableSources(eNet, 1);
    const bSig = pickSignalSource(bReach);
    const eGnd = findGroundSource(eReach);
    const baseDriven = Boolean(bSig && bSig.volts > 0.5 && isRunning && !hasShortCircuit);
    const conducting = Boolean(baseDriven && eGnd);
    if (conducting) {
      addSource(cNet, 'GND');
    }
    partBindings[part.id] = {
      kind: 'transistor',
      baseDriven,
      conducting,
    };
  }

  // 4) IRFZ44N N-Channel Power MOSFET (G = 0, D = 1, S = 2)
  for (const part of parts) {
    if (part.kind !== 'mosfet' || part.socketIds.length < 3) continue;
    const gNet = netOf(part.socketIds[0]);
    const dNet = netOf(part.socketIds[1]);
    const sNet = netOf(part.socketIds[2]);
    const gSig = pickSignalSource(findReachableSources(gNet, 2));
    const sGnd = findGroundSource(findReachableSources(sNet, 1));
    const gateDriven = Boolean(gSig && gSig.volts >= 2.0 && isRunning && !hasShortCircuit);
    const conducting = Boolean(gateDriven && sGnd);
    if (conducting) {
      addSource(dNet, 'GND');
    }
    partBindings[part.id] = {
      kind: 'mosfet',
      gateDriven,
      conducting,
    };
  }

  // 5) LM7805 +5V Voltage Regulator (IN = 0, GND = 1, OUT = 2)
  for (const part of parts) {
    if (part.kind !== 'vreg7805' || part.socketIds.length < 3) continue;
    const inReach = findReachableSources(netOf(part.socketIds[0]), 1);
    const gndReach = findReachableSources(netOf(part.socketIds[1]), 1);
    const inputPowered = hasSupplySource(inReach);
    const grounded = gndReach.some((s) => s.tag === 'GND');
    const regulating = Boolean(inputPowered && grounded && isRunning && !hasShortCircuit);
    if (regulating) {
      addSource(netOf(part.socketIds[2]), 'V5');
    }
    partBindings[part.id] = {
      kind: 'vreg7805',
      inputPowered,
      grounded,
      regulating,
      outputVolts: regulating ? 5.0 : 0,
    };
  }

  // 6) Toroid Inductor (low DC resistance bridge)
  for (const part of parts) {
    if (part.kind !== 'inductor' || part.socketIds.length < 2) continue;
    const na = netOf(part.socketIds[0]);
    const nb = netOf(part.socketIds[1]);
    if (na !== nb) {
      addResEdge(na, nb, 2, false);
      addResEdge(nb, na, 2, false);
    }
    partBindings[part.id] = {
      kind: 'inductor',
      connected: na !== nb && (sourcesOf(na).size > 0 || sourcesOf(nb).size > 0),
      inductanceUh: 100,
    };
  }

  const buttonPinMap: Record<number, string> = {};
  const slideSwitchPinMap: Record<number, string> = {};
  const potPinMap: Partial<Record<AnalogPinName, string>> = {};
  const ldrPinMap: Partial<Record<AnalogPinName, string>> = {};
  const dhtPinMap: Record<number, string> = {};
  let ultrasonicBinding: { partId: string; trigPin: number; echoPin: number } | null = null;
  let buzzerActiveAny = false;

  // 2. Evaluate Every Placed Student Component
  for (const part of parts) {
    if (part.kind === 'arduino') {
      partBindings[part.id] = {
        kind: 'arduino',
        powered: isRunning && !hasShortCircuit,
      };
    } else if (part.kind === 'breadboard') {
      partBindings[part.id] = {
        kind: 'breadboard',
        hasPowerRail: has5vRail,
        hasGndRail,
      };
    } else if (part.kind === 'battery9v') {
      const shorted = shortedSupplyPartIds.has(part.id);
      const posWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[0] || w.toSocketId === part.socketIds[0],
      );
      const negWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[1] || w.toSocketId === part.socketIds[1],
      );
      partBindings[part.id] = {
        kind: 'battery9v',
        voltage: 9,
        shorted,
        supplying: isRunning && !shorted && posWired && negWired,
      };
    } else if (part.kind === 'battery_aa') {
      const shorted = shortedSupplyPartIds.has(part.id);
      const posWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[0] || w.toSocketId === part.socketIds[0],
      );
      const negWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[1] || w.toSocketId === part.socketIds[1],
      );
      partBindings[part.id] = {
        kind: 'battery_aa',
        voltage: 3,
        shorted,
        supplying: isRunning && !shorted && posWired && negWired,
      };
    } else if (part.kind === 'lipo_battery') {
      const shorted = shortedSupplyPartIds.has(part.id);
      const posWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[0] || w.toSocketId === part.socketIds[0],
      );
      const negWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[1] || w.toSocketId === part.socketIds[1],
      );
      partBindings[part.id] = {
        kind: 'lipo_battery',
        voltage: 7.4,
        shorted,
        supplying: isRunning && !shorted && posWired && negWired,
      };
    } else if (part.kind === 'psu') {
      const shorted = shortedSupplyPartIds.has(part.id);
      const posWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[0] || w.toSocketId === part.socketIds[0],
      );
      const negWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[1] || w.toSocketId === part.socketIds[1],
      );
      partBindings[part.id] = {
        kind: 'psu',
        voltage: part.psuVoltage ?? 5,
        shorted,
        supplying: isRunning && !shorted && posWired && negWired,
      };
    } else if (part.kind === 'toggleswitch' && part.socketIds.length >= 3) {
      const closed = Boolean(slideSwitchStates[part.id]);
      const connected = part.socketIds.some((sid) =>
        wires.some((w) => w.fromSocketId === sid || w.toSocketId === sid),
      );
      partBindings[part.id] = {
        kind: 'toggleswitch',
        closed,
        connected,
      };
    } else if (part.kind === 'bulb' && part.socketIds.length >= 2) {
      const netA = netOf(part.socketIds[0]);
      const netB = netOf(part.socketIds[1]);
      if (netA === netB) {
        partBindings[part.id] = { kind: 'bulb', energized: false, brightness: 0, voltage: 0 };
      } else {
        const reachA = findReachableSources(netA, 3);
        const reachB = findReachableSources(netB, 3);
        const sigA = pickSignalSource(reachA);
        const sigB = pickSignalSource(reachB);
        const gndA = findGroundSource(reachA);
        const gndB = findGroundSource(reachB);

        const activeSig = sigA && gndB ? sigA : sigB && gndA ? sigB : null;
        const activeGnd = sigA && gndB ? gndB : sigB && gndA ? gndA : null;
        if (activeSig && activeGnd && isRunning && !hasShortCircuit) {
          const volts = activeSig.volts;
          const totalOhms =
            (activeSig.viaResistor ? activeSig.ohms : 0) +
            (activeGnd.viaResistor ? activeGnd.ohms : 0);
          const ohmFactor =
            totalOhms <= 0
              ? 1
              : totalOhms <= 330
                ? 0.85
                : totalOhms <= 1200
                  ? 0.55
                  : 0.25;
          const brightness = Math.min(1, (volts / 6) * ohmFactor);
          partBindings[part.id] = {
            kind: 'bulb',
            energized: brightness > 0.04,
            brightness,
            voltage: volts,
          };
        } else {
          partBindings[part.id] = { kind: 'bulb', energized: false, brightness: 0, voltage: 0 };
        }
      }
    } else if (part.kind === 'capacitor' && part.socketIds.length >= 2) {
      const posSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
      const negSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
      const posReach = findReachableSources(netOf(posSock), 2);
      const negReach = findReachableSources(netOf(negSock), 2);
      const fwdSig = pickSignalSource(posReach);
      const fwdGnd = findGroundSource(negReach);
      const revSig = pickSignalSource(negReach);
      const revGnd = findGroundSource(posReach);
      const reversed = Boolean(revSig && revGnd && !fwdSig);
      const charged = Boolean(fwdSig && fwdSig.volts > 0 && fwdGnd && isRunning && !hasShortCircuit);
      if (reversed) {
        diagnostics.push({
          id: `cap-rev-${part.id}`,
          severity: 'warning',
          title: 'Electrolytic Capacitor Polarity Reversed',
          detail: 'Connect the white (-) stripe leg to GND and (+) to positive voltage, or click Flip +/-.',
          partId: part.id,
          socketIds: [posSock, negSock],
        });
      }
      partBindings[part.id] = {
        kind: 'capacitor',
        capacitanceUf: part.capacitorUf ?? 100,
        charged,
        reversed,
        voltage: charged && fwdSig ? fwdSig.volts : 0,
      };
    } else if (part.kind === 'multimeter' && part.socketIds.length >= 2) {
      const mode: MultimeterMode = part.multimeterMode ?? 'DCV';
      const posNet = netOf(part.socketIds[0]);
      const negNet = netOf(part.socketIds[1]);
      const posWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[0] || w.toSocketId === part.socketIds[0],
      );
      const negWired = wires.some(
        (w) => w.fromSocketId === part.socketIds[1] || w.toSocketId === part.socketIds[1],
      );
      const connected = posWired && negWired;

      // Shortest-path resistance between + and - probes across passive components
      let resistanceOhms: number | null = null;
      if (connected) {
        if (posNet === negNet) {
          resistanceOhms = 0;
        } else {
          const dist = new Map<string, number>();
          dist.set(posNet, 0);
          const queue: Array<{ net: string; ohms: number }> = [{ net: posNet, ohms: 0 }];
          while (queue.length > 0) {
            queue.sort((a, b) => a.ohms - b.ohms);
            const cur = queue.shift()!;
            if (cur.net === negNet) {
              resistanceOhms = Number(cur.ohms.toFixed(1));
              break;
            }
            if (cur.ohms > (dist.get(cur.net) ?? Infinity)) continue;
            const edges = resistorAdj.get(cur.net);
            if (!edges) continue;
            for (const edge of edges) {
              const nextOhms = cur.ohms + Math.max(0.1, edge.ohms);
              if (nextOhms < (dist.get(edge.net) ?? Infinity)) {
                dist.set(edge.net, nextOhms);
                queue.push({ net: edge.net, ohms: nextOhms });
              }
            }
          }
        }
      }

      const continuity = connected && resistanceOhms !== null && resistanceOhms < 50;

      let voltage = 0;
      let currentMa = 0;
      if (connected && isRunning && !hasShortCircuit && mode !== 'OFF') {
        const posReach = findReachableSources(posNet, 3);
        const negReach = findReachableSources(negNet, 3);
        const bestPos = highestVoltageIn(posReach);
        const bestNeg = highestVoltageIn(negReach);
        const vPos = bestPos?.volts ?? 0;
        const vNeg = bestNeg?.volts ?? 0;
        voltage = Number((vPos - vNeg).toFixed(2));

        // Ohm's law branch current estimate in mA
        if (Math.abs(voltage) > 0.01) {
          const posSig = pickSignalSource(posReach);
          const negSig = pickSignalSource(negReach);
          const posGnd = findGroundSource(posReach);
          const negGnd = findGroundSource(negReach);
          const posSigOhms = posSig?.viaResistor ? posSig.ohms : 0;
          const negSigOhms = negSig?.viaResistor ? negSig.ohms : 0;
          const posGndOhms = posGnd?.viaResistor ? posGnd.ohms : 0;
          const negGndOhms = negGnd?.viaResistor ? negGnd.ohms : 0;
          const pathOhms =
            resistanceOhms !== null && resistanceOhms > 0.5
              ? resistanceOhms
              : bestPos && negGnd
                ? Math.max(10, posSigOhms + negGndOhms || 220)
                : bestNeg && posGnd
                  ? Math.max(10, negSigOhms + posGndOhms || 220)
                  : Math.max(10, posSigOhms + negSigOhms || 220);
          currentMa = Number(((Math.abs(voltage) / pathOhms) * 1000).toFixed(1));
        }
      }

      partBindings[part.id] = {
        kind: 'multimeter',
        connected,
        voltage,
        currentMa,
        resistanceOhms,
        continuity,
        mode,
      };
    } else if (part.kind === 'led' && part.socketIds.length >= 2) {
      const anodeSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
      const cathodeSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
      const anodeNet = netOf(anodeSock);
      const cathodeNet = netOf(cathodeSock);
      const cName =
        (part.colorName ?? 'red').charAt(0).toUpperCase() + (part.colorName ?? 'red').slice(1);

      const anodeReach = findReachableSources(anodeNet);
      const cathodeReach = findReachableSources(cathodeNet);

      const fwdSig = pickSignalSource(anodeReach);
      const fwdGnd = findGroundSource(cathodeReach);

      const revSig = pickSignalSource(cathodeReach);
      const revGnd = findGroundSource(anodeReach);

      const sameStrip = anodeNet === cathodeNet;

      if (sameStrip) {
        partBindings[part.id] = {
          kind: 'led',
          signalPin: null,
          grounded: false,
          hasResistor: false,
          reversed: false,
          energized: false,
          brightness: 0,
        };
        diagnostics.push({
          id: `led-short-${part.id}`,
          severity: 'warning',
          title: `${cName} LED legs are shorted in the same strip`,
          detail: 'Place LED legs across two different columns so current flows through the LED.',
          partId: part.id,
          socketIds: part.socketIds,
        });
      } else if (fwdSig && fwdGnd) {
        const hasResistor = fwdSig.viaResistor || fwdGnd.viaResistor;
        const totalOhms =
          (fwdSig.viaResistor ? fwdSig.ohms : 0) + (fwdGnd.viaResistor ? fwdGnd.ohms : 0);
        const rawDrive =
          fwdSig.pin === '5V'
            ? isRunning && !hasShortCircuit
              ? Math.min(1, fwdSig.volts / 3.3)
              : 0
            : evalPinDriveLevel(fwdSig.pin);
        const ohmFactor = !hasResistor
          ? 1
          : totalOhms <= 470
            ? 1
            : totalOhms <= 1500
              ? 0.78
              : totalOhms <= 5000
                ? 0.44
                : 0.28;
        const brightness = rawDrive * ohmFactor;
        partBindings[part.id] = {
          kind: 'led',
          signalPin: fwdSig.pin,
          grounded: true,
          hasResistor,
          resistorOhms: hasResistor ? totalOhms : undefined,
          reversed: false,
          energized: brightness > 0.02,
          brightness,
        };
        if (!hasResistor) {
          diagnostics.push({
            id: `led-no-res-${part.id}`,
            severity: 'warning',
            title: `Missing Series Resistor on ${cName} LED`,
            detail: `Add a 220Ω resistor in series between ${fwdSig.pin === '5V' ? 'Power (+)' : `D${fwdSig.pin}`} and the LED to protect it from overcurrent.`,
            partId: part.id,
            socketIds: [anodeSock, cathodeSock],
          });
        } else if (totalOhms < 150 && boardId !== 'esp32-ble') {
          diagnostics.push({
            id: `led-low-res-${part.id}`,
            severity: 'warning',
            title: `High LED Current (${totalOhms}Ω on ${cName} LED)`,
            detail: '100Ω passes ~30mA — consider using 220Ω or 330Ω for longer LED life.',
            partId: part.id,
            socketIds: [anodeSock, cathodeSock],
          });
        }
      } else if (revSig && revGnd) {
        partBindings[part.id] = {
          kind: 'led',
          signalPin: revSig.pin,
          grounded: true,
          hasResistor: revSig.viaResistor || revGnd.viaResistor,
          reversed: true,
          energized: false,
          brightness: 0,
        };
        diagnostics.push({
          id: `led-rev-${part.id}`,
          severity: 'warning',
          title: `Reversed Polarity on ${cName} LED`,
          detail: `Anode (+) is on GND and Cathode (-) is on ${revSig.pin === '5V' ? 'Power (+)' : `D${revSig.pin}`}. Select the LED and click Flip +/-.`,
          partId: part.id,
          socketIds: [anodeSock, cathodeSock],
        });
      } else {
        partBindings[part.id] = {
          kind: 'led',
          signalPin: fwdSig?.pin ?? null,
          grounded: Boolean(fwdGnd),
          hasResistor: Boolean(fwdSig?.viaResistor || fwdGnd?.viaResistor),
          reversed: false,
          energized: false,
          brightness: 0,
        };
      }
    } else if (part.kind === 'rgb' && part.socketIds.length >= 4) {
      const rReach = findReachableSources(netOf(part.socketIds[0]));
      const cReach = findReachableSources(netOf(part.socketIds[1]));
      const gReach = findReachableSources(netOf(part.socketIds[2]));
      const bReach = findReachableSources(netOf(part.socketIds[3]));

      const cGnd = findGroundSource(cReach);
      const rSig = pickSignalSource(rReach);
      const gSig = pickSignalSource(gReach);
      const bSig = pickSignalSource(bReach);

      const missingRes: ('R' | 'G' | 'B')[] = [];
      if (rSig && cGnd && !rSig.viaResistor && !cGnd.viaResistor) missingRes.push('R');
      if (gSig && cGnd && !gSig.viaResistor && !cGnd.viaResistor) missingRes.push('G');
      if (bSig && cGnd && !bSig.viaResistor && !cGnd.viaResistor) missingRes.push('B');

      if (missingRes.length > 0) {
        diagnostics.push({
          id: `rgb-no-res-${part.id}`,
          severity: 'warning',
          title: `Missing 220Ω Resistor on RGB (${missingRes.join('/')})`,
          detail: 'Place a 220Ω resistor in series with each active RGB color leg to protect the LED.',
          partId: part.id,
          socketIds: part.socketIds,
        });
      }

      const rVal = cGnd && rSig ? Math.round(evalPinDriveLevel(rSig.pin) * 255) : 0;
      const gVal = cGnd && gSig ? Math.round(evalPinDriveLevel(gSig.pin) * 255) : 0;
      const bVal = cGnd && bSig ? Math.round(evalPinDriveLevel(bSig.pin) * 255) : 0;

      partBindings[part.id] = {
        kind: 'rgb',
        rPin: rSig?.pin ?? null,
        gPin: gSig?.pin ?? null,
        bPin: bSig?.pin ?? null,
        cathodeGrounded: Boolean(cGnd),
        missingResistorChannels: missingRes,
        r: rVal,
        g: gVal,
        b: bVal,
      };
    } else if (part.kind === 'button' && part.socketIds.length >= 4) {
      const topReach = [
        ...findReachableSources(netOf(part.socketIds[0]), 1),
        ...findReachableSources(netOf(part.socketIds[1]), 1),
      ];
      const botReach = [
        ...findReachableSources(netOf(part.socketIds[2]), 1),
        ...findReachableSources(netOf(part.socketIds[3]), 1),
      ];

      const findDig = (list: ReachableSource[]): number | null => {
        for (const r of list) {
          const d = parseDigitalPinTag(r.tag);
          if (d !== null) return d;
        }
        return null;
      };
      const findRef = (list: ReachableSource[]): 'GND' | '5V' | null => {
        if (list.some((r) => r.tag === 'GND')) return 'GND';
        if (list.some((r) => isDcPowerTag(r.tag))) return '5V';
        return null;
      };

      let signalPin = findDig(topReach);
      let reference = findRef(botReach);
      if (signalPin === null || reference === null) {
        const altPin = findDig(botReach);
        const altRef = findRef(topReach);
        if (altPin !== null && altRef !== null) {
          signalPin = altPin;
          reference = altRef;
        } else {
          signalPin = signalPin ?? altPin;
          reference = reference ?? altRef;
        }
      }

      const valid = signalPin !== null && reference !== null;
      if (valid && signalPin !== null) {
        buttonPinMap[signalPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'button',
        signalPin,
        reference,
        valid,
      };
    } else if (part.kind === 'slideswitch' && part.socketIds.length >= 3) {
      const cSources = findReachableSources(netOf(part.socketIds[1]), 1);
      const lSources = findReachableSources(netOf(part.socketIds[0]), 1);
      const rSources = findReachableSources(netOf(part.socketIds[2]), 1);
      const allThrowSources = [...lSources, ...rSources];

      const digFrom = (list: ReachableSource[]) =>
        list.map((r) => parseDigitalPinTag(r.tag)).find((p) => p !== null) ?? null;
      const refFrom = (list: ReachableSource[]): 'GND' | '5V' | null => {
        if (list.some((r) => r.tag === 'GND')) return 'GND';
        if (list.some((r) => isDcPowerTag(r.tag))) return '5V';
        return null;
      };

      let signalPin = digFrom(cSources);
      let reference = refFrom(allThrowSources);
      if (signalPin === null || reference === null) {
        const altPin = digFrom(allThrowSources);
        const altRef = refFrom(cSources);
        if (altPin !== null && altRef !== null) {
          signalPin = altPin;
          reference = altRef;
        } else {
          signalPin = signalPin ?? altPin;
          reference = reference ?? altRef;
        }
      }

      const valid = signalPin !== null && reference !== null;
      if (valid && signalPin !== null) {
        slideSwitchPinMap[signalPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'slideswitch',
        signalPin,
        reference,
        valid,
      };
    } else if (part.kind === 'pot' && part.socketIds.length >= 3) {
      const aSources = findReachableSources(netOf(part.socketIds[0]), 1);
      const wSources = findReachableSources(netOf(part.socketIds[1]), 1);
      const bSources = findReachableSources(netOf(part.socketIds[2]), 1);

      let analogPin: AnalogPinName | null = null;
      for (const s of wSources) {
        const a = parseAnalogPinTag(s.tag);
        if (a) {
          analogPin = a;
          break;
        }
      }
      const powered = hasSupplySource(aSources) || hasSupplySource(bSources);
      const grounded =
        aSources.some((s) => s.tag === 'GND') || bSources.some((s) => s.tag === 'GND');
      const valid = Boolean(analogPin && powered && grounded);
      if (valid && analogPin) {
        potPinMap[analogPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'pot',
        analogPin,
        powered,
        grounded,
        valid,
      };
    } else if (part.kind === 'ldr' && part.socketIds.length >= 2) {
      const s0 = findReachableSources(netOf(part.socketIds[0]), 1);
      const s1 = findReachableSources(netOf(part.socketIds[1]), 1);
      const findAna = (list: ReachableSource[]) =>
        list.map((s) => parseAnalogPinTag(s.tag)).find((a) => a !== null) ?? null;

      const analogPin = findAna(s0) ?? findAna(s1);
      const powered = hasSupplySource(s0) || hasSupplySource(s1);
      const grounded = s0.some((s) => s.tag === 'GND') || s1.some((s) => s.tag === 'GND');
      const valid = Boolean(analogPin && powered);
      if (valid && analogPin) {
        ldrPinMap[analogPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'ldr',
        analogPin,
        powered,
        grounded,
        valid,
      };
    } else if (part.kind === 'dht11' && part.socketIds.length >= 3) {
      const vccSources = findReachableSources(netOf(part.socketIds[0]), 0);
      const dataSources = findReachableSources(netOf(part.socketIds[1]), 1);
      const gndSources = findReachableSources(netOf(part.socketIds[2]), 0);

      const powered = hasSupplySource(vccSources);
      const grounded = gndSources.some((s) => s.tag === 'GND');
      const dataPin =
        dataSources.map((s) => parseDigitalPinTag(s.tag)).find((p) => p !== null) ?? null;
      const valid = powered && grounded && dataPin !== null;
      if (valid && dataPin !== null) {
        dhtPinMap[dataPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'dht11',
        dataPin,
        powered,
        grounded,
        valid,
      };
    } else if (part.kind === 'buzzer' && part.socketIds.length >= 2) {
      const posSock = part.reversed ? part.socketIds[1] : part.socketIds[0];
      const negSock = part.reversed ? part.socketIds[0] : part.socketIds[1];
      const posReach = findReachableSources(netOf(posSock), 2);
      const negReach = findReachableSources(netOf(negSock), 2);

      const fwdSig = pickSignalSource(posReach);
      const fwdGnd = negReach.some((r) => r.tag === 'GND');

      const revSig = pickSignalSource(negReach);
      const revGnd = posReach.some((r) => r.tag === 'GND');

      if (fwdSig !== null && fwdGnd) {
        let active = false;
        if (!hasShortCircuit && isRunning) {
          if (fwdSig.pin === '5V') {
            active = fwdSig.volts > 0;
          } else {
            const st = pinStates[fwdSig.pin];
            active = Boolean(
              st &&
                ((st.mode === 'buzzer' && buzzerActive) || (st.mode === 'digital' && st.value > 0)),
            );
          }
        }
        if (active) buzzerActiveAny = true;
        partBindings[part.id] = {
          kind: 'buzzer',
          signalPin: fwdSig.pin,
          grounded: true,
          reversed: false,
          active,
        };
      } else if (revSig !== null && revGnd) {
        partBindings[part.id] = {
          kind: 'buzzer',
          signalPin: revSig.pin,
          grounded: true,
          reversed: true,
          active: false,
        };
        diagnostics.push({
          id: `buzzer-rev-${part.id}`,
          severity: 'warning',
          title: 'Reversed Polarity on Piezo Buzzer',
          detail: `Connect (+) to ${revSig.pin === '5V' ? 'Power (+)' : `D${revSig.pin}`} and (-) to GND, or select the buzzer and click Flip +/-.`,
          partId: part.id,
          socketIds: part.socketIds,
        });
      } else {
        partBindings[part.id] = {
          kind: 'buzzer',
          signalPin: fwdSig?.pin ?? null,
          grounded: fwdGnd,
          reversed: false,
          active: false,
        };
      }
    } else if (part.kind === 'servo' && part.socketIds.length >= 3) {
      const vccSources = findReachableSources(netOf(part.socketIds[0]), 0);
      const gndSources = findReachableSources(netOf(part.socketIds[1]), 0);
      const sigSources = findReachableSources(netOf(part.socketIds[2]), 1);

      const powered = hasSupplySource(vccSources);
      const grounded = gndSources.some((s) => s.tag === 'GND');
      const signalPin =
        sigSources.map((s) => parseDigitalPinTag(s.tag)).find((p) => p !== null) ?? null;

      const energized = !hasShortCircuit && isRunning && powered && grounded && signalPin !== null;
      const st = signalPin !== null ? pinStates[signalPin] : undefined;
      const angle = energized && st?.mode === 'servo' ? st.value : 0;

      partBindings[part.id] = {
        kind: 'servo',
        signalPin,
        powered,
        grounded,
        angle,
        energized,
      };
    } else if (part.kind === 'ultrasonic' && part.socketIds.length >= 4) {
      const vccSources = findReachableSources(netOf(part.socketIds[0]), 0);
      const trigSources = findReachableSources(netOf(part.socketIds[1]), 1);
      const echoSources = findReachableSources(netOf(part.socketIds[2]), 1);
      const gndSources = findReachableSources(netOf(part.socketIds[3]), 0);

      const powered = hasSupplySource(vccSources);
      const grounded = gndSources.some((s) => s.tag === 'GND');
      const trigPin =
        trigSources.map((s) => parseDigitalPinTag(s.tag)).find((p) => p !== null) ?? null;
      const echoPin =
        echoSources.map((s) => parseDigitalPinTag(s.tag)).find((p) => p !== null) ?? null;

      const valid =
        powered && grounded && trigPin !== null && echoPin !== null && trigPin !== echoPin;
      if (valid && trigPin !== null && echoPin !== null && !ultrasonicBinding) {
        ultrasonicBinding = { partId: part.id, trigPin, echoPin };
      }

      partBindings[part.id] = {
        kind: 'ultrasonic',
        trigPin,
        echoPin,
        powered,
        grounded,
        valid,
      };
    } else if ((part.kind === 'lcd1602' || part.kind === 'oled') && part.socketIds.length >= 4) {
      const findPinSock = (suffix: string, fallbackIdx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[fallbackIdx];
      const vccSources = findReachableSources(netOf(findPinSock('vcc', 0)), 0);
      const gndSources = findReachableSources(netOf(findPinSock('gnd', 1)), 0);
      const sdaSources = findReachableSources(netOf(findPinSock('sda', 2)), 1);
      const sclSources = findReachableSources(netOf(findPinSock('scl', 3)), 1);

      const grounded = gndSources.some((s) => s.tag === 'GND');
      const powered = hasSupplySource(vccSources);
      const sdaConnected = sdaSources.some((s) => s.tag === 'SDA' || s.tag === 'A4');
      const sclConnected = sclSources.some((s) => s.tag === 'SCL' || s.tag === 'A5');
      const active =
        !hasShortCircuit && isRunning && powered && grounded && sdaConnected && sclConnected;

      partBindings[part.id] = {
        kind: part.kind,
        powered,
        grounded,
        sdaConnected,
        sclConnected,
        active,
      };
    } else if (part.kind === 'sevenseg' && part.socketIds.length >= 2) {
      const allSources = part.socketIds.map((sid) => findReachableSources(netOf(sid), 1));
      const grounded = allSources.some((list) => list.some((s) => s.tag === 'GND'));
      let sig: { pin: number | '5V'; viaResistor: boolean; ohms: number } | null = null;
      for (const list of allSources) {
        const picked = pickSignalSource(list);
        if (picked) {
          sig = picked;
          break;
        }
      }
      const active = !hasShortCircuit && isRunning && grounded && sig !== null;
      partBindings[part.id] = {
        kind: 'sevenseg',
        signalPin: sig?.pin ?? null,
        grounded,
        active,
        digit: active ? sevenSegDigit : '',
      };
    } else if (part.kind === 'l298n' && part.socketIds.length >= 9) {
      const findSock = (suffix: string, fallbackIdx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[fallbackIdx];
      const v12Reach = findReachableSources(netOf(findSock('v12', 0)), 1);
      const gndReach = findReachableSources(netOf(findSock('gnd', 1)), 1);
      const v5Reach = findReachableSources(netOf(findSock('v5', 2)), 1);

      const powered12v = hasSupplySource(v12Reach);
      const powered5v = hasSupplySource(v5Reach) || powered12v;
      const grounded = gndReach.some((s) => s.tag === 'GND');
      const reversed =
        !powered12v &&
        v12Reach.some((s) => s.tag === 'GND') &&
        hasSupplySource(gndReach);

      const readLogicPin = (suffix: string, fallbackIdx: number): number => {
        const reach = findReachableSources(netOf(findSock(suffix, fallbackIdx)), 1);
        const sig = pickSignalSource(reach);
        if (!sig) return 0;
        if (sig.pin === '5V') return isRunning && !hasShortCircuit ? 1 : 0;
        return evalPinDriveLevel(sig.pin);
      };

      const enaLevel = readLogicPin('ena', 3);
      const in1 = readLogicPin('in1', 4) > 0.5;
      const in2 = readLogicPin('in2', 5) > 0.5;
      const in3 = readLogicPin('in3', 6) > 0.5;
      const in4 = readLogicPin('in4', 7) > 0.5;
      const enbLevel = readLogicPin('enb', 8);

      // Default ENA/ENB jumper cap behavior: if ENA/ENB pin is unwired, treat enable as 1.0 (jumper installed)
      const enaSock = findSock('ena', 3);
      const enbSock = findSock('enb', 8);
      const enaWired = wires.some((w) => w.fromSocketId === enaSock || w.toSocketId === enaSock);
      const enbWired = wires.some((w) => w.fromSocketId === enbSock || w.toSocketId === enbSock);
      const effEna = enaWired ? enaLevel : 1;
      const effEnb = enbWired ? enbLevel : 1;

      const maxRpm = 180;
      const ready = isRunning && !hasShortCircuit && powered12v && grounded && !reversed;
      const dirA = in1 && !in2 ? 1 : !in1 && in2 ? -1 : 0;
      const dirB = in3 && !in4 ? 1 : !in3 && in4 ? -1 : 0;
      const motorALeftRpm = ready ? Math.round(dirA * effEna * maxRpm) : 0;
      const motorBRightRpm = ready ? Math.round(dirB * effEnb * maxRpm) : 0;
      const motorALeftTorque = ready && dirA !== 0 ? Number((effEna * 0.85).toFixed(2)) : 0;
      const motorBRightTorque = ready && dirB !== 0 ? Number((effEnb * 0.85).toFixed(2)) : 0;

      partBindings[part.id] = {
        kind: 'l298n',
        powered12v,
        powered5v,
        grounded,
        reversed,
        enaPwm: Math.round(effEna * 255),
        in1,
        in2,
        enbPwm: Math.round(effEnb * 255),
        in3,
        in4,
        motorALeftRpm,
        motorBRightRpm,
        motorALeftTorque,
        motorBRightTorque,
        active: ready && (motorALeftRpm !== 0 || motorBRightRpm !== 0),
      };
    } else if (part.kind === 'dcmotor' && part.socketIds.length >= 3) {
      const dirSources = findReachableSources(netOf(part.socketIds[0]), 1);
      const pwmSources = findReachableSources(netOf(part.socketIds[1]), 2);
      const gndSources = findReachableSources(netOf(part.socketIds[2]), 1);

      const grounded = gndSources.some((s) => s.tag === 'GND');
      const dirPin =
        dirSources.map((s) => parseDigitalPinTag(s.tag)).find((p) => p !== null) ?? null;
      const pwmSig = pickSignalSource(pwmSources);
      let speed =
        !hasShortCircuit && isRunning && grounded && pwmSig
          ? pwmSig.pin === '5V'
            ? Math.min(255, Math.round((pwmSig.volts / 5) * 255))
            : Math.round(evalPinDriveLevel(pwmSig.pin) * 255)
          : 0;
      const dirSt = dirPin !== null ? pinStates[dirPin] : undefined;
      let direction: 'FORWARD' | 'BACKWARD' =
        dirSt && dirSt.mode === 'digital' && dirSt.value === 0 ? 'BACKWARD' : 'FORWARD';
      let rpm = Math.round((speed / 255) * 180) * (direction === 'FORWARD' ? 1 : -1);

      // Also check if this BO Motor is driven by an L298N H-Bridge channel (OUT1/OUT2 or OUT3/OUT4)
      const motorNetA = netOf(part.socketIds[1]);
      const motorNetB = netOf(part.socketIds[2]);
      for (const other of parts) {
        if (other.kind !== 'l298n') continue;
        const lb = partBindings[other.id];
        if (!lb || lb.kind !== 'l298n') continue;
        const o1 = other.socketIds.find((s) => s.endsWith(':out1'));
        const o2 = other.socketIds.find((s) => s.endsWith(':out2'));
        const o3 = other.socketIds.find((s) => s.endsWith(':out3'));
        const o4 = other.socketIds.find((s) => s.endsWith(':out4'));
        const onChanA =
          o1 && o2 && ((netOf(o1) === motorNetA && netOf(o2) === motorNetB) || (netOf(o1) === motorNetB && netOf(o2) === motorNetA));
        const onChanB =
          o3 && o4 && ((netOf(o3) === motorNetA && netOf(o4) === motorNetB) || (netOf(o3) === motorNetB && netOf(o4) === motorNetA));
        if (onChanA) {
          rpm = lb.motorALeftRpm;
          speed = Math.min(255, Math.round((Math.abs(rpm) / 180) * 255));
          direction = rpm >= 0 ? 'FORWARD' : 'BACKWARD';
          break;
        }
        if (onChanB) {
          rpm = lb.motorBRightRpm;
          speed = Math.min(255, Math.round((Math.abs(rpm) / 180) * 255));
          direction = rpm >= 0 ? 'FORWARD' : 'BACKWARD';
          break;
        }
      }

      partBindings[part.id] = {
        kind: 'dcmotor',
        pwmPin: pwmSig?.pin ?? null,
        dirPin,
        grounded,
        speed,
        rpm,
        torque: Number(((speed / 255) * 0.85).toFixed(2)),
        direction,
        active: speed > 0,
      };
    } else if (
      (part.kind === 'gas_mq2' ||
        part.kind === 'flame_sensor' ||
        part.kind === 'pir_motion' ||
        part.kind === 'soil_moisture' ||
        part.kind === 'sound_sensor' ||
        part.kind === 'ir_obstacle') &&
      part.socketIds.length >= 3
    ) {
      const findPinSock = (suffix: string) => part.socketIds.find((s) => s.endsWith(`:${suffix}`));
      const vccSock = findPinSock('vcc') ?? part.socketIds[0];
      const gndSock = findPinSock('gnd') ?? part.socketIds[1];
      const doSock = findPinSock('do') ?? findPinSock('out');
      const aoSock = findPinSock('ao');

      const powered = hasSupplySource(findReachableSources(netOf(vccSock), 1));
      const grounded = findReachableSources(netOf(gndSock), 1).some((s) => s.tag === 'GND');
      const signalPin = doSock
        ? findReachableSources(netOf(doSock), 1)
            .map((s) => parseDigitalPinTag(s.tag))
            .find((p) => p !== null) ?? null
        : null;
      const analogPin = aoSock
        ? findReachableSources(netOf(aoSock), 1)
            .map((s) => parseAnalogPinTag(s.tag))
            .find((a) => a !== null) ?? null
        : null;
      const valid = powered && grounded && (signalPin !== null || analogPin !== null);
      partBindings[part.id] = {
        kind: part.kind,
        powered,
        grounded,
        signalPin,
        analogPin,
        triggered: false,
        valid,
      };
    } else if (part.kind === 'gyro_mpu6050' && part.socketIds.length >= 4) {
      const findPinSock = (suffix: string, idx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[idx];
      const powered = hasSupplySource(findReachableSources(netOf(findPinSock('vcc', 0)), 1));
      const grounded = findReachableSources(netOf(findPinSock('gnd', 1)), 1).some((s) => s.tag === 'GND');
      const sclConnected = findReachableSources(netOf(findPinSock('scl', 2)), 1).some(
        (s) => s.tag === 'SCL' || s.tag === 'A5',
      );
      const sdaConnected = findReachableSources(netOf(findPinSock('sda', 3)), 1).some(
        (s) => s.tag === 'SDA' || s.tag === 'A4',
      );
      partBindings[part.id] = {
        kind: 'gyro_mpu6050',
        powered,
        grounded,
        sdaConnected,
        sclConnected,
        active: !hasShortCircuit && isRunning && powered && grounded && sdaConnected && sclConnected,
      };
    } else if (part.kind === 'dht22' && part.socketIds.length >= 3) {
      const powered = hasSupplySource(findReachableSources(netOf(part.socketIds[0]), 0));
      const dataPin =
        findReachableSources(netOf(part.socketIds[1]), 1)
          .map((s) => parseDigitalPinTag(s.tag))
          .find((p) => p !== null) ?? null;
      const grounded = findReachableSources(netOf(part.socketIds[2]), 0).some((s) => s.tag === 'GND');
      const valid = powered && grounded && dataPin !== null;
      if (valid && dataPin !== null) {
        dhtPinMap[dataPin] = part.id;
      }
      partBindings[part.id] = {
        kind: 'dht22',
        dataPin,
        powered,
        grounded,
        valid,
      };
    } else if (part.kind === 'relay5v' && part.socketIds.length >= 3) {
      const findPinSock = (suffix: string, idx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[idx];
      const powered = hasSupplySource(findReachableSources(netOf(findPinSock('vcc', 0)), 1));
      const grounded = findReachableSources(netOf(findPinSock('gnd', 1)), 1).some((s) => s.tag === 'GND');
      const sig = pickSignalSource(findReachableSources(netOf(findPinSock('in', 2)), 1));
      const energized = Boolean(
        !hasShortCircuit &&
          isRunning &&
          powered &&
          grounded &&
          sig &&
          (sig.pin === '5V' ? sig.volts > 2 : evalPinDriveLevel(sig.pin) > 0.5),
      );
      partBindings[part.id] = {
        kind: 'relay5v',
        powered,
        grounded,
        signalPin: sig?.pin ?? null,
        energized,
      };
    } else if (part.kind === 'ceramic_cap' && part.socketIds.length >= 2) {
      const na = netOf(part.socketIds[0]);
      const nb = netOf(part.socketIds[1]);
      partBindings[part.id] = {
        kind: 'ceramic_cap',
        connected: na !== nb && (sourcesOf(na).size > 0 || sourcesOf(nb).size > 0),
        capacitanceNf: 100,
      };
    } else if (part.kind === 'stepper' && part.socketIds.length >= 5) {
      const findPinSock = (suffix: string, idx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[idx];
      const powered = hasSupplySource(findReachableSources(netOf(findPinSock('vcc', 4)), 1));
      let activePins = 0;
      for (const p of ['in1', 'in2', 'in3', 'in4']) {
        const s = findPinSock(p, 0);
        const sig = pickSignalSource(findReachableSources(netOf(s), 1));
        if (sig && (sig.pin === '5V' ? sig.volts > 2 : evalPinDriveLevel(sig.pin) > 0.2)) {
          activePins++;
        }
      }
      partBindings[part.id] = {
        kind: 'stepper',
        powered,
        activePins,
        active: !hasShortCircuit && isRunning && powered && activePins > 0,
      };
    } else if (part.kind === 'joystick' && part.socketIds.length >= 5) {
      const findPinSock = (suffix: string, idx: number) =>
        part.socketIds.find((s) => s.endsWith(`:${suffix}`)) ?? part.socketIds[idx];
      const grounded = findReachableSources(netOf(findPinSock('gnd', 0)), 1).some((s) => s.tag === 'GND');
      const powered = hasSupplySource(findReachableSources(netOf(findPinSock('vcc', 1)), 1));
      const vrxPin =
        findReachableSources(netOf(findPinSock('vrx', 2)), 1)
          .map((s) => parseAnalogPinTag(s.tag))
          .find((a) => a !== null) ?? null;
      const vryPin =
        findReachableSources(netOf(findPinSock('vry', 3)), 1)
          .map((s) => parseAnalogPinTag(s.tag))
          .find((a) => a !== null) ?? null;
      const swPin =
        findReachableSources(netOf(findPinSock('sw', 4)), 1)
          .map((s) => parseDigitalPinTag(s.tag))
          .find((p) => p !== null) ?? null;
      if (powered && grounded && vrxPin) potPinMap[vrxPin] = `${part.id}:x`;
      if (powered && grounded && vryPin) potPinMap[vryPin] = `${part.id}:y`;
      if (powered && grounded && swPin !== null) buttonPinMap[swPin] = part.id;
      partBindings[part.id] = {
        kind: 'joystick',
        powered,
        grounded,
        vrxPin,
        vryPin,
        swPin,
        valid: powered && grounded && Boolean(vrxPin || vryPin || swPin !== null),
      };
    } else if (part.kind === 'led_bargraph' && part.socketIds.length >= 2) {
      const allSources = part.socketIds.map((sid) => findReachableSources(netOf(sid), 1));
      const grounded = allSources.some((list) => list.some((s) => s.tag === 'GND'));
      let sig: { pin: number | '5V'; viaResistor: boolean; ohms: number; volts: number } | null = null;
      for (const list of allSources) {
        const picked = pickSignalSource(list);
        if (picked) {
          sig = picked;
          break;
        }
      }
      const level01 =
        !hasShortCircuit && isRunning && grounded && sig
          ? sig.pin === '5V'
            ? Math.min(1, sig.volts / 5)
            : evalPinDriveLevel(sig.pin)
          : 0;
      const litSegments = Math.round(level01 * 10);
      partBindings[part.id] = {
        kind: 'led_bargraph',
        signalPin: sig?.pin ?? null,
        grounded,
        litSegments,
        active: litSegments > 0,
      };
    }
  }

  // 3. Detect floating/unpowered power rails if wires plug into a rail that isn't wired to a power supply/GND
  const railUsed = new Set<string>();
  for (const w of wires) {
    for (const sid of [w.fromSocketId, w.toSocketId]) {
      const m = /^bb:(topVcc|topGnd|botVcc|botGnd):/.exec(sid);
      if (m) railUsed.add(m[1]);
    }
  }
  if (
    (railUsed.has('topVcc') && !hasPowerTag(topVccSources)) ||
    (railUsed.has('botVcc') && !hasPowerTag(botVccSources))
  ) {
    diagnostics.push({
      id: 'rail-5v-unpowered',
      severity: 'warning',
      title: 'Red (+) Power Rail is not connected to a power source',
      detail: 'Run a red jumper wire from a Battery (+), Power Supply (+), or Arduino 5V to the red (+) rail.',
      socketIds: ['uno:5V'],
    });
  }
  if (
    (railUsed.has('topGnd') && !topGndSources.has('GND')) ||
    (railUsed.has('botGnd') && !botGndSources.has('GND'))
  ) {
    diagnostics.push({
      id: 'rail-gnd-unpowered',
      severity: 'warning',
      title: 'Blue (-) Ground Rail is not connected to GND',
      detail: 'Run a black jumper wire from Battery (-), Power Supply (-), or Arduino GND to the blue (-) rail.',
      socketIds: ['uno:GND_TOP'],
    });
  }

  // Sort diagnostics: errors first, then warnings, then ok
  const severityRank = { error: 0, warning: 1, ok: 2 } as const;
  diagnostics.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  if (diagnostics.length === 0 && parts.length > 0 && wires.length > 0) {
    const boundLabels: string[] = [];
    parts.forEach((p) => {
      const b = partBindings[p.id];
      if (!b) return;
      if (b.kind === 'led' && b.signalPin !== null && b.grounded && b.hasResistor) {
        boundLabels.push(`LED→${b.signalPin === '5V' ? 'PWR' : `D${b.signalPin}`}`);
      } else if (b.kind === 'bulb' && b.energized) {
        boundLabels.push(`Bulb ${b.voltage.toFixed(1)}V`);
      } else if (b.kind === 'multimeter' && b.connected) {
        if (b.mode === 'OFF') {
          boundLabels.push('Meter OFF');
        } else if (b.mode === 'DCA') {
          boundLabels.push(`Meter ${b.currentMa.toFixed(1)}mA`);
        } else if (b.mode === 'OHM') {
          boundLabels.push(
            b.resistanceOhms === null
              ? 'Meter OL Ω'
              : b.resistanceOhms >= 1000
                ? `Meter ${(b.resistanceOhms / 1000).toFixed(2)}kΩ`
                : `Meter ${b.resistanceOhms.toFixed(0)}Ω`,
          );
        } else if (b.mode === 'CONT') {
          boundLabels.push(b.continuity ? 'Meter CONT BEEP' : 'Meter OPEN');
        } else {
          boundLabels.push(`Meter ${b.voltage.toFixed(2)}V`);
        }
      } else if (b.kind === 'ic555' && b.powered && b.grounded) {
        boundLabels.push('555 Timer OK');
      } else if (b.kind === 'transistor' && b.conducting) {
        boundLabels.push('NPN ON');
      } else if (b.kind === 'capacitor' && b.charged) {
        boundLabels.push(`Cap ${b.capacitanceUf}µF`);
      } else if (b.kind === 'button' && b.valid && b.signalPin !== null) {
        boundLabels.push(`Button→D${b.signalPin}`);
      } else if (b.kind === 'slideswitch' && b.valid && b.signalPin !== null) {
        boundLabels.push(`Switch→D${b.signalPin}`);
      } else if (b.kind === 'pot' && b.valid && b.analogPin) {
        boundLabels.push(`Pot→${b.analogPin}`);
      } else if (b.kind === 'ldr' && b.valid && b.analogPin) {
        boundLabels.push(`LDR→${b.analogPin}`);
      } else if (b.kind === 'dht11' && b.valid && b.dataPin !== null) {
        boundLabels.push(`DHT11→D${b.dataPin}`);
      } else if (b.kind === 'buzzer' && b.signalPin !== null && b.grounded) {
        boundLabels.push(`Buzzer→${b.signalPin === '5V' ? 'PWR' : `D${b.signalPin}`}`);
      } else if (b.kind === 'rgb' && b.cathodeGrounded && (b.rPin || b.gPin || b.bPin)) {
        boundLabels.push('RGB Wired');
      } else if (b.kind === 'servo' && b.powered && b.grounded && b.signalPin !== null) {
        boundLabels.push(`Servo→D${b.signalPin}`);
      } else if (b.kind === 'ultrasonic' && b.valid) {
        boundLabels.push(`HC-SR04→D${b.trigPin}/D${b.echoPin}`);
      } else if (b.kind === 'lcd1602' && b.powered && b.grounded && b.sdaConnected && b.sclConnected) {
        boundLabels.push('LCD I2C OK');
      } else if (b.kind === 'oled' && b.powered && b.grounded && b.sdaConnected && b.sclConnected) {
        boundLabels.push('OLED I2C OK');
      } else if (b.kind === 'sevenseg' && b.grounded && b.signalPin !== null) {
        boundLabels.push('7-Seg OK');
      } else if (b.kind === 'dcmotor' && b.grounded && b.pwmPin !== null) {
        boundLabels.push('DC Fan OK');
      }
    });
    if (boundLabels.length > 0) {
      diagnostics.push({
        id: 'circuit-nominal',
        severity: 'ok',
        title: 'Circuit Verified — Safe & Connected',
        detail: boundLabels.join(' · '),
      });
    }
  }

  // 4. Determine which student jumper wires currently carry live voltage/signal current
  const energizedWireIds = new Set<string>();
  if (isRunning && !hasShortCircuit) {
    const isActiveSourceTag = (tag: string): boolean => {
      if (isDcPowerTag(tag)) return true;
      if (tag === '555_HIGH' && clock555High) return true;
      if (parseAnalogPinTag(tag) !== null) return true;
      const d = parseDigitalPinTag(tag);
      if (d !== null) {
        if (evalPinDriveLevel(d) > 0) return true;
        if (pinStates[d]?.mode === 'servo') return true;
      }
      return false;
    };

    for (const w of wires) {
      const wireNet = netOf(w.fromSocketId);
      const directSources = sourcesOf(wireNet);
      let live = false;

      for (const tag of directSources) {
        if (isActiveSourceTag(tag)) {
          live = true;
          break;
        }
      }

      if (!live && !directSources.has('GND')) {
        const reachable = findReachableSources(wireNet, 2);
        for (const item of reachable) {
          if (isActiveSourceTag(item.tag)) {
            live = true;
            break;
          }
        }
      }

      if (live) {
        energizedWireIds.add(w.id);
      }
    }
  }

  // 5. Run Hybrid Modified Nodal Analysis (MNA) solver for true node voltages, wire electron flows,
  //    and safe Magic Smoke branch fault detection (pausing only faulty branches without crashing!).
  const mna = runHybridMnaSolver({
    parts,
    wires,
    partBindings,
    socketToNet,
    netSources,
    netOf,
    pinStates,
    isRunning,
    buzzerActive,
    logicVoltage: logicV,
    hasShortCircuit,
    shortSocketIds: Array.from(shortSocketIds),
    customPotValues,
    ambientLightPct,
  });

  // Pause ONLY faulty component branches so healthy parts continue running smoothly
  for (const pausedId of mna.pausedBranchPartIds) {
    const b = partBindings[pausedId];
    if (!b) continue;
    if (b.kind === 'led') {
      b.energized = false;
      b.brightness = 0;
    } else if (b.kind === 'buzzer') {
      b.active = false;
    } else if (b.kind === 'l298n') {
      b.active = false;
      b.motorALeftRpm = 0;
      b.motorBRightRpm = 0;
    }
  }

  return {
    socketToNet,
    netSources,
    hasShortCircuit,
    shortSocketIds: Array.from(shortSocketIds),
    has5vRail,
    hasGndRail,
    partBindings,
    buttonPinMap,
    slideSwitchPinMap,
    potPinMap,
    ldrPinMap,
    dhtPinMap,
    ultrasonicBinding,
    buzzerActiveAny,
    energizedWireIds,
    diagnostics,
    mna,
  };
}
