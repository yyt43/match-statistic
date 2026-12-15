import type { Player, TournamentCompetition, TournamentGroup } from '../../types';

export interface CumulativeHistoryEntry { stage: string; group: string; round: number; result: 'W' | 'L' | 'D' | 'B'; opponent?: string; }
export interface CumulativePlayerStats { wins: number; losses: number; totalGames: number; wonGames: number; opponents: string[]; history: CumulativeHistoryEntry[]; }

export function playerIdentity(player: Player): string {
  return player.participantCode?.trim() || player.profile?.uid?.trim() || player.name.trim();
}

/** Aggregate cross-stage results by stable participant code/UID/name. */
export function getCumulativeStats(competition: TournamentCompetition, player: Player): CumulativePlayerStats {
  const key = playerIdentity(player);
  const stats: CumulativePlayerStats = { wins: 0, losses: 0, totalGames: 0, wonGames: 0, opponents: [], history: [] };
  const opponentSet = new Set<string>();
  const stageNames = new Map((competition.stages ?? []).map(stage => [stage.id, stage.name]));
  for (const group of competition.groups) {
    const byId = new Map(group.players.map(p => [p.id, p]));
    for (const match of group.matches) {
      if (match.result === 'pending' || match.isPlayoff) continue;
      const p1 = byId.get(match.player1Id); const p2 = byId.get(match.player2Id);
      const mine = p1 && playerIdentity(p1) === key ? p1 : p2 && playerIdentity(p2) === key ? p2 : undefined;
      if (!mine) continue;
      const other = mine.id === p1?.id ? p2 : p1;
      const opponent = other?.name;
      if (opponent && opponent !== 'bye') { opponentSet.add(opponent); stats.opponents.push(opponent); }
      const result = match.isBye ? 'B' : match.result === 'draw' ? 'D' : (match.result === 'player1' ? mine.id === match.player1Id : mine.id === match.player2Id) ? 'W' : 'L';
      stats.history.push({ stage: stageNames.get(group.stageId ?? '') ?? '', group: group.name, round: match.round, result, opponent });
      if (result === 'W') stats.wins++; else if (result === 'L') stats.losses++;
      stats.totalGames += (mine.id === match.player1Id ? match.player1Games : match.player2Games) ?? 0;
      stats.wonGames += result === 'W' ? (mine.id === match.player1Id ? match.player1Games : match.player2Games) ?? 0 : 0;
    }
  }
  stats.opponents = [...opponentSet];
  stats.history.sort((a, b) => a.round - b.round || a.group.localeCompare(b.group));
  return stats;
}

export function getGroupCumulativeStats(competition: TournamentCompetition, group: TournamentGroup): Map<string, CumulativePlayerStats> {
  return new Map(group.players.map(player => [player.id, getCumulativeStats(competition, player)]));
}
