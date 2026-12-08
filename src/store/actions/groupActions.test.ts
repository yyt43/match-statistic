import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createGroupActions } from './groupActions';
import { createNewCompetition } from '../tournamentFactory';
import { useTournamentStore } from '../useTournamentStore';
import type { StoreGet, StoreSet } from './actionTypes';

describe('groupActions', () => {
  const set = vi.fn<StoreSet>();
  const get = vi.fn<StoreGet>();

  beforeEach(() => {
    set.mockReset();
    get.mockReset();
  });

  function getUpdatedCompetition() {
    const update = set.mock.lastCall?.[0];
    const partial = typeof update === 'function' ? update(get()) : update;
    if (!partial?.competition) throw new Error('Expected a competition update');
    return partial.competition;
  }

  describe('setCurrentGroup', () => {
    it('sets current group index', () => {
      const { setCurrentGroup } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
        { id: 'g2', name: 'Group B', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      setCurrentGroup(1);

      expect(getUpdatedCompetition().currentGroupIndex).toBe(1);
    });

    it('does nothing if index is out of bounds', () => {
      const { setCurrentGroup } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      setCurrentGroup(5);

      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('addGroup', () => {
    it('adds a new group', () => {
      const { addGroup } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addGroup();

      expect(getUpdatedCompetition().groups).toHaveLength(1);
      expect(getUpdatedCompetition().groups[0].name).toMatch(/小组\d+/);
    });
  });

  describe('removeGroup', () => {
    it('removes a group', () => {
      const { removeGroup } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
        { id: 'g2', name: 'Group B', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      removeGroup(1);

      expect(getUpdatedCompetition().groups).toHaveLength(1);
      expect(getUpdatedCompetition().groups[0].id).toBe('g1');
    });

    it('does nothing if only one group remains', () => {
      const { removeGroup } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      removeGroup(0);

      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('setGroupCount', () => {
    it('increases group count', () => {
      const { setGroupCount } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      setGroupCount(3);

      expect(getUpdatedCompetition().groups).toHaveLength(3);
    });
  });

  describe('updateGroupName', () => {
    it('updates group name', () => {
      const { updateGroupName } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Old Name', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      updateGroupName(0, 'New Name');

      expect(getUpdatedCompetition().groups[0].name).toBe('New Name');
    });
  });

  describe('setTotalRounds', () => {
    it('updates total rounds', () => {
      const { setTotalRounds } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      setTotalRounds(7);

      expect(getUpdatedCompetition().groups[0].totalRounds).toBe(7);
    });
  });

  describe('setGameType', () => {
    it('updates game type', () => {
      const { setGameType } = createGroupActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      setGameType('bo3');

      expect(getUpdatedCompetition().groups[0].gameType).toBe('bo3');
    });
  });
});
