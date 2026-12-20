import type { GameType, GraphNode, GraphSource, Match, MatchGraph, Player, TournamentGroup } from '../types';
import { getEliminationByeWins } from './elimination';
import { calculateAllWinRates } from './swissPairing';

const validSize = (n: number) => Number.isInteger(n) && n >= 2 && n <= 65536;
const validRound = (n: number) => Number.isInteger(n) && n > 0 && n <= 131072;

export function graphSizeForPlayers(playerCount: number): number {
  let size = 2;
  while (size < Math.max(2, playerCount)) size *= 2;
  return size;
}

export function getGraphRoundCount(graph: MatchGraph | undefined): number {
  return Math.max(1, ...(graph?.nodes ?? []).map(node => node.round));
}

export function getGraphRoundGameTypes(graph: MatchGraph, fallback: GameType = 'bo3'): GameType[] {
  const rounds = getGraphRoundCount(graph);
  return Array.from({ length: rounds }, (_, index) => {
    const round = index + 1;
    return graph.nodes.find(node => node.round === round)?.gameType ?? fallback;
  });
}

export function applyGraphRoundGameTypes(
  graph: MatchGraph,
  gameTypes: GameType[],
  fallback: GameType = 'bo3',
): MatchGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(node => ({
      ...node,
      gameType: gameTypes[node.round - 1] ?? fallback,
    })),
  };
}

export type GraphBracketSide = 'upper' | 'lower' | 'final';

function nodeBelongsToGraphSide(node: GraphNode, side: GraphBracketSide): boolean {
  if (side === 'upper') return node.side === 'upper';
  if (side === 'lower') return node.side === 'lower';
  return node.side === 'final' || node.side === 'reset';
}

export function getGraphLaneRounds(graph: MatchGraph, side: GraphBracketSide): number[] {
  return Array.from(new Set(
    graph.nodes
      .filter(node => nodeBelongsToGraphSide(node, side))
      .map(node => node.round),
  )).sort((a, b) => a - b);
}

export function getGraphLaneGameTypes(
  graph: MatchGraph,
  side: GraphBracketSide,
  fallback: GameType = 'bo3',
): GameType[] {
  return getGraphLaneRounds(graph, side).map(round =>
    graph.nodes.find(node => nodeBelongsToGraphSide(node, side) && node.round === round)?.gameType
    ?? fallback
  );
}

export function applyGraphLaneRoundGameTypes(
  graph: MatchGraph,
  side: GraphBracketSide,
  gameTypes: GameType[],
  fallback: GameType = 'bo3',
): MatchGraph {
  const rounds = getGraphLaneRounds(graph, side);
  return {
    ...graph,
    nodes: graph.nodes.map(node => {
      if (!nodeBelongsToGraphSide(node, side)) return node;
      const index = rounds.indexOf(node.round);
      return { ...node, gameType: gameTypes[index] ?? fallback };
    }),
  };
}

// Kahn's algorithm keeps imported graphs independent of row order and recursion depth.
function topology(nodes: GraphNode[]) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const outgoing = new Map<string, string[]>();
  const remaining = new Map<string, number>();
  const ordered: GraphNode[] = [];
  for (const n of nodes) {
    let count = 0;
    for (const source of [n.a, n.b]) {
      if ('slot' in source) continue;
      const edges = outgoing.get(source.node) ?? [];
      edges.push(n.id);
      outgoing.set(source.node, edges);
      count++;
    }
    remaining.set(n.id, count);
    if (!count) ordered.push(n);
  }
  for (const n of ordered) {
    for (const id of outgoing.get(n.id) ?? []) {
      const count = remaining.get(id)! - 1;
      remaining.set(id, count);
      if (!count) ordered.push(byId.get(id)!);
    }
  }
  return { ordered, outgoing };
}

