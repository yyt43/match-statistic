import { describe, expect, it } from 'vitest';
import {
  getDraftGroupNames,
  getCompetitionKind,
  isMultiStageCompetition,
  getOrderedStages,
  getStageGroups,
  getGroupDisplayName,
  getCurrentStageGroupIndices,
  formatGameType,
  describeGroupGameTypes,
  describeGroupConfig,
  describeStageKind,
  describeStageSource,
  getPoetryCupS3Rules,
  createResonanceCupDraftStages,
  createPoetryCupS3DraftStages,
  type MultiStageDraftStage,
} from './multiStage';
import type {
  TournamentCompetition,
  TournamentGroup,
  TournamentStage,
} from '../types';

function makeGroup(id: string, name: string): TournamentGroup {
  return {
    id,
    name,
    currentRound: 0,
    totalRounds: 5,
    status: 'setup',
    players: [],
    matches: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    pairingType: 'swiss',
    gameType: 'bo1',
  };
}

function makeCompetition(overrides: Partial<TournamentCompetition> = {}): TournamentCompetition {
  return {
    id: 'competition',
    name: 'Test competition',
    createdAt: '2026-01-01T00:00:00.000Z',
    groups: [],
    currentGroupIndex: 0,
    ...overrides,
  };
}

function makeDraftStage(overrides: Partial<MultiStageDraftStage>): MultiStageDraftStage {
  return {
    id: 'draft',
    name: '瑞士轮',
    kind: 'swiss',
    groupCount: 2,
    playerCountPerGroup: 32,
    rounds: 5,
    gameType: 'bo3',
    roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3', 'bo3'],
    ...overrides,
  };
}

describe('getDraftGroupNames', () => {
  it('returns group names based on stage configuration', () => {
    const stage = makeDraftStage({
      name: '瑞士轮',
      groupCount: 2,
    });

    expect(getDraftGroupNames(stage)).toEqual(['瑞士轮A组', '瑞士轮B组']);
  });

  it('trims explicit group names and defaults missing or blank entries', () => {
    const stage = makeDraftStage({
      name: '瑞士轮',
      groupCount: 4.8,
      groupNames: [' 红组 ', '   ', '绿组'],
    });

    expect(getDraftGroupNames(stage)).toEqual(['红组', '瑞士轮B组', '绿组', '瑞士轮D组']);
  });

  it('handles single group', () => {
    const stage = makeDraftStage({
      name: '淘汰赛',
      groupCount: 1,
    });

    expect(getDraftGroupNames(stage)).toEqual(['淘汰赛']);
  });

  it('handles empty groupNames array', () => {
    const stage = makeDraftStage({
      name: '瑞士轮',
      groupCount: 2,
      groupNames: [],
    });

    expect(getDraftGroupNames(stage)).toEqual(['瑞士轮A组', '瑞士轮B组']);
  });

  it('clamps groupCount to at least 1', () => {
    const stage = makeDraftStage({
      name: '瑞士轮',
      groupCount: 0,
    });

    expect(getDraftGroupNames(stage)).toEqual(['瑞士轮']);
  });
});

describe('getCompetitionKind', () => {
  it('returns single_stage for legacy format', () => {
    const competition = makeCompetition({ format: 'legacy' });
    expect(getCompetitionKind(competition)).toBe('single_stage');
  });

  it('returns single_stage for undefined format', () => {
    const competition = makeCompetition();
    expect(getCompetitionKind(competition)).toBe('single_stage');
  });

  it('returns poetry_cup_s3 for poetry_cup_s3 workflow', () => {
    const competition = makeCompetition({ format: 'multi_stage', workflow: 'poetry_cup_s3' });
    expect(getCompetitionKind(competition)).toBe('poetry_cup_s3');
  });

  it('returns resonance_cup for resonance_cup workflow', () => {
    const competition = makeCompetition({ format: 'multi_stage', workflow: 'resonance_cup' });
    expect(getCompetitionKind(competition)).toBe('resonance_cup');
  });

  it('returns multi_stage for other multi_stage formats', () => {
    const competition = makeCompetition({ format: 'multi_stage', workflow: 'standard' });
    expect(getCompetitionKind(competition)).toBe('multi_stage');
  });
});

