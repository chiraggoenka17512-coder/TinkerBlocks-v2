import type { BoardId, SavedProject } from '../arduino/types';

const STORAGE_KEY = 'tinkerblocks_saved_projects_v1';

export function loadLocalProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedProject =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.workspaceState === 'object',
      )
      .map((item) => ({
        ...item,
        source: 'local' as const,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveLocalProject(input: {
  id?: string;
  name: string;
  boardId: BoardId;
  workspaceState: Record<string, unknown>;
}): SavedProject {
  const existing = loadLocalProjects();
  const id = input.id ?? `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanName = (input.name.trim() || 'Untitled Sketch').slice(0, 80);

  const record: SavedProject = {
    id,
    name: cleanName,
    boardId: input.boardId,
    workspaceState: JSON.parse(JSON.stringify(input.workspaceState ?? {})) as Record<string, unknown>,
    updatedAt: Date.now(),
    source: 'local',
  };

  const next = [record, ...existing.filter((p) => p.id !== id)];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return record;
}

export function deleteLocalProject(id: string): SavedProject[] {
  const next = loadLocalProjects().filter((p) => p.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
