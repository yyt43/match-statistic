import type { GraphNode, MatchGraph } from '../types';

export const GRAPH_BRACKET_NODE_WIDTH = 236;
export const GRAPH_BRACKET_NODE_HEIGHT = 160;
export const GRAPH_BRACKET_COLUMN_GAP = 52;
export const GRAPH_BRACKET_ROW_GAP = 18;
export const GRAPH_BRACKET_LANE_GAP = 24;
export const GRAPH_BRACKET_REGION_GAP = 30;
export const GRAPH_BRACKET_MAX_ROWS_PER_REGION = 8;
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
  region: number;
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
  kind: 'drop' | 'region';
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

interface RegionLayout {
  nodes: GraphBracketLayoutNode[];
  rounds: Array<{ round: number; x: number }>;
  width: number;
  height: number;
}

function layoutRegion(
  lane: GraphBracketLaneId,
  region: number,
  entries: Array<{ node: GraphNode; index: number }>,
  regionByNode: Map<string, number>,
): RegionLayout {
  const rounds = Array.from(new Set(entries.map(entry => entry.node.round))).sort((a, b) => a - b);
  const relative = new Map<string, GraphBracketLayoutNode>();
  let maxBottom = GRAPH_BRACKET_NODE_HEIGHT;

  for (const [column, round] of rounds.entries()) {
    const roundEntries = entries
      .filter(entry => entry.node.round === round)
      .sort((a, b) => a.index - b.index);
    const desired = roundEntries
      .map((entry, rowIndex) => {
        const sourceCenters = [entry.node.a, entry.node.b].flatMap(source => {
          if (!('node' in source)) return [];
          if (regionByNode.get(source.node) !== region) return [];
          const sourceLayout = relative.get(source.node);
          return sourceLayout ? [sourceLayout.centerY] : [];
        });
        const fallbackCenter = (column === 0 ? rowIndex : 0)
          * (GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP)
          + GRAPH_BRACKET_NODE_HEIGHT / 2;
        return {
          ...entry,
          desiredCenter: sourceCenters.length
            ? sourceCenters.reduce((sum, center) => sum + center, 0) / sourceCenters.length
            : fallbackCenter,
        };
      })
      .sort((a, b) => a.desiredCenter - b.desiredCenter || a.index - b.index);

    let cursor = 0;
    for (const entry of desired) {
      const y = Math.max(cursor, entry.desiredCenter - GRAPH_BRACKET_NODE_HEIGHT / 2);
      const layout: GraphBracketLayoutNode = {
        node: entry.node,
        lane,
        region,
        x: column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
        y,
        width: GRAPH_BRACKET_NODE_WIDTH,
        height: GRAPH_BRACKET_NODE_HEIGHT,
        centerY: y + GRAPH_BRACKET_NODE_HEIGHT / 2,
      };
      relative.set(entry.node.id, layout);
      cursor = y + GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP;
      maxBottom = Math.max(maxBottom, y + GRAPH_BRACKET_NODE_HEIGHT);
    }
  }

  const columnCount = Math.max(1, rounds.length);
  return {
    nodes: Array.from(relative.values()),
    rounds: rounds.map((round, column) => ({
      round,
      x: column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
    })),
    width: columnCount * GRAPH_BRACKET_NODE_WIDTH
      + Math.max(0, columnCount - 1) * GRAPH_BRACKET_COLUMN_GAP,
    height: maxBottom,
  };
}

/**
 * Lay out a match graph as a lane-based double-elimination bracket.
 *
 * Large lanes are split into compact regions of at most eight first-round
 * matches and those regions are placed side by side. This keeps 32/64-player
 * brackets landscape instead of producing a very tall, narrow image.
 */