describe('isMultiStageCompetition', () => {
  it('returns true for multi_stage format', () => {
    const competition = makeCompetition({ format: 'multi_stage' });
    expect(isMultiStageCompetition(competition)).toBe(true);
  });

  it('returns false for legacy format', () => {
    const competition = makeCompetition({ format: 'legacy' });
    expect(isMultiStageCompetition(competition)).toBe(false);
  });
});

describe('getOrderedStages', () => {
  it('returns stages sorted by order without mutating the competition', () => {
    const competition = makeCompetition({
      stages: [
        { id: 's3', name: 'S3', order: 3, kind: 'swiss', groupIds: [] },
        { id: 's1', name: 'S1', order: 1, kind: 'swiss', groupIds: [] },
        { id: 's2', name: 'S2', order: 2, kind: 'swiss', groupIds: [] },
      ],
    });

    const ordered = getOrderedStages(competition);
    expect(ordered.map(stage => stage.id)).toEqual(['s1', 's2', 's3']);
    expect(competition.stages?.map(stage => stage.id)).toEqual(['s3', 's1', 's2']);
  });

  it('returns empty array when no stages', () => {
    const competition = makeCompetition();
    expect(getOrderedStages(competition)).toEqual([]);
  });
});

describe('getStageGroups', () => {
  it('returns only existing groups in stage order, regardless of competition order', () => {
    const groupA = makeGroup('g1', 'A组');
    const groupB = makeGroup('g2', 'B组');
    const stage: TournamentStage = {
      id: 's1', name: '小组赛', order: 1, kind: 'swiss', groupIds: ['g2', 'missing', 'g1'],
    };
    const competition = makeCompetition({ groups: [groupA, groupB, makeGroup('g3', 'C组')] });

    expect(getStageGroups(competition, stage)).toEqual([groupB, groupA]);
  });
});

describe('getGroupDisplayName', () => {
  it('returns "stageName · groupName" for multi-stage', () => {
    const competition = makeCompetition({
      groups: [makeGroup('g1', 'A组')],
      stages: [
        { id: 's1', name: '小组赛', order: 1, kind: 'swiss', groupIds: ['g1'] },
      ],
    });
    const group = competition.groups[0];

    expect(getGroupDisplayName(competition, group)).toBe('小组赛 · A组');
  });

  it('returns original groupName for single-stage', () => {
    const competition = makeCompetition({
      groups: [makeGroup('g1', 'A组')],
      format: 'legacy',
    });
    const group = competition.groups[0];

    expect(getGroupDisplayName(competition, group)).toBe('A组');
  });

  it('returns groupName when stage not found', () => {
    const competition = makeCompetition({
      groups: [makeGroup('g1', 'A组')],
      stages: [],
    });
    const group = competition.groups[0];

    expect(getGroupDisplayName(competition, group)).toBe('A组');
  });
});

describe('getCurrentStageGroupIndices', () => {
  it('uses the current group’s stage order and ignores missing groups', () => {
    const competition = makeCompetition({
      groups: [
        makeGroup('g1', 'A组'),
        makeGroup('g2', 'B组'),
        makeGroup('g3', 'C组'),
      ],
      currentGroupIndex: 1,
      stages: [
        { id: 's1', name: 'Stage 1', order: 1, kind: 'swiss', groupIds: ['g1'] },
        { id: 's2', name: 'Stage 2', order: 2, kind: 'swiss', groupIds: ['g3', 'missing', 'g2'] },
      ],
    });

    expect(getCurrentStageGroupIndices(competition)).toEqual([2, 1]);
  });

  it('returns undefined when stages are empty', () => {
    const competition = makeCompetition({
      groups: [makeGroup('g1', 'A组')],
      currentGroupIndex: 0,
      stages: [],
    });

    expect(getCurrentStageGroupIndices(competition)).toBeUndefined();
  });

  it('returns undefined when the fallback stage has no existing groups', () => {
    const competition = makeCompetition({
      stages: [{ id: 's1', name: 'Stage 1', order: 1, kind: 'swiss', groupIds: ['missing'] }],
    });

    expect(getCurrentStageGroupIndices(competition)).toBeUndefined();
  });

  it('falls back to the lowest-order stage when the current group is unassigned', () => {
    const competition = makeCompetition({
      groups: [
        makeGroup('g1', 'A组'),
        makeGroup('g99', 'Z组'),
        makeGroup('g2', 'B组'),
      ],
      currentGroupIndex: 1,
      stages: [
        { id: 's2', name: 'Stage 2', order: 2, kind: 'swiss', groupIds: ['g2'] },
        { id: 's1', name: 'Stage 1', order: 1, kind: 'swiss', groupIds: ['g1'] },
      ],
    });

    expect(getCurrentStageGroupIndices(competition)).toEqual([0]);
  });
});