export function validateGraph(graph: MatchGraph): string[] {
  if (!graph || !validSize(graph.size) || !Array.isArray(graph.nodes) || !graph.nodes.length || graph.nodes.length > 131072) {
    return ['签表人数或场次数无效'];
  }
  const issues: string[] = [];
  const ids = new Set<string>();
  const used = new Set<string>();
  let slots = 0;
  for (const n of graph.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id.trim() || ids.has(n.id)) return ['场次编号为空或重复'];
    ids.add(n.id);
  }
  for (const n of graph.nodes) {
    if (!validRound(n.round) || !['upper','lower','custom','final','reset'].includes(n.side)
      || !['bo1','bo3','bo5','bo7'].includes(n.gameType)) issues.push(`${n.id}：轮次、组别或局制无效`);
    for (const rank of [n.loserRank, n.winnerRank]) {
      if (rank !== undefined && (!Number.isSafeInteger(rank) || rank < 1)) issues.push(`${n.id}：名次无效`);
    }
    for (const src of [n.a, n.b]) {
      if (!src || typeof src !== 'object') return [`${n.id}：缺少签位来源`];
      if ('slot' in src) {
        slots++;
        if ('node' in src || !Number.isInteger(src.slot) || src.slot < 0 || src.slot >= graph.size) return [`${n.id}：签位越界或来源冲突`];
      } else if (typeof src.node !== 'string' || typeof src.result !== 'string' || !ids.has(src.node) || !['winner', 'loser'].includes(src.result)) {
        return [`${n.id}：上游场次或胜败来源无效`];
      }
      const key = 'slot' in src ? `slot:${src.slot}` : `${src.result}:${src.node}`;
      if (used.has(key)) issues.push(`${n.id}：重复使用同一签位来源`);
      used.add(key);
    }
  }
  if (slots !== graph.size) issues.push('每个入口签位必须且只能使用一次');
  const finals = graph.nodes.filter(n => n.side === 'final');
  const resets = graph.nodes.filter(n => n.side === 'reset');
  const mode = graph.finalMode === undefined ? 'single' : graph.finalMode;
  if (!['single','reset','advantage'].includes(mode)) issues.push('总决赛模式无效');
  if (mode !== 'single' && finals.length !== 1) issues.push('重置或优势模式须有唯一总决赛');
  if (mode === 'reset') {
    const reset = resets[0];
    if (resets.length !== 1 || ![reset.a,reset.b].every(src => 'node' in src && src.node === finals[0]?.id)) {
      issues.push('重置场必须引用总决赛的胜者与败者');
    }
  } else if (resets.length) issues.push('非重置模式不能包含重置场');
  if (mode === 'advantage' && (!Number.isInteger(graph.advantage) || !graph.advantage || graph.advantage < 1
    || graph.advantage >= getEliminationByeWins(finals[0]?.gameType))) issues.push('起始优势须小于总决赛所需胜局数');
  if (!issues.length && topology(graph.nodes).ordered.length !== graph.nodes.length) issues.push('签表存在循环引用');
  return issues;
}

/** Upper entrants occupy the first slots. Only real games become nodes, even for non-power-of-two fields. */
export function generateDouble(size: number, lowerCount = 0): MatchGraph {
  if (!validSize(size) || !Number.isInteger(lowerCount) || lowerCount < 0 || lowerCount > size - 2) {
    return { size, nodes: [] };
  }
  const nodes: GraphNode[] = [];
  const initial = Array.from({ length: size }, (_, slot): GraphSource => ({ slot }));
  let upper = initial.slice(0, size - lowerCount);
  let lower = initial.slice(upper.length);
  const depths = new Map<string, number>();
  const depth = (s: GraphSource) => 'slot' in s ? 0 : depths.get(s.node)!;
  let alive = size;
  const add = (side: GraphNode['side'], a: GraphSource, b: GraphSource, loserRank?: number) => {
    const id = `G${nodes.length + 1}`;
    const round = Math.max(depth(a), depth(b)) + 1;
    depths.set(id, round);
    nodes.push({ id, side, a, b, round, gameType: 'bo3', loserRank });
    return { node: id, result: 'winner' } as const;
  };
  // Narrow a lower wave before feeding it new losers. A partial wave carries its unpaired seeds forward.
  const narrow = (target: number) => {
    while (lower.length > target) {
      const count = Math.min(lower.length - target, Math.floor(lower.length / 2));
      const rest = lower.splice(0, lower.length - count * 2);
      alive -= count;
      lower = rest.concat(Array.from({ length: count }, (_, i) => add('lower', lower[2*i], lower[2*i+1], alive+1)));
    }
  };
  while (upper.length > 1) {
    const count = upper.length - 2 ** Math.floor(Math.log2(upper.length - 1));
    const rest = upper.splice(0, upper.length - count * 2);
    const winners = Array.from({ length: count }, (_, i) => add('upper', upper[2*i], upper[2*i+1]));
    upper = rest.concat(winners);
    const drops = winners.map(({ node }): GraphSource => ({ node, result: 'loser' }));
    narrow(count);
    // Cross the upper losers into the opposite half to postpone rematches.
    const offset = lower.length ? Math.floor(count / 2) : 0;
    const displaced = drops.slice(offset).concat(drops.slice(0, offset));
    const paired = lower.length;
    alive -= paired;
    lower = [...lower.map((s, i) => add('lower', s, displaced[i], alive + 1)), ...displaced.slice(paired)];
  }
  add('final', upper[0], lower[0], 2);
  nodes[nodes.length - 1].winnerRank = 1;
  return { size, nodes, finalMode: 'single' };
}

