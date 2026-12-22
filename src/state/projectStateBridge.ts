import type { BoardId } from '../arduino/types';
import type { StudentPart, StudentPartKind, StudentWire } from '../components/workbench3d/studentCircuitTypes';
import { getComponentMm } from './componentCatalogMm';
import {
  buildCutoutsFromFootprints,
  computeRatsnestFromFootprints,
  type CasingCollision,
  type DrcIssue,
  type ErcIssue,
  type PcbFootprint,
  type PcbTrace,
  type PcbVia,
  type ProjectComponent,
  type ProjectNet,
} from './projectStateStore';

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function derivePinLabelFromSocket(socketId: string): string {
  const parts = socketId.split(':');
  return parts.length > 1 ? parts[parts.length - 1] : socketId;
}

export function buildProjectSnapshotFromCircuit(
  parts: StudentPart[],
  wires: StudentWire[],
  boardId: BoardId,
  cppCode: string,
): {
  components: ProjectComponent[];
  nets: ProjectNet[];
  ercIssues: ErcIssue[];
  microPythonCode: string;
  totalCostUsd: number;
  totalCurrentMa: number;
} {
  // Ensure we always have a clean baseline demo circuit representation when empty? No, mirror strictly.
  const uf = new UnionFind();
  const socketToPart = new Map<string, StudentPart>();

  parts.forEach((p) => {
    p.socketIds.forEach((sid) => {
      uf.find(sid);
      socketToPart.set(sid, p);
    });
  });

  wires.forEach((w) => {
    uf.union(w.fromSocketId, w.toSocketId);
  });

  const groups = new Map<string, string[]>();
  const allSockets = new Set<string>();
  parts.forEach((p) => p.socketIds.forEach((s) => allSockets.add(s)));
  wires.forEach((w) => {
    allSockets.add(w.fromSocketId);
    allSockets.add(w.toSocketId);
  });

  allSockets.forEach((sid) => {
    const r = uf.find(sid);
    const arr = groups.get(r) ?? [];
    arr.push(sid);
    groups.set(r, arr);
  });

  const rootToNetName = new Map<string, string>();
  const nets: ProjectNet[] = [];
  let netIdx = 1;

  groups.forEach((sockets, root) => {
    if (sockets.length < 2) return;
    const labels = sockets.map(derivePinLabelFromSocket);
    const isPower = labels.some((l) => /^(5V|3\.3V|3V3|VCC|\+)$/i.test(l));
    const isGround = labels.some((l) => /^(GND|-)$/i.test(l));
    let name = isPower && isGround ? 'SHORT_PWR_GND' : isPower ? 'VCC_5V' : isGround ? 'GND' : `NET_${netIdx++}`;
    if (rootToNetName.has(root)) return;
    // Avoid duplicate names for distinct signal nets
    if (!isPower && !isGround) {
      const firstSig = labels.find((l) => /^D\d+$|^A\d+$/i.test(l));
      if (firstSig) name = `SIG_${firstSig.toUpperCase()}_${netIdx - 1}`;
    }
    rootToNetName.set(root, name);
    nets.push({
      name,
      isPower,
      isGround,
      members: sockets.map((sid) => ({
        partId: socketToPart.get(sid)?.id ?? 'unknown',
        socketId: sid,
        pinLabel: derivePinLabelFromSocket(sid),
      })),
    });
  });

  const refCounters: Record<string, number> = {};
  let totalCostUsd = 0;
  let totalCurrentMa = 0;

  const components: ProjectComponent[] = parts.map((p) => {
    const meta = getComponentMm(p.kind);
    const count = (refCounters[meta.refPrefix] ?? 0) + 1;
    refCounters[meta.refPrefix] = count;
    totalCostUsd += meta.unitCostUsd;
    totalCurrentMa += meta.currentDrawMa;

    const pins = (p.socketIds.length > 0 ? p.socketIds : meta.pads.map((pad) => `${p.id}:${pad.pinId}`)).map(
      (sid) => {
        const label = derivePinLabelFromSocket(sid);
        const root = uf.find(sid);
        const netName = rootToNetName.get(root) ?? null;
        const padDef = meta.pads.find((pd) => pd.pinId === label || pd.label === label);
        const inferredType =
          padDef?.type ??
          (/^(5V|3\.3V|VCC|VIN|\+)$/i.test(label)
            ? 'power'
            : /^(GND|-)$/i.test(label)
              ? 'ground'
              : /^A\d+$/i.test(label)
                ? 'analog'
                : 'digital');
        return {
          pinId: sid,
          label,
          type: inferredType,
          netName,
        };
      },
    );

    return {
      id: p.id,
      refDes: `${meta.refPrefix}${count}`,
      kind: p.kind,
      name: meta.name,
      packageName: meta.packageName,
      widthMm: meta.widthMm,
      depthMm: meta.depthMm,
      heightMm: meta.heightMm,
      currentDrawMa: meta.currentDrawMa,
      unitCostUsd: meta.unitCostUsd,
      resistorOhms: p.resistorOhms,
      colorName: p.colorName,
      pins,
      socketIds: p.socketIds,
      worldPos: p.worldPos,
    };
  });

  const ercIssues = runTsErc(components, nets, wires);
  const microPythonCode = generateMicroPythonFromCppAndComponents(cppCode, components, boardId);

  return {
    components,
    nets,
    ercIssues,
    microPythonCode,
    totalCostUsd: Number(totalCostUsd.toFixed(2)),
    totalCurrentMa: Number(totalCurrentMa.toFixed(1)),
  };
}

