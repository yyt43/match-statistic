import type { GraphNode, MatchGraph } from '../types';

export const GRAPH_BRACKET_NODE_WIDTH = 224;
export const GRAPH_BRACKET_NODE_HEIGHT = 112;
export const GRAPH_BRACKET_COLUMN_GAP = 72;
export const GRAPH_BRACKET_ROW_GAP = 24;
export const GRAPH_BRACKET_PADDING = 24;
export const GRAPH_BRACKET_HEADER_HEIGHT = 34;

export interface GraphBracketLayoutNode {
  node: GraphNode;
  x: number;
  y: number;
  width: number;
  height: number;
  centerY: number;
}

export interface GraphBracketLayoutRound {
  round: number;
  x: number;
  width: number;
}

export interface GraphBracketLayoutEdge {
  from: GraphBracketLayoutNode;
  to: GraphBracketLayoutNode;
  result: 'winner' | 'loser';
  path: string;
}

export interface GraphBracketLayout {
  width: number;
  height: number;
  nodes: GraphBracketLayoutNode[];
  rounds: GraphBracketLayoutRound[];
  edges: GraphBracketLayoutEdge[];
}

/**
 * Lay out a match graph as a left-to-right elimination bracket.
 *
 * Each round is a column, and later matches are vertically aligned to the
 * average center of their source matches. That is enough to preserve the
 * familiar single-elimination tree shape while still supporting double
 * elimination, the S4 graph and arbitrary custom graphs.
 */
export function buildGraphBracketLayout(graph: MatchGraph): GraphBracketLayout {
  const indexed = graph.nodes.map((node, index) => ({ node, index }));
  const roundNumbers = Array.from(new Set(graph.nodes.map(node => node.round))).sort((a, b) => a - b);
  const positions = new Map<string, GraphBracketLayoutNode>();
  const rounds = roundNumbers.map((round, index) => ({
    round,
    x: GRAPH_BRACKET_PADDING + index * (GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_COLUMN_GAP),
    width: GRAPH_BRACKET_NODE_WIDTH,
  }));

  for (const [column, round] of roundNumbers.entries()) {
    const entries = indexed
      .filter(entry => entry.node.round === round)
      .map(entry => {
        const sourceCenters = [entry.node.a, entry.node.b]
          .flatMap(source => {
            if (!('node' in source)) return [];
            const sourceLayout = positions.get(source.node);
            return sourceLayout ? [sourceLayout.centerY] : [];
          });
        const fallbackCenter = GRAPH_BRACKET_PADDING
          + entry.index * (GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP)
          + GRAPH_BRACKET_NODE_HEIGHT / 2;
        const desiredCenter = sourceCenters.length
          ? sourceCenters.reduce((sum, center) => sum + center, 0) / sourceCenters.length
          : column === 0 ? fallbackCenter : GRAPH_BRACKET_PADDING + GRAPH_BRACKET_NODE_HEIGHT / 2;
        return { ...entry, desiredCenter };
      })
      .sort((a, b) => a.desiredCenter - b.desiredCenter || a.index - b.index);

    let cursor = GRAPH_BRACKET_PADDING;
    for (const entry of entries) {
      const y = Math.max(cursor, entry.desiredCenter - GRAPH_BRACKET_NODE_HEIGHT / 2);
      const layout: GraphBracketLayoutNode = {
        node: entry.node,
        x: rounds[column].x,
        y,
        width: GRAPH_BRACKET_NODE_WIDTH,
        height: GRAPH_BRACKET_NODE_HEIGHT,
        centerY: y + GRAPH_BRACKET_NODE_HEIGHT / 2,
      };
      positions.set(entry.node.id, layout);
      cursor = y + GRAPH_BRACKET_NODE_HEIGHT + GRAPH_BRACKET_ROW_GAP;
    }
  }

  const nodes = Array.from(positions.values()).sort((a, b) =>
    a.x - b.x || a.y - b.y || a.node.id.localeCompare(b.node.id)
  );
  const edges: GraphBracketLayoutEdge[] = [];
  for (const node of graph.nodes) {
    for (const source of [node.a, node.b]) {
      if (!('node' in source)) continue;
      const from = positions.get(source.node);
      const to = positions.get(node.id);
      if (!from || !to) continue;
      const startX = from.x + from.width;
      const endX = to.x;
      const midX = startX + Math.max(18, (endX - startX) / 2);
      edges.push({
        from,
        to,
        result: source.result,
        path: `M ${startX} ${from.centerY} H ${midX} V ${to.centerY} H ${endX}`,
      });
    }
  }

  const height = Math.max(
    GRAPH_BRACKET_PADDING * 2,
    ...nodes.map(node => node.y + node.height + GRAPH_BRACKET_PADDING),
  );
  const width = Math.max(
    GRAPH_BRACKET_NODE_WIDTH + GRAPH_BRACKET_PADDING * 2,
    ...rounds.map(round => round.x + round.width + GRAPH_BRACKET_PADDING),
  );
  return { width, height, nodes, rounds, edges };
}
