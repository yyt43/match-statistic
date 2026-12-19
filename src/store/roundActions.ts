import { resolveGraph } from '../utils/matchGraph';
import type { TournamentCompetition, TournamentGroup, TournamentStatus, Player, Match } from '../types';
import { calculateAllWinRates, generatePairings, getRankedPlayers, getRoundGameType, getSingleEliminationRounds } from '../utils/swissPairing';
import {
  createEliminationFirstRoundMatches,
  createEliminationNextRoundMatches,
} from '../utils/elimination';
import { isGraphBracketType } from '../utils/graphBracketSetup';

export function startTournamentForGroup(
  competition: TournamentCompetition,
  groupIdx: number,
  totalRoundsOverride?: number
): TournamentCompetition {
  const group = competition.groups[groupIdx];
  if (!group || group.players.length < 2) return competition;

  const rounds = group.pairingType === 'single_elimination' && !group.roundsLocked
    ? getSingleEliminationRounds(group.players.length)
    : totalRoundsOverride ?? group.totalRounds;

  const updatedGroups = [...competition.groups];
  updatedGroups[groupIdx] = { ...group, totalRounds: rounds, status: 'in_progress' as TournamentStatus, currentRound: 0 };
  return { ...competition, groups: updatedGroups };
}

export function startAllGroupsInCompetition(
  competition: TournamentCompetition,
  groupIndices?: number[]
): TournamentCompetition {
  const indices = groupIndices ?? competition.groups.map((_, index) => index);
  const groupsToStart = indices
    .map(index => competition.groups[index])
    .filter((group): group is TournamentGroup => Boolean(group))
    .filter(group => group.status === 'setup');
  if (groupsToStart.some(group => group.players.length < 2)) {
    return competition;
  }
  if (groupsToStart.some(group =>
    (group.pairingType === 'single_elimination' && !group.eliminationBracket?.lockedAt)
    || (isGraphBracketType(group.pairingType) && !group.graphSlotsLockedAt)
  )) {
    return competition;
  }

  const updatedGroups = [...competition.groups];
  for (const index of indices) {
    const group = updatedGroups[index];
    if (!group || group.status !== 'setup' || group.players.length < 2) continue;
    const rounds = group.pairingType === 'single_elimination' && !group.roundsLocked
      ? getSingleEliminationRounds(group.players.length)
      : group.totalRounds;
    updatedGroups[index] = {
      ...group,
      totalRounds: rounds,
      status: 'in_progress' as TournamentStatus,
      currentRound: 0,
    };
  }
  return { ...competition, groups: updatedGroups };
}

export function generateNextRoundForCompetition(
  competition: TournamentCompetition,
  groupIdx: number
): TournamentCompetition {
  const group = competition.groups[groupIdx];
  if (!group || group.status !== 'in_progress') return competition;

  if (group.graph) {
    const groups = [...competition.groups];
    groups[groupIdx] = resolveGraph(group);
    return { ...competition, groups };
  }
  const nextRound = group.currentRound + 1;
  if (nextRound > group.totalRounds) return competition;
  // 该轮已经生成过对阵时不要重复追加，否则同一签表节点会出现多条重复场次。
  if (group.matches.some(match => match.round === nextRound)) return competition;

  // 只有"单败淘汰赛 + 已有签表"才按签表生成对阵；
  // 其它配对类型即使残留了 eliminationBracket 也必须走正常配对（P1-4）。
  const isEliminationGroup = group.pairingType === 'single_elimination' && !!group.eliminationBracket;
  const bracketMatches: Match[] | null = isEliminationGroup && group.eliminationBracket
    ? (nextRound === 1
      ? createEliminationFirstRoundMatches(group, group.eliminationBracket)
      : createEliminationNextRoundMatches(group, nextRound))
    : null;
  const generated = bracketMatches
    ? { matches: bracketMatches, updatedPlayers: group.players }
    : generatePairings(
      group.players,
      nextRound,
      getRoundGameType(group, nextRound),
      group.pairingType,
      group.matches,
      group.tiebreakRules
    );
  const matches = generated.matches;
  const pairedPlayers = generated.updatedPlayers;

  if (isEliminationGroup && matches.length === 0) return competition;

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
  const updatedGroup = {
    ...group,
    currentRound: nextRound,
    matches: allMatches,
    players: updatedPlayers,
    status: group.status,
  };
  updatedGroups[groupIdx] = updatedGroup;
  return { ...competition, groups: updatedGroups };
}

export function generateNextRoundAllGroupsInCompetition(
  competition: TournamentCompetition,
  groupIndices: number[]
): TournamentCompetition {
  let nextCompetition = competition;
  for (const index of groupIndices) {
    nextCompetition = generateNextRoundForCompetition(nextCompetition, index);
  }
  return nextCompetition;
}

export function buildUpdatedPlayersFromMatches(
  players: Player[],
  matches: TournamentGroup['matches'],
  gameType: TournamentGroup['gameType'],
  tiebreakRules?: TournamentGroup['tiebreakRules']
): Player[] {
  const refreshed = calculateAllWinRates(players, matches, gameType);
  return getRankedPlayers(refreshed, gameType, 'swiss', tiebreakRules);
}
