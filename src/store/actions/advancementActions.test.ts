import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createAdvancementActions } from './advancementActions';
import { createNewCompetition } from '../tournamentFactory';
import { useTournamentStore } from '../useTournamentStore';
import type { StoreGet, StoreSet } from './actionTypes';
import type { StageAdvancementPreview } from '../../types';

describe('advancementActions', () => {
  const set = vi.fn<StoreSet>();
  const get = vi.fn<StoreGet>();

  beforeEach(() => {
    set.mockReset();
    get.mockReset();
  });

  describe('previewStageAdvancement', () => {
    it('previews advancement for a stage', () => {
      const { previewStageAdvancement } = createAdvancementActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 5, totalRounds: 5, status: 'in_progress', players: [
          { id: 'p1', name: 'Alice', points: 10, wins: 5, losses: 0, totalGames: 5, wonGames: 5, winRate: 100, opponentWinRate: 50, opponentOpponentWinRate: 40, gameWinRate: 100, opponentGameWinRate: 50, playedAgainst: [] },
        ], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];
      competition.stages = [
        { id: 's1', name: 'Swiss', order: 1, kind: 'swiss', groupIds: ['g1'] },
        { id: 's2', name: 'Playoff', order: 2, kind: 'single_elimination', groupIds: [] },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      const preview = previewStageAdvancement('s1', 'zh');

      expect(preview).toBeDefined();
      expect(preview.sourceStageId).toBe('s1');
    });
  });

  describe('confirmStageAdvancement', () => {
    it('confirms stage advancement', () => {
      const { confirmStageAdvancement } = createAdvancementActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 5, totalRounds: 5, status: 'in_progress', players: [
          { id: 'p1', name: 'Alice', points: 10, wins: 5, losses: 0, totalGames: 5, wonGames: 5, winRate: 100, opponentWinRate: 50, opponentOpponentWinRate: 40, gameWinRate: 100, opponentGameWinRate: 50, playedAgainst: [] },
        ], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];
      competition.stages = [
        { id: 's1', name: 'Swiss', order: 1, kind: 'swiss', groupIds: ['g1'] },
        { id: 's2', name: 'Playoff', order: 2, kind: 'single_elimination', groupIds: ['g1'] },
      ];

      const preview: StageAdvancementPreview = {
        sourceStageId: 's1',
        targetStageIds: ['s2'],
        seats: [{
          playerId: 'p1', name: 'Alice', sourceStageId: 's1', sourceGroupId: 'g1',
          sourceGroupName: 'Group A', finalRank: 1, route: 'direct',
        }],
        breakoutPairings: [],
        errors: [],
        warnings: [],
      };

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      const result = confirmStageAdvancement(preview, 'zh');

      expect(result).toBe(true);
      expect(set).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ competition: expect.objectContaining({
          stageAdvancements: [expect.objectContaining({ sourceStageId: 's1', seats: preview.seats })],
        }) }),
        { label: '确认晋级' },
      );
    });
  });

  describe('revertStageAdvancement', () => {
    it('reverts stage advancement', () => {
      const { revertStageAdvancement } = createAdvancementActions(set, get);

      const competition = createNewCompetition('zh');
      competition.groups = [
        { id: 'g1', name: 'Group A', currentRound: 5, totalRounds: 5, status: 'in_progress', players: [
          { id: 'p1', name: 'Alice', points: 10, wins: 5, losses: 0, totalGames: 5, wonGames: 5, winRate: 100, opponentWinRate: 50, opponentOpponentWinRate: 40, gameWinRate: 100, opponentGameWinRate: 50, playedAgainst: [] },
        ], matches: [], createdAt: '2026-01-01T00:00:00.000Z', pairingType: 'swiss', gameType: 'bo1' },
      ];
      competition.stages = [
        { id: 's1', name: 'Swiss', order: 1, kind: 'swiss', groupIds: ['g1'] },
        { id: 's2', name: 'Playoff', order: 2, kind: 'single_elimination', groupIds: ['g1'] },
      ];

      get.mockReturnValue({ ...useTournamentStore.getInitialState(), competition });

      const result = revertStageAdvancement('s1');

      expect(result).toBe(true);
      expect(set).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ competition: expect.objectContaining({ stageAdvancements: [] }) }),
        { label: '回退晋级' },
      );
    });
  });
});