export function createStandardDoubleGraph(
  playerCount: number,
  gameType: GameType = 'bo3',
  previous?: MatchGraph,
  roundGameTypes?: GameType[],
): MatchGraph {
  const graph = generateDouble(graphSizeForPlayers(playerCount));
  let configured = graph;
  if (roundGameTypes) {
    configured = applyGraphRoundGameTypes(graph, roundGameTypes, gameType);
  } else if (previous) {
    for (const side of ['upper', 'lower', 'final'] as const) {
      const laneTypes = getGraphLaneGameTypes(previous, side, gameType);
      if (laneTypes.length > 0) {
        configured = applyGraphLaneRoundGameTypes(configured, side, laneTypes, gameType);
      }
    }
  } else {
    configured = applyGraphRoundGameTypes(
      graph,
      new Array(getGraphRoundCount(graph)).fill(gameType),
      gameType,
    );
  }
  const nodes = configured.nodes;
  const finalMode = previous?.finalMode ?? 'single';
  if (finalMode === 'reset') {
    const final = nodes.find(node => node.side === 'final');
    if (final) {
      nodes.push({
        id: 'N1',
        round: final.round + 1,
        side: 'reset',
        gameType: final.gameType,
        a: { node: final.id, result: 'winner' },
        b: { node: final.id, result: 'loser' },
        winnerRank: 1,
        loserRank: 2,
      });
    }
  }
  return {
    ...configured,
    nodes,
    finalMode,
    advantage: finalMode === 'advantage' ? previous?.advantage ?? 1 : undefined,
  };
}

type Outcome = { winner: string | null; loser: string | null };
export function graphOutcome(match: Match): Outcome {
  if (match.result === 'draw' || match.result === 'pending') return { winner: null, loser: null };
  const left = match.result === 'player1';
  return {
    winner: left ? match.player1Id : match.player2Id,
    loser: match.isBye || match.preDrop ? null : left ? match.player2Id : match.player1Id,
  };
}

// An absent match can still be waiting for an upstream result. Only propagate
// confirmed vacancies (null), never unresolved sources (undefined).
export function graphVacancies(group: TournamentGroup): Set<string> {
  const vacant = new Set<string>();
  if (!group.graph || group.status === 'setup') return vacant;
  const played = new Map(group.matches.map(m => [m.bracketNodeId, m]));
  const withdrawn = new Map(group.players.map(p => [p.id, p.withdrawnAfterNode]));
  const empty = (source: GraphSource) => {
    if ('slot' in source) return group.graphSlots?.[source.slot] === null;
    if (vacant.has(source.node)) return true;
    const m = played.get(source.node);
    if (!m || m.result === 'pending') return false;
    const id = graphOutcome(m)[source.result];
    return !id || withdrawn.get(id) === source.node;
  };
  for (const n of topology(group.graph.nodes).ordered) {
    if (n.side !== 'reset' && !played.has(n.id) && empty(n.a) && empty(n.b)) vacant.add(n.id);
  }
  return vacant;
}

function recalculate(group: TournamentGroup, matches: Match[]) {
  const players = new Map(group.players.map(p => [p.id, { ...p, points: 0, wins: 0, losses: 0, dropped: !!p.withdrawnAfterNode, eliminated: false as boolean,
    totalGames: 0, wonGames: 0, playedAgainst: [] as string[] } satisfies Player]));
  for (const match of matches) {
    if (match.result === 'pending' || match.isPlayoff) continue;
    const { winner, loser } = graphOutcome(match);
    const w = players.get(winner!);
    const l = loser && players.get(loser);
    if (w) { w.points++; w.wins++; }
    if (l) l.losses++;
    if (match.preDrop) {
      const withdrawn = players.get(match.result === 'player1' ? match.player2Id : match.player1Id);
      if (withdrawn) { withdrawn.dropped = true; withdrawn.losses++; }
    }
    for (const first of [true, false]) {
      const player = players.get(first ? match.player1Id : match.player2Id);
      if (!player) continue;
      if (match.result === 'draw') { player.losses++; player.eliminated = true; }
      player.playedAgainst.push(first ? match.player2Id : match.player1Id);
      player.totalGames += (match.player1Games ?? 0) + (match.player2Games ?? 0);
      player.wonGames += (first ? match.player1Games : match.player2Games) ?? 0;
    }
  }
  const routes = new Set(group.graph?.nodes.flatMap(n => [n.a, n.b].flatMap(s =>
    'node' in s ? [s.node + ':' + s.result] : [])));
  for (const m of matches) {
    const { loser } = graphOutcome(m);
    const p = loser && players.get(loser);
    if (p && !routes.has(m.bracketNodeId + ':loser')) p.eliminated = true;
  }
  return calculateAllWinRates([...players.values()], matches, group.gameType);
}

