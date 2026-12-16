import { describe, expect, it } from 'vitest';
import type { Match, TournamentGroup } from '../../types';
import { createPlayersFromNames } from '../swissPairing';
import { getMatchTableData, getRankingTableData, getEliminationBracketTableData, sanitizeSheetName, finalizeSheetNames } from './excelExport';
import { generateDouble, resolveGraph } from '../matchGraph';

function createGroup(languagePlayers = ['Alice', 'Bob']): TournamentGroup {
  const players = createPlayersFromNames(languagePlayers);
  players[0].participantCode = 'A01';
  players[0].profile = { uid: '810000001' };
  players[1].participantCode = 'A02';
  players[1].profile = { uid: '810000002' };
  const match: Match = {
    id: 'match-1',
    round: 1,
    player1Id: players[0].id,
    player2Id: players[1].id,
    result: 'player1',
    player1Games: 1,
    player2Games: 0,
  };

  return {
    id: 'group-1',
    name: 'A',
    currentRound: 1,
    totalRounds: 1,
    status: 'completed',
    players,
    matches: [match],
    createdAt: '2026-09-11T00:00:00.000Z',
    pairingType: 'swiss',
    gameType: 'bo1',
    roundGameTypes: ['bo1'],
  };
}

describe('excel export data', () => {
  it('builds localized ranking headers', () => {
    const group = createGroup();
    const zh = getRankingTableData(group, 'zh');
    const en = getRankingTableData(group, 'en');

    expect(zh.headers).toContain('排名');
    expect(zh.headers.slice(0, 4)).toEqual(['排名', '选手编号', '选手名称', 'UID']);
    expect(zh.headers).toContain('比赛历史');
    expect(en.headers).toContain('Rank');
    expect(en.headers.slice(0, 4)).toEqual(['Rank', 'Participant code', 'Player', 'UID']);
    expect(en.headers).toContain('Match History');
    expect(zh.rows[0].slice(0, 4)).toEqual([1, 'A01', 'Alice', '810000001']);
    expect(en.rows[0].slice(0, 4)).toEqual([1, 'A01', 'Alice', '810000001']);
  });

  it('builds localized match table rows', () => {
    const group = createGroup();
    const zh = getMatchTableData(group, 1, 'zh');
    const en = getMatchTableData(group, 1, 'en');

    expect(zh.headers).toEqual([
      '场次',
      '选手编号 1',
      '选手名称 1',
      'UID 1',
      '比分',
      '选手编号 2',
      '选手名称 2',
      'UID 2',
      '结果',
    ]);
    expect(en.headers).toEqual([
      '#',
      'Participant code 1',
      'Player 1',
      'UID 1',
      'Score',
      'Participant code 2',
      'Player 2',
      'UID 2',
      'Result',
    ]);
    expect(zh.rows[0]).toEqual([1, 'A01', 'Alice', '810000001', '1-0', 'A02', 'Bob', '810000002', '选手1胜']);
    expect(en.rows[0]).toEqual([1, 'A01', 'Alice', '810000001', '1-0', 'A02', 'Bob', '810000002', 'Player 1 win']);
  });

  it('exports a 0-0 double loss and marks older positive scores as legacy', () => {
    const group = createGroup();
    group.gameType = 'bo3';
    group.roundGameTypes = ['bo3'];
    group.matches[0] = {
      ...group.matches[0],
      result: 'draw',
      player1Games: 0,
      player2Games: 0,
    };

    const zh = getMatchTableData(group, 1, 'zh');
    const en = getMatchTableData(group, 1, 'en');

    expect(zh.rows[0][4]).toBe('0-0');
    expect(zh.rows[0][8]).toBe('双负（0-0）');
    expect(en.rows[0][4]).toBe('0-0');
    expect(en.rows[0][8]).toBe('Double loss (0-0)');

    const legacy = getMatchTableData({
      ...group,
      matches: [{ ...group.matches[0], player1Games: 2, player2Games: 2 }],
    }, 1, 'zh');
    expect(legacy.rows[0][4]).toBe('2-2');
    expect(legacy.rows[0][8]).toBe('双负（旧口径2-2）');
  });
});

