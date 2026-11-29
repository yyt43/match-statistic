import { describe, expect, it } from 'vitest';
import { getEliminationPlacement } from './ranking';

describe('getEliminationPlacement', () => {
  it('shares the same placement for players eliminated in the same round', () => {
    // 冠军、亚军各占一个名次
    expect(getEliminationPlacement(1)).toBe(1);
    expect(getEliminationPlacement(2)).toBe(2);
    // 半决赛落败的两位并列第 3
    expect(getEliminationPlacement(3)).toBe(3);
    expect(getEliminationPlacement(4)).toBe(3);
    // 八强出局四位并列第 5
    expect(getEliminationPlacement(5)).toBe(5);
    expect(getEliminationPlacement(6)).toBe(5);
    expect(getEliminationPlacement(7)).toBe(5);
    expect(getEliminationPlacement(8)).toBe(5);
    // 十六强出局八位并列第 9
    expect(getEliminationPlacement(9)).toBe(9);
    expect(getEliminationPlacement(16)).toBe(9);
    expect(getEliminationPlacement(17)).toBe(17);
  });

  it('never returns an invalid rank', () => {
    for (let position = 0; position <= 33; position += 1) {
      expect(getEliminationPlacement(position)).toBeGreaterThanOrEqual(1);
    }
  });
});
