import { beforeEach, describe, expect, it } from 'vitest';
import { useTournamentStore } from './useTournamentStore';
import { createStandardDoubleGraph, getGraphRoundGameTypes } from '../utils/matchGraph';

function initializeGraphGroup(pairingType: 'double_elimination' | 'custom') {
  useTournamentStore.getState().initCompetition(
    pairingType === 'custom' ? '自定义签位回归' : '双败签位回归',
    1,
    4,
    3,
    'bo3',
    pairingType,
  );
  const competition = useTournamentStore.getState().competition;
  const graph = createStandardDoubleGraph(4, 'bo3');
  useTournamentStore.setState({
    competition: {
      ...competition,
      groups: competition.groups.map(group => ({
        ...group,
        graph,
        roundGameTypes: getGraphRoundGameTypes(graph, group.gameType),
        totalRounds: Math.max(...graph.nodes.map(node => node.round)),
        graphSlots: undefined,
        graphSlotsLockedAt: undefined,
      })),
    },
  });
}

describe.each([
  ['double-elimination', 'double_elimination'],
  ['custom', 'custom'],
] as const)('%s bracket setup', (_label, pairingType) => {
  beforeEach(() => initializeGraphGroup(pairingType));

  it('requires confirmation, locks slots on start, and blocks later edits', () => {
    useTournamentStore.getState().prepareStartBracket(0);
    const prepared = useTournamentStore.getState().competition.groups[0];
    expect(prepared.graphSlots).toHaveLength(4);
    expect(prepared.status).toBe('setup');

    useTournamentStore.getState().startAllGroups();
    expect(useTournamentStore.getState().competition.groups[0].status).toBe('setup');

    useTournamentStore.getState().randomizeStartBracket(0);
    const randomized = useTournamentStore.getState().competition.groups[0];
    expect(randomized.graphSlots?.filter(Boolean).sort()).toEqual(
      prepared.players.map(player => player.id).sort(),
    );
    useTournamentStore.getState().swapStartBracketSlots(0, 1, 0);
    expect(useTournamentStore.getState().competition.groups[0].graphSlots).not.toEqual(randomized.graphSlots);

    useTournamentStore.getState().confirmStartBracket(0);
    const started = useTournamentStore.getState().competition.groups[0];
    expect(started.status).toBe('in_progress');
    expect(started.graphSlotsLockedAt).toBeTruthy();
    expect(started.matches.length).toBeGreaterThan(0);

    const lockedSlots = started.graphSlots;
    useTournamentStore.getState().randomizeStartBracket(0);
    expect(useTournamentStore.getState().competition.groups[0].graphSlots).toEqual(lockedSlots);
  });

  it('clears graph-only setup state when switching back to Swiss', () => {
    const group = useTournamentStore.getState().competition.groups[0];
    useTournamentStore.setState({
      competition: {
        ...useTournamentStore.getState().competition,
        groups: [{
          ...group,
          graphSlots: group.players.map(player => player.id),
          graphSlotsLockedAt: group.createdAt,
          graphHistory: [{ at: group.createdAt, node: 'G1', before: '—', after: '2:0', cleared: [] }],
        }],
      },
    });
    useTournamentStore.getState().applyGroupConfiguration({
      playerCount: 4,
      rounds: 3,
      gameType: 'bo3',
      pairingType: 'swiss',
      roundGameTypes: ['bo3', 'bo3', 'bo3'],
    }, 'current');

    const switched = useTournamentStore.getState().competition.groups[0];
    expect(switched.pairingType).toBe('swiss');
    expect(switched.graph).toBeUndefined();
    expect(switched.graphSlots).toBeUndefined();
    expect(switched.graphSlotsLockedAt).toBeUndefined();
    expect(switched.graphHistory).toBeUndefined();
    expect(switched.matches).toEqual([]);
  });
});