export function runTsErc(
  components: ProjectComponent[],
  nets: ProjectNet[],
  wires: StudentWire[],
): ErcIssue[] {
  const issues: ErcIssue[] = [];

  // 1. Shorted power/GND rails
  nets.forEach((n) => {
    if (n.isPower && n.isGround) {
      issues.push({
        id: `erc_short_${n.name}`,
        severity: 'error',
        code: 'SHORTED_RAIL',
        message: `Power rail directly shorted to GND on net ${n.name}.`,
      });
    }
  });

  // 2. Check LEDs without resistor anywhere in the circuit or on same net
  const hasAnyResistor = components.some((c) => c.kind === 'resistor');
  components.forEach((c) => {
    if (c.kind === 'led' && !hasAnyResistor) {
      issues.push({
        id: `erc_led_res_${c.id}`,
        severity: 'warning',
        code: 'LED_NO_RESISTOR',
        message: `${c.refDes} (${c.name}) has no current-limiting resistor (220Ω–330Ω recommended).`,
        partId: c.id,
      });
    }
    if (c.kind !== 'breadboard' && c.kind !== 'arduino') {
      const connectedPins = c.pins.filter((p) => p.netName !== null);
      if (connectedPins.length === 0 && wires.length > 0) {
        issues.push({
          id: `erc_unconn_${c.id}`,
          severity: 'warning',
          code: 'UNCONNECTED_PART',
          message: `${c.refDes} (${c.name}) has no connected wires.`,
          partId: c.id,
        });
      } else if (connectedPins.length > 0 && connectedPins.length < c.pins.length && c.kind === 'led') {
        issues.push({
          id: `erc_float_${c.id}`,
          severity: 'info',
          code: 'FLOATING_PIN',
          message: `${c.refDes} has a floating pin (${c.pins.find((p) => !p.netName)?.label ?? 'pin'}).`,
          partId: c.id,
        });
      }
    }
  });

  return issues;
}

