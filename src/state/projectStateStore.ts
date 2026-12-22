import { create } from 'zustand';
import type { BoardId } from '../arduino/types';
import type { StudentPart, StudentPartKind, StudentWire } from '../components/workbench3d/studentCircuitTypes';
import { getComponentMm, type PcbPadDef } from './componentCatalogMm';

export type StudioTabId = '3d-lab' | 'schematic' | 'pcb' | 'casing' | 'code';

export interface ProjectPinState {
  pinId: string;
  label: string;
  type: 'power' | 'ground' | 'digital' | 'analog' | 'pwm' | 'passive';
  netName: string | null;
}

export interface ProjectComponent {
  id: string;
  refDes: string;
  kind: StudentPartKind;
  name: string;
  packageName: string;
  /** Physical millimeter dimensions */
  widthMm: number;
  depthMm: number;
  heightMm: number;
  currentDrawMa: number;
  unitCostUsd: number;
  resistorOhms?: number;
  colorName?: string;
  pins: ProjectPinState[];
  socketIds: string[];
  worldPos: { x: number; y: number; z: number };
}

export interface ProjectNet {
  name: string;
  isPower: boolean;
  isGround: boolean;
  members: Array<{ partId: string; socketId: string; pinLabel: string }>;
}

export interface ErcIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: 'SHORTED_RAIL' | 'FLOATING_PIN' | 'LED_NO_RESISTOR' | 'UNCONNECTED_PART';
  message: string;
  partId?: string;
  socketId?: string;
}

export interface DrcIssue {
  id: string;
  severity: 'error' | 'warning';
  code: 'TRACE_CLEARANCE' | 'PAD_CLEARANCE' | 'BOARD_EDGE' | 'UNROUTED_NET';
  message: string;
  xMm?: number;
  yMm?: number;
}

export interface PcbFootprint {
  partId: string;
  refDes: string;
  kind: StudentPartKind;
  packageName: string;
  xMm: number;
  yMm: number;
  rotationDeg: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  layer: 'top' | 'bottom';
  pads: PcbPadDef[];
  /** Computed absolute pad coordinates in board mm */
  absPads: Array<{
    socketId: string;
    pinId: string;
    label: string;
    netName: string | null;
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
    drillMm: number;
  }>;
}

export interface PcbTrace {
  id: string;
  netName: string;
  layer: 'top' | 'bottom';
  widthMm: number;
  points: Array<{ xMm: number; yMm: number }>;
}

export interface PcbVia {
  id: string;
  netName: string;
  xMm: number;
  yMm: number;
  diameterMm: number;
  drillMm: number;
}

export interface PcbRatsnestEdge {
  id: string;
  netName: string;
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
}

export interface PcbState {
  boardWidthMm: number;
  boardHeightMm: number;
  boardThicknessMm: number;
  clearanceMm: number;
  trackWidthMm: number;
  converted: boolean;
  footprints: PcbFootprint[];
  traces: PcbTrace[];
  vias: PcbVia[];
  ratsnest: PcbRatsnestEdge[];
  drcIssues: DrcIssue[];
  mountingHolesMm: Array<{ xMm: number; yMm: number; drillMm: number }>;
  lastRouteMs: number | null;
  lastDrcMs: number | null;
}

export interface SchematicSymbolPos {
  partId: string;
  x: number;
  y: number;
}

export interface CasingCutout {
  id: string;
  partId: string;
  refDes: string;
  kind: string;
  face: 'left' | 'right' | 'top' | 'bottom' | 'lid';
  xMm: number;
  yMm: number;
  zMm: number;
  widthMm: number;
  heightMm: number;
}

export interface CasingCollision {
  partIdA: string;
  partIdB: string;
  label: string;
  overlapMm: number;
}

export interface CasingState {
  wallThicknessMm: number;
  clearanceMm: number;
  baseHeightMm: number;
  lidHeightMm: number;
  ventsEnabled: boolean;
  snapFitEnabled: boolean;
  standoffHeightMm: number;
  explodeFactor: number;
  cutouts: CasingCutout[];
  collisions: CasingCollision[];
  generated: boolean;
  triangleCount: number;
  lastCheckMs: number | null;
}

export interface AiMutationEntry {
  id: string;
  timestamp: number;
  prompt: string;
  summary: string;
  layersAffected: string[];
}

export interface ProjectStateStore {
  projectId: string;
  projectTitle: string;
  boardId: BoardId;
  activeStudio: StudioTabId;

  // Source mirrored from 3D Simulator & Blockly (non-destructive)
  parts: StudentPart[];
  wires: StudentWire[];
  components: ProjectComponent[];
  nets: ProjectNet[];
  cppCode: string;
  microPythonCode: string;

