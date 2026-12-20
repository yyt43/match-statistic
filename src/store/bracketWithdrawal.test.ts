import { describe, expect, it } from 'vitest';
import { useTournamentStore } from './useTournamentStore';
import { createStandardDoubleGraph, getGraphRoundGameTypes, graphImpact, graphRanks } from '../utils/matchGraph';
import { getMatchGraphTableData, getRankingTableData } from '../utils/export/excelExport';
import { prepareImportedCompetitionTextWithNotices, serializeCompetitionBackup } from '../utils/import/competitionBackup';
import { bracketWithdrawal } from './bracketWithdrawal';
import { isFinalRoundScored } from './competitionState';

const state = useTournamentStore.getState;
const group = () => state().competition.groups[0];
const at = (id: string) => group().matches.find(m => m.bracketNodeId === id)!;
function start(kind: 'single_elimination' | 'double_elimination' | 'custom', count = 4) {
  state().initCompetition('退赛', 1, count, 3, 'bo3', kind === 'custom' ? 'double_elimination' : kind);
  if (kind !== 'single_elimination') {
    const competition = structuredClone(state().competition);
    const graph = createStandardDoubleGraph(4, 'bo3');
    competition.groups[0] = { ...competition.groups[0], pairingType: kind, graph, roundGameTypes: getGraphRoundGameTypes(graph, 'bo3'),
      totalRounds: Math.max(...graph.nodes.map(n => n.round)) };
    useTournamentStore.setState({ competition });
  }
  state().prepareStartBracket(0);
  state().confirmStartBracket(0);
}
describe.each(['double_elimination','custom'] as const)('%s special results', kind => {
  it('vacates both paths on double loss and never counts a bye as a loser', () => {
    start(kind);
    state().scoreGraph('G1', 0, 0);
    expect(at('G1').result).toBe('draw');
    expect(group().matches).toHaveLength(2);
    state().scoreGraph('G2', 2, 1);
    expect(at('G3')).toMatchObject({ isBye: true, player1Id: at('G2').player1Id });
    expect(at('G4')).toMatchObject({ isBye: true, player1Id: at('G2').player2Id });
    const restored = prepareImportedCompetitionTextWithNotices(serializeCompetitionBackup(state().competition)).competition;
    expect(restored.groups[0].matches).toEqual(group().matches);
    expect(getMatchGraphTableData(group()).rows[0][9]).toBe('双负');
    state().scoreGraph('G2', 0, 0, graphImpact(group(), 'G2'));
    expect(group().status).toBe('completed');
    expect(graphRanks(group()).size).toBe(0);
    expect(getRankingTableData(group()).rows.flat()).not.toContain('冠军');
  });
  it('distinguishes identical scores, protects downstream games and restores withdrawals', () => {
    start(kind);
    const id = at('G1').player2Id;
    state().scoreGraph('G1', 2, 0);
    state().scoreGraph('G2', 2, 0);
    state().scoreGraph('G1', 2, 0, [], true);
    expect(at('G1').preDrop).toBe(true);
    expect(at('G4').isBye).toBe(true);
    expect(group().players.find(p => p.id === id)?.dropped).toBe(true);
    state().scoreGraph('G3', 2, 0);
    state().togglePlayerDropped(id);
    expect(at('G1').preDrop).toBe(true);
    expect(bracketWithdrawal(group(), id)?.impact).toContain('G3');
    state().togglePlayerDropped(id, group());
    expect(at('G1').result).toBe('pending');
    expect(at('G2').result).toBe('player1');
    expect(at('G3')).toBeUndefined();
    state().togglePlayerDropped(id);
    expect(at('G1')).toMatchObject({ player1Games: 2, player2Games: 0, preDrop: true });
  });
  it('withdraws between matches without changing the last score', () => {
    start(kind);
    state().scoreGraph('G1', 2, 1);
    const won = at('G1').player1Id;
    state().togglePlayerDropped(won);
    state().scoreGraph('G2', 2, 1);
    expect(at('G1').player2Games).toBe(1);
    expect(at('G3').isBye).toBe(true);
    state().togglePlayerDropped(won);
    expect(at('G3').player1Id).toBe(won);
  });
});
it('keeps the right half of an eight-player single bracket intact after a vacant left half', () => {
  start('single_elimination', 8);
  const first = group().matches;
  first.forEach((m, i) => state().updateMatchResult(m.id, i < 2 ? 'draw' : 'player1', 2, 0));
  expect(at('r2-m0')).toBeUndefined();
  expect(at('r2-m1')).toMatchObject({ player1Id: first[2].player1Id, player2Id: first[3].player1Id });
  state().generateNextRound();
  state().togglePlayerDropped(first[3].player1Id);
  expect(at('r2-m1')).toMatchObject({ preDrop: true, player1Games: 2, player2Games: 0 });
  expect(at('r3-m0')).toMatchObject({ isBye: true, player1Id: first[2].player1Id });
  expect(group().players.find(p => p.id === first[2].player1Id)?.wins).toBe(3);
  state().togglePlayerDropped(first[3].player1Id);
  expect(at('r3-m0')).toBeUndefined();
  expect(group().players.find(p => p.id === first[2].player1Id)?.wins).toBe(1);
  state().updateMatchResult(at('r2-m1').id, 'draw');
  expect(isFinalRoundScored(group())).toBe(true);
});

it('restores a single-elimination forfeit without discarding the other semifinal', () => {
  start('single_elimination', 8);
  const first = group().matches;
  const id = first[0].player2Id;
  state().togglePlayerDropped(id);
  first.slice(1).forEach(m => state().updateMatchResult(m.id, 'player1', 2, 0));
  state().generateNextRound();
  const right = at('r2-m1');
  state().updateMatchResult(right.id, 'player2', 1, 2);
  state().togglePlayerDropped(id);
  expect(group().currentRound).toBe(1);
  expect(at('r2-m1').result).toBe('player2');
  expect(at('r2-m0')).toBeUndefined();
  state().updateMatchResult(first[0].id, 'player2', 1, 2);
  expect(at('r2-m0').player1Id).toBe(id);
  expect(at('r2-m1').result).toBe('player2');
});
