import type { StoreGet, StoreSet } from './actionTypes';
import { advancePlayoffs, clearPlayoffs } from '../../utils/playoffs';
import { replaceGroupAtIndex } from '../competitionState';
import type { CompetitionState } from '../useTournamentStore';

type PlayoffActionKey = 'generatePlayoff' | 'resetPlayoffs';

export function createPlayoffActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, PlayoffActionKey> {
  return {
  generatePlayoff: (formats) => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const group = advancePlayoffs(competition.groups[idx], formats);
    const updated = replaceGroupAtIndex(competition, idx, group);
    set(
      { competition: updated, viewRound: group.matches.some(m => m.isPlayoff) ? 0 : group.currentRound },
      { label: '生成加赛' }
    );
  },

  resetPlayoffs: () => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const group = clearPlayoffs(competition.groups[idx]);
    const updated = replaceGroupAtIndex(competition, idx, group);
    set(
      { competition: updated, viewRound: group.currentRound },
      { label: '清除加赛' }
    );
  }
  };
}
