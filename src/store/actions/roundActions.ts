import type { StoreGet, StoreSet } from './actionTypes';
import type { Match, Player, TournamentCompetition, TournamentGroup, TournamentStatus } from '../../types';
import { calculateAllWinRates, getRankedPlayers, getRoundGameType, generatePairings, PairingBlockedError } from '../../utils/swissPairing';
import { reconcileCompetitionRounds } from '../../utils/eliminationRepair';
import { generateNextRoundForCompetition } from '../roundActions';
import { isFinalRoundScored } from '../competitionState';
import { clearPlayoffs } from '../../utils/playoffs';
import {
  CONFIRM_FINISH_REQUIRES_FINAL_ROUND,
  getStageResultLockMessage,
  type StageLockMessage,
} from '../../utils/advancement';
import { logAudit } from '../../utils/auditLog';
import { saveSnapshot } from '../../utils/storage/snapshot';
import { getCurrentStageGroupIndices } from '../../utils/multiStage';
import type { CompetitionState } from '../useTournamentStore';


function resetMatchResult(match: Match): Match {
  return {
    ...match,
    result: 'pending',
    player1Games: undefined,
    player2Games: undefined,
    preDrop: undefined,
    resultSource: undefined,
    sourceSubmissionId: undefined,
    sourceSubmittedAt: undefined,
    evidenceRefs: undefined,
    evidenceHash: undefined,
    evidenceVerificationStatus: undefined,
    evidenceVerifiedBy: undefined,
    evidenceVerifiedAt: undefined,
    publicResultStatus: undefined,
    announcedAt: undefined,
    confirmationDeadlineAt: undefined,
    disputedAt: undefined,
    resultOverrides: undefined,
  };
}

function rollbackRoundPlayerStats(
  group: TournamentGroup,
  currentRound: number,
  preserveByes: boolean
): Player[] {
  const currentRoundMatches = group.matches.filter(m => m.round === currentRound);
  const playerMap = new Map<string, Player>(group.players.map(p => [p.id, { ...p }]));
  const isSingleElimination = group.pairingType === 'single_elimination';

  for (const match of currentRoundMatches) {
    const isPlayoff = !!match.isPlayoff;
    const wasPreDrop = !!match.preDrop;

    if (match.isBye) {
      if (preserveByes) continue;
      const p1 = playerMap.get(match.player1Id);
      if (p1 && match.result === 'player1') {
        if (isPlayoff) {
          p1.playoffWins = (p1.playoffWins || 0) - 1;
        } else {
          p1.points -= 1;
          p1.wins -= 1;
          p1.playedAgainst = p1.playedAgainst.filter(id => id !== 'bye');
          if (match.player1Games !== undefined && match.player2Games !== undefined) {
            p1.totalGames -= match.player1Games + match.player2Games;
            p1.wonGames -= match.player1Games;
          }
        }
      }
      continue;
    }

    const p1 = playerMap.get(match.player1Id);
    const p2 = playerMap.get(match.player2Id);
    if (!p1 || !p2) continue;

    if (isPlayoff) {
      if (match.result === 'player1') {
        p1.playoffWins = (p1.playoffWins || 0) - 1;
      } else if (match.result === 'player2') {
        p2.playoffWins = (p2.playoffWins || 0) - 1;
      }
      continue;
    }

    if (match.result === 'player1') {
      p1.points -= 1;
      p1.wins -= 1;
      if (!wasPreDrop) {
        p2.losses -= 1;
        p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2.id);
        p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1.id);
      } else {
        p2.dropped = false;
      }
      if (isSingleElimination) p2.eliminated = false;
    } else if (match.result === 'player2') {
      p2.points -= 1;
      p2.wins -= 1;
      if (!wasPreDrop) {
        p1.losses -= 1;
        p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2.id);
        p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1.id);
      } else {
        p1.dropped = false;
      }
      if (isSingleElimination) p1.eliminated = false;
    } else if (match.result === 'draw') {
      p1.losses -= 1;
      p2.losses -= 1;
      if (!wasPreDrop) {
        p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2.id);
        p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1.id);
      }
      if (isSingleElimination) {
        p1.eliminated = false;
        p2.eliminated = false;
      }
    }

    if (!wasPreDrop && match.player1Games !== undefined && match.player2Games !== undefined) {
      if (match.result === 'draw') {
        const lossGames = Math.max(match.player1Games, match.player2Games);
        p1.totalGames -= lossGames;
        p2.totalGames -= lossGames;
      } else {
        p1.totalGames -= match.player1Games + match.player2Games;
        p1.wonGames -= match.player1Games;
        p2.totalGames -= match.player1Games + match.player2Games;
        p2.wonGames -= match.player2Games;
      }
    }
  }

  return Array.from(playerMap.values());
}