function createEliminationGroup(status: TournamentGroup['status'] = 'completed'): TournamentGroup {
  const players = createPlayersFromNames(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
  players.forEach((player, index) => {
    player.participantCode = `A0${index + 1}`;
    player.wins = index === 0 ? 3 : index === 1 ? 2 : index < 4 ? 1 : 0;
    player.losses = index === 0 ? 0 : index === 1 ? 1 : 2;
  });

  return {
    id: 'group-elim',
    name: 'A',
    currentRound: 3,
    totalRounds: 3,
    status,
    players,
    matches: [],
    createdAt: '2026-09-11T00:00:00.000Z',
    pairingType: 'single_elimination',
    gameType: 'bo3',
    roundGameTypes: ['bo3', 'bo3', 'bo3'],
  };
}

describe('excel ranking placements', () => {
  it('shares placements for same-round losers in a completed single-elimination group', () => {
    const rows = getRankingTableData(createEliminationGroup('completed'), 'zh').rows;

    expect(rows.map(row => row[0])).toEqual([1, 2, 3, 3, 5, 5, 5, 5]);
  });

  it('keeps sequential ranks while the single-elimination group is unfinished', () => {
    const rows = getRankingTableData(createEliminationGroup('in_progress'), 'zh').rows;

    expect(rows.map(row => row[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it.each(['single_elimination', 'double_elimination', 'custom'] as const)('does not label an unfinished group as champion (%s)', pairingType => {
    const group = createEliminationGroup('in_progress');
    group.pairingType = pairingType;
    if (pairingType !== 'single_elimination') {
      group.graph = generateDouble(4);
      group.graphSlots = group.players.slice(0, 4).map(player => player.id);
    }
    const values = getRankingTableData(group, 'zh').rows.flat().join('|');
    expect(values).not.toContain('冠军');
    expect(values).not.toContain('亚军');
    expect(values).not.toContain('季军');
  });

  it('exports a double-elimination graph as a bracket table', () => {
    const players = createPlayersFromNames(['P1', 'P2', 'P3', 'P4']);
    const group: TournamentGroup = {
      id: 'double', name: 'Double', currentRound: 0, totalRounds: 0, status: 'in_progress',
      players, matches: [], createdAt: '', pairingType: 'double_elimination', gameType: 'bo3',
      graph: generateDouble(4), graphSlots: players.map(player => player.id),
    };
    const resolved = resolveGraph(group);
    const table = getEliminationBracketTableData(resolved, 'en');
    expect(table.headers).toContain('Bracket');
    expect(table.rows.length).toBeGreaterThan(0);
    expect(table.rows.flat().join('|')).toContain('upper');
  });
});

describe('excel sheet names', () => {  it('shortens long labels and keeps room for the suffix', () => {
    const longLabel = 'x'.repeat(40);
    expect(sanitizeSheetName(longLabel)).toBe('x'.repeat(31));

    const withSuffix = sanitizeSheetName(longLabel, '第5轮');
    expect(withSuffix.length).toBeLessThanOrEqual(31);
    expect(withSuffix.endsWith('-第5轮')).toBe(true);
  });

  it('replaces characters Excel rejects', () => {
    expect(sanitizeSheetName('A/B:C*D?E[F]G\\H')).toBe('A_B_C_D_E_F_G_H');
    expect(sanitizeSheetName('普通组 / 决赛')).toBe('普通组 _ 决赛');
  });

  it('deduplicates colliding sheet names after sanitizing', () => {
    const longLabel = 'x'.repeat(40);
    const sheets = finalizeSheetNames([
      { name: longLabel, rows: [] },
      { name: longLabel, rows: [] },
      { name: longLabel, rows: [] },
    ]);

    expect(sheets[0].name).toBe('x'.repeat(31));
    expect(sheets[1].name).toBe(`${'x'.repeat(28)}(2)`);
    expect(sheets[2].name).toBe(`${'x'.repeat(28)}(3)`);
    expect(new Set(sheets.map(sheet => sheet.name.toLowerCase())).size).toBe(3);
  });
});
