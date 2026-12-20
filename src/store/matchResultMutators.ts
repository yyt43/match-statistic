import { getRankedPlayers, calculateAllWinRates, getRoundGameType } from '../utils/swissPairing';
import type { GameType, Match, MatchResult, Player, TournamentGroup } from '../types';
import { normalizeResultScore } from '../utils/matchResult';

export function revertMatchResult(
  playerMap: Map<string, Player>,
  match: Match,
  res: MatchResult,
  wasPreDrop: boolean,
  isSingleElimination: boolean
): void {
  const isPlayoff = !!match.isPlayoff;
  const p1Id = match.player1Id;
  const p2Id = match.player2Id;

  if (p2Id === 'bye') {
    const p1 = playerMap.get(p1Id);
    if (!p1) return;
    if (res === 'player1') {
      if (isPlayoff) {
        p1.playoffWins = (p1.playoffWins || 0) - 1;
      } else {
        p1.points -= 1; p1.wins -= 1;
        p1.playedAgainst = p1.playedAgainst.filter(id => id !== 'bye');
      }
    }
    if (!isPlayoff && match.player1Games !== undefined && match.player2Games !== undefined) {
      p1.totalGames -= match.player1Games + match.player2Games;
      p1.wonGames -= match.player1Games;
    }
    return;
  }

  const p1 = playerMap.get(p1Id);
  const p2 = playerMap.get(p2Id);
  if (!p1 || !p2) return;

  if (isPlayoff) {
    if (res === 'player1') {
      p1.playoffWins = (p1.playoffWins || 0) - 1;
    } else if (res === 'player2') {
      p2.playoffWins = (p2.playoffWins || 0) - 1;
    }
    return;
  }

  if (res === 'player1') {
    p1.points -= 1; p1.wins -= 1;
    if (!wasPreDrop || isSingleElimination) p2.losses -= 1;
    if (!wasPreDrop) {
      p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2Id);
      p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1Id);
    } else {
      p2.dropped = false;
    }
    if (isSingleElimination) p2.eliminated = false;
  } else if (res === 'player2') {
    p2.points -= 1; p2.wins -= 1;
    if (!wasPreDrop || isSingleElimination) p1.losses -= 1;
    if (!wasPreDrop) {
      p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2Id);
      p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1Id);
    } else {
      p1.dropped = false;
    }
    if (isSingleElimination) p1.eliminated = false;
  } else if (res === 'draw') {
    p1.losses -= 1; p2.losses -= 1;
    if (!wasPreDrop) {
      p1.playedAgainst = p1.playedAgainst.filter(id => id !== p2Id);
      p2.playedAgainst = p2.playedAgainst.filter(id => id !== p1Id);
    }
    if (isSingleElimination) {
      p1.eliminated = false;
      p2.eliminated = false;
    }
  }

  if ((!wasPreDrop || isSingleElimination) && match.player1Games !== undefined && match.player2Games !== undefined) {
    if (res === 'draw') {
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

export function applyMatchResultToMap(
  playerMap: Map<string, Player>,
  match: Match,
  res: MatchResult,
  isPreDrop: boolean,
  isSingleElimination: boolean,
  player1Games?: number,
  player2Games?: number,
  gameType: GameType = 'bo1'
): void {
  const isPlayoff = !!match.isPlayoff;
  const p1Id = match.player1Id;
  const p2Id = match.player2Id;

  if (p2Id === 'bye') {
    const p1 = playerMap.get(p1Id);
    if (!p1) return;
    if (res === 'player1') {
      if (isPlayoff) {
        p1.playoffWins = (p1.playoffWins || 0) + 1;
      } else {
        p1.points += 1; p1.wins += 1;
        p1.playedAgainst.push('bye');
      }
    }
    if (!isPlayoff && player1Games !== undefined && player2Games !== undefined) {
      p1.totalGames += player1Games + player2Games;
      p1.wonGames += player1Games;
    }
    return;
  }

  const p1 = playerMap.get(p1Id);
  const p2 = playerMap.get(p2Id);
  if (!p1 || !p2) return;

  if (isPlayoff) {
    if (res === 'player1') {
      p1.playoffWins = (p1.playoffWins || 0) + 1;
    } else if (res === 'player2') {
      p2.playoffWins = (p2.playoffWins || 0) + 1;
    }
    return;
  }

  if (res === 'player1') {
    p1.points += 1; p1.wins += 1;
    if (!isPreDrop || isSingleElimination) p2.losses += 1;
    if (!isPreDrop) {
      p1.playedAgainst.push(p2Id);
      p2.playedAgainst.push(p1Id);
    } else {
      p2.dropped = true;
    }
    if (isSingleElimination) p2.eliminated = true;
  } else if (res === 'player2') {
    p2.points += 1; p2.wins += 1;
    if (!isPreDrop || isSingleElimination) p1.losses += 1;
    if (!isPreDrop) {
      p1.playedAgainst.push(p2Id);
      p2.playedAgainst.push(p1Id);
    } else {
      p1.dropped = true;
    }
    if (isSingleElimination) p1.eliminated = true;
  } else if (res === 'draw') {
    p1.losses += 1; p2.losses += 1;
    if (!isPreDrop) {
      p1.playedAgainst.push(p2Id);
      p2.playedAgainst.push(p1Id);
    }
    if (isSingleElimination) {
      p1.eliminated = true;
      p2.eliminated = true;
    }
  }

  const normalizedScore = normalizeResultScore(res, gameType, player1Games, player2Games);
  const normalizedPlayer1Games = normalizedScore.player1Games;
  const normalizedPlayer2Games = normalizedScore.player2Games;

  if ((!isPreDrop || isSingleElimination) && normalizedPlayer1Games !== undefined && normalizedPlayer2Games !== undefined) {
    if (res === 'draw') {
      const lossGames = Math.max(normalizedPlayer1Games, normalizedPlayer2Games);
      p1.totalGames += lossGames;
      p2.totalGames += lossGames;
    } else {
      p1.totalGames += normalizedPlayer1Games + normalizedPlayer2Games;
      p1.wonGames += normalizedPlayer1Games;
      p2.totalGames += normalizedPlayer1Games + normalizedPlayer2Games;
      p2.wonGames += normalizedPlayer2Games;
    }
  }
}

// Rebuilding fixed slots can add or remove automatic byes several rounds ahead.
export function singleBracketPlayers(group: TournamentGroup, matches: Match[]): Player[] {
  const players = new Map<string, Player>();
  for (const p of group.players) {
    const after = p.withdrawnAfterNode && matches.some(m => m.bracketNodeId === p.withdrawnAfterNode
      && m.result !== 'pending' && (m.player1Id === p.id || m.player2Id === p.id)) ? p.withdrawnAfterNode : undefined;
    players.set(p.id, { ...p, points: 0, wins: 0, losses: 0, playedAgainst: [], wonGames: 0,
      totalGames: 0, eliminated: false, dropped: !!after, withdrawnAfterNode: after });
  }
  for (const match of matches) {
    if (match.result === 'pending') continue;
    applyMatchResultToMap(players, match, match.result, !!match.preDrop, true,
      match.player1Games, match.player2Games, getRoundGameType(group, match.round));
  }
  return getRankedPlayers(calculateAllWinRates([...players.values()], matches, group.gameType),
    group.gameType, group.pairingType, group.tiebreakRules);
}
