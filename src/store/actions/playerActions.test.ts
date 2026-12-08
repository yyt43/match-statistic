import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createPlayerActions } from './playerActions';
import { createNewCompetition } from '../tournamentFactory';
import { useTournamentStore } from '../useTournamentStore';
import type { StoreGet, StoreSet } from './actionTypes';

describe('playerActions', () => {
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

  describe('addPlayer', () => {
    it('adds a new player to group', () => {
      const { addPlayer } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addPlayer('Alice');

      expect(getUpdatedCompetition().groups[0].players).toHaveLength(1);
      expect(getUpdatedCompetition().groups[0].players[0].name).toBe('Alice');
    });

    it('generates unique IDs for players', () => {
      const { addPlayer } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addPlayer('Alice');

      const firstUpdate = getUpdatedCompetition();
      get.mockReturnValue({ ...get(), competition: firstUpdate });
      addPlayer('Bob');

      const players = getUpdatedCompetition().groups[0].players;
      expect(players.map(player => player.name)).toEqual(['Alice', 'Bob']);
      expect(players.every(player => player.id.length > 0)).toBe(true);
      expect(new Set(players.map(player => player.id)).size).toBe(2);
    });

    it('does not add player if group is not setup', () => {
      const { addPlayer } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 2, totalRounds: 5, status: 'in_progress', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addPlayer('Alice');

      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('addPlayers', () => {
    it('adds multiple players at once', () => {
      const { addPlayers } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addPlayers(['Alice', 'Bob', 'Carol']);

      expect(getUpdatedCompetition().groups[0].players).toHaveLength(3);
    });

    it('skips empty names', () => {
      const { addPlayers } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      addPlayers(['Alice', '', 'Bob', '  ']);

      expect(getUpdatedCompetition().groups[0].players).toHaveLength(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from group', () => {
      const { removePlayer } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [
          { id: 'p1', name: 'Alice', points: 0, wins: 0, losses: 0, totalGames: 0, wonGames: 0, winRate: 0, opponentWinRate: 0, opponentOpponentWinRate: 0, gameWinRate: 0, opponentGameWinRate: 0, playedAgainst: [] },
          { id: 'p2', name: 'Bob', points: 0, wins: 0, losses: 0, totalGames: 0, wonGames: 0, winRate: 0, opponentWinRate: 0, opponentOpponentWinRate: 0, gameWinRate: 0, opponentGameWinRate: 0, playedAgainst: [] },
        ], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      removePlayer('p1');

      expect(getUpdatedCompetition().groups[0].players).toHaveLength(1);
      expect(getUpdatedCompetition().groups[0].players[0].name).toBe('Bob');
    });
  });

  describe('updatePlayerName', () => {
    it('updates player name', () => {
      const { updatePlayerName } = createPlayerActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 0, totalRounds: 5, status: 'setup', players: [
          { id: 'p1', name: 'Alice', points: 0, wins: 0, losses: 0, totalGames: 0, wonGames: 0, winRate: 0, opponentWinRate: 0, opponentOpponentWinRate: 0, gameWinRate: 0, opponentGameWinRate: 0, playedAgainst: [] },
        ], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      updatePlayerName('p1', 'Alicia');

      expect(getUpdatedCompetition().groups[0].players[0].name).toBe('Alicia');
    });
  });
});