export function convertComponentsToPcb(
  components: ProjectComponent[],
  boardWidthMm = 100,
  boardHeightMm = 72,
): {
  footprints: PcbFootprint[];
  ratsnest: ReturnType<typeof computeRatsnestFromFootprints>;
  cutouts: ReturnType<typeof buildCutoutsFromFootprints>;
} {
  const placeable = components.filter((c) => getComponentMm(c.kind).pcbPlaceable);
  const footprints: PcbFootprint[] = [];

  let cursorX = 16;
  let cursorY = 18;
  let rowMaxH = 0;

  // Place MCU first centered-left, then peripheral footprints neatly in millimeter coordinates
  const sorted = [...placeable].sort((a, b) => (a.kind === 'arduino' ? -1 : b.kind === 'arduino' ? 1 : 0));

  sorted.forEach((comp) => {
    const meta = getComponentMm(comp.kind);
    const w = Math.min(meta.widthMm, boardWidthMm - 16);
    const d = Math.min(meta.depthMm, boardHeightMm - 16);

    let xMm: number;
    let yMm: number;

    if (comp.kind === 'arduino') {
      xMm = Math.min(boardWidthMm - w / 2 - 4, Math.max(w / 2 + 4, 38));
      yMm = boardHeightMm / 2;
      cursorX = Math.min(boardWidthMm - 18, xMm + w / 2 + 12);
      cursorY = 18;
      rowMaxH = 0;
    } else {
      if (cursorX + w / 2 > boardWidthMm - 8) {
        cursorX = 18;
        cursorY += Math.max(18, rowMaxH + 8);
        rowMaxH = 0;
      }
      xMm = Math.min(boardWidthMm - Math.max(6, w / 2) - 4, cursorX + Math.max(4, w / 2));
      yMm = Math.min(boardHeightMm - Math.max(6, d / 2) - 4, cursorY);
      cursorX += Math.max(16, w + 8);
      rowMaxH = Math.max(rowMaxH, d);
    }

    const absPads = meta.pads.map((pad) => {
      const matchedPin = comp.pins.find(
        (pin) => pin.label.toLowerCase() === pad.label.toLowerCase() || pin.label.toLowerCase() === pad.pinId.toLowerCase(),
      );
      return {
        socketId: matchedPin?.pinId ?? `${comp.id}:${pad.pinId}`,
        pinId: pad.pinId,
        label: pad.label,
        netName: matchedPin?.netName ?? null,
        xMm: xMm + pad.dxMm,
        yMm: yMm + pad.dyMm,
        widthMm: pad.widthMm,
        heightMm: pad.heightMm,
        drillMm: pad.drillMm,
      };
    });

    footprints.push({
      partId: comp.id,
      refDes: comp.refDes,
      kind: comp.kind,
      packageName: comp.packageName,
      xMm,
      yMm,
      rotationDeg: 0,
      widthMm: w,
      depthMm: d,
      heightMm: meta.heightMm,
      layer: 'top',
      pads: meta.pads,
      absPads,
    });
  });

  // If user has no connected nets on footprints yet, link first MCU pad to peripherals so ratsnest is clear
  const ratsnest = computeRatsnestFromFootprints(footprints);
  const cutouts = buildCutoutsFromFootprints(footprints, boardHeightMm);

  return { footprints, ratsnest, cutouts };
}

export function autoRouteTsFallback(
  footprints: PcbFootprint[],
  ratsnest: ReturnType<typeof computeRatsnestFromFootprints>,
  trackWidthMm: number,
): { traces: PcbTrace[]; vias: PcbVia[]; durationMs: number } {
  const t0 = performance.now();
  const traces: PcbTrace[] = [];
  const vias: PcbVia[] = [];

  ratsnest.forEach((edge, idx) => {
    const useBottom = idx % 2 === 1;
    const midX = (edge.x1Mm + edge.x2Mm) / 2;
    const jogY = edge.y1Mm + (useBottom ? 2.54 : -2.54);
    traces.push({
      id: `tr_${idx}_${edge.netName}`,
      netName: edge.netName,
      layer: useBottom ? 'bottom' : 'top',
      widthMm: trackWidthMm,
      points: [
        { xMm: edge.x1Mm, yMm: edge.y1Mm },
        { xMm: midX, yMm: edge.y1Mm },
        { xMm: midX, yMm: useBottom ? edge.y2Mm : jogY },
        { xMm: edge.x2Mm, yMm: useBottom ? edge.y2Mm : jogY },
        { xMm: edge.x2Mm, yMm: edge.y2Mm },
      ],
    });
    if (useBottom) {
      vias.push({
        id: `via_${idx}`,
        netName: edge.netName,
        xMm: midX,
        yMm: edge.y2Mm,
        diameterMm: 0.9,
        drillMm: 0.45,
      });
    }
  });

  void footprints;
  return { traces, vias, durationMs: Number((performance.now() - t0).toFixed(2)) };
}

export function runDrcTsFallback(
  boardWidthMm: number,
  boardHeightMm: number,
  clearanceMm: number,
  footprints: PcbFootprint[],
  traces: PcbTrace[],
  ratsnest: ReturnType<typeof computeRatsnestFromFootprints>,
): { issues: DrcIssue[]; durationMs: number } {
  const t0 = performance.now();
  const issues: DrcIssue[] = [];

  if (ratsnest.length > 0 && traces.length === 0) {
    issues.push({
      id: 'drc_unrouted_all',
      severity: 'error',
      code: 'UNROUTED_NET',
      message: `${ratsnest.length} ratsnest connection(s) are unrouted. Click Auto-Route.`,
    });
  } else if (traces.length < ratsnest.length) {
    issues.push({
      id: 'drc_unrouted_partial',
      severity: 'warning',
      code: 'UNROUTED_NET',
      message: `${ratsnest.length - traces.length} connection(s) still unrouted.`,
    });
  }

  footprints.forEach((fp) => {
    if (
      fp.xMm - fp.widthMm / 2 < clearanceMm ||
      fp.xMm + fp.widthMm / 2 > boardWidthMm - clearanceMm ||
      fp.yMm - fp.depthMm / 2 < clearanceMm ||
      fp.yMm + fp.depthMm / 2 > boardHeightMm - clearanceMm
    ) {
      issues.push({
        id: `drc_edge_${fp.partId}`,
        severity: 'warning',
        code: 'BOARD_EDGE',
        message: `${fp.refDes} is within ${clearanceMm}mm of the board edge.`,
        xMm: fp.xMm,
        yMm: fp.yMm,
      });
    }
  });

  return { issues, durationMs: Number((performance.now() - t0).toFixed(2)) };
}

