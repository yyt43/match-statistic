import type { GraphNode, MatchGraph } from '../types';

export const GRAPH_BRACKET_NODE_WIDTH = 236;
export const GRAPH_BRACKET_NODE_HEIGHT = 160;
export const GRAPH_BRACKET_COLUMN_GAP = 52;
export const GRAPH_BRACKET_ROW_GAP = 18;
export const GRAPH_BRACKET_LANE_GAP = 24;
export const GRAPH_BRACKET_PADDING = 20;
export const GRAPH_BRACKET_HEADER_HEIGHT = 34;
export const GRAPH_BRACKET_LABEL_WIDTH = 34;
export const GRAPH_BRACKET_DROP_ROW_HEIGHT = 24;

export type GraphBracketLaneId = 'upper' | 'lower' | 'custom' | 'final';

export interface GraphBracketLane {
  id: GraphBracketLaneId;
  x: number;
  y: number;
  width: number;
  height: number;
  headerY: number;
  contentY: number;
}

export interface GraphBracketLayoutNode {
  node: GraphNode;
  lane: GraphBracketLaneId;
  x: number;
  y: number;
  width: number;
  height: number;
  centerY: number;
}

export interface GraphBracketLayoutRound {
  lane: GraphBracketLaneId;
  round: number;
  x: number;
  y: number;
  width: number;
}

export interface GraphBracketLayoutEdge {
  from: GraphBracketLayoutNode;
  to: GraphBracketLayoutNode;
  result: 'winner' | 'loser';
  path: string;
}

export interface GraphBracketDropLink {
  fromNodeId: string;
  fromResult: 'winner' | 'loser';
  toNodeId: string;
  fromLane: GraphBracketLaneId;
  toLane: GraphBracketLaneId;
}

export interface GraphBracketDropLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  links: GraphBracketDropLink[];
}

export interface GraphBracketLayout {
  width: number;
  height: number;
  nodes: GraphBracketLayoutNode[];
  rounds: GraphBracketLayoutRound[];
  lanes: GraphBracketLane[];
  edges: GraphBracketLayoutEdge[];
  finalEdges: GraphBracketLayoutEdge[];
  dropLinks: GraphBracketDropLayout | null;
}

const LANE_ORDER: GraphBracketLaneId[] = ['upper', 'custom', 'lower'];

function laneForNode(node: GraphNode): GraphBracketLaneId {
  if (node.side === 'upper') return 'upper';
  if (node.side === 'lower') return 'lower';
  if (node.side === 'final' || node.side === 'reset') return 'final';
  return 'custom';
}

function edgePath(from: GraphBracketLayoutNode, to: GraphBracketLayoutNode): string {
  const startX = from.x + from.width;
  const endX = to.x;
  const midX = startX + Math.max(18, (endX - startX) / 2);
  return `M ${startX} ${from.centerY} H ${midX} V ${to.centerY} H ${endX}`;
}

/**
 * Lay out a match graph as a lane-based double-elimination bracket.
 *
 * Upper, lower, and custom nodes live in separate horizontal bands. Matches
 * inside one band use normal bracket connectors. Long cross-band routes are
 * returned as drop links for a compact mapping note instead of being drawn
 * across unrelated match cards.
 */
