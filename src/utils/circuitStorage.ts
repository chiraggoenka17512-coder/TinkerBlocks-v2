import { BOARD_PROFILES, type BoardId } from '../arduino/types';
import type {
  SavedCircuit,
  StudentPart,
  StudentWire,
} from '../components/workbench3d/studentCircuitTypes';

const LOCAL_CIRCUITS_KEY = 'tinkerblocks.savedCircuits.v1';
const ACTIVE_DRAFT_KEY = 'tinkerblocks.activeCircuitDraft.v1';

const VALID_BOARDS = new Set<BoardId>(Object.keys(BOARD_PROFILES) as BoardId[]);

export function loadLocalCircuits(): SavedCircuit[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CIRCUITS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedCircuit => Boolean(item && typeof item.id === 'string'))
      .map((item) => ({
        id: String(item.id),
        name: String(item.name || 'Untitled Circuit').slice(0, 80),
        boardId: VALID_BOARDS.has(item.boardId) ? item.boardId : 'uno-hc05',
        bbCols: Math.max(30, Math.min(60, Math.round(Number(item.bbCols) || 30))),
        parts: Array.isArray(item.parts) ? item.parts.slice(0, 60) : [],
        wires: Array.isArray(item.wires) ? item.wires.slice(0, 120) : [],
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        source: 'local' as const,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveLocalCircuit(input: {
  id?: string;
  name: string;
  boardId: BoardId;
  bbCols: number;
  parts: StudentPart[];
  wires: StudentWire[];
}): SavedCircuit {
  const existing = loadLocalCircuits();
  const now = Date.now();
  const id =
    input.id || `local_ckt_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const prev = existing.find((c) => c.id === id);
  const record: SavedCircuit = {
    id,
    name: (input.name.trim() || 'Untitled Circuit').slice(0, 80),
    boardId: VALID_BOARDS.has(input.boardId) ? input.boardId : 'uno-hc05',
    bbCols: Math.max(30, Math.min(60, Math.round(input.bbCols || 30))),
    parts: JSON.parse(JSON.stringify(input.parts.slice(0, 60))) as StudentPart[],
    wires: JSON.parse(JSON.stringify(input.wires.slice(0, 120))) as StudentWire[],
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    source: 'local',
  };
  const next = [record, ...existing.filter((c) => c.id !== id)].slice(0, 40);
  try {
    window.localStorage.setItem(LOCAL_CIRCUITS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors gracefully
  }
  return record;
}

export function deleteLocalCircuit(circuitId: string): SavedCircuit[] {
  const next = loadLocalCircuits().filter((c) => c.id !== circuitId);
  try {
    window.localStorage.setItem(LOCAL_CIRCUITS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function renameLocalCircuit(circuitId: string, newName: string): SavedCircuit[] {
  const cleanName = (newName.trim() || 'Untitled Circuit').slice(0, 80);
  const next = loadLocalCircuits().map((c) =>
    c.id === circuitId ? { ...c, name: cleanName, updatedAt: Date.now() } : c,
  );
  try {
    window.localStorage.setItem(LOCAL_CIRCUITS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export interface ActiveCircuitDraft {
  id: string | null;
  name: string;
  boardId: BoardId;
  bbCols: number;
  parts: StudentPart[];
  wires: StudentWire[];
  updatedAt: number;
}

const LEGACY_SANDBOX_KEY = 'tinkerblocks.sandboxCircuit.v1';

export function saveActiveCircuitDraft(
  draft: Omit<ActiveCircuitDraft, 'updatedAt'> & { updatedAt?: number },
): ActiveCircuitDraft {
  const normalized: ActiveCircuitDraft = {
    ...draft,
    updatedAt: typeof draft.updatedAt === 'number' ? draft.updatedAt : Date.now(),
  };
  try {
    window.localStorage.setItem(ACTIVE_DRAFT_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore quota errors
  }
  return normalized;
}

export function clearActiveCircuitDraft(): void {
  try {
    window.localStorage.removeItem(ACTIVE_DRAFT_KEY);
    window.localStorage.removeItem(LEGACY_SANDBOX_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveCircuitDraft(): ActiveCircuitDraft | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActiveCircuitDraft>;
      if (parsed && Array.isArray(parsed.parts) && Array.isArray(parsed.wires)) {
        const parts = parsed.parts.slice(0, 60);
        const wires = parsed.wires.slice(0, 120);
        if (parts.length > 0 || wires.length > 0) {
          return {
            id: typeof parsed.id === 'string' ? parsed.id : null,
            name: String(parsed.name || 'Untitled Circuit').slice(0, 80),
            boardId: VALID_BOARDS.has(parsed.boardId as BoardId)
              ? (parsed.boardId as BoardId)
              : 'uno-hc05',
            bbCols: Math.max(30, Math.min(60, Math.round(Number(parsed.bbCols) || 30))),
            parts,
            wires,
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          };
        }
      }
    }

    // One-time fallback for older sandbox key so existing users don't lose work
    const legacyRaw = window.localStorage.getItem(LEGACY_SANDBOX_KEY);
    if (!legacyRaw) return null;
    const legacy = JSON.parse(legacyRaw) as { parts?: StudentPart[]; wires?: StudentWire[] };
    const legacyParts = Array.isArray(legacy?.parts) ? legacy.parts.slice(0, 60) : [];
    const legacyWires = Array.isArray(legacy?.wires) ? legacy.wires.slice(0, 120) : [];
    if (legacyParts.length === 0 && legacyWires.length === 0) return null;
    return {
      id: null,
      name: 'Previous Autosaved Circuit',
      boardId: 'uno-hc05',
      bbCols: 30,
      parts: legacyParts,
      wires: legacyWires,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export function exportCircuitToJsonFile(circuit: {
  name: string;
  boardId: BoardId;
  bbCols: number;
  parts: StudentPart[];
  wires: StudentWire[];
}): void {
  const payload = {
    schemaVersion: 1,
    app: 'TinkerBlocks Circuit Lab',
    exportedAt: new Date().toISOString(),
    name: (circuit.name.trim() || 'Untitled Circuit').slice(0, 80),
    boardId: circuit.boardId,
    bbCols: Math.max(30, Math.min(60, Math.round(circuit.bbCols || 30))),
    parts: circuit.parts.slice(0, 60),
    wires: circuit.wires.slice(0, 120),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = payload.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  a.href = url;
  a.download = `${slug || 'tinkerblocks-circuit'}.circuit.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseImportedCircuitJson(rawText: string): {
  ok: true;
  circuit: {
    name: string;
    boardId: BoardId;
    bbCols: number;
    parts: StudentPart[];
    wires: StudentWire[];
  };
} | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'File does not contain a valid JSON object.' };
    }
    if (!Array.isArray(parsed.parts) || !Array.isArray(parsed.wires)) {
      return { ok: false, error: 'Circuit JSON must include parts and wires arrays.' };
    }
    const boardId: BoardId = VALID_BOARDS.has(parsed.boardId as BoardId)
      ? (parsed.boardId as BoardId)
      : 'uno-hc05';
    const bbCols = Math.max(30, Math.min(60, Math.round(Number(parsed.bbCols) || 30)));
    const name = String(parsed.name || 'Imported Circuit').trim().slice(0, 80) || 'Imported Circuit';
    const parts = (parsed.parts as StudentPart[])
      .filter((p) => Boolean(p && typeof p.id === 'string' && typeof p.kind === 'string'))
      .slice(0, 60);
    const wires = (parsed.wires as StudentWire[])
      .filter(
        (w) =>
          Boolean(
            w &&
              typeof w.id === 'string' &&
              typeof w.fromSocketId === 'string' &&
              typeof w.toSocketId === 'string',
          ),
      )
      .slice(0, 120);
    return {
      ok: true,
      circuit: { name, boardId, bbCols, parts, wires },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON file. Make sure it is a valid .circuit.json export.' };
  }
}
