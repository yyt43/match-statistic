import { describe, expect, it } from 'vitest';
import { generateDouble } from './matchGraph';
import { buildGraphBracketLayout } from './graphBracketLayout';

describe('buildGraphBracketLayout', () => {
  it('places every graph match in a bracket column with source connectors', () => {
    const graph = generateDouble(8);
    const layout = buildGraphBracketLayout(graph);

    expect(layout.nodes).toHaveLength(graph.nodes.length);
    expect(layout.rounds.length).toBeGreaterThan(1);
    expect(layout.edges.length).toBe(
      graph.nodes.reduce((count, node) =>
        count + [node.a, node.b].filter(source => 'node' in source).length, 0),
    );
    for (const round of layout.rounds) {
      const nodes = layout.nodes.filter(node => node.node.round === round.round);
      expect(new Set(nodes.map(node => node.x))).toEqual(new Set([round.x]));
      for (let index = 1; index < nodes.length; index += 1) {
        expect(nodes[index].y).toBeGreaterThanOrEqual(nodes[index - 1].y + nodes[index - 1].height);
      }
    }
  });
});
