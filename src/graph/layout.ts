import type { Note } from '../types';
import type { NodePosition } from './storage';

export const GRAPH_WORLD_WIDTH = 920;
export const GRAPH_WORLD_HEIGHT = 540;

export interface GraphNode {
  id: string;
  title: string;
  cat: string;
  color: string;
  degree: number;
  radius: number;
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
}

export interface GraphLayoutResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  categories: Array<{ name: string; color: string; count: number }>;
}

const PALETTE = [
  '#294638', // Forest Green (Atlas anchor)
  '#3E6373', // Slate Teal
  '#8A6A4B', // Warm Ochre
  '#6E5A7D', // Muted Plum
  '#B0654A', // Terracotta
  '#4D6B53', // Sage Moss
  '#4A5D82', // Dusk Indigo
  '#96586A', // Dusty Rose
  '#5B756C', // Eucalyptus
  '#7C7458', // Olive Stone
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildCategoryColorMap(
  cats: string[],
  notes: Note[],
): Map<string, string> {
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const c of cats) {
    if (c && !seen.has(c)) {
      seen.add(c);
      ordered.push(c);
    }
  }
  for (const n of notes) {
    if (n.cat && !seen.has(n.cat)) {
      seen.add(n.cat);
      ordered.push(n.cat);
    }
  }

  const map = new Map<string, string>();
  ordered.forEach((cat, idx) => {
    const color =
      idx < PALETTE.length
        ? PALETTE[idx]
        : PALETTE[hashString(cat) % PALETTE.length];
    map.set(cat, color);
  });

  return map;
}

/**
 * Node radius computed directly from note.related.length:
 * - 0 connections: 9px (small)
 * - 1 connection: 13px (small/intermediate)
 * - 2-3 connections: 16-20px (intermediate)
 * - 4-6 connections: 23-31px (large)
 * - 7+ connections: 34-42px (significantly larger)
 */
export function nodeRadius(relatedCount: number): number {
  const count = Math.max(0, relatedCount);
  return Math.round(Math.min(42, 9 + count * 3.6));
}

