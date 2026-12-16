import { expect, it } from 'vitest';
import { createPoetryCupS4Competition } from '../store/multiStageFactory';
import { applyMatchResultFast, generateNextRoundFast, recalculateRanking } from '../store/gameFlow';
import { scoreGraphNode } from '../store/scoreGraph';
import { generateNextRoundForCompetition, startTournamentForGroup } from '../store/roundActions';
import { computeStageAdvancement, confirmStageAdvancement, buildFinalStandings } from './advancement';
import { prepareImportedCompetitionTextWithNotices, serializeCompetitionBackup } from './import/competitionBackup';

it('plays all 166 S4 matches, restoring a backup mid-bracket', () => {
  let event = createPoetryCupS4Competition();
  for (const index of [0, 1]) {
    let g = startTournamentForGroup(event, index).groups[index];
    for (let round = 1; round <= 4; round++) {
      g = generateNextRoundFast(g);
      for (const m of g.matches.filter(m => m.round === round)) {
        g = applyMatchResultFast(g, m.id, 'player1', 2, 0);
      }
      g = recalculateRanking(g);
    }
    expect(g.matches).toHaveLength(64);
    event.groups[index] = { ...g, status: 'completed' };
  }
  for (const index of [2, 3]) {
    const preview = computeStageAdvancement(event, event.stages![index - 2].id);
    expect(preview.errors).toEqual([]);
    expect(preview.seats).toHaveLength(index === 2 ? 20 : 12);
    const blocked = structuredClone(event);
    blocked.groups[index].status = 'in_progress';
    expect(confirmStageAdvancement(blocked, preview)).toBe(blocked);
    event = confirmStageAdvancement(event, preview);
    expect(event.groups[index].players).toHaveLength(16);
    event.currentGroupIndex = index;
    event = generateNextRoundForCompetition(startTournamentForGroup(event, index), index);
    const order = [...event.groups[index].graph!.nodes];
    if (index === 3) order.unshift(...order.splice(4, 4)); // G5–G8 before G1–G4
    for (const n of order) {
      const wins = (Number(n.gameType.slice(2)) + 1) / 2;
      const scored = scoreGraphNode(event, n.id, wins, 1);
      expect(scored, n.id).not.toBe(event);
      event = scored;
      if (n.id === 'G10') {
        const corrected = scoreGraphNode(event, n.id, 3, 2);
        expect(corrected.groups[3]?.graphHistory?.at(-1)?.before).toBe('3:1');
        expect(corrected.groups[3]?.graphHistory?.at(-1)?.after).toBe('3:2');
        event = corrected;
      }
      if (n.id === 'G10') event = prepareImportedCompetitionTextWithNotices(serializeCompetitionBackup(event)).competition;
    }
    expect(event.groups[index].status).toBe('completed');
  }
  expect(event.groups.flatMap(g => g.matches)).toHaveLength(166);
  expect(buildFinalStandings(event).map(row => row.players.length)).toEqual([1,1,1,1,2,2,4,4]);
});
