import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GRAPH_WORLD_HEIGHT,
  GRAPH_WORLD_WIDTH,
  computeKnowledgeGraph,
} from '../graph/layout';
import {
  loadGraphPositions,
  saveGraphPositions,
  type NodePosition,
} from '../graph/storage';
import { norm } from '../storage';
import type { Note } from '../types';
import { Ic } from './Icons';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 3.2;
const DRAG_THRESHOLD = 5;

interface Transform {
  x: number;
  y: number;
  k: number;
}

type DragGesture =
  | {
      mode: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startTx: number;
      startTy: number;
      moved: boolean;
    }
  | {
      mode: 'node';
      nodeId: string;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startNodeX: number;
      startNodeY: number;
      startK: number;
      moved: boolean;
    };

function clampZoom(k: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, k));
}

function truncateTitle(title: string, max = 26): string {
  const clean = title.trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).trimEnd() + '…';
}

function computeFitTransform(
  nodes: ReadonlyArray<{ x: number; y: number; radius: number }>,
  width: number,
  height: number,
): Transform {
  if (nodes.length === 0) {
    return { x: 0, y: 0, k: 1 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    minX = Math.min(minX, n.x - n.radius - 42);
    maxX = Math.max(maxX, n.x + n.radius + 42);
    minY = Math.min(minY, n.y - n.radius - 20);
    maxY = Math.max(maxY, n.y + n.radius + 32);
  }

  const boxW = Math.max(120, maxX - minX);
  const boxH = Math.max(120, maxY - minY);
  const pad = 40;
  const availW = Math.max(180, width - pad * 2);
  const availH = Math.max(180, height - pad * 2);
  const nextK = clampZoom(Math.min(availW / boxW, availH / boxH, 1.25));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return {
    k: nextK,
    x: width / 2 - centerX * nextK,
    y: height / 2 - centerY * nextK,
  };
}

export function KnowledgeGraph({
  notes,
  cats,
  onOpen,
}: {
  notes: Note[];
  cats: string[];
  onOpen: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchDropRef = useRef<HTMLDivElement | null>(null);

  const [size, setSize] = useState({ width: 920, height: 540 });
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [draggedPos, setDraggedPos] = useState<Record<string, NodePosition>>(
    () => loadGraphPositions(new Set(notes.map((n) => n.id))),
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchedNodeId, setSearchedNodeId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchHighlightIdx, setSearchHighlightIdx] = useState(0);

  const dragRef = useRef<DragGesture | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const transformRef = useRef<Transform>(transform);
  transformRef.current = transform;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const draggedPosRef = useRef<Record<string, NodePosition>>(draggedPos);
  draggedPosRef.current = draggedPos;
  const pinnedSeedRef = useRef<Record<string, NodePosition>>(draggedPos);
  const prevNotesRef = useRef<Note[]>(notes);
  const didInitialFitRef = useRef(false);

  const validIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);

  if (prevNotesRef.current !== notes) {
    prevNotesRef.current = notes;
    const filtered: Record<string, NodePosition> = {};
    for (const [id, pos] of Object.entries(draggedPosRef.current)) {
      if (validIds.has(id)) filtered[id] = pos;
    }
    pinnedSeedRef.current = filtered;
  }

  useEffect(() => {
    setDraggedPos((prev) => {
      let changed = false;
      const next: Record<string, NodePosition> = {};
      for (const [id, pos] of Object.entries(prev)) {
        if (validIds.has(id)) {
          next[id] = pos;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedId((prev) => (prev && validIds.has(prev) ? prev : null));
    setSearchedNodeId((prev) => (prev && validIds.has(prev) ? prev : null));
    setHoveredId((prev) => (prev && validIds.has(prev) ? prev : null));
  }, [validIds]);

  const baseGraph = useMemo(
    () =>
      computeKnowledgeGraph(
        notes,
        cats,
        GRAPH_WORLD_WIDTH,
        GRAPH_WORLD_HEIGHT,
        pinnedSeedRef.current,
      ),
    [notes, cats],
  );

  // Merge force-directed positions with manually dragged node positions
  const nodes = useMemo(
    () =>
      baseGraph.nodes.map((n) =>
        draggedPos[n.id]
          ? { ...n, x: draggedPos[n.id].x, y: draggedPos[n.id].y }
          : n,
      ),
    [baseGraph.nodes, draggedPos],
  );

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const cancelAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  useEffect(() => cancelAnimation, [cancelAnimation]);

  const animateTransformTo = useCallback(
    (target: Transform) => {
      cancelAnimation();
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

      if (prefersReduced) {
        setTransform(target);
        return;
      }

      const start = transformRef.current;
      const duration = 260;
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const raw = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - raw, 3);
        setTransform({
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
          k: start.k + (target.k - start.k) * eased,
        });
        if (raw < 1) {
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
        }
      };

      animFrameRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width));
      const height = Math.max(420, Math.min(640, Math.round(width * 0.62)));
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
      if (!didInitialFitRef.current && rect.width > 0) {
        didInitialFitRef.current = true;
        setTransform(computeFitTransform(nodesRef.current, width, height));
      }
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const nodeLookup = useMemo(() => {
    const map = new Map<string, (typeof nodes)[number]>();
    nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [nodes]);

  const centerOnNode = useCallback(
    (nodeId: string) => {
      const node = nodeLookup.get(nodeId);
      if (!node) return;
      const nextK = clampZoom(Math.max(transformRef.current.k, 1.05));
      animateTransformTo({
        k: nextK,
        x: sizeRef.current.width / 2 - node.x * nextK,
        y: sizeRef.current.height / 2 - node.y * nextK,
      });
    },
    [animateTransformTo, nodeLookup],
  );

  const normalizedQuery = norm(searchQuery.trim());
  const searchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    return nodes
      .filter((n) => norm(n.title).includes(normalizedQuery))
      .sort((a, b) => {
        const na = norm(a.title);
        const nb = norm(b.title);
        const sa = na.startsWith(normalizedQuery) ? 0 : 1;
        const sb = nb.startsWith(normalizedQuery) ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return a.title.localeCompare(b.title, undefined, {
          sensitivity: 'base',
        });
      })
      .slice(0, 8);
  }, [nodes, normalizedQuery]);

  const selectNodeFromSearch = useCallback(
    (node: (typeof nodes)[number]) => {
      setSelectedId(node.id);
      setSearchedNodeId(node.id);
      setHoveredId(null);
      setSearchQuery(node.title);
      setSearchOpen(false);
      setSearchHighlightIdx(0);
      centerOnNode(node.id);
    },
    [centerOnNode],
  );

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchOpen(false);
    setSearchHighlightIdx(0);
    setSelectedId(null);
    setSearchedNodeId(null);
    setHoveredId(null);
  }, []);

  const focusRelatedNode = useCallback(
    (nodeId: string) => {
      setSelectedId(nodeId);
      setSearchedNodeId(null);
      setHoveredId(null);
      centerOnNode(nodeId);
    },
    [centerOnNode],
  );

  const zoomAt = useCallback(
    (factor: number, anchorX: number, anchorY: number) => {
      cancelAnimation();
      setTransform((prev) => {
        const nextK = clampZoom(prev.k * factor);
        if (Math.abs(nextK - prev.k) < 0.0005) return prev;
        const wx = (anchorX - prev.x) / prev.k;
        const wy = (anchorY - prev.y) / prev.k;
        return {
          k: nextK,
          x: anchorX - wx * nextK,
          y: anchorY - wy * nextK,
        };
      });
    },
    [cancelAnimation],
  );

  const fitToScreen = useCallback(() => {
    animateTransformTo(computeFitTransform(nodes, size.width, size.height));
  }, [animateTransformTo, nodes, size.width, size.height]);

  // Native non-passive wheel listener for cursor-centered zoom without scrolling the page
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY === 0) return;

      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const sx = ((e.clientX - rect.left) / rect.width) * sizeRef.current.width;
      const sy = ((e.clientY - rect.top) / rect.height) * sizeRef.current.height;
      const sensitivity = e.ctrlKey ? 0.012 : 0.0024;
      const factor = Math.max(0.76, Math.min(1.3, Math.exp(-e.deltaY * sensitivity)));

      zoomAt(factor, sx, sy);
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [zoomAt]);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelAnimation();
    setSearchOpen(false);
    dragRef.current = {
      mode: 'pan',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startTx: transformRef.current.x,
      startTy: transformRef.current.y,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    node: (typeof nodes)[number],
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    cancelAnimation();
    setSearchOpen(false);

    dragRef.current = {
      mode: 'node',
      nodeId: node.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startNodeX: node.x,
      startNodeY: node.y,
      startK: transformRef.current.k,
      moved: false,
    };
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = dragRef.current;
    if (!g || g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startClientX;
    const dy = e.clientY - g.startClientY;

    if (!g.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      g.moved = true;
      if (g.mode === 'pan') {
        setIsPanning(true);
      } else {
        setDraggingNodeId(g.nodeId);
        setSelectedId(g.nodeId);
      }
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const scaleRatio = rect.width > 0 ? sizeRef.current.width / rect.width : 1;

    if (g.mode === 'pan') {
      setTransform((prev) => ({
        ...prev,
        x: g.startTx + dx * scaleRatio,
        y: g.startTy + dy * scaleRatio,
      }));
    } else {
      const nextX = g.startNodeX + (dx * scaleRatio) / g.startK;
      const nextY = g.startNodeY + (dy * scaleRatio) / g.startK;
      const nextPositions = {
        ...draggedPosRef.current,
        [g.nodeId]: { x: nextX, y: nextY },
      };
      draggedPosRef.current = nextPositions;
      setDraggedPos(nextPositions);
    }
  };

  const endGesture = (
    e: React.PointerEvent<SVGSVGElement>,
    isCancel: boolean,
  ) => {
    const g = dragRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    dragRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    setIsPanning(false);
    setDraggingNodeId(null);

    if (g.mode === 'node' && g.moved) {
      saveGraphPositions(draggedPosRef.current);
      return;
    }

    if (!isCancel && !g.moved) {
      if (g.mode === 'pan') {
        setSelectedId(null);
        setSearchedNodeId(null);
      } else {
        onOpen(g.nodeId);
      }
    }
  };

  const activeId = draggingNodeId ?? hoveredId ?? selectedId;
  const activeNode = activeId ? nodeLookup.get(activeId) || null : null;
  const isSelectedCard =
    Boolean(activeNode) &&
    selectedId === activeNode?.id &&
    (!hoveredId || hoveredId === selectedId) &&
    !draggingNodeId;

  const connectedSet = useMemo(() => {
    if (!activeId) return null;
    const set = new Set<string>([activeId]);
    for (const edge of baseGraph.edges) {
      if (edge.source === activeId) set.add(edge.target);
      else if (edge.target === activeId) set.add(edge.source);
    }
    return set;
  }, [activeId, baseGraph.edges]);

  const relatedNodes = useMemo(() => {
    if (!activeNode) return [];
    const relatedIds = new Set<string>();
    for (const edge of baseGraph.edges) {
      if (edge.source === activeNode.id) relatedIds.add(edge.target);
      else if (edge.target === activeNode.id) relatedIds.add(edge.source);
    }
    return Array.from(relatedIds)
      .map((id) => nodeLookup.get(id))
      .filter((n): n is (typeof nodes)[number] => Boolean(n))
      .sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
      );
  }, [activeNode, baseGraph.edges, nodeLookup]);

  // Keep labels and strokes crisp across zoom levels
  const labelScale = 1 / Math.pow(transform.k, 0.68);
  const labelFontSize = Math.max(6.5, Math.min(26, 12 * labelScale));
  const labelHaloWidth = Math.max(2, Math.min(8, 4 * labelScale));
  const labelOffset = 14 * Math.pow(labelScale, 0.68);
  const edgeWidth = Math.max(0.9, Math.min(3.2, 1.8 / Math.pow(transform.k, 0.45)));
  const circleStroke = Math.max(1.2, Math.min(4, 2.5 / Math.pow(transform.k, 0.45)));

  const svgCursorClass = draggingNodeId
    ? ' is-dragging-node'
    : isPanning
      ? ' is-panning'
      : '';

  const showSuggestions = searchOpen && normalizedQuery.length > 0;
  const hasSuggestions = showSuggestions && searchMatches.length > 0;
  const safeHighlightIdx = hasSuggestions
    ? Math.min(Math.max(searchHighlightIdx, 0), searchMatches.length - 1)
    : -1;

  useEffect(() => {
    if (!hasSuggestions || safeHighlightIdx < 0) return;
    const drop = searchDropRef.current;
    if (!drop) return;
    const opt = drop.querySelector<HTMLElement>(
      `#graph-search-opt-${safeHighlightIdx}`,
    );
    if (!opt) return;
    const optTop = opt.offsetTop;
    const optBottom = optTop + opt.offsetHeight;
    if (optTop < drop.scrollTop) {
      drop.scrollTop = optTop;
    } else if (optBottom > drop.scrollTop + drop.clientHeight) {
      drop.scrollTop = optBottom - drop.clientHeight;
    }
  }, [hasSuggestions, safeHighlightIdx]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowDown') {
      if (!hasSuggestions) return;
      e.preventDefault();
      e.stopPropagation();
      setSearchHighlightIdx((prev) => {
        const current = Math.min(Math.max(prev, 0), searchMatches.length - 1);
        return Math.min(current + 1, searchMatches.length - 1);
      });
      searchInputRef.current?.focus({ preventScroll: true });
    } else if (e.key === 'ArrowUp') {
      if (!hasSuggestions) return;
      e.preventDefault();
      e.stopPropagation();
      setSearchHighlightIdx((prev) => {
        const current = Math.min(Math.max(prev, 0), searchMatches.length - 1);
        return Math.max(current - 1, 0);
      });
      searchInputRef.current?.focus({ preventScroll: true });
    } else if (e.key === 'Enter') {
      if (!hasSuggestions) return;
      e.preventDefault();
      e.stopPropagation();
      const target = searchMatches[safeHighlightIdx] || searchMatches[0];
      if (target) {
        selectNodeFromSearch(target);
        searchInputRef.current?.focus({ preventScroll: true });
      }
    } else if (e.key === 'Escape') {
      if (showSuggestions) {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen(false);
        searchInputRef.current?.focus({ preventScroll: true });
      } else if (searchQuery || searchedNodeId) {
        e.preventDefault();
        e.stopPropagation();
        clearSearch();
      }
    }
  };

  return (
    <section
      className="graph-shell"
      aria-label="Knowledge Graph"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (searchOpen) {
            setSearchOpen(false);
          } else {
            setSelectedId(null);
            setSearchedNodeId(null);
          }
        }
      }}
    >
      <div className="graph-toolbar">
        <div
          className="graph-search"
          onMouseDown={(e) => {
            if (e.target !== searchInputRef.current) {
              e.preventDefault();
            }
          }}
          onClick={(e) => {
            if (
              e.target !== searchInputRef.current &&
              !(e.target instanceof HTMLButtonElement)
            ) {
              searchInputRef.current?.focus({ preventScroll: true });
            }
          }}
          onKeyDown={handleSearchKeyDown}
        >
          <Ic n="search" s={15} />
          <input
            ref={searchInputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls="graph-search-list"
            aria-activedescendant={
              hasSuggestions && safeHighlightIdx >= 0
                ? `graph-search-opt-${safeHighlightIdx}`
                : undefined
            }
            aria-label="Search notes in graph"
            placeholder="Search notes by title…"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => {
              const nextVal = e.target.value;
              setSearchQuery(nextVal);
              setSearchHighlightIdx(0);
              if (nextVal.trim()) {
                setSearchOpen(true);
              } else {
                setSearchOpen(false);
                if (searchedNodeId && selectedId === searchedNodeId) {
                  setSelectedId(null);
                }
                setSearchedNodeId(null);
              }
            }}
            onFocus={() => {
              if (normalizedQuery) setSearchOpen(true);
            }}
            onBlur={() => {
              setSearchOpen(false);
            }}
          />
          {(searchQuery || searchedNodeId) && (
            <button
              type="button"
              className="graph-search-clear"
              aria-label="Clear graph search"
              title="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearSearch}
            >
              <Ic n="x" s={14} />
            </button>
          )}
          {showSuggestions && (
            <div
              ref={searchDropRef}
              className="graph-search-drop"
              id="graph-search-list"
              role="listbox"
              onMouseDown={(e) => e.preventDefault()}
            >
              {searchMatches.length > 0 ? (
                searchMatches.map((node, idx) => (
                  <button
                    key={node.id}
                    id={`graph-search-opt-${idx}`}
                    type="button"
                    tabIndex={-1}
                    role="option"
                    aria-selected={idx === safeHighlightIdx}
                    className={
                      'graph-search-opt' +
                      (idx === safeHighlightIdx ? ' on' : '')
                    }
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectNodeFromSearch(node);
                    }}
                    onMouseEnter={() => setSearchHighlightIdx(idx)}
                  >
                    <svg
                      width="8"
                      height="8"
                      viewBox="0 0 10 10"
                      aria-hidden="true"
                      className="graph-legend-dot"
                    >
                      <circle cx="5" cy="5" r="5" fill={node.color} />
                    </svg>
                    <span className="graph-search-opt-title">{node.title}</span>
                    <span className="graph-search-opt-cat">{node.cat}</span>
                  </button>
                ))
              ) : (
                <div className="graph-search-empty">
                  No notes match “{searchQuery.trim()}”.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="graph-canvas-wrap" ref={containerRef}>
        <svg
          ref={svgRef}
          className={'graph-svg' + svgCursorClass}
          viewBox={`0 0 ${size.width} ${size.height}`}
          width="100%"
          height={size.height}
          role="img"
          aria-label={`Knowledge Graph showing ${nodes.length} notes and ${baseGraph.edges.length} connections`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={(e) => endGesture(e, false)}
          onPointerCancel={(e) => endGesture(e, true)}
        >
          <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
            <g className="graph-edges">
              {baseGraph.edges.map((edge) => {
                const source = nodeLookup.get(edge.source);
                const target = nodeLookup.get(edge.target);
                if (!source || !target) return null;

                const isHighlighted =
                  activeId !== null &&
                  (edge.source === activeId || edge.target === activeId);
                const edgeClass =
                  activeId === null
                    ? 'graph-edge'
                    : isHighlighted
                      ? 'graph-edge is-highlighted'
                      : 'graph-edge is-dimmed';

                return (
                  <line
                    key={edge.id}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    strokeWidth={isHighlighted ? edgeWidth * 1.35 : edgeWidth}
                    className={edgeClass}
                  />
                );
              })}
            </g>
            <g className="graph-nodes">
              {nodes.map((node) => {
                const isActive = activeId === node.id;
                const isNeighbor =
                  connectedSet !== null && connectedSet.has(node.id) && !isActive;
                const isDimmed =
                  connectedSet !== null && !connectedSet.has(node.id);

                const nodeClass =
                  'graph-node' +
                  (isActive ? ' is-active' : '') +
                  (isNeighbor ? ' is-neighbor' : '') +
                  (isDimmed ? ' is-dimmed' : '');

                return (
                  <g
                    key={node.id}
                    className={nodeClass}
                    transform={`translate(${node.x}, ${node.y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${node.title} — ${node.cat}, ${node.degree} ${node.degree === 1 ? 'connection' : 'connections'}`}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onPointerEnter={() => {
                      if (!dragRef.current) setHoveredId(node.id);
                    }}
                    onPointerLeave={() => {
                      setHoveredId((prev) => (prev === node.id ? null : prev));
                    }}
                    onFocus={() => setSelectedId(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpen(node.id);
                      }
                    }}
                  >
                    <title>
                      {node.title} ({node.cat} · {node.degree}{' '}
                      {node.degree === 1 ? 'connection' : 'connections'})
                    </title>
                    {isActive && (
                      <circle
                        r={node.radius + 5 * Math.pow(labelScale, 0.5)}
                        fill="none"
                        stroke={node.color}
                        strokeWidth={circleStroke * 0.9}
                        className="graph-node-halo"
                      />
                    )}
                    <circle
                      r={node.radius}
                      fill={node.color}
                      strokeWidth={circleStroke}
                      className="graph-node-circle"
                    />
                    {node.degree > 0 && (
                      <text
                        y={1}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="graph-node-deg"
                      >
                        {node.degree}
                      </text>
                    )}
                    <text
                      y={node.radius + labelOffset}
                      textAnchor="middle"
                      fontSize={labelFontSize}
                      strokeWidth={labelHaloWidth}
                      className="graph-node-label"
                    >
                      {truncateTitle(node.title)}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {activeNode && (
          <div
            className="graph-info-card"
            role="status"
            aria-live="polite"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="graph-info-cat">
              <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                <circle cx="5" cy="5" r="5" fill={activeNode.color} />
              </svg>
              <span>{activeNode.cat}</span>
            </div>
            <div className="graph-info-title">{activeNode.title}</div>
            {isSelectedCard && (
              <div className="graph-info-rel">
                <div className="graph-info-rel-lbl">
                  {relatedNodes.length > 0
                    ? 'Related notes'
                    : 'No connected notes'}
                </div>
                {relatedNodes.length > 0 && (
                  <div className="graph-info-rel-list" role="list">
                    {relatedNodes.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        className="graph-info-rel-item"
                        onClick={() => focusRelatedNode(rel.id)}
                        title={`Center graph on ${rel.title}`}
                      >
                        <svg
                          width="7"
                          height="7"
                          viewBox="0 0 10 10"
                          aria-hidden="true"
                          className="graph-legend-dot"
                        >
                          <circle cx="5" cy="5" r="5" fill={rel.color} />
                        </svg>
                        <span>{rel.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="graph-info-foot">
              <span>
                {activeNode.degree}{' '}
                {activeNode.degree === 1 ? 'connection' : 'connections'}
              </span>
              {isSelectedCard ? (
                <span className="graph-info-actions">
                  <button
                    type="button"
                    className="graph-info-open"
                    onClick={() => onOpen(activeNode.id)}
                  >
                    Open note
                  </button>
                  <button
                    type="button"
                    className="graph-info-close"
                    aria-label="Clear selection"
                    onClick={() => {
                      setSelectedId(null);
                      setSearchedNodeId(null);
                    }}
                  >
                    ×
                  </button>
                </span>
              ) : (
                <span className="graph-info-hint">Click to open</span>
              )}
            </div>
          </div>
        )}

        <div
          className="graph-controls"
          role="group"
          aria-label="Graph zoom controls"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="graph-ctrl-btn"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={transform.k <= MIN_ZOOM + 0.01}
            onClick={() => zoomAt(0.8, size.width / 2, size.height / 2)}
          >
            −
          </button>
          <span className="graph-zoom-pct" aria-label="Current zoom level">
            {Math.round(transform.k * 100)}%
          </span>
          <button
            type="button"
            className="graph-ctrl-btn"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={transform.k >= MAX_ZOOM - 0.01}
            onClick={() => zoomAt(1.25, size.width / 2, size.height / 2)}
          >
            +
          </button>
          <span className="graph-ctrl-sep" aria-hidden="true" />
          <button
            type="button"
            className="graph-ctrl-btn graph-ctrl-fit"
            aria-label="Fit to screen"
            title="Fit to screen"
            onClick={fitToScreen}
          >
            <Ic n="cat" s={14} />
            <span>Fit</span>
          </button>
        </div>
      </div>

      {baseGraph.categories.length > 0 && (
        <div className="graph-legend" aria-label="Category colors">
          {baseGraph.categories.map((c) => (
            <span className="graph-legend-item" key={c.name}>
              <svg
                width="9"
                height="9"
                viewBox="0 0 10 10"
                aria-hidden="true"
                className="graph-legend-dot"
              >
                <circle cx="5" cy="5" r="5" fill={c.color} />
              </svg>
              <span>{c.name}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
