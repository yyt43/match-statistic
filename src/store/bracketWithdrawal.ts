import type { Match, TournamentGroup } from '../types';
import { resolveGraph } from '../utils/matchGraph';
import { rebuildEliminationMatchesAfterResult } from '../utils/elimination';
import { getWinningGames } from '../utils/matchResult';
import { singleBracketPlayers } from './matchResultMutators';

/** Drop from an open match, or close only the outgoing route of a completed match. */
export function bracketWithdrawal(group: TournamentGroup, id: string) {
  const player = group.players.find(p => p.id === id);
  if (!player || (!player.dropped && (player.eliminated || group.status === 'completed'))) return;
  const own = group.matches.filter(m => m.player1Id === id || m.player2Id === id);
  const open = own.find(m => m.result === 'pending');
  const forfeit = own.find(m => m.preDrop && (m.result === 'player1' ? m.player2Id : m.player1Id) === id);
  const last = own.at(-1);
  const match = player.dropped ? forfeit : open;
  const nodeId = match?.bracketNodeId ?? player.withdrawnAfterNode ?? last?.bracketNodeId;
  if (!nodeId && !group.graph) return;
  const after = !player.dropped && !match ? nodeId ?? 'slot' : undefined;
  const players = group.players.map(p => p.id === id
    ? { ...p, dropped: !p.dropped, withdrawnAfterNode: after } : p);
  const matches = group.matches.map((m): Match => {
    if (m !== match) return m;
    if (player.dropped) return { ...m, result: 'pending', player1Games: undefined, player2Games: undefined, preDrop: false };
    const game = group.graph?.nodes.find(n => n.id === nodeId)?.gameType ?? group.roundGameTypes?.[m.round - 1] ?? group.gameType;
    const wins = getWinningGames(game);
    const left = m.player1Id === id;
    return { ...m, preDrop: true, result: left ? 'player2' : 'player1',
      player1Games: left ? 0 : wins, player2Games: left ? wins : 0 };
  });
  let next: TournamentGroup = { ...group, players, matches };
  if (group.graph) {
    next = resolveGraph(next);
  } else {
    const round = matches.find(m => m.bracketNodeId === nodeId)?.round;
    if (!round) return;
    const rebuilt = rebuildEliminationMatchesAfterResult(next, round);
    const pending = rebuilt.find(m => m.result === 'pending');
    const currentRound = Math.min(group.currentRound, pending?.round ?? Math.max(...rebuilt.map(m => m.round)));
    next = { ...next, currentRound, matches: rebuilt, players: singleBracketPlayers(next, rebuilt) };
  }
  const retained = new Set(next.matches.filter(m => m.result !== 'pending' && !m.isBye).map(m => m.id));
  const impact = group.matches.filter(m => m !== match && !m.isBye && m.result !== 'pending'
    && !retained.has(m.id)).map(m => m.bracketNodeId!);
  if (group.graph) {
    const entry = { at: new Date().toISOString(), node: nodeId ?? id, before: player.dropped ? '弃赛' : '在赛',
      after: player.dropped ? '恢复' : '弃赛', cleared: impact };
    next.graphHistory = [...(group.graphHistory ?? []), entry];
  }
  return { next, impact };
}