describe('formatGameType', () => {
  it('returns uppercase game type', () => {
    expect(formatGameType('bo1')).toBe('BO1');
    expect(formatGameType('bo3')).toBe('BO3');
    expect(formatGameType('bo5')).toBe('BO5');
    expect(formatGameType('bo7')).toBe('BO7');
  });

  it('returns empty string for undefined', () => {
    expect(formatGameType(undefined)).toBe('');
  });
});

describe('describeGroupGameTypes', () => {
  it('returns format of gameType when no roundGameTypes', () => {
    const group = makeGroup('g1', 'A组');
    expect(describeGroupGameTypes(group)).toBe('BO1');
  });

  it('preserves the order and repetitions when rounds use mixed game types', () => {
    const group = makeGroup('g1', 'A组');
    group.roundGameTypes = ['bo3', 'bo3', 'bo5', 'bo5', 'bo7'];
    expect(describeGroupGameTypes(group)).toBe('BO3 / BO3 / BO5 / BO5 / BO7');
  });

  it('returns single type when all rounds same', () => {
    const group = makeGroup('g1', 'A组');
    group.roundGameTypes = ['bo3', 'bo3', 'bo3', 'bo3'];
    expect(describeGroupGameTypes(group)).toBe('BO3');
  });
});

describe('describeGroupConfig', () => {
  it('includes player count and round count', () => {
    const group = makeGroup('g1', 'A组');
    group.players = [{ id: 'p1', name: 'A', points: 0, wins: 0, losses: 0, totalGames: 0, wonGames: 0, winRate: 0, opponentWinRate: 0, opponentOpponentWinRate: 0, gameWinRate: 0, opponentGameWinRate: 0, playedAgainst: [] }];
    group.totalRounds = 5;
    group.roundGameTypes = ['bo3'];

    expect(describeGroupConfig(group, false)).toContain('1 人');
    expect(describeGroupConfig(group, false)).toContain('5 轮');
  });

  it('uses plannedPlayerCount when no players', () => {
    const group = makeGroup('g1', 'A组');
    group.plannedPlayerCount = 32;
    group.totalRounds = 5;
    group.roundGameTypes = ['bo3'];

    expect(describeGroupConfig(group, true)).toContain('32 slots pending');
  });

  it('includes game type description', () => {
    const group = makeGroup('g1', 'A组');
    group.roundGameTypes = ['bo3', 'bo5'];

    expect(describeGroupConfig(group, false)).toContain('BO3 / BO5');
  });
});

describe('describeStageKind', () => {
  it('returns correct label for swiss', () => {
    expect(describeStageKind('swiss', false)).toBe('瑞士轮');
    expect(describeStageKind('swiss', true)).toBe('Swiss');
  });

  it('returns correct label for single_elimination', () => {
    expect(describeStageKind('single_elimination', false)).toBe('单败淘汰');
    expect(describeStageKind('single_elimination', true)).toBe('Single elimination');
  });
});

describe('describeStageSource', () => {
  it('returns manual roster when no sourceStageIds', () => {
    const competition = makeCompetition({ stages: [] });
    const stage: TournamentStage = { id: 's1', name: 'Stage 1', order: 1, kind: 'swiss', groupIds: [] };

    expect(describeStageSource(competition, stage, false)).toBe('手动导入名单');
  });

  it('returns source names when available', () => {
    const competition = makeCompetition({
      stages: [
        { id: 's1', name: '小组赛', order: 1, kind: 'swiss', groupIds: [] },
        { id: 's2', name: '淘汰赛', order: 2, kind: 'single_elimination', groupIds: [] },
      ],
    });
    const stage: TournamentStage = {
      id: 's2', name: '淘汰赛', order: 2, kind: 'single_elimination', groupIds: [], sourceStageIds: ['s1'],
    };

    expect(describeStageSource(competition, stage, false)).toBe('来自小组赛');
    expect(describeStageSource(competition, stage, true)).toBe('From 小组赛');
  });
});

