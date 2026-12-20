import { getRankedPlayers, shuffle } from '../../utils/swissPairing';
import { findAdvancementRecord } from '../../utils/advancement';
import type { StoreGet, StoreSet } from './actionTypes';
import { advancePlayoffs, clearPlayoffs } from '../../utils/playoffs';
import { replaceGroupAtIndex } from '../competitionState';
import type { CompetitionState } from '../useTournamentStore';

type PlayoffActionKey = 'generatePlayoff' | 'resetPlayoffs' | 'drawSeedLots';

export function createPlayoffActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, PlayoffActionKey> {
  return {
  drawSeedLots: () => {
    const { competition, isReadOnly } = get();
    const index = competition.currentGroupIndex;
    const group = competition.groups[index];
    if (isReadOnly || competition.workflow !== 'poetry_cup_s4' || group.stageId !== 's4-swiss'
      || group.status !== 'completed' || group.playoffBrackets?.length || findAdvancementRecord(competition, group.stageId)) return;
    const drawn = shuffle(group.players).map((player, seedLot) => ({ ...player, seedLot }));
    const players = getRankedPlayers(drawn, group.gameType, 'swiss', group.tiebreakRules);
    set({ competition: replaceGroupAtIndex(competition, index, { ...group, players }) }, { label: '同分签位抽签' });
  },
  generatePlayoff: (formats) => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const stage = competition.groups[idx].stageId;
    if (get().isReadOnly || (stage && findAdvancementRecord(competition, stage))) return;
    const group = advancePlayoffs(competition.groups[idx], formats, competition.workflow === 'poetry_cup_s4' && stage === 's4-swiss');
    const updated = replaceGroupAtIndex(competition, idx, group);
    set(
      { competition: updated, viewRound: group.matches.some(m => m.isPlayoff) ? 0 : group.currentRound },
      { label: '生成加赛' }
    );
  },

  resetPlayoffs: () => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const stage = competition.groups[idx].stageId;
    if (get().isReadOnly || (stage && findAdvancementRecord(competition, stage))) return;
    const group = clearPlayoffs(competition.groups[idx]);
    const updated = replaceGroupAtIndex(competition, idx, group);
    set(
      { competition: updated, viewRound: group.currentRound },
      { label: '清除加赛' }
    );
  }
  };
}