export function runCadCollisionTsFallback(
  footprints: PcbFootprint[],
  baseHeightMm: number,
  lidHeightMm: number,
  standoffHeightMm: number,
  wallThicknessMm: number,
  boardWidthMm: number,
  boardHeightMm: number,
): { collisions: CasingCollision[]; durationMs: number } {
  const t0 = performance.now();
  const collisions: CasingCollision[] = [];
  const innerZMax = baseHeightMm + lidHeightMm - standoffHeightMm - 1.6 - wallThicknessMm;

  footprints.forEach((fp) => {
    if (fp.heightMm > innerZMax) {
      collisions.push({
        partIdA: fp.partId,
        partIdB: 'enclosure_lid',
        label: `${fp.refDes} collides with top lid`,
        overlapMm: Number((fp.heightMm - innerZMax).toFixed(2)),
      });
    }
    if (
      fp.xMm - fp.widthMm / 2 < 0 ||
      fp.xMm + fp.widthMm / 2 > boardWidthMm ||
      fp.yMm - fp.depthMm / 2 < 0 ||
      fp.yMm + fp.depthMm / 2 > boardHeightMm
    ) {
      collisions.push({
        partIdA: fp.partId,
        partIdB: 'enclosure_wall',
        label: `${fp.refDes} overlaps outer wall`,
        overlapMm: 1.0,
      });
    }
  });

  return { collisions, durationMs: Number((performance.now() - t0).toFixed(2)) };
}

export function generateMicroPythonFromCppAndComponents(
  cppCode: string,
  components: ProjectComponent[],
  boardId: BoardId,
): string {
  const ledPins = components
    .filter((c) => c.kind === 'led')
    .flatMap((c) => c.pins)
    .map((p) => p.label.match(/^D?(\d+)$/i)?.[1])
    .filter(Boolean);
  const pinNum = ledPins[0] ?? '2';
  const hasButton = components.some((c) => c.kind === 'button');
  const boardLabel = boardId.toUpperCase();

  return `# Auto-generated MicroPython bound to ProjectState (${boardLabel})
from machine import Pin
import time

led = Pin(${pinNum}, Pin.OUT)
${hasButton ? 'button = Pin(2, Pin.IN, Pin.PULL_UP)\n' : ''}
while True:
${hasButton ? '    if button.value() == 0:\n        led.value(1)\n    else:\n        led.value(0)\n    time.sleep(0.05)' : '    led.value(1)\n    time.sleep(0.5)\n    led.value(0)\n    time.sleep(0.5)'}
# Source C++ sketch length: ${cppCode.length} chars
`;
}

export function createDemoStarterCircuit(boardId: BoardId): {
  parts: StudentPart[];
  wires: StudentWire[];
} {
  const mcuId = `part_mcu_1`;
  const resId = `part_res_1`;
  const ledId = `part_led_1`;
  const parts: StudentPart[] = [
    {
      id: mcuId,
      kind: 'arduino',
      placementMode: 'bench',
      socketIds: [`${mcuId}:D13`, `${mcuId}:5V`, `${mcuId}:GND`, `${mcuId}:D2`],
      worldPos: { x: -4, y: 0, z: 0 },
    },
    {
      id: resId,
      kind: 'resistor',
      resistorOhms: 220,
      placementMode: 'bench',
      socketIds: [`${resId}:1`, `${resId}:2`],
      worldPos: { x: 2, y: 0, z: 0 },
    },
    {
      id: ledId,
      kind: 'led',
      colorName: 'red',
      placementMode: 'bench',
      socketIds: [`${ledId}:+`, `${ledId}:-`],
      worldPos: { x: 5, y: 0, z: 0 },
    },
  ];
  const wires: StudentWire[] = [
    { id: 'w_d13_res', fromSocketId: `${mcuId}:D13`, toSocketId: `${resId}:1`, color: '#C48A2D', label: 'D13' },
    { id: 'w_res_led', fromSocketId: `${resId}:2`, toSocketId: `${ledId}:+`, color: '#2E7D50', label: 'LED_A' },
    { id: 'w_led_gnd', fromSocketId: `${ledId}:-`, toSocketId: `${mcuId}:GND`, color: '#232A34', label: 'GND' },
  ];
  void boardId;
  return { parts, wires };
}