export function buildGraphBracketLayout(graph: MatchGraph): GraphBracketLayout {
  const laneById = new Map<string, GraphBracketLaneId>();
  for (const node of graph.nodes) laneById.set(node.id, laneForNode(node));

  const dropLinkMap = new Map<string, GraphBracketDropLink>();
  for (const node of graph.nodes) {
    for (const source of [node.a, node.b]) {
      if (!('node' in source)) continue;
      const fromLane = laneById.get(source.node);
      const toLane = laneById.get(node.id);
      if (!fromLane || !toLane || fromLane === toLane || toLane === 'final') continue;
      const key = `${source.node}:${source.result}->${node.id}`;
      if (!dropLinkMap.has(key)) {
        dropLinkMap.set(key, {
          fromNodeId: source.node,
          fromResult: source.result,
          toNodeId: node.id,
          fromLane,
          toLane,
        });
      }
    }
  }
  const crossLinks = Array.from(dropLinkMap.values());
  const activeLanes = LANE_ORDER.filter(lane => graph.nodes.some(node => laneForNode(node) === lane));
  const indexed = graph.nodes.map((node, index) => ({ node, index }));
  const positioned = new Map<string, GraphBracketLayoutNode>();
  const laneRounds = new Map<GraphBracketLaneId, GraphBracketLayoutRound[]>();
  const laneHeights = new Map<GraphBracketLaneId, number>();

  for (const lane of activeLanes) {
    const nodes = indexed.filter(entry => laneForNode(entry.node) === lane);
    const rounds = Array.from(new Set(nodes.map(entry => entry.node.round))).sort((a, b) => a - b);
    const relative = new Map<string, GraphBracketLayoutNode>();
    let maxBottom = GRAPH_BRACKET_NODE_HEIGHT;

    for (const [column, round] of rounds.entries()) {
      const roundEntries = nodes.filter(entry => entry.node.round === round);
      const entries = roundEntries
        .map((entry, rowIndex) => {
          const sourceCenters = [entry.node.a, entry.node.b].flatMap(source => {
            if (!('node' in source)) return [];
            const sourceLayout = relative.get(source.node);
            return sourceLayout ? [sourceLayout.centerY] : [];
          });
          const fallbackCenter = (column === 0 ? rowIndex : 0)
            * (GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP)
            + GRAPH_BRACKET_NODE_HEIGHT / 2;
          const desiredCenter = sourceCenters.length
            ? sourceCenters.reduce((sum, center) => sum + center, 0) / sourceCenters.length
            : fallbackCenter;
          return { ...entry, desiredCenter };
        })
        .sort((a, b) => a.desiredCenter - b.desiredCenter || a.index - b.index);

      let cursor = 0;
      for (const entry of entries) {
        const y = Math.max(cursor, entry.desiredCenter - GRAPH_BRACKET_NODE_HEIGHT / 2);
        const layout: GraphBracketLayoutNode = {
          node: entry.node,
          lane,
          x: column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
          y,
          width: GRAPH_BRACKET_NODE_WIDTH,
          height: GRAPH_BRACKET_NODE_HEIGHT,
          centerY: y + GRAPH_BRACKET_NODE_HEIGHT / 2,
        };
        relative.set(entry.node.id, layout);
        positioned.set(entry.node.id, layout);
        cursor = y + GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP;
        maxBottom = Math.max(maxBottom, y + GRAPH_BRACKET_NODE_HEIGHT);
      }
    }

    laneHeights.set(lane, maxBottom);
    laneRounds.set(lane, rounds.map((round, column) => ({
      lane,
      round,
      x: GRAPH_BRACKET_LABEL_WIDTH + column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
      y: 0,
      width: GRAPH_BRACKET_NODE_WIDTH,
    })));
  }

  const dropRows = crossLinks.length > 0 ? Math.ceil(crossLinks.length / 4) : 0;
  const dropHeight = dropRows > 0
    ? GRAPH_BRACKET_DROP_ROW_HEIGHT * dropRows + 58
    : 0;
  const lanes: GraphBracketLane[] = [];
  const rounds: GraphBracketLayoutRound[] = [];
  let top = GRAPH_BRACKET_PADDING;
  let dropLayout: GraphBracketDropLayout | null = null;
  const dropAfterLane = activeLanes.length > 1 ? activeLanes[0] : activeLanes[0];

  for (const [index, laneId] of activeLanes.entries()) {
    const height = laneHeights.get(laneId) ?? GRAPH_BRACKET_NODE_HEIGHT;
    const lane: GraphBracketLane = {
      id: laneId,
      x: GRAPH_BRACKET_PADDING,
      y: top,
      width: 0,
      height: GRAPH_BRACKET_HEADER_HEIGHT + height,
      headerY: top,
      contentY: top + GRAPH_BRACKET_HEADER_HEIGHT,
    };
    const roundEntries = laneRounds.get(laneId) ?? [];
    const maxRoundRight = roundEntries.length > 0
      ? roundEntries[roundEntries.length - 1].x + GRAPH_BRACKET_NODE_WIDTH
      : GRAPH_BRACKET_NODE_WIDTH;
    lane.width = maxRoundRight + GRAPH_BRACKET_PADDING;
    lanes.push(lane);
    for (const round of roundEntries) {
      rounds.push({
        ...round,
        x: lane.x + round.x,
        y: lane.headerY,
      });
    }
    for (const [id, node] of positioned) {
      if (node.lane !== laneId) continue;
      positioned.set(id, {
        ...node,
        x: lane.x + GRAPH_BRACKET_LABEL_WIDTH + node.x,
        y: lane.contentY + node.y,
        centerY: lane.contentY + node.centerY,
      });
    }
    top = lane.y + lane.height + GRAPH_BRACKET_LANE_GAP;

    if (crossLinks.length > 0 && laneId === dropAfterLane) {
      const availableWidth = Math.max(
        GRAPH_BRACKET_NODE_WIDTH * 2,
        Math.max(...activeLanes.map(id => {
          const entries = laneRounds.get(id) ?? [];
          return entries.length > 0
            ? GRAPH_BRACKET_LABEL_WIDTH + entries.length * GRAPH_BRACKET_NODE_WIDTH
              + (entries.length - 1) * GRAPH_BRACKET_COLUMN_GAP
            : GRAPH_BRACKET_NODE_WIDTH;
        })),
      );
      dropLayout = {
        x: lane.x,
        y: top,
        width: availableWidth,
        height: dropHeight,
        links: crossLinks,
      };
      top += dropHeight + GRAPH_BRACKET_LANE_GAP;
    }
    if (index === activeLanes.length - 1 && crossLinks.length > 0 && !dropLayout) {
      dropLayout = {
        x: lane.x,
        y: top,
        width: Math.max(GRAPH_BRACKET_NODE_WIDTH * 2, lane.width - GRAPH_BRACKET_PADDING),
        height: dropHeight,
        links: crossLinks,
      };
      top += dropHeight + GRAPH_BRACKET_LANE_GAP;
    }
  }

  const finalNodes = indexed.filter(entry => laneForNode(entry.node) === 'final');
  const finalRounds = Array.from(new Set(finalNodes.map(entry => entry.node.round))).sort((a, b) => a - b);
  const nonFinalNodes = Array.from(positioned.values()).filter(node => node.lane !== 'final');
  const maxLaneRight = nonFinalNodes.length > 0
    ? Math.max(...nonFinalNodes.map(node => node.x + node.width))
    : GRAPH_BRACKET_PADDING;
  const finalX = maxLaneRight + GRAPH_BRACKET_COLUMN_GAP;
  const contentTop = lanes.length > 0 ? lanes[0].contentY : GRAPH_BRACKET_PADDING;
  const contentBottom = lanes.length > 0
    ? Math.max(...lanes.map(lane => lane.y + lane.height))
    : GRAPH_BRACKET_PADDING + GRAPH_BRACKET_NODE_HEIGHT;
  const finalCenterY = (contentTop + contentBottom) / 2;
  let maxFinalRight = finalX;

  for (const [column, round] of finalRounds.entries()) {
    const nodes = finalNodes.filter(entry => entry.node.round === round);
    nodes.forEach((entry, row) => {
      const x = finalX + column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP);
      const y = Math.max(
        GRAPH_BRACKET_PADDING,
        finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2 + row * (GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP),
      );
      const layout: GraphBracketLayoutNode = {
        node: entry.node,
        lane: 'final',
        x,
        y,
        width: GRAPH_BRACKET_NODE_WIDTH,
        height: GRAPH_BRACKET_NODE_HEIGHT,
        centerY: y + GRAPH_BRACKET_NODE_HEIGHT / 2,
      };
      positioned.set(entry.node.id, layout);
      maxFinalRight = Math.max(maxFinalRight, x + GRAPH_BRACKET_NODE_WIDTH);
    });
    const x = finalX + column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP);
    rounds.push({
      lane: 'final',
      round,
      x,
      y: Math.max(GRAPH_BRACKET_PADDING, finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2 - GRAPH_BRACKET_HEADER_HEIGHT),
      width: GRAPH_BRACKET_NODE_WIDTH,
    });
  }

  if (finalNodes.length > 0) {
    lanes.push({
      id: 'final',
      x: finalX,
      y: Math.max(GRAPH_BRACKET_PADDING, finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2),
      width: maxFinalRight - finalX,
      height: GRAPH_BRACKET_NODE_HEIGHT,
      headerY: Math.max(GRAPH_BRACKET_PADDING, finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2 - GRAPH_BRACKET_HEADER_HEIGHT),
      contentY: Math.max(GRAPH_BRACKET_PADDING, finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2),
    });
  }

  const nodes = Array.from(positioned.values()).sort((a, b) =>
    LANE_ORDER.concat('final').indexOf(a.lane) - LANE_ORDER.concat('final').indexOf(b.lane)
    || a.x - b.x
    || a.y - b.y,
  );
  const edges: GraphBracketLayoutEdge[] = [];
  const finalEdges: GraphBracketLayoutEdge[] = [];
  for (const node of graph.nodes) {
    const to = positioned.get(node.id);
    if (!to) continue;
    for (const source of [node.a, node.b]) {
      if (!('node' in source)) continue;
      const from = positioned.get(source.node);
      if (!from) continue;
      const edge = { from, to, result: source.result, path: edgePath(from, to) };
      if (to.lane === 'final') finalEdges.push(edge);
      else if (from.lane === to.lane) edges.push(edge);
    }
  }

  const height = Math.max(
    GRAPH_BRACKET_PADDING * 2,
    top + GRAPH_BRACKET_PADDING,
    ...nodes.map(node => node.y + node.height + GRAPH_BRACKET_PADDING),
  );
  const width = Math.max(
    GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_PADDING * 2,
    maxFinalRight + GRAPH_BRACKET_PADDING,
    dropLayout ? dropLayout.x + dropLayout.width + GRAPH_BRACKET_PADDING : 0,
    ...lanes.map(lane => lane.x + lane.width + GRAPH_BRACKET_PADDING),
  );

  return {
    width,
    height,
    nodes,
    rounds,
    lanes,
    edges,
    finalEdges,
    dropLinks: dropLayout,
  };
}
