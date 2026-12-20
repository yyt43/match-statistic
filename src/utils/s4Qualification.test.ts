import { expect, it } from 'vitest';
import { createPoetryCupS4Competition } from '../store/multiStageFactory';
import { advancePlayoffs, recordPlayoffResult } from './playoffs';
import { s4Qualification } from './s4Qualification';
import { computeStageAdvancement } from './advancement';
import { prepareImportedCompetitionTextWithNotices, serializeCompetitionBackup } from './import/competitionBackup';
import { getMatchGraphTableData } from './export/excelExport';

function swiss(wins: number[]) {
  const e = createPoetryCupS4Competition();
  const g = e.groups[0];
  g.status = 'completed';
  g.currentRound = 4;
  g.players.forEach((p, i) => {
    p.wins = wins[i] ?? 2;
    p.losses = 4 - p.wins;
    p.totalGames = 10;
    p.wonGames = 6;
    p.gameWinRate = 0.6;
  });
  const [left, right] = g.players.slice(-2);
  g.matches = [{ id: 'played', result: 'player1', round: 4, player1Id: left.id, player2Id: right.id,
    player1Games: 2, player2Games: 1 }];
  return e;
}

it('uses tiebreaks for the direct cut and sends a third undefeated player to M1', () => {
  const e = swiss([4, 4, 4, 3, 3, 3, 3, 3, 3, 3]);
  const g = e.groups[0];
  g.players[2].wonGames = 5;
  const preview = computeStageAdvancement(e, 's4-swiss');
  expect(preview.qualificationRequired).toBe(false);
  expect(preview.seats.find(s => s.playerId === g.players[2].id)).toMatchObject({ targetStageId: 's4-breakout', targetSlot: 0 });
  expect(getMatchGraphTableData(e.groups[2]).rows[8][1]).toBe('M9');
  expect(getMatchGraphTableData(e.groups[3]).rows[8].slice(1, 4)).toEqual(['G9', 'lower', '败者 G5']);
});

it('moves the winner of a direct qualifier ahead of the loser even if the loser sorts first by name', () => {
  const e = swiss([4,3,3]);
  let g = advancePlayoffs(e.groups[0]);
  const m = g.matches.at(-1)!;
  const [a,b] = g.players.filter(p => p.wins === 3).sort((a,b) => a.name.localeCompare(b.name));
  const right = m.player2Id === b.id;
  g = recordPlayoffResult(g, m.id, right ? 'player2' : 'player1', right ? 0 : 2, right ? 2 : 0);
  e.groups[0] = g;
  const preview = computeStageAdvancement(e, 's4-swiss');
  expect(preview.qualificationRequired).toBe(false);
  expect(preview.seats.find(s => s.playerId === b.id)?.targetStageId).toBe('s4-finals');
  expect(preview.seats.find(s => s.playerId === a.id)?.targetStageId).toBe('s4-breakout');
  e.groups[0] = recordPlayoffResult(g, m.id, 'draw');
  expect(computeStageAdvancement(e, 's4-swiss').seats.filter(s => s.sourceGroupId === g.id)).toHaveLength(1);
});

it('includes the entire tie at seventh and all players below it, persists the draw and stops at the remaining places', () => {
  const e = swiss([4,4,...Array(12).fill(3)]);
  let g = e.groups[0];
  for (const p of g.players.slice(2,8)) { p.gameWinRate = .8; p.wonGames = 8; }
  const cut = s4Qualification(g).pending!;
  expect([cut.cut,cut.players.length,cut.places]).toEqual(['breakout',6,2]);
  for (let stage = 1; stage <= 2; stage++) {
    g = advancePlayoffs(g);
    const wave = g.matches.filter(m => m.playoffStage === stage);
    expect(wave).toHaveLength(2);
    for (const m of wave) g = recordPlayoffResult(g,m.id,'player1',2,1);
    e.groups[0] = g;
    g = prepareImportedCompetitionTextWithNotices(serializeCompetitionBackup(e)).competition.groups[0];
  }
  expect(s4Qualification(g).pending).toBeUndefined();
  expect(s4Qualification(g).ranks.size).toBe(10);
  expect(g.players.filter(p => p.wins === 3)).toHaveLength(12);
});

it('three for two: the first winner qualifies, the loser faces the waiting player', () => {
  const e = swiss([4,4,...Array(9).fill(3)]);
  for (const p of e.groups[0].players.slice(2,8)) p.gameWinRate = .8;
  let g = advancePlayoffs(e.groups[0]);
  const first = g.matches.at(-1)!;
  g = advancePlayoffs(recordPlayoffResult(g,first.id,'player1',2,0));
  const final = g.matches.at(-1)!;
  expect(final.player1Id).toBe(first.player2Id);
  g = recordPlayoffResult(g,final.id,'player2',1,2);
  const { ranks } = s4Qualification(g);
  expect(ranks.get(first.player1Id)).toBe(9);
  expect(ranks.get(final.player2Id)).toBe(10);
  expect(ranks.has(first.player2Id)).toBe(false);
});