export function createAiPartMutation(
  prompt: string,
  existingParts: StudentPart[],
  existingWires: StudentWire[],
): {
  nextParts: StudentPart[];
  nextWires: StudentWire[];
  summary: string;
  layersAffected: string[];
} {
  const lower = prompt.toLowerCase();
  const nextParts = [...existingParts];
  const nextWires = [...existingWires];
  const mcu = nextParts.find((p) => p.kind === 'arduino');
  const mcuId = mcu?.id ?? 'part_mcu_1';
  if (!mcu) {
    nextParts.push({
      id: mcuId,
      kind: 'arduino',
      placementMode: 'bench',
      socketIds: [`${mcuId}:D13`, `${mcuId}:D2`, `${mcuId}:5V`, `${mcuId}:GND`],
      worldPos: { x: -4, y: 0, z: 0 },
    });
  }

  const pinMatch = lower.match(/\bd(\d{1,2})\b/);
  const pinLabel = pinMatch ? `D${pinMatch[1]}` : 'D2';
  const mcuPinSocket = `${mcuId}:${pinLabel}`;
  const mcuGndSocket = `${mcuId}:GND`;
  const targetMcu = nextParts.find((p) => p.id === mcuId)!;
  if (!targetMcu.socketIds.includes(mcuPinSocket)) {
    targetMcu.socketIds = [...targetMcu.socketIds, mcuPinSocket];
  }
  if (!targetMcu.socketIds.includes(mcuGndSocket)) {
    targetMcu.socketIds = [...targetMcu.socketIds, mcuGndSocket];
  }

  let kind: StudentPartKind = 'button';
  let summary = `Added tactile button on ${pinLabel} and GND`;
  if (lower.includes('led')) {
    kind = 'led';
    summary = `Added LED + 220Ω resistor on ${pinLabel} and GND`;
  } else if (lower.includes('buzzer')) {
    kind = 'buzzer';
    summary = `Added piezo buzzer on ${pinLabel} and GND`;
  } else if (lower.includes('oled') || lower.includes('display')) {
    kind = 'oled';
    summary = `Added OLED display wired to ${pinLabel} and GND`;
  } else if (lower.includes('ultrasonic') || lower.includes('distance')) {
    kind = 'ultrasonic';
    summary = `Added ultrasonic sensor on ${pinLabel} and GND`;
  }

  const id = `part_${kind}_${Date.now().toString(36).slice(-4)}`;
  const meta = getComponentMm(kind);
  const socket1 = `${id}:${meta.pads[0]?.pinId ?? '1'}`;
  const socket2 = `${id}:${meta.pads[1]?.pinId ?? '2'}`;

  nextParts.push({
    id,
    kind,
    colorName: kind === 'led' ? 'green' : undefined,
    placementMode: 'bench',
    socketIds: [socket1, socket2],
    worldPos: { x: 2 + nextParts.length * 1.4, y: 0, z: 1.5 },
  });

  if (kind === 'led') {
    const resId = `part_res_${Date.now().toString(36).slice(-4)}`;
    nextParts.push({
      id: resId,
      kind: 'resistor',
      resistorOhms: 220,
      placementMode: 'bench',
      socketIds: [`${resId}:1`, `${resId}:2`],
      worldPos: { x: 1.2 + nextParts.length * 1.2, y: 0, z: 1.5 },
    });
    nextWires.push(
      { id: `w_${Date.now()}_a`, fromSocketId: mcuPinSocket, toSocketId: `${resId}:1`, color: '#33659E', label: pinLabel },
      { id: `w_${Date.now()}_b`, fromSocketId: `${resId}:2`, toSocketId: socket1, color: '#2E7D50' },
      { id: `w_${Date.now()}_c`, fromSocketId: socket2, toSocketId: mcuGndSocket, color: '#232A34', label: 'GND' },
    );
  } else {
    nextWires.push(
      { id: `w_${Date.now()}_a`, fromSocketId: mcuPinSocket, toSocketId: socket1, color: '#33659E', label: pinLabel },
      { id: `w_${Date.now()}_b`, fromSocketId: socket2, toSocketId: mcuGndSocket, color: '#232A34', label: 'GND' },
    );
  }

  return {
    nextParts,
    nextWires,
    summary,
    layersAffected: ['Circuit', 'Schematic', 'PCB', '3D Casing', 'Code'],
  };
}