  // Schematic studio
  schematicPositions: Record<string, SchematicSymbolPos>;
  ercIssues: ErcIssue[];
  lastErcMs: number | null;

  // PCB studio
  pcb: PcbState;

  // 3D Casing studio
  casing: CasingState;

  // Diagnostics & AI Co-Pilot log
  aiLog: AiMutationEntry[];
  totalCostUsd: number;
  totalCurrentMa: number;
  engineMode: 'rust-wasm' | 'ts-fallback';
  wasmStatus: 'idle' | 'loading' | 'ready' | 'error';

  // Actions
  setActiveStudio: (tab: StudioTabId) => void;
  syncFromWorkspace: (payload: {
    projectId?: string;
    projectTitle?: string;
    boardId: BoardId;
    parts: StudentPart[];
    wires: StudentWire[];
    components: ProjectComponent[];
    nets: ProjectNet[];
    ercIssues: ErcIssue[];
    cppCode: string;
    microPythonCode: string;
    totalCostUsd: number;
    totalCurrentMa: number;
  }) => void;
  setSchematicPosition: (partId: string, x: number, y: number) => void;
  setErcResults: (issues: ErcIssue[], durationMs: number | null) => void;
  setPcbState: (patch: Partial<PcbState>) => void;
  moveFootprint: (partId: string, xMm: number, yMm: number) => void;
  setCasingState: (patch: Partial<CasingState>) => void;
  setWasmStatus: (status: 'idle' | 'loading' | 'ready' | 'error') => void;
  pushAiLog: (entry: Omit<AiMutationEntry, 'id' | 'timestamp'>) => void;
}

const DEFAULT_BOARD_W = 100;
const DEFAULT_BOARD_H = 72;

export const useProjectStore = create<ProjectStateStore>((set) => ({
  projectId: 'active_workspace_draft',
  projectTitle: 'Untitled TinkerBlocks Project',
  boardId: 'uno-hc05',
  activeStudio: '3d-lab',

  parts: [],
  wires: [],
  components: [],
  nets: [],
  cppCode: '',
  microPythonCode: '',

  schematicPositions: {},
  ercIssues: [],
  lastErcMs: null,

  pcb: {
    boardWidthMm: DEFAULT_BOARD_W,
    boardHeightMm: DEFAULT_BOARD_H,
    boardThicknessMm: 1.6,
    clearanceMm: 0.25,
    trackWidthMm: 0.4,
    converted: false,
    footprints: [],
    traces: [],
    vias: [],
    ratsnest: [],
    drcIssues: [],
    mountingHolesMm: [
      { xMm: 4, yMm: 4, drillMm: 3.2 },
      { xMm: DEFAULT_BOARD_W - 4, yMm: 4, drillMm: 3.2 },
      { xMm: 4, yMm: DEFAULT_BOARD_H - 4, drillMm: 3.2 },
      { xMm: DEFAULT_BOARD_W - 4, yMm: DEFAULT_BOARD_H - 4, drillMm: 3.2 },
    ],
    lastRouteMs: null,
    lastDrcMs: null,
  },

  casing: {
    wallThicknessMm: 2.2,
    clearanceMm: 0.8,
    baseHeightMm: 12,
    lidHeightMm: 10,
    ventsEnabled: true,
    snapFitEnabled: true,
    standoffHeightMm: 4,
    explodeFactor: 0,
    cutouts: [],
    collisions: [],
    generated: false,
    triangleCount: 0,
    lastCheckMs: null,
  },

  aiLog: [],
  totalCostUsd: 0,
  totalCurrentMa: 0,
  engineMode: 'rust-wasm',
  wasmStatus: 'idle',

  setActiveStudio: (tab) => set({ activeStudio: tab }),

  syncFromWorkspace: (payload) =>
    set((state) => {
      const nextPositions = { ...state.schematicPositions };
      payload.components.forEach((comp, idx) => {
        if (!nextPositions[comp.id]) {
          const col = idx % 4;
          const row = Math.floor(idx / 4);
          nextPositions[comp.id] = {
            partId: comp.id,
            x: 160 + col * 190,
            y: 120 + row * 150,
          };
        }
      });

      return {
        projectId: payload.projectId ?? state.projectId,
        projectTitle: payload.projectTitle ?? state.projectTitle,
        boardId: payload.boardId,
        parts: payload.parts,
        wires: payload.wires,
        components: payload.components,
        nets: payload.nets,
        ercIssues: payload.ercIssues,
        cppCode: payload.cppCode,
        microPythonCode: payload.microPythonCode,
        totalCostUsd: payload.totalCostUsd,
        totalCurrentMa: payload.totalCurrentMa,
        schematicPositions: nextPositions,
      };
    }),

  setSchematicPosition: (partId, x, y) =>
    set((state) => ({
      schematicPositions: {
        ...state.schematicPositions,
        [partId]: { partId, x, y },
      },
    })),

  setErcResults: (issues, durationMs) =>
    set({ ercIssues: issues, lastErcMs: durationMs }),

  setPcbState: (patch) =>
    set((state) => ({
      pcb: {
        ...state.pcb,
        ...patch,
      },
    })),

  moveFootprint: (partId, xMm, yMm) =>
    set((state) => {
      const footprints = state.pcb.footprints.map((fp) => {
        if (fp.partId !== partId) return fp;
        const clampedX = Math.max(fp.widthMm / 2 + 2, Math.min(state.pcb.boardWidthMm - fp.widthMm / 2 - 2, xMm));
        const clampedY = Math.max(fp.depthMm / 2 + 2, Math.min(state.pcb.boardHeightMm - fp.depthMm / 2 - 2, yMm));
        const absPads = fp.absPads.map((p, idx) => {
          const defPad = fp.pads[idx] ?? { dxMm: 0, dyMm: 0 };
          return {
            ...p,
            xMm: clampedX + defPad.dxMm,
            yMm: clampedY + defPad.dyMm,
          };
        });
        return { ...fp, xMm: clampedX, yMm: clampedY, absPads };
      });

      const cutouts = state.casing.cutouts.map((c) => {
        if (c.partId !== partId) return c;
        const fp = footprints.find((f) => f.partId === partId);
        if (!fp) return c;
        return { ...c, xMm: fp.xMm, yMm: fp.yMm };
      });

      return {
        pcb: {
          ...state.pcb,
          footprints,
          ratsnest: computeRatsnestFromFootprints(footprints),
        },
        casing: {
          ...state.casing,
          cutouts,
        },
      };
    }),

  setCasingState: (patch) =>
    set((state) => ({
      casing: {
        ...state.casing,
        ...patch,
      },
    })),

  setWasmStatus: (status) => set({ wasmStatus: status }),

  pushAiLog: (entry) =>
    set((state) => ({
      aiLog: [
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          ...entry,
        },
        ...state.aiLog.slice(0, 19),
      ],
    })),
}));