function getPairingErrorMessage(error: unknown): StageLockMessage | null {
  if (error instanceof PairingBlockedError) {
    return { zh: error.zh, en: error.en };
  }
  return null;
}

type RoundActionKey =
  | 'generateNextRound'
  | 'generateNextRoundForGroup'
  | 'generateNextRoundAllGroups'
  | 'undoLastRound'
  | 'returnToPreviousRound'
  | 'returnToSetup'
  | 'confirmGroupFinish'
  | 'undoGroupFinish';

export function createRoundActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, RoundActionKey> {
  return {
  generateNextRound: () => {
    const original = get().competition;
    const originalIdx = original.currentGroupIndex;
    const originalGroup = original.groups[originalIdx];
    if (originalGroup?.graph) return;
    // 录入完一轮结果后，签表会提前把下一轮对阵挂到 matches 里（currentRound 可能还没跟上）。
    // 这种情况只需要把视图切到那一轮，不应再尝试生成更多轮次。
    const nextRoundAlreadyExists = Boolean(
      originalGroup
      && originalGroup.matches.some(match => match.round === originalGroup.currentRound + 1)
    );

    const reconciled = reconcileCompetitionRounds(original);
    if (reconciled !== original) {
      set({ competition: reconciled }, { label: '修复轮次状态' });
    }
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group) return;

    if (nextRoundAlreadyExists || group.currentRound >= group.totalRounds) {
      // 已经是最后一轮，或下一轮对阵已经生成：把当前视图切到这一轮，避免「点了没反应」。
      if (get().viewRound !== group.currentRound) {
        set({ viewRound: group.currentRound });
      }
      return;
    }

    const currentRoundMatches = group.matches.filter(match => match.round === group.currentRound);
    if (currentRoundMatches.some(match => match.result === 'pending')) {
      set({
        actionError: {
          zh: '本轮还有未完成的对阵，请先把当前轮所有比赛录完再生成下一轮。',
          en: 'This round still has unfinished matches. Complete every match in the current round before generating the next one.',
        },
      });
      return;
    }

    let updated: TournamentCompetition;
    try {
      updated = generateNextRoundForCompetition(competition, idx);
    } catch (error) {
      const pairingMessage = getPairingErrorMessage(error);
      if (pairingMessage) {
        set({ actionError: pairingMessage });
        return;
      }
      throw error;
    }
    if (group && updated.groups[idx].currentRound === group.currentRound) {
      set({
        actionError: {
          zh: '本轮还有未完成的对阵，或下一轮暂时无法生成，请检查对阵结果。',
          en: 'This round is not complete yet, or the next round cannot be generated. Please check the match results.',
        },
      });
      return;
    }
    set(
      { competition: updated, viewRound: updated.groups[idx].currentRound },
      { label: '生成下一轮' }
    );
  },

  generateNextRoundForGroup: (groupIdx: number) => {
    const original = get().competition;
    const originalGroup = original.groups[groupIdx];
    if (originalGroup?.graph) return;
    const nextRoundAlreadyExists = Boolean(
      originalGroup
      && originalGroup.matches.some(match => match.round === originalGroup.currentRound + 1)
    );

    const reconciled = reconcileCompetitionRounds(original);
    if (reconciled !== original) {
      set({ competition: reconciled }, { label: '修复轮次状态' });
    }
    const { competition } = get();
    const group = competition.groups[groupIdx];
    if (!group || group.status !== 'in_progress') return;

    const nextRound = group.currentRound + 1;
    if (nextRoundAlreadyExists || nextRound > group.totalRounds) {
      // 下一轮对阵已经生成（录入结果时签表会提前挂上），切过去即可，不应报错。
      if (groupIdx === competition.currentGroupIndex && get().viewRound !== group.currentRound) {
        set({ viewRound: group.currentRound });
      }
      return;
    }
    if (group.matches.some(match => match.round === nextRound)) {
      set({
        actionError: {
          zh: `${group.name}：数据里还存在没有对应上的下一轮对阵（轮次不连续），系统无法自动修复；请重新导入备份，或撤销到上一轮后重试。`,
          en: `${group.name}: the data has a next round without a continuous round history. Re-import the backup, or undo to the previous round and try again.`,
        },
      });
      return;
    }

    // 只有单败淘汰赛才走签表生成；瑞士轮即使残留签表也按正常配对生成（P1-4）。
    if (group.pairingType === 'single_elimination' && group.eliminationBracket) {
      const updated = generateNextRoundForCompetition(competition, groupIdx);
      if (updated.groups[groupIdx].currentRound === group.currentRound) {
        set({
          actionError: {
            zh: `${group.name}：本轮还有未完成的对阵，无法生成下一轮。`,
            en: `${group.name}: this round is not complete yet, so the next round cannot be generated.`,
          },
        });
        return;
      }
      set({ competition: updated }, { label: '生成小组下一轮' });
      return;
    }

    const roundGameType = getRoundGameType(group, nextRound);
    let pairingResult: ReturnType<typeof generatePairings>;
    try {
      pairingResult = generatePairings(
        group.players,
        nextRound,
        roundGameType,
        group.pairingType,
        group.matches,
        group.tiebreakRules
      );
    } catch (error) {
      const pairingMessage = getPairingErrorMessage(error);
      if (pairingMessage) {
        set({ actionError: pairingMessage });
        return;
      }
      throw error;
    }
    const { matches, updatedPlayers: pairedPlayers } = pairingResult;

    // 使用配对后更新的选手（含上下匹配标记/次数）
    const playerMap = new Map(pairedPlayers.map(p => [p.id, { ...p }]));
    for (const match of matches) {
      if (match.isBye && match.result === 'player1') {
        const p = playerMap.get(match.player1Id);
        if (p) {
          p.points += 1;
          p.wins += 1;
          p.playedAgainst.push('bye');
          if (match.player1Games !== undefined && match.player2Games !== undefined) {
            p.totalGames += match.player1Games + match.player2Games;
            p.wonGames += match.player1Games;
          }
        }
      }
    }
    let updatedPlayers = Array.from(playerMap.values());
    const allMatches = [...group.matches, ...matches];
    updatedPlayers = calculateAllWinRates(updatedPlayers, allMatches, group.gameType);

    const updatedGroups = [...competition.groups];
    updatedGroups[groupIdx] = { ...group, currentRound: nextRound, matches: allMatches, players: updatedPlayers };
    const updated = { ...competition, groups: updatedGroups };
    set({ competition: updated }, { label: '生成小组下一轮' });
  },

  generateNextRoundAllGroups: () => {
    const reconciled = reconcileCompetitionRounds(get().competition);
    if (reconciled !== get().competition) {
      set({ competition: reconciled }, { label: '修复轮次状态' });
    }
    const { competition } = get();

    // 为所有 in_progress 且当前轮已完成的小组生成下一轮
    for (let i = 0; i < competition.groups.length; i++) {
      const g = competition.groups[i];
      if (g.status !== 'in_progress') continue;
      if (g.currentRound >= g.totalRounds) continue;

      // 检查当前轮是否全部完成
      const currentMatches = g.matches.filter(m => m.round === g.currentRound);
      const allDone = currentMatches.length > 0 && currentMatches.every(m => m.result !== 'pending');
      if (!allDone) continue;

      get().generateNextRoundForGroup(i);
    }

    // 同步当前小组的 viewRound
    const updated = get().competition;
    const currentGroup = updated.groups[updated.currentGroupIndex];
    set({ viewRound: currentGroup.currentRound > 0 ? currentGroup.currentRound : 0 });
  },

  undoLastRound: () => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const lockedMessage = getStageResultLockMessage(competition, competition.groups[idx]?.stageId);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }
    if (competition.groups[idx]?.graph) return;
    const group = clearPlayoffs(competition.groups[idx]);
    if (group.currentRound <= 0) return;

    const currentRound = group.currentRound;

    if (group.eliminationBracket) {
      const resetMatches = group.matches
        .filter(match => !match.bracketNodeId || match.round <= currentRound)
        .map(match =>
          match.round === currentRound && !match.isBye ? resetMatchResult(match) : match
        );
      const updatedPlayers = getRankedPlayers(
        calculateAllWinRates(
          rollbackRoundPlayerStats(group, currentRound, true),
          resetMatches,
          group.gameType
        ),
        group.gameType,
        group.pairingType,
        group.tiebreakRules
      );
      const updatedGroups = [...competition.groups];
      updatedGroups[idx] = {
        ...group,
        matches: resetMatches,
        players: updatedPlayers,
        status: 'in_progress' as TournamentStatus,
      };
      set(
        { competition: { ...competition, groups: updatedGroups }, viewRound: currentRound },
        { label: `Clear round ${currentRound} results` }
      );
      return;
    }

    // Keep the current pairings and reset their results so referees can
    // immediately re-enter them. Automatic byes remain unchanged.
    const remainingMatches = group.matches.map(match =>
      match.round === currentRound && !match.isBye
        ? resetMatchResult(match)
        : match
    );

    const updatedPlayers = calculateAllWinRates(
      rollbackRoundPlayerStats(group, currentRound, true),
      remainingMatches,
      group.gameType
    );

    const updatedGroups = [...competition.groups];
    updatedGroups[idx] = {
      ...group,
      currentRound,
      matches: remainingMatches,
      players: updatedPlayers,
      status: 'in_progress' as TournamentStatus,
    };
    const updated = { ...competition, groups: updatedGroups };
    set(
      { competition: updated, viewRound: currentRound },
      { label: `撤回第${currentRound}轮` }
    );
    void logAudit('round-undo', `Round ${currentRound} undone`, { round: currentRound });
  },

  returnToPreviousRound: () => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const lockedMessage = getStageResultLockMessage(competition, competition.groups[idx]?.stageId);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }
    if (competition.groups[idx]?.graph) return;
    const group = clearPlayoffs(competition.groups[idx]);
    const currentRound = group.currentRound;
    if (currentRound <= 1) return;

    if (group.eliminationBracket) {
      const hasEnteredResult = group.matches.some(match =>
        match.round === currentRound && !match.isBye && match.result !== 'pending'
      );
      if (!hasEnteredResult) return;
      const remainingMatches = group.matches.filter(match =>
        !match.bracketNodeId || match.round < currentRound
      );
      const previousRound = currentRound - 1;
      const updatedPlayers = getRankedPlayers(
        calculateAllWinRates(
          rollbackRoundPlayerStats(group, currentRound, false),
          remainingMatches,
          group.gameType
        ),
        group.gameType,
        group.pairingType,
        group.tiebreakRules
      );
      const updatedGroups = [...competition.groups];
      updatedGroups[idx] = {
        ...group,
        currentRound: previousRound,
        matches: remainingMatches,
        players: updatedPlayers,
        status: 'in_progress' as TournamentStatus,
      };
      set(
        {
          competition: { ...competition, groups: updatedGroups },
          viewRound: previousRound,
        },
        { label: `Return from elimination round ${currentRound} to ${previousRound}` }
      );
      void logAudit('round-return', `Returned from elimination round ${currentRound} to ${previousRound}`, {
        fromRound: currentRound,
        toRound: previousRound,
      });
      return;
    }

    const remainingMatches = group.matches.filter(match => match.round !== currentRound);
    const previousRound = currentRound - 1;
    const updatedPlayers = calculateAllWinRates(
      rollbackRoundPlayerStats(group, currentRound, false),
      remainingMatches,
      group.gameType
    );

    const updatedGroups = [...competition.groups];
    updatedGroups[idx] = {
      ...group,
      currentRound: previousRound,
      matches: remainingMatches,
      players: updatedPlayers,
      status: 'in_progress' as TournamentStatus,
    };
    const updated = { ...competition, groups: updatedGroups };
    set(
      { competition: updated, viewRound: previousRound },
      { label: `退回第${previousRound}轮` }
    );
    void logAudit('round-return', `Returned from round ${currentRound} to round ${previousRound}`, {
      fromRound: currentRound,
      toRound: previousRound,
    });
  },

  returnToSetup: () => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const lockedMessage = getStageResultLockMessage(competition, competition.groups[idx]?.stageId);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }
    if (competition.groups[idx]?.graph) return;
    const group = clearPlayoffs(competition.groups[idx]);
    if (group.currentRound !== 1) return;

    if (group.eliminationBracket) {
      const hasEnteredResult = group.matches.some(match =>
        match.round === 1 && !match.isBye && match.result !== 'pending'
      );
      if (hasEnteredResult) return;
      const remainingMatches = group.matches.filter(match => match.round !== 1);
      const updatedPlayers = calculateAllWinRates(
        rollbackRoundPlayerStats(group, 1, false),
        remainingMatches,
        group.gameType
      );
      const updatedGroups = [...competition.groups];
      updatedGroups[idx] = {
        ...group,
        eliminationBracket: {
          ...group.eliminationBracket,
          lockedAt: undefined,
        },
        currentRound: 0,
        matches: remainingMatches,
        players: updatedPlayers,
        status: 'setup' as TournamentStatus,
      };
      const allGroupsInSetup = updatedGroups.every(item => item.status === 'setup');
      set(
        {
          competition: {
            ...competition,
            groups: updatedGroups,
            rosterLockedAt: allGroupsInSetup ? undefined : competition.rosterLockedAt,
          },
          viewRound: 0,
        },
        { label: 'Return to setup' }
      );
      return;
    }

    const hasEnteredResult = group.matches.some(match =>
      match.round === 1
      && !match.isBye
      && match.result !== 'pending'
    );
    if (hasEnteredResult) return;

    const remainingMatches = group.matches.filter(match => match.round !== 1);
    const updatedPlayers = calculateAllWinRates(
      rollbackRoundPlayerStats(group, 1, false),
      remainingMatches,
      group.gameType
    );
    const updatedGroups = [...competition.groups];
    updatedGroups[idx] = {
      ...group,
      currentRound: 0,
      matches: remainingMatches,
      players: updatedPlayers,
      status: 'setup' as TournamentStatus,
    };
    const allGroupsInSetup = updatedGroups.every(item => item.status === 'setup');
    const updated = {
      ...competition,
      groups: updatedGroups,
      rosterLockedAt: allGroupsInSetup ? undefined : competition.rosterLockedAt,
    };
    set(
      { competition: updated, viewRound: 0 },
      { label: '撤回至开赛设置' }
    );
    void logAudit('round-undo', 'Round 1 returned to setup', { round: 1 });
  },

  confirmGroupFinish: (groupIdx?: number) => {
    const { competition } = get();
    const indices = groupIdx === undefined
      ? (getCurrentStageGroupIndices(competition) ?? [competition.currentGroupIndex])
      : [groupIdx];
    const groups = indices.map(index => competition.groups[index]).filter(Boolean);
    const lockedMessage = groups
      .map(group => getStageResultLockMessage(competition, group.stageId))
      .find(Boolean);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }
    const incomplete = groups.find(group => group.status !== 'completed'
      && !isFinalRoundScored(group));
    if (incomplete) {
      set({ actionError: CONFIRM_FINISH_REQUIRES_FINAL_ROUND });
      return;
    }

    const updatedGroups = [...competition.groups];
    for (const index of indices) {
      const group = updatedGroups[index];
      if (group && group.status !== 'completed') updatedGroups[index] = { ...group, status: 'completed' };
    }
    const updated = { ...competition, groups: updatedGroups };
    set(
      { competition: updated, actionError: null },
      { label: `确认结束比赛·${groups.map(group => group.name).join('、')}` }
    );
    void logAudit('tournament-finish', `Groups confirmed finished: ${groups.map(group => group.name).join(', ')}`, {
      groups: groups.map(group => `${group.name}#${group.id}@${group.currentRound}`).join(','),
    });
    try {
      void saveSnapshot(updated, `${groups.map(group => group.name).join('、')}·确认结束`, { replaceSameLabel: true });
    } catch { /* 快照失败不影响主流程 */ }
  },

  undoGroupFinish: (groupIdx?: number) => {
    const { competition } = get();
    const indices = groupIdx === undefined
      ? (getCurrentStageGroupIndices(competition) ?? [competition.currentGroupIndex])
      : [groupIdx];
    const groups = indices.map(index => competition.groups[index]).filter(Boolean);
    if (groups.length === 0 || groups.every(group => group.status !== 'completed')) return;
    const lockedMessage = groups
      .map(group => getStageResultLockMessage(competition, group.stageId))
      .find(Boolean);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }

    const updatedGroups = [...competition.groups];
    for (const index of indices) {
      const group = updatedGroups[index];
      if (group?.status === 'completed' && !group.graph) updatedGroups[index] = { ...group, status: 'in_progress' };
    }
    const updated = { ...competition, groups: updatedGroups };
    set(
      {
        competition: updated,
        actionError: null,
        viewRound: competition.groups[competition.currentGroupIndex].currentRound > 0
          ? competition.groups[competition.currentGroupIndex].currentRound
          : 0,
      },
      { label: `撤回比赛结束·${groups.map(group => group.name).join('、')}` }
    );
    void logAudit('tournament-undo-finish', `Groups finish reverted: ${groups.map(group => group.name).join(', ')}`, {
      groups: groups.map(group => `${group.name}#${group.id}`).join(','),
    });
  }
  };
}
