import { describe, expect, it } from 'vitest';
import { createPoetryCupS4Competition } from '../store/multiStageFactory';
import { createPoetryCupS4DraftStages, getCompetitionKind } from './multiStage';
import { validateStageDrafts } from './stageDraftValidation';

describe('Poetry Cup S4', () => {
  it('keeps the two Swiss groups independent and both downstream rosters empty', () => {
    expect(validateStageDrafts(createPoetryCupS4DraftStages(), false)).toEqual([]);
    const event = createPoetryCupS4Competition();
    expect(getCompetitionKind(event)).toBe('poetry_cup_s4');
    expect(event.groups.map(g => [g.players.length, g.totalRounds])).toEqual([[32, 4], [32, 4], [0, 2], [0, 7]]);
    expect(event.groups.slice(2).map(g => g.graph)).toEqual(event.stages?.slice(1).map(s => s.graph));
    expect(event.stages?.[1].advancementPlan?.slots[0].selectors).toHaveLength(12);
  });

  it('reproduces the published M and G pairings, including crossover and BO changes', () => {
    const [, m, g] = createPoetryCupS4DraftStages();
    const render = (stage: typeof m) => {
      const slots = stage.seating!.slots!;
      return stage.graph!.nodes.map(node => [node.a, node.b].map(source => {
        const slot = 'slot' in source ? slots.find(item => item.slot === source.slot) : undefined;
        const ref = 'node' in source ? source : slot?.outcome;
        return ref ? ref.node + (ref.result === 'winner' ? '+' : '-') : `${slot?.sourceGroupName[0]}${slot?.rank}`;
      }).join('/')).join(' ');
    };
    expect(render(m)).toBe('A3/B10 A6/B7 A5/B8 A4/B9 B3/A10 B6/A7 B5/A8 B4/A9 M1+/M2+ M3+/M4+ M5+/M6+ M7+/M8+ M1-/M2- M3-/M4- M5-/M6- M7-/M8-');
    expect(render(g)).toBe('A1/M12+ B2/M9+ B1/M10+ A2/M11+ M9-/M14+ M10-/M13+ M11-/M16+ M12-/M15+ G1-/G5+ G2-/G7+ G3-/G8+ G4-/G6+ G1+/G2+ G3+/G4+ G9+/G10+ G11+/G12+ G15+/G14- G16+/G13- G13+/G14+ G17+/G18+ G19-/G20+ G19+/G21+');
    expect(g.graph!.nodes.map(n => n.gameType)).toEqual([...Array(8).fill('bo3'), ...Array(13).fill('bo5'), 'bo7']);
    expect(g.graph!.finalMode).toBe('single');
  });

  it('rejects stale and duplicate source results without affecting the next draft', () => {
    const draft = createPoetryCupS4DraftStages();
    const slots = draft[2].seating!.slots!;
    slots[1].outcome = slots[3].outcome;
    slots[5].outcome = { node: 'M99', result: 'winner' };
    expect(validateStageDrafts(draft, true).filter(issue => issue.severity === 'error').length).toBeGreaterThanOrEqual(2);
    expect(validateStageDrafts(createPoetryCupS4DraftStages(), true)).toEqual([]);
  });
});