export function buildGraphBracketLayout(graph: MatchGraph): GraphBracketLayout {
  const indexed = graph.nodes.map((node, index) => ({ node, index }));
  const laneByNode = new Map<string, GraphBracketLaneId>();
  for (const node of graph.nodes) laneByNode.set(node.id, laneForNode(node));

  const regionByNode = new Map<string, number>();
  const regionInfo = new Map<GraphBracketLaneId, { count: number; hasCross: boolean }>();
  const activeLanes = LANE_ORDER.filter(lane => graph.nodes.some(node => laneForNode(node) === lane));

  for (const lane of activeLanes) {
    const laneNodes = indexed.filter(entry => laneForNode(entry.node) === lane);
    const rounds = Array.from(new Set(laneNodes.map(entry => entry.node.round))).sort((a, b) => a - b);
    const firstRoundNodes = laneNodes
      .filter(entry => entry.node.round === rounds[0])
      .sort((a, b) => a.index - b.index);
    const count = Math.max(1, Math.ceil(firstRoundNodes.length / GRAPH_BRACKET_MAX_ROWS_PER_REGION));
    firstRoundNodes.forEach((entry, index) => {
      regionByNode.set(entry.node.id, Math.floor(index / GRAPH_BRACKET_MAX_ROWS_PER_REGION));
    });
    let hasCross = false;
    for (const round of rounds.slice(1)) {
      const entries = laneNodes
        .filter(entry => entry.node.round === round)
        .sort((a, b) => a.index - b.index);
      for (const entry of entries) {
        const sourceRegions = Array.from(new Set(
          [entry.node.a, entry.node.b].flatMap(source => {
            if (!('node' in source) || laneByNode.get(source.node) !== lane) return [];
            const sourceRegion = regionByNode.get(source.node);
            return sourceRegion === undefined ? [] : [sourceRegion];
          }),
        ));
        let region: number;
        if (sourceRegions.length === 1) {
          region = sourceRegions[0];
        } else if (sourceRegions.length > 1) {
          region = count;
          hasCross = true;
        } else {
          region = 0;
        }
        if (region === count) hasCross = true;
        regionByNode.set(entry.node.id, region);
      }
    }
    regionInfo.set(lane, { count, hasCross });
  }

  const linkMap = new Map<string, GraphBracketDropLink>();
  for (const node of graph.nodes) {
    const toLane = laneByNode.get(node.id)!;
    const toRegion = regionByNode.get(node.id);
    if (toLane === 'final') continue;
    for (const source of [node.a, node.b]) {
      if (!('node' in source)) continue;
      const fromLane = laneByNode.get(source.node);
      if (!fromLane || fromLane === 'final') continue;
      const fromRegion = regionByNode.get(source.node);
      const sameLane = fromLane === toLane;
      const sameRegion = sameLane && fromRegion === toRegion && fromRegion !== undefined;
      if (sameRegion) continue;
      const kind = sameLane ? 'region' : 'drop';
      const key = `${source.node}:${source.result}->${node.id}`;
      if (!linkMap.has(key)) {
        linkMap.set(key, {
          fromNodeId: source.node,
          fromResult: source.result,
          toNodeId: node.id,
          fromLane,
          toLane,
          kind,
        });
      }
    }
  }
  const mappingLinks = Array.from(linkMap.values());

  const lanePlans = new Map<GraphBracketLaneId, {
    width: number;
    height: number;
    regions: Array<{ x: number; layout: RegionLayout }>;
  }>();
  for (const lane of activeLanes) {
    const info = regionInfo.get(lane)!;
    const laneEntries = indexed.filter(entry => laneForNode(entry.node) === lane);
    const regularRegions = Array.from({ length: info.count }, (_, region) => ({
      region,
      layout: layoutRegion(
        lane,
        region,
        laneEntries.filter(entry => regionByNode.get(entry.node.id) === region),
        regionByNode,
      ),
    }));
    const regularWidth = Math.max(...regularRegions.map(item => item.layout.width));
    const regions: Array<{ x: number; layout: RegionLayout }> = [];
    let cursorX = GRAPH_BRACKET_LABEL_WIDTH;
    regularRegions.forEach((item, index) => {
      regions.push({ x: cursorX, layout: item.layout });
      cursorX += regularWidth + (index === regularRegions.length - 1 && !info.hasCross ? 0 : GRAPH_BRACKET_REGION_GAP);
    });
    if (info.hasCross) {
      const crossEntries = laneEntries.filter(entry => regionByNode.get(entry.node.id) === info.count);
      const crossLayout = layoutRegion(lane, info.count, crossEntries, regionByNode);
      regions.push({ x: cursorX, layout: crossLayout });
      cursorX += crossLayout.width;
    }
    lanePlans.set(lane, {
      width: cursorX + GRAPH_BRACKET_PADDING,
      height: Math.max(GRAPH_BRACKET_NODE_HEIGHT, ...regions.map(item => item.layout.height)),
      regions,
    });
  }

  const dropRows = mappingLinks.length > 0 ? Math.ceil(mappingLinks.length / 4) : 0;
  const dropHeight = dropRows > 0 ? GRAPH_BRACKET_DROP_ROW_HEIGHT * dropRows + 58 : 0;
  const lanes: GraphBracketLane[] = [];
  const rounds: GraphBracketLayoutRound[] = [];
  const positioned = new Map<string, GraphBracketLayoutNode>();
  let top = GRAPH_BRACKET_PADDING;
  let dropLayout: GraphBracketDropLayout | null = null;
  const maxLaneWidth = Math.max(...Array.from(lanePlans.values()).map(plan => plan.width));
  const notesLanePlan = lanePlans.get(activeLanes[0]);
  const notesContentRight = (notesLanePlan?.width ?? maxLaneWidth) - GRAPH_BRACKET_PADDING;
  const notesGap = 16;
  const minimumNotesWidth = 560;
  let laneTotalWidth = maxLaneWidth;
  if (mappingLinks.length > 0) {
    const available = laneTotalWidth - notesContentRight - notesGap - GRAPH_BRACKET_PADDING;
    if (available < minimumNotesWidth) {
      laneTotalWidth = notesContentRight + notesGap + minimumNotesWidth + GRAPH_BRACKET_PADDING;
    }
  }
  const notesWidth = mappingLinks.length > 0
    ? Math.min(1100, laneTotalWidth - notesContentRight - notesGap - GRAPH_BRACKET_PADDING)
    : 0;

  for (const [index, laneId] of activeLanes.entries()) {
    const plan = lanePlans.get(laneId)!;
    const laneContentHeight = Math.max(
      plan.height,
      index === 0 && mappingLinks.length > 0 ? dropHeight + 20 : plan.height,
    );
    const lane: GraphBracketLane = {
      id: laneId,
      x: GRAPH_BRACKET_PADDING,
      y: top,
      width: laneTotalWidth,
      height: GRAPH_BRACKET_HEADER_HEIGHT + laneContentHeight,
      headerY: top,
      contentY: top + GRAPH_BRACKET_HEADER_HEIGHT,
    };
    lanes.push(lane);
    for (const region of plan.regions) {
      for (const round of region.layout.rounds) {
        rounds.push({
          lane: laneId,
          round: round.round,
          x: lane.x + region.x + round.x,
          y: lane.headerY,
          width: GRAPH_BRACKET_NODE_WIDTH,
        });
      }
      for (const node of region.layout.nodes) {
        positioned.set(node.node.id, {
          ...node,
          x: lane.x + region.x + node.x,
          y: lane.contentY + node.y,
          centerY: lane.contentY + node.centerY,
        });
      }
    }
    top = lane.y + lane.height + GRAPH_BRACKET_LANE_GAP;
    if (mappingLinks.length > 0 && index === 0) {
      dropLayout = {
        x: lane.x + notesContentRight + notesGap,
        y: lane.contentY + 10,
        width: notesWidth,
        height: dropHeight,
        links: mappingLinks,
      };
    }
  }

  const finalEntries = indexed
    .filter(entry => laneForNode(entry.node) === 'final')
    .sort((a, b) => a.node.round - b.node.round || a.index - b.index);
  const finalRounds = Array.from(new Set(finalEntries.map(entry => entry.node.round))).sort((a, b) => a - b);
  const maxLaneRight = Math.max(
    GRAPH_BRACKET_PADDING,
    ...Array.from(positioned.values()).map(node => node.x + node.width),
    dropLayout ? dropLayout.x + dropLayout.width : 0,
  );
  const finalX = maxLaneRight + GRAPH_BRACKET_COLUMN_GAP;
  const contentTop = lanes.length > 0 ? lanes[0].contentY : GRAPH_BRACKET_PADDING;
  const contentBottom = lanes.length > 0
    ? Math.max(...lanes.map(lane => lane.y + lane.height))
    : GRAPH_BRACKET_PADDING + GRAPH_BRACKET_NODE_HEIGHT;
  const finalCenterY = (contentTop + contentBottom) / 2;
  let maxFinalRight = finalX;

  for (const [column, round] of finalRounds.entries()) {
    const entries = finalEntries.filter(entry => entry.node.round === round);
    entries.forEach((entry, row) => {
      const x = finalX + column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP);
      const y = Math.max(
        GRAPH_BRACKET_PADDING,
        finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2
          + row * (GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP),
      );
      positioned.set(entry.node.id, {
        node: entry.node,
        lane: 'final',
        region: 0,
        x,
        y,
        width: GRAPH_BRACKET_NODE_WIDTH,
        height: GRAPH_BRACKET_NODE_HEIGHT,
        centerY: y + GRAPH_BRACKET_NODE_HEIGHT / 2,
      });
      maxFinalRight = Math.max(maxFinalRight, x + GRAPH_BRACKET_NODE_WIDTH);
    });
    rounds.push({
      lane: 'final',
      round,
      x: finalX + column * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
      y: Math.max(GRAPH_BRACKET_PADDING, finalCenterY - GRAPH_BRACKET_NODE_HEIGHT / 2 - GRAPH_BRACKET_HEADER_HEIGHT),
      width: GRAPH_BRACKET_NODE_WIDTH,
    });
  }

  if (finalEntries.length > 0) {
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
      else if (from.lane === to.lane && from.region === to.region) edges.push(edge);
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
