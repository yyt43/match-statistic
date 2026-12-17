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
import {
  assignGraphBracketSlot,
  createOrderedGraphSlots,
  createRandomGraphSlots,
  swapGraphBracketSlots,
  validateGraphBracketSlots,
} from '../../utils/graphBracketSetup';
import { validateGraph } from '../../utils/matchGraph';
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
    zh: `淘汰签表校验失败：${message}`,
    en: `Elimination bracket is invalid: ${message}`,
  };
}

function isBracketGroup(group: TournamentGroup | undefined): group is TournamentGroup {
  return !!group
    && group.status === 'setup'
    && (group.pairingType === 'single_elimination' || group.pairingType === 'double_elimination');
}

function createPreparedBracketGroup(group: TournamentGroup): TournamentGroup | null {
  if (!isBracketGroup(group)) return null;
  if (group.pairingType === 'single_elimination') {
    const existing = group.eliminationBracket;
    const bracket = existing && !validateEliminationBracket(existing, group.players)
      ? existing
      : createOrderedEliminationBracket(group.players);
    return { ...group, eliminationBracket: bracket };
  }
  if (!group.graph || validateGraph(group.graph).length > 0) return null;
  const existingSlots = group.graphSlots && !validateGraphBracketSlots(group, group.graphSlots)
    ? [...group.graphSlots]
    : null;
  return {
    ...group,
    graphSlots: existingSlots ?? createOrderedGraphSlots(group),
    graphSlotsLockedAt: undefined,
  };
}

function validatePreparedGroup(group: TournamentGroup): string | null {
  if (group.pairingType === 'single_elimination') {
    if (!group.eliminationBracket) return 'Preparation failed.';
    return validateEliminationBracket(group.eliminationBracket, group.players);
  }
  if (group.pairingType === 'double_elimination') {
    if (!group.graph) return 'Double-elimination graph is missing.';
    const graphError = validateGraph(group.graph).join('; ');
    return graphError || validateGraphBracketSlots(group);
  }
  return null;
}

function lockPreparedGroup(group: TournamentGroup, lockedAt: string): TournamentGroup {
  if (group.pairingType === 'single_elimination') {
    return {
      ...group,
      eliminationBracket: group.eliminationBracket
        ? { ...group.eliminationBracket, lockedAt }
        : group.eliminationBracket,
    };
  }
  return { ...group, graphSlotsLockedAt: lockedAt };
}

type BracketActionKey =
  | 'prepareStartBracket'
  | 'resetStartBracketOrder'
  | 'randomizeStartBracket'
  | 'swapStartBracketSlots'
  | 'assignStartBracketSlot'
  | 'confirmStartBracket'
  | 'confirmStartBracketsAndStartAll'
  | 'getEliminationBracketView'
  | 'canChangeEliminationBracketResult';

