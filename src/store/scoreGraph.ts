import type { Match, TournamentCompetition } from '../types';
import { findAdvancementRecord } from '../utils/advancement';
import { graphImpact, resolveGraph } from '../utils/matchGraph';
import { replaceGroupAtIndex } from './competitionState';

function describe(m: Match) {
  if (m.result === 'draw') return '0:0 (双负)';
  if (m.preDrop) return `${m.player1Games}:${m.player2Games} (弃赛)`;
  return m.result === 'pending' ? '—' : `${m.player1Games}:${m.player2Games}`;
}

// Validate again at commit time: a stale confirmation must not erase a new result.
export function scoreGraphNode(event: TournamentCompetition, nodeId: string, left?: number, right?: number, confirmedImpact: string[] = [], preDrop = false) {
  const index = event.currentGroupIndex;
  const group = event.groups[index];
  const graph = group?.graph;
  const node = graph?.nodes.find(n => n.id === nodeId);
  const match = group?.matches.find(m => m.bracketNodeId === nodeId);
  if (!graph || !node || !match || match.isBye || group.status === 'setup') return event;
  if (group.stageId && findAdvancementRecord(event, group.stageId)) return event;
  const target = (Number(node.gameType.slice(2)) + 1) / 2;
  const minimum = node.side === 'final' && graph.finalMode === 'advantage' ? graph.advantage ?? 1 : 0;
  let result: Match['result'] = 'pending';
  if (left === 0 && right === 0 && !preDrop) {
    result = 'draw';
  } else if (left !== undefined || right !== undefined) {
    if (left === undefined || right === undefined || !Number.isInteger(left) || !Number.isInteger(right)
      || (preDrop && Math.min(left, right) !== 0) || left < (preDrop ? 0 : minimum) || right < 0 || left === right || Math.max(left, right) !== target) return event;
    result = left > right ? 'player1' : 'player2';
  }
  if (preDrop && result === 'pending') return event;
  const next = { ...match, result, preDrop, player1Games: left, player2Games: right };
  if (describe(next) === describe(match)) return event;
  const cleared = match.result !== 'pending' && (result !== match.result || !!match.preDrop !== preDrop) ? graphImpact(group, nodeId) : [];
  if (cleared.length !== confirmedImpact.length || cleared.some(id => !confirmedImpact.includes(id))) return event;
  const matches = group.matches.map(m => m === match ? next : m);
  const entry = { at: new Date().toISOString(), node: nodeId, before: describe(match), after: describe(next), cleared };
  const players = group.players.map(p => p.withdrawnAfterNode && [nodeId, ...cleared].includes(p.withdrawnAfterNode)
    && (result !== match.result || !!match.preDrop !== preDrop) ? { ...p, withdrawnAfterNode: undefined } : p);
  const updated = resolveGraph({ ...group, players, matches, graphHistory: [...(group.graphHistory ?? []), entry] });
  return replaceGroupAtIndex(event, index, updated);
}
