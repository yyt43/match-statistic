import { describe, expect, it } from 'vitest';
import {
  getEliminationPlacement,
  getEliminationTitleI18n,
  getEliminatedRound,
  getPlayerMatchHistory,
  formatPlayerMatchHistoryText,
} from './ranking';
import type { Match, Player } from '../types';

function makePlayer(id: string): Player {
  return {
    id,
    name: 'P' + id,
    points: 0,
    wins: 0,
    losses: 0,
    totalGames: 0,
    wonGames: 0,
    winRate: 0,
    opponentWinRate: 0,
    opponentOpponentWinRate: 0,
    gameWinRate: 0,
    opponentGameWinRate: 0,
    playedAgainst: [],
  };
}

describe('getEliminationPlacement', () => {
  it('shares the same placement for players eliminated in the same round', () => {
    expect(getEliminationPlacement(1)).toBe(1);
    expect(getEliminationPlacement(2)).toBe(2);
    expect(getEliminationPlacement(3)).toBe(3);
    expect(getEliminationPlacement(4)).toBe(3);
    expect(getEliminationPlacement(5)).toBe(5);
    expect(getEliminationPlacement(8)).toBe(5);
    expect(getEliminationPlacement(9)).toBe(9);
    expect(getEliminationPlacement(16)).toBe(9);
    expect(getEliminationPlacement(17)).toBe(17);
  });

  it('never returns an invalid rank', () => {
    for (let position = 0; position <= 33; position += 1) {
      expect(getEliminationPlacement(position)).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('getEliminationTitleI18n', () => {
  it('returns correct titles in Chinese', () => {
    expect(getEliminationTitleI18n(1, 4, 'zh')).toBe('冠军');
    expect(getEliminationTitleI18n(2, 4, 'zh')).toBe('亚军');
    expect(getEliminationTitleI18n(3, 4, 'zh')).toBe('四强');
    expect(getEliminationTitleI18n(4, 4, 'zh')).toBe('四强');
    expect(getEliminationTitleI18n(5, 4, 'zh')).toBe('八强');
    expect(getEliminationTitleI18n(8, 4, 'zh')).toBe('八强');
    expect(getEliminationTitleI18n(9, 4, 'zh')).toBe('十六强');
    expect(getEliminationTitleI18n(16, 4, 'zh')).toBe('十六强');
    expect(getEliminationTitleI18n(17, 4, 'zh')).toBe('三十二强');
  });

  it('returns correct titles in English', () => {
    expect(getEliminationTitleI18n(1, 4, 'en')).toBe('Champion');
    expect(getEliminationTitleI18n(2, 4, 'en')).toBe('Runner-up');
    expect(getEliminationTitleI18n(3, 4, 'en')).toBe('Semi-finals');
    expect(getEliminationTitleI18n(4, 4, 'en')).toBe('Semi-finals');
    expect(getEliminationTitleI18n(5, 4, 'en')).toBe('Quarter-finals');
    expect(getEliminationTitleI18n(8, 4, 'en')).toBe('Quarter-finals');
    expect(getEliminationTitleI18n(9, 4, 'en')).toBe('Round of 16');
    expect(getEliminationTitleI18n(17, 4, 'en')).toBe('Round of 32');
  });

  it('handles arbitrary sizes beyond named round', () => {
    expect(getEliminationTitleI18n(64, 7, 'zh')).toBe('六十四强');
    expect(getEliminationTitleI18n(64, 7, 'en')).toBe('Round of 64');
    expect(getEliminationTitleI18n(65, 7, 'zh')).toBe('128强');
    expect(getEliminationTitleI18n(65, 7, 'en')).toBe('Round of 128');
  });
});

describe('getEliminatedRound', () => {
  it('returns the round when player lost as player1', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player2' },
      { id: 'm2', round: 2, player1Id: 'p3', player2Id: 'p4', result: 'player1' },
    ];
    expect(getEliminatedRound('p1', matches)).toBe(1);
  });

  it('returns the round when player lost as player2', () => {
    const matches: Match[] = [
      { id: 'm1', round: 2, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
    ];
    expect(getEliminatedRound('p2', matches)).toBe(2);
  });

  it('returns null for player with no losses', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
      { id: 'm2', round: 2, player1Id: 'p1', player2Id: 'p3', result: 'player1' },
    ];
    expect(getEliminatedRound('p1', matches)).toBeNull();
  });

  it('returns null for player who never played', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p2', player2Id: 'p3', result: 'player2' },
    ];
    expect(getEliminatedRound('p1', matches)).toBeNull();
  });

  it('works with Player object input', () => {
    const matches: Match[] = [
      { id: 'm1', round: 3, player1Id: 'p1', player2Id: 'p2', result: 'player2' },
    ];
    const player = makePlayer('p1');
    expect(getEliminatedRound(player, matches)).toBe(3);
  });

  it('ignores a recorded result on a bye when looking for a loss', () => {
    const bye: Match = { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player2', isBye: true };
    const loss: Match = { id: 'm2', round: 2, player1Id: 'p1', player2Id: 'p3', result: 'player2' };
    expect(getEliminatedRound('p1', [bye])).toBeNull();
    expect(getEliminatedRound('p1', [bye, loss])).toBe(2);
  });
});

describe('getPlayerMatchHistory', () => {
  it('returns win/loss results in round order', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
      { id: 'm2', round: 2, player1Id: 'p3', player2Id: 'p1', result: 'player1' },
      { id: 'm3', round: 3, player1Id: 'p1', player2Id: 'p4', result: 'draw' },
      { id: 'm4', round: 4, player1Id: 'p1', player2Id: 'p5', result: 'player1' },
    ];
    const history = getPlayerMatchHistory('p1', matches, 4);
    expect(history).toEqual([
      { round: 1, result: 'win' },
      { round: 2, result: 'loss' },
      { round: 3, result: 'draw' },
      { round: 4, result: 'win' },
    ]);
  });

  it('marks byes correctly', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
      { id: 'm2', round: 2, player1Id: 'p1', player2Id: 'p3', isBye: true, result: 'pending' },
    ];
    const history = getPlayerMatchHistory('p1', matches, 2);
    expect(history).toEqual([
      { round: 1, result: 'win' },
      { round: 2, result: 'bye' },
    ]);
  });

  it('orders shuffled results and skips other players, pending matches and out-of-range rounds', () => {
    const matches: Match[] = [
      { id: 'm4', round: 4, player1Id: 'p4', player2Id: 'p1', result: 'player2' },
      { id: 'm2', round: 2, player1Id: 'p2', player2Id: 'p3', result: 'player2' },
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player2' },
      { id: 'm5', round: 5, player1Id: 'p1', player2Id: 'p5', result: 'player1' },
      { id: 'm3', round: 3, player1Id: 'p1', player2Id: 'p3', result: 'pending' },
    ];
    expect(getPlayerMatchHistory('p1', matches, 4)).toEqual([
      { round: 1, result: 'loss' },
      { round: 4, result: 'win' },
    ]);
  });

  it('works with Player object input', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
    ];
    const player = makePlayer('p1');
    const history = getPlayerMatchHistory(player, matches, 1);
    expect(history).toEqual([{ round: 1, result: 'win' }]);
  });

  it('returns empty for player with no matches in range', () => {
    const matches: Match[] = [];
    const history = getPlayerMatchHistory('p1', matches, 3);
    expect(history).toEqual([]);
  });
});

describe('formatPlayerMatchHistoryText', () => {
  it('formats win/loss correctly', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
      { id: 'm2', round: 2, player1Id: 'p3', player2Id: 'p1', result: 'player1' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('胜-负');
  });

  it('formats bye as 轮空', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', isBye: true, result: 'pending' },
      { id: 'm2', round: 2, player1Id: 'p1', player2Id: 'p3', result: 'player1' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('轮空-胜');
  });

  it('formats draw as 双负', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'draw' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('双负');
  });

  it('formats pending as 待定', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'pending' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('待定');
  });

  it('returns "-" for player with no matches', () => {
    const matches: Match[] = [
      { id: 'm1', round: 1, player1Id: 'p2', player2Id: 'p3', result: 'player2' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('-');
  });

  it('sorts by round before formatting', () => {
    // 乱序输入，仍按轮次排好
    const matches: Match[] = [
      { id: 'm2', round: 2, player1Id: 'p1', player2Id: 'p3', result: 'player2' },
      { id: 'm1', round: 1, player1Id: 'p1', player2Id: 'p2', result: 'player1' },
    ];
    const player = makePlayer('p1');
    expect(formatPlayerMatchHistoryText(player, matches)).toBe('胜-负');
  });
});