export function computeRatsnestFromFootprints(footprints: PcbFootprint[]): PcbRatsnestEdge[] {
  const byNet = new Map<string, Array<{ xMm: number; yMm: number; key: string }>>();
  footprints.forEach((fp) => {
    fp.absPads.forEach((pad) => {
      if (!pad.netName) return;
      const list = byNet.get(pad.netName) ?? [];
      list.push({ xMm: pad.xMm, yMm: pad.yMm, key: `${fp.partId}:${pad.pinId}` });
      byNet.set(pad.netName, list);
    });
  });

  const edges: PcbRatsnestEdge[] = [];
  byNet.forEach((nodes, netName) => {
    if (nodes.length < 2) return;
    // Simple minimum spanning tree (Prim's) for clean ratsnest
    const visited = new Set<number>([0]);
    while (visited.size < nodes.length) {
      let bestDist = Infinity;
      let bestA = 0;
      let bestB = 0;
      visited.forEach((a) => {
        for (let b = 0; b < nodes.length; b++) {
          if (visited.has(b)) continue;
          const dx = nodes[a].xMm - nodes[b].xMm;
          const dy = nodes[a].yMm - nodes[b].yMm;
          const d = dx * dx + dy * dy;
          if (d < bestDist) {
            bestDist = d;
            bestA = a;
            bestB = b;
          }
        }
      });
      visited.add(bestB);
      edges.push({
        id: `rat_${netName}_${bestA}_${bestB}`,
        netName,
        x1Mm: nodes[bestA].xMm,
        y1Mm: nodes[bestA].yMm,
        x2Mm: nodes[bestB].xMm,
        y2Mm: nodes[bestB].yMm,
      });
    }
  });
  return edges;
}

export function buildCutoutsFromFootprints(footprints: PcbFootprint[], boardH: number): CasingCutout[] {
  const cutouts: CasingCutout[] = [];
  footprints.forEach((fp) => {
    const meta = getComponentMm(fp.kind);
    if (meta.cutout.kind === 'none') return;
    cutouts.push({
      id: `cut_${fp.partId}`,
      partId: fp.partId,
      refDes: fp.refDes,
      kind: meta.cutout.kind,
      face: meta.cutout.edgePreferred,
      xMm: fp.xMm,
      yMm: meta.cutout.edgePreferred === 'top' ? 0 : meta.cutout.edgePreferred === 'bottom' ? boardH : fp.yMm,
      zMm: meta.cutout.zOffsetMm,
      widthMm: meta.cutout.widthMm,
      heightMm: meta.cutout.heightMm,
    });
  });
  return cutouts;
}
