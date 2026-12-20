import type { MatchGraph, PairingType, TournamentGroup } from '../types';

export function isGraphBracketType(pairingType: PairingType): boolean {
  return pairingType === 'double_elimination' || pairingType === 'custom';
}

function entryPairs(graph: MatchGraph): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  const seen = new Set<number>();
  for (const node of graph.nodes) {
    if (!('slot' in node.a) || !('slot' in node.b) || node.a.slot === node.b.slot) continue;
    const pair: [number, number] = [node.a.slot, node.b.slot];
    if (seen.has(pair[0]) || seen.has(pair[1])) continue;
    seen.add(pair[0]);
    seen.add(pair[1]);
    pairs.push(pair);
  }
  return pairs.sort((a, b) => Math.min(...a) - Math.min(...b));
}

function shuffled<T>(values: T[]): T[] {
  const next = [...values];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [next[index], next[target]] = [next[target], next[index]];
  }
  return next;
}

function fillSlotsFromPairs(
  size: number,
  pairs: Array<[number, number]>,
  order: string[],
  byePairLimit: number,
): (string | null)[] | null {
  if (pairs.length === 0 || pairs.length * 2 !== size) return null;
  const slots = new Array<string | null>(size).fill(null);
  let playerIndex = 0;
  for (let index = 0; index < pairs.length; index += 1) {
    const [first, second] = pairs[index];
    if (index < byePairLimit) {
      slots[first] = order[playerIndex++] ?? null;
      slots[second] = null;
    } else {
      slots[first] = order[playerIndex++] ?? null;
      slots[second] = order[playerIndex++] ?? null;
    }
  }
  while (playerIndex < order.length) {
    const empty = slots.findIndex(slot => slot === null);
    if (empty < 0) return null;
    slots[empty] = order[playerIndex++];
  }
  return slots;
}

export function createOrderedGraphSlots(group: TournamentGroup): (string | null)[] {
  const graph = group.graph;
  if (!graph) return [];
  const pairs = entryPairs(graph);
  const players = group.players.map(player => player.id);
  const byeCount = Math.max(0, graph.size - players.length);
  const slots = fillSlotsFromPairs(graph.size, pairs, players, Math.min(pairs.length, byeCount));
  if (slots) return slots;
  const fallback = new Array<string | null>(graph.size).fill(null);
  players.slice(0, graph.size).forEach((id, index) => {
    fallback[index] = id;
  });
  return fallback;
}

export function createRandomGraphSlots(group: TournamentGroup): (string | null)[] {
  const graph = group.graph;
  if (!graph) return [];
  const pairs = entryPairs(graph);
  const players = shuffled(group.players.map(player => player.id));
  const byeCount = Math.max(0, graph.size - players.length);
  const slots = fillSlotsFromPairs(
    graph.size,
    shuffled(pairs),
    players,
    Math.min(pairs.length, byeCount),
  );
  if (slots) return slots;
  const fallback = createOrderedGraphSlots(group);
  for (let index = fallback.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [fallback[index], fallback[target]] = [fallback[target], fallback[index]];
  }
  return fallback;
}

export function swapGraphBracketSlots(
  slots: (string | null)[],
  firstIndex: number,
  secondIndex: number,
): (string | null)[] {
  if (
    firstIndex < 0
    || secondIndex < 0
    || firstIndex >= slots.length
    || secondIndex >= slots.length
    || firstIndex === secondIndex
  ) {
    return slots;
  }
  const next = [...slots];
  [next[firstIndex], next[secondIndex]] = [next[secondIndex], next[firstIndex]];
  return next;
}

export function assignGraphBracketSlot(
  slots: (string | null)[],
  slotIndex: number,
  playerId: string | null,
): (string | null)[] {
  if (slotIndex < 0 || slotIndex >= slots.length) return slots;
  const next = [...slots];
  if (!playerId) {
    next[slotIndex] = null;
    return next;
  }
  const existingIndex = next.indexOf(playerId);
  if (existingIndex >= 0 && existingIndex !== slotIndex) {
    [next[slotIndex], next[existingIndex]] = [next[existingIndex], next[slotIndex]];
  } else {
    next[slotIndex] = playerId;
  }
  return next;
}

export function validateGraphBracketSlots(
  group: TournamentGroup,
  slots: (string | null)[] | undefined = group.graphSlots,
): string | null {
  const graph = group.graph;
  if (!graph) return 'Double-elimination graph is missing.';
  if (!Array.isArray(slots) || slots.length !== graph.size) {
    return 'Bracket slot count does not match the graph size.';
  }
  const playerIds = new Set(group.players.map(player => player.id));
  const seen = new Set<string>();
  let filled = 0;
  let invalid = false;
  slots.forEach(playerId => {
    if (playerId === null) return;
    if (!playerIds.has(playerId)) {
      invalid = true;
      return;
    }
    if (seen.has(playerId)) {
      invalid = true;
      return;
    }
    seen.add(playerId);
    filled += 1;
  });
  if (invalid || filled !== group.players.length || seen.size !== group.players.length) {
    return 'Every player must appear exactly once in the bracket.';
  }
  const pairs = entryPairs(graph);
  // Fixed upstream outcomes can leave both halves of a pair vacant.
  if (pairs.length > 0 && !group.stageId) {
    const exhaustedPairs = pairs.filter(([first, second]) => slots[first] === null && slots[second] === null).length;
    const unavoidableEmptyPairs = Math.max(0, pairs.length - group.players.length);
    if (exhaustedPairs > unavoidableEmptyPairs) {
      return 'A bye cannot face another bye.';
    }
  }
  return null;
}
