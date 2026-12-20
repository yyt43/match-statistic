import { scoreGraphNode } from '../scoreGraph';
import type { StoreGet, StoreSet } from './actionTypes';
import type { MatchResult, Player, TournamentGroup } from '../../types';
import { getRankedPlayers, getRoundGameType, calculateAllWinRates } from '../../utils/swissPairing';
import { updateGroupAtIndex, isRoundComplete } from '../competitionState';
import { rebuildEliminationMatchesAfterResult } from '../../utils/elimination';
import { clearPlayoffs, recordPlayoffResult } from '../../utils/playoffs';
import { applyMatchResultToMap, revertMatchResult, singleBracketPlayers } from '../matchResultMutators';
import { getWinningGames, normalizeResultScore } from '../../utils/matchResult';
import { saveSnapshot } from '../../utils/storage/snapshot';
import { logAudit } from '../../utils/auditLog';
import { getStageResultLockMessage, COMPETITION_FINISHED_LOCK } from '../../utils/advancement';
import type { CompetitionState } from '../useTournamentStore';

function hasPlayoffData(group: TournamentGroup): boolean {
  return (group.playoffBrackets?.length ?? 0) > 0 || group.matches.some(match => match.isPlayoff);
}

function hasRegularResultChanged(
  match: TournamentGroup['matches'][number],
  result: MatchResult,
  player1Games?: number,
  player2Games?: number,
  preDrop?: boolean
): boolean {
  if (match.result === 'draw' && result === 'draw') return false;
  return match.result !== result
    || match.player1Games !== player1Games
    || match.player2Games !== player2Games
    || !!match.preDrop !== !!preDrop;
}

type MatchActionKey =
  | 'scoreGraph'
  | 'updateMatchResult'
  | 'setViewRound'
  | 'updateMatchResultForGroup'
  | 'updateMatchPlayers'
  | 'batchUpdateRoundMatches'
  | 'reorderMatches';

