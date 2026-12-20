import type { Match, Player, PlayoffBracket, TournamentGroup } from '../types';
import { getRankedPlayers } from './swissPairing';

export function playoffExclusions(matches: Match[]): Set<string> {
  const out = new Set<string>();
  for (const m of matches) {
    if (!m.isPlayoff) continue;
    if (m.result === 'draw') { out.add(m.player1Id); out.add(m.player2Id); }
    else if (m.preDrop) out.add(m.result === 'player1' ? m.player2Id : m.player1Id);
  }
  return out;
}

// Reconstruct from the original draw, never redraw on reload or correction.
export function knockoutState(bracket: PlayoffBracket, matches: Match[]) {
  const own = matches.filter(m => m.playoffBracketId === bracket.id);
  const places = bracket.places ?? 1;
  let alive = [...bracket.playerIds];
  const eliminated: string[] = [];
  let stage = 1;
  while (alive.length > places) {
    const wave = own.filter(m => m.playoffStage === stage);
    const threeTwo = stage === 1 && alive.length === 3 && places === 2;
    if (!wave.length) {
      // Bring the field to a power of two, or stop exactly at the available seats.
      const count = Math.min(alive.length - places, alive.length - 2 ** (Math.ceil(Math.log2(alive.length)) - 1));
      const pairs = Array.from({ length: count }, (_, i) => [alive[i * 2], alive[i * 2 + 1]]);
      return { stage, pairs, order: null, qualified: null };
    }
    if (wave.some(m => m.result === 'pending')) return { stage, pairs: [], order: null, qualified: null };
    const remaining = alive.slice(wave.length * 2);
    const winners: string[] = [];
    const losers: string[] = [];
    for (const m of wave) {
      if (m.result === 'draw') continue;
      winners.push(m.result === 'player1' ? m.player1Id : m.player2Id);
      if (!m.preDrop) losers.push(m.result === 'player1' ? m.player2Id : m.player1Id);
    }
    if (threeTwo && winners.length && losers.length) {
      const final = own.find(m => m.playoffStage === 2);
      if (!final) return { stage: 2, pairs: [[losers[0], remaining[0]]], order: null, qualified: null };
      if (final.result === 'pending') return { stage: 2, pairs: [], order: null, qualified: null };
      if (final.result !== 'draw') {
        winners.push(final.result === 'player1' ? final.player1Id : final.player2Id);
        if (!final.preDrop) eliminated.push(final.result === 'player1' ? final.player2Id : final.player1Id);
      }
      alive = winners;
    } else {
      alive = [...winners, ...remaining];
      eliminated.unshift(...losers);
    }
    stage++;
  }
  return { stage, pairs: [], order: [...alive, ...eliminated], qualified: alive };
}

const tied = (a: Player, b: Player) => a.wins === b.wins && a.opponentWinRate === b.opponentWinRate
  && a.gameWinRate === b.gameWinRate && a.opponentGameWinRate === b.opponentGameWinRate;

export interface Cut {
  cut: 'direct' | 'breakout';
  players: Player[];
  places: number;
  startRank: number;
  bracket?: PlayoffBracket;
}

/** A3: resolve the direct cut first; its losers may enter the breakout qualifier. */
export function s4Qualification(group: TournamentGroup) {
  const ranked = getRankedPlayers(group.players.filter(p => !p.dropped && !p.eliminated && p.wins >= 3),
    group.gameType, 'swiss', group.tiebreakRules);
  const excluded = playoffExclusions(group.matches);
  let pending: Cut | undefined;
  const decide = (cut: Cut['cut'], pool: Player[], start: number, seats: number) => {
    const players = pool.slice(start);
    const places = seats - start;
    const bracket = group.playoffBrackets?.find(b => b.cut === cut);
    const state = bracket && knockoutState(bracket, group.matches);
    const prefix = pool.slice(0, start);
    if (!state?.qualified) {
      pending = { cut, players, places, startRank: start + (cut === 'direct' ? 1 : 3), bracket };
      return pool.slice(0, seats);
    }
    const winners = state.qualified.map(id => players.find(p => p.id === id)).filter((p): p is Player => !!p);
    return [...prefix, ...winners];
  };
  let direct = ranked.slice(0, 2);
  if (ranked.length > 2 && tied(ranked[1], ranked[2])) {
    const start = tied(ranked[0], ranked[1]) ? 0 : 1;
    let end = 3;
    while (end < ranked.length && tied(ranked[1], ranked[end])) end++;
    direct = decide('direct', ranked.slice(0, end), start, 2);
  }
  const directBracket = group.playoffBrackets?.find(b => b.cut === 'direct');
  const unavailable = directBracket ? playoffExclusions(group.matches.filter(m => m.playoffBracketId === directBracket.id)) : new Set<string>();
  const directOrder = directBracket && knockoutState(directBracket, group.matches).order;
  if (directOrder) {
    const positions = new Map(directOrder.map((id, index) => [id, index]));
    ranked.sort((a, b) => tied(a, b)
      ? (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity) : 0);
  }
  const pool = ranked.filter(p => !direct.includes(p) && !unavailable.has(p.id));
  let breakout = pool.slice(0, 8);
  if (!pending && pool.length > 8) {
    let start = 7;
    while (start > 0 && tied(pool[start - 1], pool[7])) start--;
    breakout = decide('breakout', pool, start, 8);
  }
  const ranks = new Map<string, number>();
  direct.forEach((p, i) => { if (!excluded.has(p.id)) ranks.set(p.id, i + 1); });
  breakout.forEach((p, i) => { if (!excluded.has(p.id)) ranks.set(p.id, i + 3); });
  return { pending, ranks };
}