describe('getPoetryCupS3Rules', () => {
  it('returns rules in Chinese', () => {
    const rules = getPoetryCupS3Rules(false);
    expect(rules).toHaveLength(8);
    expect(rules[0]).toContain('小组赛');
    expect(rules[1]).toContain('每组前 2 名');
  });

  it('returns rules in English', () => {
    const rules = getPoetryCupS3Rules(true);
    expect(rules).toHaveLength(8);
    expect(rules[0]).toContain('Group stage');
    expect(rules[1]).toContain('top 2');
  });
});

describe('createResonanceCupDraftStages', () => {
  it('creates 2 stages', () => {
    const stages = createResonanceCupDraftStages();
    expect(stages).toHaveLength(2);
    expect(stages[0].id).toBe('resonance-group');
    expect(stages[1].id).toBe('resonance-playoff');
  });

  it('first stage is swiss with 4 groups', () => {
    const stages = createResonanceCupDraftStages();
    expect(stages[0].kind).toBe('swiss');
    expect(stages[0].groupCount).toBe(4);
  });

  it('second stage is single elimination with 16 players', () => {
    const stages = createResonanceCupDraftStages();
    expect(stages[1].kind).toBe('single_elimination');
    expect(stages[1].playerCountPerGroup).toBe(16);
    expect(stages[0].advancementPlan?.slots).toMatchObject([
      { targetStageId: 'resonance-playoff', selectors: [{ fromRank: 1, toRank: 4 }] },
    ]);
    expect(stages[1].sourceStageIds).toEqual(['resonance-group']);
    expect(stages[1].roundGameTypes).toEqual(['bo3', 'bo5', 'bo5', 'bo7']);
    const seating = stages[1].seating;
    if (seating?.mode !== 'fixedSlots' || !seating.slots) throw new Error('Expected fixed playoff slots');
    expect(seating.slots.map(slot => slot.slot)).toEqual(Array.from({ length: 16 }, (_, index) => index));
    expect(seating.slots.slice(0, 2)).toEqual([
      { sourceGroupName: 'A组', rank: 1, slot: 0 },
      { sourceGroupName: 'B组', rank: 4, slot: 1 },
    ]);
  });
});

describe('createPoetryCupS3DraftStages', () => {
  it('creates 3 stages', () => {
    const stages = createPoetryCupS3DraftStages();
    expect(stages).toHaveLength(3);
  });

  it('first stage is s3-group', () => {
    const stages = createPoetryCupS3DraftStages();
    expect(stages[0].id).toBe('s3-group');
    expect(stages[0].kind).toBe('swiss');
    expect(stages[0].advancementPlan?.slots).toMatchObject([
      { targetStageId: 's3-playoff', selectors: [{ fromRank: 1, toRank: 2 }] },
      { targetStageId: 's3-breakout', selectors: [{ fromRank: 3, toRank: 6, minWins: 4, maxWins: 4 }] },
    ]);
  });

  it('second stage is s3-breakout', () => {
    const stages = createPoetryCupS3DraftStages();
    expect(stages[1].id).toBe('s3-breakout');
    expect(stages[1].fixedRounds).toBe(1);
    expect(stages[1].sourceStageIds).toEqual(['s3-group']);
    expect(stages[1].seating).toEqual({
      mode: 'ordered', sameGroup: 'rankPairs', pairs: [[3, 6], [4, 5]], fillPolicy: 'advance',
    });
  });

  it('third stage is s3-playoff', () => {
    const stages = createPoetryCupS3DraftStages();
    expect(stages[2].id).toBe('s3-playoff');
    expect(stages[2].kind).toBe('single_elimination');
    expect(stages[2].sourceStageIds).toEqual(['s3-group', 's3-breakout']);
    expect(stages[2].roundGameTypes).toEqual(['bo3', 'bo5', 'bo5', 'bo7']);
  });
});