export function createMatchActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, MatchActionKey> {
  return {
  scoreGraph: (nodeId, left, right, confirmedImpact, preDrop) => {
    const { competition, isReadOnly } = get();
    if (isReadOnly) return;
    const updated = scoreGraphNode(competition, nodeId, left, right, confirmedImpact, preDrop);
    if (updated === competition) return;
    set({ competition: updated, actionError: null }, { label: `签表录分 · ${nodeId}` });
    void logAudit('match-result', nodeId, { nodeId, left, right, cleared: confirmedImpact?.join(',') });
  },
  updateMatchResult: (matchId: string, result: MatchResult, player1Games?: number, player2Games?: number, preDrop?: boolean) => {
    const { competition } = get();
    const idx = competition.currentGroupIndex;
    const storedGroup = competition.groups[idx];
    const lockedMessage = getStageResultLockMessage(competition, storedGroup?.stageId);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }

    if (storedGroup.graph) return;
    const matchIndex = storedGroup.matches.findIndex(m => m.id === matchId);
    if (matchIndex === -1) return;

    const storedMatch = storedGroup.matches[matchIndex];
    if (storedMatch.isBye) return;
    if (storedMatch.result !== 'pending'
      && (storedMatch.resultSource === 'import' || storedMatch.resultSource === 'referee_override')
      && (storedMatch.result !== result
        || storedMatch.player1Games !== player1Games
        || storedMatch.player2Games !== player2Games)) {
      return;
    }

    // 比赛已确认结束：只允许改加赛，常规赛果需先撤回结束。
    if (storedGroup.status === 'completed' && !storedMatch.isPlayoff) {
      set({ actionError: COMPETITION_FINISHED_LOCK });
      return;
    }

    if (storedMatch.isPlayoff) {
      const updated = updateGroupAtIndex(competition, idx, currentGroup => recordPlayoffResult(currentGroup, matchId, result, player1Games, player2Games, preDrop));
      set({ competition: updated }, { label: '修改加赛结果' });
      void logAudit('match-result', `${matchId} -> ${result}`, { matchId, result });
      return;
    }

    if (
      storedGroup.eliminationBracket
      && storedMatch.bracketNodeId
      && storedMatch.result !== 'pending'
      && (
        result !== storedMatch.result
        || player1Games !== storedMatch.player1Games
        || player2Games !== storedMatch.player2Games
      )
      && !get().canChangeEliminationBracketResult(idx, storedMatch.round)
    ) {
      return;
    }

    if (storedGroup.eliminationBracket && preDrop) {
      if (result !== 'player1' && result !== 'player2') return;
      const wins = getWinningGames(getRoundGameType(storedGroup, storedMatch.round));
      player1Games = result === 'player1' ? wins : 0;
      player2Games = result === 'player2' ? wins : 0;
    }
    const normalizedScore = normalizeResultScore(
      result,
      getRoundGameType(storedGroup, storedMatch.round),
      player1Games,
      player2Games
    );
    const normalizedPlayer1Games = normalizedScore.player1Games;
    const normalizedPlayer2Games = normalizedScore.player2Games;

    const playoffsCleared = hasPlayoffData(storedGroup)
      && hasRegularResultChanged(storedMatch, result, player1Games, player2Games, preDrop);
    const group = playoffsCleared ? clearPlayoffs(storedGroup) : storedGroup;
    const match = group.matches[matchIndex];
    const oldResult = match.result;
    const oldPreDrop = !!match.preDrop;

    const playerMap = new Map<string, Player>(group.players.map(p => [p.id, { ...p }]));

    const isSingleElimination = group.pairingType === 'single_elimination';

    if (oldResult !== 'pending') {
      revertMatchResult(playerMap, match, oldResult, oldPreDrop, isSingleElimination);
    }

    if (result !== 'pending') {
      applyMatchResultToMap(
        playerMap,
        match,
        result,
        !!preDrop,
        isSingleElimination,
        normalizedPlayer1Games,
        normalizedPlayer2Games,
        getRoundGameType(group, match.round)
      );
    }

    let updatedMatches = [...group.matches];
    updatedMatches[matchIndex] = {
      ...match,
      result,
      player1Games: normalizedPlayer1Games,
      player2Games: normalizedPlayer2Games,
      preDrop: !!preDrop,
      resultSource: match.resultSource ?? 'manual',
    };
    if (group.eliminationBracket && match.bracketNodeId && oldResult !== result) {
      updatedMatches = rebuildEliminationMatchesAfterResult(
        { ...group, matches: updatedMatches },
        match.round
      );
    }

    let updatedPlayers = Array.from(playerMap.values());
    updatedPlayers = calculateAllWinRates(updatedPlayers, updatedMatches, group.gameType);

    const rankedPlayers = getRankedPlayers(
      updatedPlayers,
      group.gameType,
      group.pairingType,
      group.tiebreakRules
    );
    const previousRankMap = new Map(
      getRankedPlayers(
        group.players,
        group.gameType,
        group.pairingType,
        group.tiebreakRules
      ).map((p, i) => [p.id, i + 1])
    );
    updatedPlayers = (group.eliminationBracket ? singleBracketPlayers(group, updatedMatches) : rankedPlayers).map(p => ({ ...p, previousRank: previousRankMap.get(p.id) }));

    const updatedGroups = [...competition.groups];
    updatedGroups[idx] = {
      ...group,
      matches: updatedMatches,
      players: updatedPlayers,
    };
    const updated = { ...competition, groups: updatedGroups };
    set(
      { competition: updated, ...(playoffsCleared ? { viewRound: group.currentRound } : {}) },
      { label: playoffsCleared ? '修改比赛结果并清除加赛' : '修改比赛结果' }
    );
    void logAudit('match-result', `${matchId} -> ${result}`, { matchId, result, playoffsCleared });

    const hasCompletedCurrentRound = isRoundComplete({ ...group, matches: updatedMatches, players: updatedPlayers });

    if (hasCompletedCurrentRound) {
      try {
        void saveSnapshot(
          updated,
          `${group.name}·第${group.currentRound}轮完赛`,
          { replaceSameLabel: true }
        );
      } catch { /* 快照失败不影响主流程 */ }
    }
  },

  setViewRound: (round: number) => {
    set({ viewRound: round });
  },

  updateMatchResultForGroup: (groupIdx: number, matchId: string, result: MatchResult, player1Games?: number, player2Games?: number, preDrop?: boolean) => {
    const { competition } = get();
    const storedGroup = competition.groups[groupIdx];
    if (!storedGroup) return;
    const lockedMessage = getStageResultLockMessage(competition, storedGroup.stageId);
    if (lockedMessage) {
      set({ actionError: lockedMessage });
      return;
    }

    if (storedGroup.graph) return;
    const matchIndex = storedGroup.matches.findIndex(m => m.id === matchId);
    if (matchIndex === -1) return;

    const storedMatch = storedGroup.matches[matchIndex];
    if (storedMatch.isBye) return;
    if (storedMatch.result !== 'pending'
      && (storedMatch.resultSource === 'import' || storedMatch.resultSource === 'referee_override')
      && (storedMatch.result !== result
        || storedMatch.player1Games !== player1Games
        || storedMatch.player2Games !== player2Games)) {
      return;
    }
    if (storedMatch.isPlayoff) {
      const groups = [...competition.groups];
      groups[groupIdx] = recordPlayoffResult(storedGroup, matchId, result, player1Games, player2Games, preDrop);
      const updated = { ...competition, groups };
      set({ competition: updated }, { label: '修改小组比赛结果' });
      void logAudit('match-result', `${matchId} -> ${result}`, { matchId, result });
      return;
    }

    if (
      storedGroup.eliminationBracket
      && storedMatch.bracketNodeId
      && storedMatch.result !== 'pending'
      && (
        result !== storedMatch.result
        || player1Games !== storedMatch.player1Games
        || player2Games !== storedMatch.player2Games
      )
      && !get().canChangeEliminationBracketResult(groupIdx, storedMatch.round)
    ) {
      return;
    }

    if (storedGroup.eliminationBracket && preDrop) {
      if (result !== 'player1' && result !== 'player2') return;
      const wins = getWinningGames(getRoundGameType(storedGroup, storedMatch.round));
      player1Games = result === 'player1' ? wins : 0;
      player2Games = result === 'player2' ? wins : 0;
    }
    const normalizedScore = normalizeResultScore(
      result,
      getRoundGameType(storedGroup, storedMatch.round),
      player1Games,
      player2Games
    );
    const normalizedPlayer1Games = normalizedScore.player1Games;
    const normalizedPlayer2Games = normalizedScore.player2Games;

    const playoffsCleared = hasPlayoffData(storedGroup)
      && hasRegularResultChanged(storedMatch, result, player1Games, player2Games, preDrop);
    const group = playoffsCleared ? clearPlayoffs(storedGroup) : storedGroup;
    const match = group.matches[matchIndex];
    const oldResult = match.result;
    const oldPreDrop = !!match.preDrop;

    const playerMap = new Map<string, Player>(group.players.map(p => [p.id, { ...p }]));

    const isSingleElimination = group.pairingType === 'single_elimination';

    if (oldResult !== 'pending') {
      revertMatchResult(playerMap, match, oldResult, oldPreDrop, isSingleElimination);
    }

    if (result !== 'pending') {
      applyMatchResultToMap(
        playerMap,
        match,
        result,
        !!preDrop,
        isSingleElimination,
        normalizedPlayer1Games,
        normalizedPlayer2Games,
        getRoundGameType(group, match.round)
      );
    }

    let updatedMatches = [...group.matches];
    updatedMatches[matchIndex] = {
      ...match,
      result,
      player1Games: normalizedPlayer1Games,
      player2Games: normalizedPlayer2Games,
      preDrop: !!preDrop,
      resultSource: match.resultSource ?? 'manual',
    };
    if (group.eliminationBracket && match.bracketNodeId && oldResult !== result) {
      updatedMatches = rebuildEliminationMatchesAfterResult(
        { ...group, matches: updatedMatches },
        match.round
      );
    }

    let updatedPlayers = Array.from(playerMap.values());
    updatedPlayers = calculateAllWinRates(updatedPlayers, updatedMatches, group.gameType);

    const rankedPlayers = getRankedPlayers(
      updatedPlayers,
      group.gameType,
      group.pairingType,
      group.tiebreakRules
    );
    const previousRankMap = new Map(
      getRankedPlayers(
        group.players,
        group.gameType,
        group.pairingType,
        group.tiebreakRules
      ).map((p, i) => [p.id, i + 1])
    );
    updatedPlayers = (group.eliminationBracket ? singleBracketPlayers(group, updatedMatches) : rankedPlayers).map(p => ({ ...p, previousRank: previousRankMap.get(p.id) }));

    const updatedGroups = [...competition.groups];
    updatedGroups[groupIdx] = {
      ...group,
      matches: updatedMatches,
      players: updatedPlayers,
    };
    const updated = { ...competition, groups: updatedGroups };
    const shouldResetViewRound = playoffsCleared && groupIdx === competition.currentGroupIndex;
    if (shouldResetViewRound) {
      set({ viewRound: group.currentRound });
    }
    set({ competition: updated }, { label: '修改小组比赛结果' });
    void logAudit('match-result', `${matchId} -> ${result}`, { matchId, result, playoffsCleared });
  },

  updateMatchPlayers: (matchId: string, player1Id: string, player2Id: string) => {
    const { competition } = get();
    const group = competition.groups[competition.currentGroupIndex];
    if (!group) return;
    if (player1Id && player2Id && player1Id === player2Id) return;

    const matchIndex = group.matches.findIndex(m => m.id === matchId);
    if (matchIndex === -1) return;

    const match = group.matches[matchIndex];
    if (match.result !== 'pending') return;
    if (group.graph || group.eliminationBracket?.lockedAt) return;

    const updatedMatches = [...group.matches];
    updatedMatches[matchIndex] = { ...match, player1Id, player2Id };

    const updatedGroups = [...competition.groups];
    updatedGroups[competition.currentGroupIndex] = { ...group, matches: updatedMatches };
    const updated = { ...competition, groups: updatedGroups };
    set({ competition: updated }, { label: '调整对阵选手' });
  },

  batchUpdateRoundMatches: (round: number, updates: { matchId: string; player1Id: string; player2Id: string; isBye?: boolean }[]) => {
    const { competition } = get();
    const group = competition.groups[competition.currentGroupIndex];
    if (!group) return;
    if (group.graph || group.eliminationBracket?.lockedAt) return;

    const updatedMatches = group.matches.map(m => {
      const update = updates.find(u => u.matchId === m.id);
      if (update && m.result === 'pending') {
        const newIsBye = update.isBye ?? m.isBye;
        if (newIsBye && update.player1Id === 'bye') return m;
        if (!newIsBye && (update.player1Id === 'bye' || update.player2Id === 'bye')) return m;
        if (!newIsBye && update.player1Id === update.player2Id) return m;
        const roundGt = getRoundGameType(group, round);
        const byeWins = roundGt === 'bo7' ? 4 : roundGt === 'bo5' ? 3 : roundGt === 'bo3' ? 2 : 1;
        return {
          ...m,
          player1Id: update.player1Id,
          player2Id: newIsBye ? 'bye' : update.player2Id,
          isBye: newIsBye,
          result: newIsBye ? 'player1' as const : 'pending' as const,
          player1Games: newIsBye ? byeWins : undefined,
          player2Games: newIsBye ? 0 : undefined,
        };
      }
      return m;
    });

    const playerMap = new Map(group.players.map(player => [player.id, { ...player }]));
    const isSingleElimination = group.pairingType === 'single_elimination';
    let addedAutomaticBye = false;
    updatedMatches.forEach((match, index) => {
      const previous = group.matches[index];
      if (previous.result === 'pending' && match.isBye && match.result === 'player1') {
        applyMatchResultToMap(
          playerMap,
          match,
          'player1',
          false,
          isSingleElimination,
          match.player1Games,
          match.player2Games
        );
        addedAutomaticBye = true;
      }
    });

    let updatedPlayers = group.players;
    if (addedAutomaticBye) {
      const recalculated = calculateAllWinRates(Array.from(playerMap.values()), updatedMatches, group.gameType);
      const rankedPlayers = getRankedPlayers(
        recalculated,
        group.gameType,
        group.pairingType,
        group.tiebreakRules
      );
      const previousRankMap = new Map(
        getRankedPlayers(
          group.players,
          group.gameType,
          group.pairingType,
          group.tiebreakRules
        ).map((player, index) => [player.id, index + 1])
      );
      updatedPlayers = rankedPlayers.map(player => ({
        ...player,
        previousRank: previousRankMap.get(player.id),
      }));
    }

    const updatedGroups = [...competition.groups];
    updatedGroups[competition.currentGroupIndex] = {
      ...group,
      matches: updatedMatches,
      players: updatedPlayers,
    };
    const updated = { ...competition, groups: updatedGroups };
    set({ competition: updated }, { label: '批量调整对阵' });
  },

  reorderMatches: (round: number, fromMatchId: string, toMatchId: string) => {
    const { competition } = get();
    if (fromMatchId === toMatchId) return;
    const idx = competition.currentGroupIndex;
    const group = competition.groups[idx];
    if (!group) return;
    if (group.graph || group.eliminationBracket?.lockedAt) return;

    // 仅在同一轮内重排：将 fromMatch 移动到 toMatch 的位置
    const roundMatchIds = group.matches.filter(m => m.round === round).map(m => m.id);
    const fromIdx = roundMatchIds.indexOf(fromMatchId);
    const toIdx = roundMatchIds.indexOf(toMatchId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

    // 在 round 范围内重排：提取本轮 matches，重排后写回原位置
    const roundMatches = group.matches.filter(m => m.round === round);
    const otherMatches = group.matches.filter(m => m.round !== round);
    const [moved] = roundMatches.splice(fromIdx, 1);
    roundMatches.splice(toIdx, 0, moved);

    // 保持原 matches 数组中其他轮次的相对位置：按 round 顺序插入
    // 简化处理：将 otherMatches + roundMatches 按 round 分组后重组
    const roundOrder: number[] = [];
    const byRound = new Map<number, typeof roundMatches>();
    for (const m of otherMatches) {
      if (!byRound.has(m.round)) { byRound.set(m.round, []); roundOrder.push(m.round); }
      byRound.get(m.round)!.push(m);
    }
    byRound.set(round, roundMatches);
    if (!roundOrder.includes(round)) roundOrder.push(round);
    roundOrder.sort((a, b) => a - b);

    const newMatches: typeof roundMatches = [];
    for (const r of roundOrder) {
      newMatches.push(...(byRound.get(r) || []));
    }

    const updatedGroups = [...competition.groups];
    updatedGroups[idx] = { ...group, matches: newMatches };
    const updated = { ...competition, groups: updatedGroups };
    set({ competition: updated }, { label: '调整对阵顺序' });
  }
  };
}
