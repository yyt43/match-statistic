import { describe, expect, it } from 'vitest';
import {
  applyGraphLaneRoundGameTypes,
  createStandardDoubleGraph,
  getGraphLaneGameTypes,
  generateDouble,
  resolveGraph,
  validateGraph,
} from './matchGraph';
import type { Player, TournamentGroup } from '../types';
const player=(id:string):Player=>({id,name:id,points:0,wins:0,losses:0,totalGames:0,wonGames:0,winRate:0,opponentWinRate:0,opponentOpponentWinRate:0,gameWinRate:0,opponentGameWinRate:0,playedAgainst:[]});
describe('matchGraph', () => {
  it.each([[3, 4], [4, 6], [5, 8], [6, 10], [7, 12], [8, 14], [16, 30]])('generates a valid deterministic graph for %i slots', (size, count) => {
    const first = generateDouble(size);
    const second = generateDouble(size);
    expect(validateGraph(first)).toEqual([]);
    expect(first.nodes).toHaveLength(count);
    expect(second).toEqual(first);
  });

  it('validates reset and advantage final modes', () => {
    const graph = generateDouble(4);
    const final = graph.nodes.at(-1)!;
    graph.finalMode = 'advantage';
    graph.advantage = 1;
    expect(validateGraph(graph)).toEqual([]);
    graph.finalMode = 'reset';
    graph.nodes.push({ id: 'R1', side: 'reset', a: { node: final.id, result: 'winner' }, b: { node: final.id, result: 'loser' }, round: final.round + 1, gameType: 'bo3' });
    expect(validateGraph(graph)).toEqual([]);
    graph.advantage = 2;
    graph.finalMode = 'advantage';
    expect(validateGraph(graph)).toContain('非重置模式不能包含重置场');
  });

  it('keeps the published eight-player edge table stable', () => {
    const edge = (source: { slot: number } | { node: string; result: string }) =>
      'slot' in source ? 'S' + source.slot : source.node + (source.result === 'winner' ? '+' : '-');
    expect(generateDouble(8).nodes.map(n => n.id + ':' + edge(n.a) + '/' + edge(n.b))).toEqual([
      'G1:S0/S1', 'G2:S2/S3', 'G3:S4/S5', 'G4:S6/S7',
      'G5:G1+/G2+', 'G6:G3+/G4+', 'G7:G1-/G2-', 'G8:G3-/G4-',
      'G9:G7+/G6-', 'G10:G8+/G5-', 'G11:G5+/G6+', 'G12:G9+/G10+',
      'G13:G12+/G11-', 'G14:G11+/G13+',
    ]);
  });

  it('resolves ready matches and byes', () => {
    const g = generateDouble(4);
    const group: TournamentGroup = { id: 'g', name: 'g', currentRound: 0, totalRounds: 0, status: 'in_progress', pairingType: 'double_elimination', gameType: 'bo3', players: ['a', 'b', 'c', 'd'].map(player), matches: [], createdAt: '', graph: g, graphSlots: ['a', 'b', 'c', 'd'] };
    const out = resolveGraph(group);
    expect(out.matches.length).toBeGreaterThan(0);
    expect(out.matches.every(m => m.bracketNodeId)).toBe(true);
  });

  it('creates the reset final after the lower finalist wins the original final', () => {
    const final = { id: 'F', side: 'final' as const, a: { slot: 0 }, b: { slot: 1 }, round: 1, gameType: 'bo3' as const, winnerRank: 1, loserRank: 2 };
    const graph = {
      size: 2,
      nodes: [final, {
        id: 'R1', side: 'reset' as const, a: { node: final.id, result: 'winner' as const },
        b: { node: final.id, result: 'loser' as const }, round: 2,
        gameType: 'bo3' as const, winnerRank: 1, loserRank: 2,
      }],
      finalMode: 'reset' as const,
    };
    const group: TournamentGroup = {
      id: 'g', name: 'g', currentRound: 0, totalRounds: 0, status: 'in_progress',
      pairingType: 'double_elimination', gameType: 'bo3', players: ['a', 'b'].map(player),
      matches: [], createdAt: '', graph, graphSlots: ['a', 'b'],
    };
    const initial = resolveGraph(group);
    const finalMatch = initial.matches.find(match => match.bracketNodeId === final.id)!;
    const lowerWinner = finalMatch.player2Id;
    const lowerWin = {
      ...finalMatch, result: 'player2' as const, player1Games: 0, player2Games: 2,
    };
    const afterFinal = resolveGraph({ ...initial, matches: initial.matches.map(match =>
      match.bracketNodeId === final.id ? lowerWin : match
    ) });
    expect(afterFinal.matches.find(match => match.bracketNodeId === 'R1')).toMatchObject({
      player1Id: lowerWinner,
      result: 'pending',
    });
  });

  it('rejects malformed unknown data', () => {
    expect(validateGraph({ size: 4, nodes: [null] } as unknown as ReturnType<typeof generateDouble>).length).toBeGreaterThan(0);
  });

  it('rebuilds a standard double-elimination graph while keeping final rules and round lengths', () => {
    let previous = createStandardDoubleGraph(4, 'bo3');
    previous = applyGraphLaneRoundGameTypes(previous, 'upper', ['bo1', 'bo5'], 'bo3');
    previous = applyGraphLaneRoundGameTypes(previous, 'lower', ['bo3', 'bo7'], 'bo3');
    previous = applyGraphLaneRoundGameTypes(previous, 'final', ['bo7'], 'bo3');
    previous.finalMode = 'advantage';
    previous.advantage = 1;
    const rebuilt = createStandardDoubleGraph(9, 'bo3', previous);

    expect(rebuilt.size).toBe(16);
    expect(rebuilt.finalMode).toBe('advantage');
    expect(rebuilt.advantage).toBe(1);
    expect(getGraphLaneGameTypes(rebuilt, 'upper').slice(0, 2)).toEqual(['bo1', 'bo5']);
    expect(getGraphLaneGameTypes(rebuilt, 'lower').slice(0, 2)).toEqual(['bo3', 'bo7']);
    expect(getGraphLaneGameTypes(rebuilt, 'final')).toEqual(['bo7']);
    expect(validateGraph(rebuilt)).toEqual([]);
  });

  it('updates winners and losers bracket round lengths independently', () => {
    const graph = createStandardDoubleGraph(8, 'bo3');
    const upperChanged = applyGraphLaneRoundGameTypes(graph, 'upper', ['bo1', 'bo5'], 'bo3');

    expect(getGraphLaneGameTypes(upperChanged, 'upper').slice(0, 2)).toEqual(['bo1', 'bo5']);
    expect(getGraphLaneGameTypes(upperChanged, 'lower')).toEqual(
      getGraphLaneGameTypes(graph, 'lower'),
    );
    expect(getGraphLaneGameTypes(upperChanged, 'final')).toEqual(
      getGraphLaneGameTypes(graph, 'final'),
    );
  });
});