export function computeKnowledgeGraph(
  notes: Note[],
  cats: string[],
  width: number = GRAPH_WORLD_WIDTH,
  height: number = GRAPH_WORLD_HEIGHT,
  pinnedPositions: Record<string, NodePosition> = {},
): GraphLayoutResult {
  const w = Math.max(320, width);
  const h = Math.max(320, height);
  const cx = w / 2;
  const cy = h / 2;

  const count = notes.length;
  if (count === 0) {
    return { nodes: [], edges: [], categories: [] };
  }

  const noteIds = new Set(notes.map((n) => n.id));
  const colorMap = buildCategoryColorMap(cats, notes);

  // Extract deduplicated manual edges strictly from note.related
  const edgeMap = new Map<string, GraphEdge>();
  const adjacency = new Map<string, Set<string>>();
  for (const n of notes) {
    adjacency.set(n.id, new Set());
  }

  for (const n of notes) {
    for (const targetId of n.related) {
      if (targetId === n.id || !noteIds.has(targetId)) continue;
      adjacency.get(n.id)!.add(targetId);
      adjacency.get(targetId)!.add(n.id);
      const [a, b] = n.id < targetId ? [n.id, targetId] : [targetId, n.id];
      const key = `${a}--${b}`;
      if (!edgeMap.has(key)) {
        edgeMap.set(key, { id: key, source: a, target: b });
      }
    }
  }

  const edges = Array.from(edgeMap.values());

  // Identify connected components via BFS so clusters seed naturally together
  const componentOf = new Map<string, number>();
  const connectedComponents: string[][] = [];
  const isolatedIds: string[] = [];

  for (const n of notes) {
    if (componentOf.has(n.id)) continue;
    const neighbors = adjacency.get(n.id)!;
    if (neighbors.size === 0) {
      componentOf.set(n.id, -1);
      isolatedIds.push(n.id);
      continue;
    }

    const compIdx = connectedComponents.length;
    const comp: string[] = [];
    const queue: string[] = [n.id];
    componentOf.set(n.id, compIdx);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const nxt of adjacency.get(curr)!) {
        if (!componentOf.has(nxt)) {
          componentOf.set(nxt, compIdx);
          queue.push(nxt);
        }
      }
    }
    connectedComponents.push(comp);
  }

  // Sort larger components first so prominent clusters anchor near the heart
  connectedComponents.sort((a, b) => b.length - a.length);
  const remappedComponent = new Map<string, number>();
  connectedComponents.forEach((comp, idx) => {
    comp.forEach((id) => remappedComponent.set(id, idx));
  });
  isolatedIds.forEach((id, idx) => {
    remappedComponent.set(id, -(idx + 1));
  });

  // Compute component anchor positions
  const densityScale = count > 24 ? Math.max(0.65, Math.sqrt(24 / count)) : 1;
  const clusterRingRx = w * 0.24;
  const clusterRingRy = h * 0.22;
  const compAnchors = new Map<number, { x: number; y: number }>();

  if (connectedComponents.length === 1) {
    compAnchors.set(0, { x: cx, y: cy });
  } else {
    connectedComponents.forEach((_, idx) => {
      const angle = (idx / connectedComponents.length) * Math.PI * 2 - Math.PI / 6;
      compAnchors.set(idx, {
        x: cx + Math.cos(angle) * clusterRingRx,
        y: cy + Math.sin(angle) * clusterRingRy,
      });
    });
  }

  // Outer perimeter anchors for isolated notes
  const isolatedRingRx = w * 0.4;
  const isolatedRingRy = h * 0.38;
  const isolatedTargets = new Map<string, { x: number; y: number }>();
  isolatedIds.forEach((id, idx) => {
    const angle =
      (idx / Math.max(1, isolatedIds.length)) * Math.PI * 2 +
      Math.PI / 4 +
      (hashString(id) % 40) * 0.01;
    isolatedTargets.set(id, {
      x: cx + Math.cos(angle) * isolatedRingRx,
      y: cy + Math.sin(angle) * isolatedRingRy,
    });
  });

  interface SimNode extends GraphNode {
    vx: number;
    vy: number;
    compId: number;
    pinned: boolean;
  }

  const localIndex = new Map<string, number>();
  connectedComponents.forEach((comp) => {
    comp.forEach((id, i) => localIndex.set(id, i));
  });

  const simNodes: SimNode[] = notes.map((n) => {
    const degree = n.related.length;
    const radius = nodeRadius(degree);
    const compId = remappedComponent.get(n.id) ?? -1;
    const pinnedPos = pinnedPositions[n.id];

    if (pinnedPos) {
      return {
        id: n.id,
        title: n.title || 'Untitled',
        cat: n.cat,
        color: colorMap.get(n.cat) || PALETTE[0],
        degree,
        radius,
        x: pinnedPos.x,
        y: pinnedPos.y,
        vx: 0,
        vy: 0,
        compId,
        pinned: true,
      };
    }

    let initX = cx;
    let initY = cy;

    if (compId >= 0) {
      const anchor = compAnchors.get(compId) || { x: cx, y: cy };
      const idx = localIndex.get(n.id) || 0;
      const compSize = connectedComponents[compId].length;
      const spread = Math.min(80, 26 + compSize * 6) * densityScale;
      const angle = idx * 2.39996 + (hashString(n.id) % 360) * 0.005;
      const dist = compSize === 1 ? 0 : spread * Math.sqrt((idx + 0.5) / compSize);
      initX = anchor.x + Math.cos(angle) * dist;
      initY = anchor.y + Math.sin(angle) * dist;
    } else {
      const iso = isolatedTargets.get(n.id) || { x: cx, y: cy };
      initX = iso.x;
      initY = iso.y;
    }

    return {
      id: n.id,
      title: n.title || 'Untitled',
      cat: n.cat,
      color: colorMap.get(n.cat) || PALETTE[0],
      degree,
      radius,
      x: initX,
      y: initY,
      vx: 0,
      vy: 0,
      compId,
      pinned: false,
    };
  });

  const nodeById = new Map<string, SimNode>();
  simNodes.forEach((n) => nodeById.set(n.id, n));

  // Force simulation tuned for strong clustering & clear cluster-vs-isolated separation
  const intraRepulsion = 2400 * densityScale;
  const interRepulsion = 14500 * densityScale;
  const springStrength = 0.22;
  const edgePadding = 34 * densityScale;
  const iterations = count > 45 ? 240 : 300;

  const padX = Math.min(86, w * 0.13);
  const padY = Math.min(54, h * 0.11);

  for (let iter = 0; iter < iterations; iter++) {
    const alpha = 1 - iter / iterations;
    const stepCap = 14 * (0.2 + 0.8 * alpha);

    // 1. Pairwise repulsion (pinned nodes push unpinned ones without moving themselves)
    for (let i = 0; i < count; i++) {
      const u = simNodes[i];
      for (let j = i + 1; j < count; j++) {
        const v = simNodes[j];
        if (u.pinned && v.pinned) continue;

        let dx = u.x - v.x;
        let dy = u.y - v.y;
        let distSq = dx * dx + dy * dy;

        if (distSq < 0.01) {
          dx = 0.5;
          dy = 0.5;
          distSq = 0.5;
        }

        const dist = Math.sqrt(distSq);
        const ux = dx / dist;
        const uy = dy / dist;

        const sameCluster = u.compId >= 0 && u.compId === v.compId;
        const repBase = sameCluster ? intraRepulsion : interRepulsion;
        const sizeBoost = 1 + (u.radius + v.radius) * 0.015;
        const rep = (repBase * sizeBoost) / distSq;

        if (!u.pinned) {
          u.vx += ux * rep;
          u.vy += uy * rep;
        }
        if (!v.pinned) {
          v.vx -= ux * rep;
          v.vy -= uy * rep;
        }

        const minSep =
          u.radius + v.radius + (sameCluster ? 30 : 58) * densityScale;
        if (dist < minSep) {
          const push = (minSep - dist) * (sameCluster ? 0.28 : 0.34);
          if (!u.pinned) {
            u.vx += ux * push;
            u.vy += uy * push;
          }
          if (!v.pinned) {
            v.vx -= ux * push;
            v.vy -= uy * push;
          }
        }
      }
    }

    // 2. Strong spring attraction along manual connections (note.related)
    for (const edge of edges) {
      const u = nodeById.get(edge.source);
      const v = nodeById.get(edge.target);
      if (!u || !v || (u.pinned && v.pinned)) continue;

      const dx = v.x - u.x;
      const dy = v.y - u.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const idealLength = u.radius + v.radius + edgePadding;
      const force = (dist - idealLength) * springStrength;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;

      if (!u.pinned) {
        u.vx += fx;
        u.vy += fy;
      }
      if (!v.pinned) {
        v.vx -= fx;
        v.vy -= fy;
      }
    }

    // 3. Soft cluster centering vs outer-ring positioning for unpinned nodes
    for (const u of simNodes) {
      if (u.pinned) continue;
      if (u.compId >= 0) {
        const anchor = compAnchors.get(u.compId) || { x: cx, y: cy };
        u.vx += (cx - u.x) * 0.018 + (anchor.x - u.x) * 0.016;
        u.vy += (cy - u.y) * 0.022 + (anchor.y - u.y) * 0.016;
      } else {
        const target = isolatedTargets.get(u.id) || { x: cx, y: cy };
        u.vx += (target.x - u.x) * 0.028;
        u.vy += (target.y - u.y) * 0.028;
      }
    }

    // 4. Velocity integration with damping and viewport bounds (unpinned only)
    for (const u of simNodes) {
      if (u.pinned) continue;
      u.vx *= 0.68;
      u.vy *= 0.68;

      const speed = Math.sqrt(u.vx * u.vx + u.vy * u.vy);
      if (speed > stepCap) {
        u.vx = (u.vx / speed) * stepCap;
        u.vy = (u.vy / speed) * stepCap;
      }

      u.x += u.vx;
      u.y += u.vy;

      const minX = padX + u.radius;
      const maxX = w - padX - u.radius;
      const minY = padY + u.radius;
      const maxY = h - padY - u.radius - 18;

      if (u.x < minX) u.x = minX;
      else if (u.x > maxX) u.x = maxX;
      if (u.y < minY) u.y = minY;
      else if (u.y > maxY) u.y = maxY;
    }
  }

  // Final overlap-resolution pass preserving pinned positions
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 0; i < count; i++) {
      const u = simNodes[i];
      for (let j = i + 1; j < count; j++) {
        const v = simNodes[j];
        if (u.pinned && v.pinned) continue;
        const dx = u.x - v.x;
        const dy = u.y - v.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 0.5;
        const sameCluster = u.compId >= 0 && u.compId === v.compId;
        const minDist =
          u.radius + v.radius + (sameCluster ? 22 : 42) * densityScale;
        if (dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          if (!u.pinned && !v.pinned) {
            const overlap = ((minDist - dist) / 2) * 0.65;
            u.x = Math.max(
              padX + u.radius,
              Math.min(w - padX - u.radius, u.x + nx * overlap),
            );
            u.y = Math.max(
              padY + u.radius,
              Math.min(h - padY - u.radius - 18, u.y + ny * overlap),
            );
            v.x = Math.max(
              padX + v.radius,
              Math.min(w - padX - v.radius, v.x - nx * overlap),
            );
            v.y = Math.max(
              padY + v.radius,
              Math.min(h - padY - v.radius - 18, v.y - ny * overlap),
            );
          } else if (!u.pinned) {
            const overlap = (minDist - dist) * 0.75;
            u.x = Math.max(
              padX + u.radius,
              Math.min(w - padX - u.radius, u.x + nx * overlap),
            );
            u.y = Math.max(
              padY + u.radius,
              Math.min(h - padY - u.radius - 18, u.y + ny * overlap),
            );
          } else if (!v.pinned) {
            const overlap = (minDist - dist) * 0.75;
            v.x = Math.max(
              padX + v.radius,
              Math.min(w - padX - v.radius, v.x - nx * overlap),
            );
            v.y = Math.max(
              padY + v.radius,
              Math.min(h - padY - v.radius - 18, v.y - ny * overlap),
            );
          }
        }
      }
    }
  }

  // Build ordered legend of categories actually present in the current notes
  const catCounts = new Map<string, number>();
  for (const n of simNodes) {
    catCounts.set(n.cat, (catCounts.get(n.cat) || 0) + 1);
  }
  const categories = Array.from(colorMap.entries())
    .filter(([name]) => (catCounts.get(name) || 0) > 0)
    .map(([name, color]) => ({
      name,
      color,
      count: catCounts.get(name) || 0,
    }));

  return {
    nodes: simNodes.map(
      ({ vx: _vx, vy: _vy, compId: _compId, pinned: _pinned, ...rest }) => rest,
    ),
    edges,
    categories,
  };
}
