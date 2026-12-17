import { describe, expect, it } from 'vitest';
import { createNewGroup } from '../store/tournamentFactory';
import { generateDouble } from './matchGraph';
import {
  assignGraphBracketSlot,
  createOrderedGraphSlots,
  createRandomGraphSlots,
  swapGraphBracketSlots,
  validateGraphBracketSlots,
} from './graphBracketSetup';

function doubleGroup(playerCount: number) {
  const group = createNewGroup('Double', playerCount, 3, 'bo3', 'double_elimination');
  return { ...group, graph: generateDouble(8) };
}

describe('graph bracket slot setup', () => {
  it('orders players and distributes byes without bye-versus-bye', () => {
    const group = doubleGroup(5);
    const slots = createOrderedGraphSlots(group);

    expect(slots).toHaveLength(8);
    expect(slots.filter(Boolean)).toEqual(group.players.map(player => player.id));
    expect(validateGraphBracketSlots({ ...group, graphSlots: slots }, slots)).toBeNull();
    for (let index = 0; index < slots.length; index += 2) {
      expect(slots[index] === null && slots[index + 1] === null).toBe(false);
    }
  });

  it('randomizes and edits the same complete player set', () => {
    const group = doubleGroup(6);
    const randomized = createRandomGraphSlots({ ...group, graph: generateDouble(8) });
    expect(randomized.filter(Boolean).sort()).toEqual(
      group.players.map(player => player.id).sort(),
    );
    expect(validateGraphBracketSlots({ ...group, graphSlots: randomized }, randomized)).toBeNull();

    const swapped = swapGraphBracketSlots(randomized, 0, 1);
    expect(swapped[0]).toBe(randomized[1]);
    expect(swapped[1]).toBe(randomized[0]);

    const assigned = assignGraphBracketSlot(swapped, 0, swapped[2] ?? null);
    expect(assigned[0]).toBe(swapped[2]);
    expect(assigned[2]).toBe(swapped[0]);
  });

  it('rejects duplicate players', () => {
    const group = doubleGroup(4);
    const slots = createOrderedGraphSlots(group);
    slots[1] = slots[0];
    expect(validateGraphBracketSlots({ ...group, graphSlots: slots }, slots)).toContain('exactly once');
  });
});
