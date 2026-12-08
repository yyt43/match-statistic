import type { StoreGet, StoreSet } from './actionTypes';
import type { TournamentCompetition, TournamentGroup } from '../../types';
import {
  assignEliminationBracketSlot as assignBracketSlot,
  createOrderedEliminationBracket,
  createRandomEliminationBracket,
  getEliminationBracketView,
  hasPlayedDownstreamBracketMatches,
  swapEliminationBracketSlots as swapBracketSlots,
  validateEliminationBracket,
} from '../../utils/elimination';
import { updateGroupAtIndex } from '../competitionState';
import { validateRoster, type RosterValidationSummary } from '../../utils/playerProfiles';
import { generateNextRoundForCompetition, startAllGroupsInCompetition, startTournamentForGroup } from '../roundActions';
import { getCurrentStageGroupIndices } from '../../utils/multiStage';
import type { StageLockMessage } from '../../utils/advancement';
import type { CompetitionState } from '../useTournamentStore';

function getRosterErrorMessage(summary: RosterValidationSummary): StageLockMessage {
  const issue = summary.issues[0];
  return {
    zh: `名单校验未通过：${issue?.message ?? '请检查参赛名单'}`,
    en: `Roster validation failed: ${issue?.messageEn ?? issue?.message ?? 'Please check the roster.'}`,
  };
}

function getBracketErrorMessage(message: string): StageLockMessage {
  return {
    zh: `单败签表校验失败：${message}`,
    en: `Elimination bracket is invalid: ${message}`,
  };
}

type EliminationActionKey =
  | 'prepareEliminationBracket'
  | 'resetEliminationBracketOrder'
  | 'randomizeEliminationBracket'
  | 'swapEliminationBracketSlots'
  | 'assignEliminationBracketSlot'
  | 'confirmEliminationBracket'
  | 'confirmEliminationBracketsAndStartAll'
  | 'getEliminationBracketView'
  | 'canChangeEliminationBracketResult';

export function createEliminationActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, EliminationActionKey> {
  return {
  prepareEliminationBracket: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group || group.pairingType !== 'single_elimination' || group.status !== 'setup') return;
    if (group.players.length < 2) return;

    const bracket = group.eliminationBracket?.lockedAt
      ? group.eliminationBracket
      : createOrderedEliminationBracket(group.players);
    const bracketError = validateEliminationBracket(bracket, group.players);
    if (bracketError) {
      set({ actionError: getBracketErrorMessage(bracketError) });
      return;
    }

    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: bracket,
    }));
    set({ competition: updated }, { label: '准备单败签表' });
  },

  resetEliminationBracketOrder: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group || group.pairingType !== 'single_elimination' || group.eliminationBracket?.lockedAt) return;

    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: createOrderedEliminationBracket(current.players),
    }));
    set({ competition: updated }, { label: '恢复名单顺序组织' });
  },

  randomizeEliminationBracket: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group || group.pairingType !== 'single_elimination' || group.eliminationBracket?.lockedAt) return;

    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: createRandomEliminationBracket(current.players),
    }));
    set({ competition: updated }, { label: '随机重抽单败签表' });
  },

  swapEliminationBracketSlots: (firstIndex, secondIndex, groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group?.eliminationBracket || group.eliminationBracket.lockedAt) return;

    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: swapBracketSlots(current.eliminationBracket!, firstIndex, secondIndex),
    }));
    set({ competition: updated }, { label: '交换单败签位' });
  },

  assignEliminationBracketSlot: (slotIndex, playerId, groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group?.eliminationBracket || group.eliminationBracket.lockedAt) return;

    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: assignBracketSlot(current.eliminationBracket!, slotIndex, playerId),
    }));
    set({ competition: updated }, { label: '指定单败签位' });
  },

  confirmEliminationBracket: (groupIdx) => {
    const { competition } = get();
    const rosterValidation = validateRoster(competition);
    if (!rosterValidation.valid) {
      set({ actionError: getRosterErrorMessage(rosterValidation) });
      return;
    }
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group || group.pairingType !== 'single_elimination') return;
    if (group.status !== 'setup' || group.eliminationBracket?.lockedAt) return;

    const bracket = group.eliminationBracket ?? createOrderedEliminationBracket(group.players);
    const bracketError = validateEliminationBracket(bracket, group.players);
    if (bracketError) {
      set({ actionError: getBracketErrorMessage(bracketError) });
      return;
    }

    let updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      eliminationBracket: {
        ...bracket,
        lockedAt: bracket.lockedAt ?? new Date().toISOString(),
      },
    }));
    updated = {
      ...updated,
      rosterLockedAt: updated.rosterLockedAt ?? new Date().toISOString(),
    };
    updated = startTournamentForGroup(updated, idx, group.totalRounds);
    updated = generateNextRoundForCompetition(updated, idx);
    set(
      { competition: updated, viewRound: updated.groups[idx].currentRound },
      { label: 'Confirm elimination bracket and start' }
    );
  },

  confirmEliminationBracketsAndStartAll: (groupIndices) => {
    const { competition } = get();
    const rosterValidation = validateRoster(competition);
    if (!rosterValidation.valid) {
      set({ actionError: getRosterErrorMessage(rosterValidation) });
      return;
    }

    // 与 startAllGroups 一致：只开当前赛段的小组，避免其它赛段的空小组把开赛整体拦下。
    const scopeIndices = getCurrentStageGroupIndices(competition)
      ?? competition.groups.map((_, index) => index);
    const scope = new Set(scopeIndices);
    const indices = Array.from(new Set(groupIndices)).filter(index =>
      scope.has(index)
      &&
      competition.groups[index]?.pairingType === 'single_elimination'
      && competition.groups[index]?.status === 'setup'
      && !competition.groups[index]?.eliminationBracket?.lockedAt
    );
    const brackets = new Map<number, NonNullable<TournamentGroup['eliminationBracket']>>();
    for (const index of indices) {
      const group = competition.groups[index];
      const bracket = group.eliminationBracket ?? createOrderedEliminationBracket(group.players);
      const bracketError = validateEliminationBracket(bracket, group.players);
      if (bracketError) {
        set({
          actionError: {
            zh: `${group.name}：单败签表校验失败：${bracketError}`,
            en: `${group.name}: elimination bracket is invalid: ${bracketError}`,
          },
        });
        return;
      }
      brackets.set(index, { ...bracket, lockedAt: bracket.lockedAt ?? new Date().toISOString() });
    }

    let updated: TournamentCompetition = {
      ...competition,
      rosterLockedAt: competition.rosterLockedAt ?? new Date().toISOString(),
      groups: competition.groups.map((group, index) => {
        const bracket = brackets.get(index);
        return bracket ? { ...group, eliminationBracket: bracket } : group;
      }),
    };
    updated = startAllGroupsInCompetition(updated, scopeIndices);
    for (const index of scopeIndices) {
      const group = updated.groups[index];
      if (group.status === 'in_progress' && group.currentRound === 0) {
        updated = generateNextRoundForCompetition(updated, index);
      }
    }

    const currentGroup = updated.groups[updated.currentGroupIndex];
    set(
      {
        competition: updated,
        viewRound: currentGroup.currentRound > 0 ? currentGroup.currentRound : 0,
      },
      { label: 'Confirm all elimination brackets and start' }
    );
  },

  getEliminationBracketView: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    return group ? getEliminationBracketView(group) : { rounds: [] };
  },

  canChangeEliminationBracketResult: (groupIdx, round) => {
    const group = get().competition.groups[groupIdx];
    if (!group?.eliminationBracket) return true;
    return !hasPlayedDownstreamBracketMatches(group, round);
  }
  };
}