export function createEliminationActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, BracketActionKey> {
  return {
  prepareStartBracket: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    const prepared = createPreparedBracketGroup(group);
    if (!prepared) {
      set({ actionError: getBracketErrorMessage('Unable to prepare the bracket.') });
      return;
    }
    const error = validatePreparedGroup(prepared);
    if (error) {
      set({ actionError: getBracketErrorMessage(error) });
      return;
    }
    const updated = updateGroupAtIndex(competition, idx, () => prepared);
    set({ competition: updated }, { label: '准备淘汰签表' });
  },

  resetStartBracketOrder: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    if (group.pairingType === 'single_elimination' && group.eliminationBracket?.lockedAt) return;
    if (group.pairingType === 'double_elimination' && group.graphSlotsLockedAt) return;
    const updated = updateGroupAtIndex(competition, idx, current => (
      current.pairingType === 'single_elimination'
        ? { ...current, eliminationBracket: createOrderedEliminationBracket(current.players) }
        : { ...current, graphSlots: createOrderedGraphSlots(current), graphSlotsLockedAt: undefined }
    ));
    set({ competition: updated }, { label: '恢复名单顺序签位' });
  },

  randomizeStartBracket: (groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    if (group.pairingType === 'single_elimination' && group.eliminationBracket?.lockedAt) return;
    if (group.pairingType === 'double_elimination' && group.graphSlotsLockedAt) return;
    const updated = updateGroupAtIndex(competition, idx, current => (
      current.pairingType === 'single_elimination'
        ? { ...current, eliminationBracket: createRandomEliminationBracket(current.players) }
        : { ...current, graphSlots: createRandomGraphSlots(current), graphSlotsLockedAt: undefined }
    ));
    set({ competition: updated }, { label: '随机重抽淘汰签表' });
  },

  swapStartBracketSlots: (firstIndex, secondIndex, groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    if (group.pairingType === 'single_elimination') {
      if (!group.eliminationBracket || group.eliminationBracket.lockedAt) return;
      const updated = updateGroupAtIndex(competition, idx, current => ({
        ...current,
        eliminationBracket: current.eliminationBracket
          ? swapBracketSlots(current.eliminationBracket, firstIndex, secondIndex)
          : current.eliminationBracket,
      }));
      set({ competition: updated }, { label: '交换单败签位' });
      return;
    }
    if (group.graphSlotsLockedAt) return;
    const slots = group.graphSlots ?? createOrderedGraphSlots(group);
    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      graphSlots: swapGraphBracketSlots(slots, firstIndex, secondIndex),
      graphSlotsLockedAt: undefined,
    }));
    set({ competition: updated }, { label: '交换双败签位' });
  },

  assignStartBracketSlot: (slotIndex, playerId, groupIdx) => {
    const { competition } = get();
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    if (group.pairingType === 'single_elimination') {
      if (!group.eliminationBracket || group.eliminationBracket.lockedAt) return;
      const updated = updateGroupAtIndex(competition, idx, current => ({
        ...current,
        eliminationBracket: current.eliminationBracket
          ? assignBracketSlot(current.eliminationBracket, slotIndex, playerId)
          : current.eliminationBracket,
      }));
      set({ competition: updated }, { label: '指定单败签位' });
      return;
    }
    if (group.graphSlotsLockedAt) return;
    const slots = group.graphSlots ?? createOrderedGraphSlots(group);
    const updated = updateGroupAtIndex(competition, idx, current => ({
      ...current,
      graphSlots: assignGraphBracketSlot(slots, slotIndex, playerId),
      graphSlotsLockedAt: undefined,
    }));
    set({ competition: updated }, { label: '指定双败签位' });
  },

  confirmStartBracket: (groupIdx) => {
    const { competition } = get();
    const rosterValidation = validateRoster(competition);
    if (!rosterValidation.valid) {
      set({ actionError: getRosterErrorMessage(rosterValidation) });
      return;
    }
    const idx = groupIdx ?? competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!isBracketGroup(group)) return;
    const prepared = createPreparedBracketGroup(group);
    if (!prepared) return;
    if (prepared.pairingType === 'double_elimination' && prepared.graphSlotsLockedAt) return;
    if (prepared.pairingType === 'double_elimination') {
      const error = validatePreparedGroup(prepared);
      if (error) {
        set({ actionError: getBracketErrorMessage(error) });
        return;
      }
    } else {
      const error = validatePreparedGroup(prepared);
      if (error) {
        set({ actionError: getBracketErrorMessage(error) });
        return;
      }
    }

    const lockedAt = new Date().toISOString();
    let updated = updateGroupAtIndex(competition, idx, () => lockPreparedGroup(prepared, lockedAt));
    if (!getCurrentStageGroupIndices(updated)) {
      updated = { ...updated, rosterLockedAt: updated.rosterLockedAt ?? lockedAt };
    }
    updated = startTournamentForGroup(updated, idx, group.totalRounds);
    updated = generateNextRoundForCompetition(updated, idx);
    set(
      { competition: updated, viewRound: updated.groups[idx].currentRound },
      { label: 'Confirm bracket and start' },
    );
  },

  confirmStartBracketsAndStartAll: (groupIndices) => {
    const { competition } = get();
    const rosterValidation = validateRoster(competition);
    if (!rosterValidation.valid) {
      set({ actionError: getRosterErrorMessage(rosterValidation) });
      return;
    }
    const currentStageIndices = getCurrentStageGroupIndices(competition);
    const scopeIndices = currentStageIndices
      ?? competition.groups.map((_, index) => index);
    const scope = new Set(scopeIndices);
    const indices = Array.from(new Set(groupIndices)).filter(index => scope.has(index));
    const lockedAt = new Date().toISOString();
    const prepared = new Map<number, TournamentGroup>();
    for (const index of indices) {
      const group = competition.groups[index];
      if (!isBracketGroup(group)) continue;
      const candidate = createPreparedBracketGroup(group);
      if (!candidate) {
        set({ actionError: getBracketErrorMessage(`${group.name}: unable to prepare bracket.`) });
        return;
      }
      const error = validatePreparedGroup(candidate);
      if (error) {
        set({
          actionError: {
            zh: `${group.name}：淘汰签表校验失败：${error}`,
            en: `${group.name}: elimination bracket is invalid: ${error}`,
          },
        });
        return;
      }
      prepared.set(index, lockPreparedGroup(candidate, lockedAt));
    }

    let updated: TournamentCompetition = {
      ...competition,
      rosterLockedAt: currentStageIndices
        ? competition.rosterLockedAt
        : competition.rosterLockedAt ?? lockedAt,
      groups: competition.groups.map((group, index) => prepared.get(index) ?? group),
    };
    updated = startAllGroupsInCompetition(updated, scopeIndices);
    for (const index of scopeIndices) {
      const group = updated.groups[index];
      if (group?.status === 'in_progress' && group.currentRound === 0) {
        updated = generateNextRoundForCompetition(updated, index);
      }
    }
    const currentGroup = updated.groups[updated.currentGroupIndex];
    set(
      {
        competition: updated,
        viewRound: currentGroup.currentRound > 0 ? currentGroup.currentRound : 0,
      },
      { label: 'Confirm brackets and start' },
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
  },
  };
}
