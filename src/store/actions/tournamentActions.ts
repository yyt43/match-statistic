import type { StoreGet, StoreSet } from './actionTypes';
import { generateNextRoundForCompetition, startAllGroupsInCompetition, startTournamentForGroup } from '../roundActions';
import { validateRoster } from '../../utils/playerProfiles';
import { PairingBlockedError } from '../../utils/swissPairing';
import { getUnconfirmedUpstreamStageIds } from '../../utils/advancement';
import { getCurrentStageGroupIndices } from '../../utils/multiStage';
import { isGraphBracketType } from '../../utils/graphBracketSetup';
import type { StageLockMessage } from '../../utils/advancement';
import type { CompetitionState } from '../useTournamentStore';

function getPairingErrorMessage(error: unknown): StageLockMessage | null {
  if (error instanceof PairingBlockedError) {
    return { zh: error.zh, en: error.en };
  }
  return null;
}

type TournamentActionKey = 'updateCompetitionName' | 'startTournament' | 'startAllGroups';

export function createTournamentActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, TournamentActionKey> {
  return {
  updateCompetitionName: (name: string) => {
    const { competition } = get();
    const updated = { ...competition, name: name.trim() || '新建赛事' };
    set({ competition: updated }, { label: '修改赛事名称' });
  },

  startTournament: (totalRounds: number) => {
    const { competition } = get();
    if (competition.groups.length > 1) {
      get().startAllGroups();
      return;
    }
    const idx = competition.currentGroupIndex;
    if (!validateRoster(competition).valid) return;
    const currentGroup = competition.groups[idx];
    if (
      (currentGroup?.pairingType === 'single_elimination' && !currentGroup.eliminationBracket?.lockedAt)
      || (currentGroup && isGraphBracketType(currentGroup.pairingType) && !currentGroup.graphSlotsLockedAt)
    ) return;
    let updated = startTournamentForGroup(competition, idx, totalRounds);
    updated = {
      ...updated,
      rosterLockedAt: updated.rosterLockedAt ?? new Date().toISOString(),
    };
    set({ competition: updated }, { label: '开始比赛' });

    try {
      updated = generateNextRoundForCompetition(updated, idx);
    } catch (error) {
      const pairingMessage = getPairingErrorMessage(error);
      if (!pairingMessage) throw error;
      set({ actionError: pairingMessage });
      return;
    }
    set(
      { competition: updated, viewRound: updated.groups[idx].currentRound },
      { label: '开始比赛' }
    );
  },

  startAllGroups: () => {
    const { competition } = get();
    if (!validateRoster(competition).valid) return;
    // 上游赛段还没确认晋级时，下游不允许开赛。
    const stageId = competition.groups[competition.currentGroupIndex]?.stageId;
    if (stageId && getUnconfirmedUpstreamStageIds(competition, stageId).length > 0) return;
    const stageIndices = getCurrentStageGroupIndices(competition);
    const targetIndices = stageIndices ?? competition.groups.map((_, index) => index);
    const hasUnconfirmedEliminationGroup = targetIndices.some(index => {
      const group = competition.groups[index];
      return !!group
        && group.status === 'setup'
        && group.players.length >= 2
        && (
          (group.pairingType === 'single_elimination' && !group.eliminationBracket?.lockedAt)
          || (isGraphBracketType(group.pairingType) && !group.graphSlotsLockedAt)
        );
    });
    if (hasUnconfirmedEliminationGroup) return;
    let updated = startAllGroupsInCompetition(competition, stageIndices);
    // 多阶段赛事的后续赛段还要继续导入名单，因此不锁定整场名单。
    if (!stageIndices) {
      updated = {
        ...updated,
        rosterLockedAt: updated.rosterLockedAt ?? new Date().toISOString(),
      };
    }
    set({ competition: updated }, { label: '开始全部小组' });

    for (const i of targetIndices) {
      const g = updated.groups[i];
      if (!g) continue;
      if (
        (g.pairingType === 'single_elimination' && !g.eliminationBracket?.lockedAt)
        || (isGraphBracketType(g.pairingType) && !g.graphSlotsLockedAt)
      ) continue;
      if (g.status === 'in_progress' && g.currentRound === 0) {
        try {
          updated = generateNextRoundForCompetition(updated, i);
        } catch (error) {
          const pairingMessage = getPairingErrorMessage(error);
          if (!pairingMessage) throw error;
          set({ competition: updated, actionError: pairingMessage });
          return;
        }
      }
    }

    const currentGroup = updated.groups[updated.currentGroupIndex];
    set(
      { competition: updated, viewRound: currentGroup.currentRound > 0 ? currentGroup.currentRound : 0 },
      { label: '开始全部小组' }
    );
  }
  };
}
