import { expect, it } from 'vitest';
import { createPoetryCupS4Competition } from '../store/multiStageFactory';
import { applyMatchResultFast, generateNextRoundFast, recalculateRanking } from '../store/gameFlow';
import { scoreGraphNode } from '../store/scoreGraph';
import { generateNextRoundForCompetition, startTournamentForGroup } from '../store/roundActions';
import { computeStageAdvancement, confirmStageAdvancement, buildFinalStandings } from './advancement';
import { prepareImportedCompetitionTextWithNotices, serializeCompetitionBackup } from './import/competitionBackup';

function completeSwiss() {
  const event = createPoetryCupS4Competition();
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
  return event;
}

it('plays all 166 S4 matches, restoring a backup mid-bracket', () => {
  let event = completeSwiss();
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

it('carries M1 double loss through two byes to a vacant G1 slot and leaves a double-loss final undecided', () => {
  let event = completeSwiss();
  for (const index of [2, 3]) {
    const stage = event.stages![index - 2].id;
    const preview = computeStageAdvancement(event, stage);
    expect(preview.errors).toEqual([]);
    event = confirmStageAdvancement(event, preview);
    event.currentGroupIndex = index;
    event = generateNextRoundForCompetition(startTournamentForGroup(event, index), index);
    for (const node of event.groups[index].graph!.nodes) {
      const m = event.groups[index].matches.find(m => m.bracketNodeId === node.id);
      if (['M9', 'M13', 'G1'].includes(node.id)) expect(m?.isBye, node.id).toBe(true);
      if (m?.result !== 'pending') continue;
      const loss = node.id === 'M1' || node.id === 'G22';
      event = scoreGraphNode(event, node.id, loss ? 0 : (Number(node.gameType.slice(2)) + 1) / 2, 0);
    }
    expect(event.groups[index].status).toBe('completed');
    event = prepareImportedCompetitionTextWithNotices(serializeCompetitionBackup(event)).competition;
  }
  expect(buildFinalStandings(event).some(row => ['1','2'].includes(row.place))).toBe(false);
});
