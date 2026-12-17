import { describe, expect, it } from 'vitest';
import { generateDouble } from './matchGraph';
import { buildGraphBracketLayout } from './graphBracketLayout';
import { createPoetryCupS4DraftStages } from './multiStage';

describe('buildGraphBracketLayout', () => {
  it('separates upper, lower, and final lanes and keeps cross-lane drops as notes', () => {
    const graph = generateDouble(8);
    const layout = buildGraphBracketLayout(graph);

    expect(layout.nodes).toHaveLength(graph.nodes.length);
    expect(layout.rounds.length).toBeGreaterThan(1);
    expect(new Set(layout.nodes.map(node => node.lane))).toEqual(
      new Set(['upper', 'lower', 'final']),
    );
    expect(layout.dropLinks?.links.length ?? 0).toBeGreaterThan(0);
    const upperLane = layout.lanes.find(lane => lane.id === 'upper')!;
    const lowerLane = layout.lanes.find(lane => lane.id === 'lower')!;
    expect(layout.dropLinks!.y).toBeGreaterThanOrEqual(upperLane.contentY);
    expect(layout.dropLinks!.y + layout.dropLinks!.height).toBeLessThanOrEqual(
      upperLane.y + upperLane.height,
    );
    expect(layout.dropLinks!.y + layout.dropLinks!.height).toBeLessThan(lowerLane.y);
    expect(layout.edges.every(edge => edge.from.lane === edge.to.lane)).toBe(true);
    expect(layout.finalEdges.every(edge => edge.to.lane === 'final')).toBe(true);
    expect(layout.edges.length + layout.finalEdges.length + (layout.dropLinks?.links.length ?? 0)).toBe(
      graph.nodes.reduce((count, node) =>
        count + [node.a, node.b].filter(source => 'node' in source).length, 0),
    );
    for (const lane of ['upper', 'lower', 'final'] as const) {
      const nodes = layout.nodes.filter(node => node.lane === lane);
      for (const x of new Set(nodes.map(node => node.x))) {
        const column = nodes.filter(node => node.x === x).sort((a, b) => a.y - b.y);
        for (let index = 1; index < column.length; index += 1) {
          expect(column[index].y).toBeGreaterThanOrEqual(
            column[index - 1].y + column[index - 1].height,
          );
        }
      }
    }
    for (const round of layout.rounds) {
      const nodes = layout.nodes.filter(node =>
        node.lane === round.lane && node.node.round === round.round && node.x === round.x
      );
      expect(nodes.length).toBeGreaterThan(0);
    }
  });

  it('matches the Poetry Cup S4 upper/lower/final structure without long drop lines', () => {
    const graph = createPoetryCupS4DraftStages().find(stage => stage.kind === 'double_elimination')!.graph!;
    const layout = buildGraphBracketLayout(graph);
    const laneIds = (lane: string) => layout.nodes
      .filter(node => node.lane === lane)
      .map(node => node.node.id)
      .sort();

    expect(laneIds('upper')).toEqual(['G1', 'G13', 'G14', 'G19', 'G2', 'G3', 'G4']);
    expect(laneIds('lower')).toEqual([
      'G10', 'G11', 'G12', 'G15', 'G16', 'G17', 'G18',
      'G20', 'G21', 'G5', 'G6', 'G7', 'G8', 'G9',
    ]);
    expect(laneIds('final')).toEqual(['G22']);
    expect(layout.dropLinks?.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromNodeId: 'G1', toNodeId: 'G9' }),
      expect.objectContaining({ fromNodeId: 'G4', toNodeId: 'G12' }),
      expect.objectContaining({ fromNodeId: 'G19', toNodeId: 'G21' }),
    ]));
    const final = layout.nodes.find(node => node.node.id === 'G22')!;
    const bracketNodes = layout.nodes.filter(node => node.node.id !== 'G22');
    expect(final.x).toBeGreaterThan(Math.max(...bracketNodes.map(node => node.x + node.width)));
  });

  it('wraps large double-elimination lanes into side-by-side regions for a landscape image', () => {
    const layout = buildGraphBracketLayout(generateDouble(64));

    expect(layout.width / layout.height).toBeGreaterThan(1.2);
    expect(layout.nodes.some(node => node.region > 0)).toBe(true);
    expect(layout.dropLinks?.links.some(link => link.kind === 'region')).toBe(true);
  });
});
