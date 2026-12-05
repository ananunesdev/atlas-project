export const GRAPH_KEY = 'atlas.graph.v1';

export interface NodePosition {
  x: number;
  y: number;
}

export interface GraphStorageData {
  version: 1;
  positions: Record<string, NodePosition>;
}

function isValidPosition(value: unknown): value is NodePosition {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y)
  );
}

function sanitizePositions(
  raw: unknown,
  validNoteIds?: Set<string>,
): Record<string, NodePosition> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, NodePosition> = {};
  for (const [id, pos] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || typeof id !== 'string') continue;
    if (validNoteIds && !validNoteIds.has(id)) continue;
    if (isValidPosition(pos)) {
      clean[id] = { x: pos.x, y: pos.y };
    }
  }
  return clean;
}

export function loadGraphPositions(
  validNoteIds?: Set<string>,
): Record<string, NodePosition> {
  try {
    const raw = localStorage.getItem(GRAPH_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const obj = parsed as Record<string, unknown>;
    const rawPositions =
      'positions' in obj && obj.positions && typeof obj.positions === 'object'
        ? obj.positions
        : obj.version === undefined
          ? obj
          : {};
    return sanitizePositions(rawPositions, validNoteIds);
  } catch {
    return {};
  }
}

export function saveGraphPositions(
  positions: Record<string, NodePosition>,
): boolean {
  try {
    const payload: GraphStorageData = {
      version: 1,
      positions: sanitizePositions(positions),
    };
    localStorage.setItem(GRAPH_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function pruneGraphPositions(validNoteIds: Set<string>): void {
  try {
    const raw = localStorage.getItem(GRAPH_KEY);
    if (!raw) return;
    const all = loadGraphPositions();
    const pruned = sanitizePositions(all, validNoteIds);
    const prevKeys = Object.keys(all);
    const nextKeys = Object.keys(pruned);
    if (prevKeys.length !== nextKeys.length) {
      saveGraphPositions(pruned);
    }
  } catch {
    // ignore storage errors
  }
}