/** Undefined is unresolved, null is a confirmed vacancy. Never auto-advance against undefined. */
export function resolveGraph(group: TournamentGroup, options?: { skipStats?: boolean }): TournamentGroup {
  const graph = group.graph;
  if (!graph || validateGraph(graph).length) return group;
  const graphSlots = group.graphSlots ?? Array.from({ length: graph.size }, (_, i) => group.players[i]?.id ?? null);
  const withdrawals = new Map(group.players.map(p => [p.id, p.withdrawnAfterNode]));
  const prior = new Map(group.matches.map(m => [m.bracketNodeId, m]));
  const matches: Match[] = [];
  const results = new Map<string, Outcome>();
  const empty = { winner: null, loser: null };
  const lookup = (src: GraphSource) => {
    if ('node' in src) return results.get(src.node)?.[src.result];
    const id = graphSlots[src.slot];
    return id && withdrawals.get(id) === 'slot' ? null : id;
  };
  let totalRounds = 0;
  let currentRound = 0;
  for (const n of topology(graph.nodes).ordered) {
    totalRounds = Math.max(totalRounds, n.round);
    const a = lookup(n.a);
    const b = lookup(n.b);
    if (a === undefined || b === undefined) continue;
    if (n.side === 'reset' && 'node' in n.a) {
      // A reset match is created only after the original grand final was won
      // by its lower-bracket finalist. On the first recalculation there is no
      // prior reset match yet, so checking its player2Id would suppress the
      // reset forever.
      const finalMatch = prior.get(n.a.node);
      if (!finalMatch || finalMatch.preDrop || finalMatch.result !== 'player2') {
        results.set(n.id, empty);
        continue;
      }
    }
    currentRound = Math.max(currentRound, n.round);
    if (!a && !b) { results.set(n.id, empty); continue; }
    const old = prior.get(n.id);
    const player1Id = (a ?? b)!;
    const player2Id = a && b ? b : 'bye';
    const fresh: Match = { id: `graph:${group.id}:${n.id}`, bracketNodeId: n.id, round: n.round, player1Id, player2Id, result: 'pending' };
    const samePair = old && old.player1Id === player1Id && old.player2Id === player2Id;
    let match = samePair ? old : fresh;
    if (player2Id === 'bye') {
      match = { ...fresh, id: match.id, isBye: true, result: 'player1', player1Games: getEliminationByeWins(n.gameType), player2Games: 0 };
    }
    matches.push(match);
    if (match.result !== 'pending') {
      const route = graphOutcome(match);
      if (route.winner && withdrawals.get(route.winner) === n.id) route.winner = null;
      if (route.loser && withdrawals.get(route.loser) === n.id) route.loser = null;
      results.set(n.id, route);
    }
  }
  const complete = results.size === graph.nodes.length;
  return { ...group, graphSlots, matches, totalRounds, currentRound, status: complete ? 'completed' : 'in_progress',
    players: options?.skipStats ? group.players : recalculate(group, matches) };
}

export function graphImpact(group: TournamentGroup, nodeId: string): string[] {
  if (!group.graph) return [];
  const { outgoing } = topology(group.graph.nodes);
  const descendants = new Set(outgoing.get(nodeId));
  for (const id of descendants) for (const child of outgoing.get(id) ?? []) descendants.add(child);
  return group.matches.flatMap(m => m.bracketNodeId && descendants.has(m.bracketNodeId) && m.result !== 'pending' ? [m.bracketNodeId] : []);
}

export function graphRanks(group: TournamentGroup): Map<string, number> {
  const ranks = new Map<string, number>();
  if (!group.graph) return ranks;
  const matches = new Map(group.matches.map(m => [m.bracketNodeId, m]));
  for (const node of group.graph.nodes) {
    const match = matches.get(node.id);
    if (!match || match.result === 'pending') continue;
    if (node.side === 'final' && group.graph.finalMode === 'reset' && !match.preDrop && match.result === 'player2') continue;
    const { winner, loser } = graphOutcome(match);
    if (winner && node.winnerRank) ranks.set(winner, node.winnerRank);
    if (loser && node.loserRank) ranks.set(loser, node.loserRank);
  }
  for (const player of group.players) if (player.dropped) ranks.delete(player.id);
  return ranks;
}
