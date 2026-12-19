import { describe, expect, it } from 'vitest';
import type { TournamentCompetition, TournamentGroup } from '../types';
import { createMultiStageCompetition } from '../store/multiStageFactory';
import type { MultiStageDraftStage } from './multiStage';
import { S3_SEED_RULES, getOrderedStages, getStageGroups } from './multiStage';
import {
  buildFinalStandings,
  computeStageAdvancement,
  confirmStageAdvancement,
  getDownstreamStages,
  getUnconfirmedUpstreamStageIds,
  getUpstreamStageIds,
  hasDownstreamResults,
  isStageResultLocked,
  revertStageAdvancement,
} from './advancement';
import { createEliminationFirstRoundMatches, swapEliminationBracketSlots } from './elimination';
import {
  prepareImportedCompetitionTextWithNotices,
  prepareImportedCompetitionWithNotices,
  serializeCompetitionBackup,
} from './import/competitionBackup';
import { createAdvancementActions } from '../store/actions/advancementActions';
import { useTournamentStore } from '../store/useTournamentStore';
import { buildRankedGroup } from '../store/competitionState';
import { validateRoster } from './playerProfiles';
import { validateCompetitionData } from './schema';

function groupStageDraft(rules: MultiStageDraftStage['advancementRules']): MultiStageDraftStage {
  return {
    id: 'stage-group',
    name: '小组赛',
    kind: 'swiss',
    groupCount: 4,
    groupNames: ['A组', 'B组', 'C组', 'D组'],
    playerCountPerGroup: 8,
    rounds: 5,
    gameType: 'bo3',
    roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3', 'bo3'],
    advancementRules: rules,
  };
}

function buildCompetition(
  rules: MultiStageDraftStage['advancementRules'],
  breakoutPairings: Array<[number, number]> = [[3, 6], [4, 5]]
): TournamentCompetition {
  const breakout: MultiStageDraftStage = {
    id: 'stage-breakout',
    name: '突围赛',
    kind: 'single_elimination',
    groupCount: 1,
    playerCountPerGroup: 16,
    rounds: 1,
    fixedRounds: 1,
    gameType: 'bo3',
    roundGameTypes: ['bo3'],
    sourceStageIds: ['stage-group'],
    breakout: { pairings: breakoutPairings },
  };
  const playoff: MultiStageDraftStage = {
    id: 'stage-playoff',
    name: '淘汰赛',
    kind: 'single_elimination',
    groupCount: 1,
    playerCountPerGroup: 16,
    rounds: 4,
    gameType: 'bo5',
    roundGameTypes: ['bo3', 'bo5', 'bo5', 'bo7'],
    sourceStageIds: ['stage-group', 'stage-breakout'],
    seedRules: S3_SEED_RULES,
  };
  return createMultiStageCompetition('晋级测试', [groupStageDraft(rules), breakout, playoff]);
}

/** 直接写入每名选手的最终战绩，模拟小组赛打完后的排名。 */
function seedGroupResults(group: TournamentGroup, targetWins: number[]): TournamentGroup {
  const players = group.players.map((player, index) => {
    const wins = targetWins[index] ?? 0;
    return {
      ...player,
      wins,
      losses: Math.max(0, group.totalRounds - wins),
      points: wins,
      winRate: 0,
    };
  });
  return { ...group, players, status: 'completed', currentRound: group.totalRounds };
}

function finishGroupStage(competition: TournamentCompetition): TournamentCompetition {
  return {
    ...competition,
    groups: competition.groups.map(group =>
      group.stageId === 'stage-group'
        ? seedGroupResults(group, [5, 4, 4, 4, 4, 3, 2, 1])
        : group
    ),
  };
}

function rankingNames(group: TournamentGroup): string[] {
  return buildRankedGroup(group).players.map(player => player.participantCode ?? player.name);
}

describe('stage advancement', () => {
  it('pairs ranks 3-6 as 3v6 and 4v5 for every source group', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));

    const preview = computeStageAdvancement(competition, 'stage-group');
    const groupA = competition.groups.find(group => group.name === 'A组')!;
    const codes = rankingNames(groupA);

    const pairing = preview.breakoutPairings.find(item => item.sourceGroupId === groupA.id);
    expect(pairing).toBeDefined();
    const pairCodes = preview.breakoutPairings
      .filter(item => item.sourceGroupId === groupA.id)
      .map(item => [
        groupA.players.find(player => player.id === item.player1Id)?.participantCode,
        groupA.players.find(player => player.id === item.player2Id)?.participantCode,
      ]);

    expect(pairCodes).toEqual([
      [codes[2], codes[5]],
      [codes[3], codes[4]],
    ]);
    expect(preview.seats.filter(seat => seat.route === 'direct')).toHaveLength(8);
    expect(preview.seats.filter(seat => seat.route === 'breakout')).toHaveLength(16);
  });

  it('keeps only the 4-1 players of ranks 3-6 for the breakout stage', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      {
        id: 'breakout-4-1',
        fromRank: 3,
        toRank: 6,
        minWins: 4,
        maxWins: 4,
        targetStageId: 'stage-breakout',
      },
    ]));

    const preview = computeStageAdvancement(competition, 'stage-group');

    const breakoutSeats = preview.seats.filter(seat => seat.route !== 'direct');
    expect(breakoutSeats.length).toBeGreaterThan(0);
    for (const seat of breakoutSeats) {
      const group = competition.groups.find(item => item.id === seat.sourceGroupId)!;
      const ranked = buildRankedGroup(group).players;
      const index = ranked.findIndex(item => item.participantCode === seat.participantCode);
      expect(ranked[index].wins).toBe(4);
      expect(index + 1).toBeGreaterThanOrEqual(3);
      expect(index + 1).toBeLessThanOrEqual(6);
    }
    const expectedPairings = competition.groups
      .filter(group => group.stageId === 'stage-group')
      .reduce((sum, group) => {
        const eligible = buildRankedGroup(group).players
          .slice(2, 6)
          .filter(player => player.wins === 4).length;
        return sum + (eligible >= 4 ? 2 : eligible === 3 ? 1 : 0);
      }, 0);
    expect(preview.breakoutPairings).toHaveLength(expectedPairings);
    expect(expectedPairings).toBeGreaterThan(0);
  });

  it('sends everyone through when fewer than four players qualify in a group', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 4, targetStageId: 'stage-breakout' },
    ]));

    const preview = computeStageAdvancement(competition, 'stage-group');

    expect(preview.breakoutPairings).toHaveLength(0);
    expect(preview.seats.filter(seat => seat.route === 'breakout_direct')).toHaveLength(8);
  });

  it('writes the breakout roster and playoff seeding when confirmed', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const preview = computeStageAdvancement(competition, 'stage-group');
    const updated = confirmStageAdvancement(competition, preview);

    const stages = getOrderedStages(updated);
    const breakoutGroup = getStageGroups(updated, stages[1])[0];
    const playoffGroup = getStageGroups(updated, stages[2])[0];

    expect(breakoutGroup.players).toHaveLength(16);
    expect(breakoutGroup.eliminationBracket?.slots).toHaveLength(16);
    // 晋级生成的签表在开赛前仍可改签，开赛确认时才锁定。
    expect(breakoutGroup.eliminationBracket?.lockedAt).toBeUndefined();
    expect(playoffGroup.players).toHaveLength(8);
    expect(playoffGroup.eliminationBracket?.size).toBe(16);

    const stageGroupCodes = new Map(
      competition.groups
        .filter(group => group.stageId === 'stage-group')
        .flatMap(group => group.players.map(player => [player.participantCode ?? '', group.name]))
    );
    for (const seat of updated.stageAdvancements?.[0].seats ?? []) {
      expect(stageGroupCodes.get(seat.participantCode ?? '')).toBe(seat.originGroupName);
    }
  });

  it('adds the breakout winners to the playoff with the fixed seed order', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const withGroupStage = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(withGroupStage);
    const breakoutGroup = getStageGroups(withGroupStage, stages[1])[0];
    const decided = {
      ...withGroupStage,
      groups: withGroupStage.groups.map(group =>
        group.id === breakoutGroup.id
          ? {
              ...group,
              status: 'completed' as const,
              currentRound: 1,
              matches: group.matches.map(match => ({
                ...match,
                result: 'player1' as const,
                player1Games: 2,
                player2Games: 0,
              })),
            }
          : group
      ),
    };

    const preview = computeStageAdvancement(decided, stages[1].id);
    expect(preview.seats).toHaveLength(8);
    expect(preview.seats.map(seat => seat.targetSlot)).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);

    const updated = confirmStageAdvancement(decided, preview);
    const playoffGroup = getStageGroups(updated, stages[2])[0];
    expect(playoffGroup.players).toHaveLength(16);
    expect(playoffGroup.eliminationBracket?.slots.filter(Boolean)).toHaveLength(16);
    expect(playoffGroup.eliminationBracket?.source).toBe('custom');
  });

  it('keeps every breakout winner even when a lower seed wins', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const withGroupStage = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(withGroupStage);
    const breakoutGroup = getStageGroups(withGroupStage, stages[1])[0];
    const decided = {
      ...withGroupStage,
      groups: withGroupStage.groups.map(group =>
        group.id === breakoutGroup.id
          ? {
              ...group,
              status: 'completed' as const,
              currentRound: 1,
              // 让每个对阵里的“低名次”一方获胜（player2 胜）。
              matches: group.matches.map(match => ({
                ...match,
                result: 'player2' as const,
                player1Games: 0,
                player2Games: 2,
              })),
            }
          : group
      ),
    };

    const preview = computeStageAdvancement(decided, stages[1].id);

    expect(preview.seats).toHaveLength(8);
    expect(preview.seats.map(seat => seat.targetSlot).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15,
    ]);
  });

  it('clears downstream stages when the advancement is reverted', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );

    const reverted = revertStageAdvancement(confirmed, 'stage-group');
    const stages = getOrderedStages(reverted);

    expect(reverted.stageAdvancements ?? []).toHaveLength(0);
    expect(getStageGroups(reverted, stages[1])[0].players).toHaveLength(0);
    expect(getStageGroups(reverted, stages[1])[0].eliminationBracket).toBeUndefined();
    expect(getStageGroups(reverted, stages[2])[0].players).toHaveLength(0);
  });

  it('removes descendant advancement records and stale graph history on revert', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const withDescendantRecord = {
      ...confirmed,
      stageAdvancements: [
        ...(confirmed.stageAdvancements ?? []),
        {
          id: 'old-breakout-record',
          sourceStageId: 'stage-breakout',
          confirmedAt: '2026-12-19T00:00:00.000Z',
          seats: [],
          breakoutPairings: [],
        },
      ],
      groups: confirmed.groups.map(group => group.stageId
        ? { ...group, graphHistory: [{ at: '2026-12-19T00:00:00.000Z', node: 'G1', before: '—', after: '2:0', cleared: [] }] }
        : group),
    };

    const reverted = revertStageAdvancement(withDescendantRecord, 'stage-group');

    expect(reverted.stageAdvancements ?? []).toEqual([]);
    expect(reverted.groups.filter(group => group.stageId !== 'stage-group').every(group => group.graphHistory === undefined)).toBe(true);
  });

  it('rejects the same player being manually sent to two S4-style destinations', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const preview = computeStageAdvancement(competition, 'stage-group');
    const direct = preview.seats.find(seat => seat.targetStageId === 'stage-playoff');
    expect(direct).toBeDefined();

    const duplicated = confirmStageAdvancement(competition, {
      ...preview,
      seats: [
        ...preview.seats,
        { ...direct!, targetStageId: 'stage-breakout', targetSlot: 0 },
      ],
      reason: 'referee route adjustment',
    });

    expect(duplicated).toBe(competition);
  });

  it('only locks upstream results once the downstream stage has results', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(confirmed);

    // 刚确认时下游只有名单，不算"已开赛"，仍可回退。
    expect(hasDownstreamResults(confirmed, stages[0])).toBe(false);
    expect(isStageResultLocked(confirmed, stages[0].id)).toBe(false);
    expect(revertStageAdvancement(confirmed, 'stage-group').stageAdvancements ?? []).toHaveLength(0);

    const breakoutIndex = confirmed.groups.findIndex(
      group => group.stageId === 'stage-breakout'
    );
    const started = {
      ...confirmed,
      groups: confirmed.groups.map((group, index) =>
        index === breakoutIndex
          ? {
              ...group,
              status: 'in_progress' as const,
              currentRound: 1,
              matches: [
                {
                  id: 'breakout-1',
                  round: 1,
                  player1Id: group.players[0].id,
                  player2Id: group.players[1].id,
                  result: 'player1' as const,
                },
              ],
            }
          : group
      ),
    };

    expect(hasDownstreamResults(started, stages[0])).toBe(true);
    expect(isStageResultLocked(started, stages[0].id)).toBe(true);
  });

  it('keeps the roster valid when the same participant appears in several stages', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const updated = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const breakoutGroup = updated.groups.find(group => group.stageId === 'stage-breakout')!;
    const groupStageCodes = new Set(
      competition.groups
        .filter(group => group.stageId === 'stage-group')
        .flatMap(group => group.players.map(player => player.participantCode))
    );
    expect(breakoutGroup.players.some(player => groupStageCodes.has(player.participantCode))).toBe(true);

    const summary = validateRoster(updated);
    expect(summary.issues.filter(issue =>
      issue.code === 'DUPLICATE_PARTICIPANT_CODE' || issue.code === 'DUPLICATE_UID'
    )).toEqual([]);

    const roundTrip = validateCompetitionData(JSON.parse(JSON.stringify(updated)));
    expect(roundTrip.success).toBe(true);
  });

  it('derives the final standings from the playoff results', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const playoffIndex = competition.groups.findIndex(group => group.stageId === 'stage-playoff');
    const withResults = {
      ...competition,
      groups: competition.groups.map((group, index) =>
        index === playoffIndex
          ? {
              ...group,
              status: 'completed' as const,
              currentRound: 3,
              eliminationBracket: {
                id: 'bracket',
                size: 8,
                slots: [],
                source: 'roster_order' as const,
              },
              matches: [1, 2, 3].map(round => ({
                id: `playoff-r${round}`,
                round,
                player1Id: `r${round}-p1`,
                player2Id: `r${round}-p2`,
                result: 'player1' as const,
              })),
              players: [
                ...[1, 2, 3].flatMap(round => [
                  { id: `r${round}-p1`, name: `先手${round}`, participantCode: `P${round}1`, profile: {} },
                  { id: `r${round}-p2`, name: `后手${round}`, participantCode: `P${round}2`, profile: {} },
                ]),
              ],
            }
          : group
      ),
    };

    const standings = buildFinalStandings(withResults as typeof competition);

    expect(standings[0].place).toBe('1');
    expect(standings[0].players[0].name).toBe('先手3');
    expect(standings.map(item => item.place)).toEqual(['1', '2', '3-4', '5-8']);
    expect(standings[3].players).toHaveLength(1);
  });

  it('keeps the final standings empty until the playoff bracket is decided', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));

    // 只有小组赛有比赛记录时不应产生名次
    expect(buildFinalStandings(competition)).toEqual([]);

    // 刚确认晋级、淘汰赛签表还没开打时同样不显示名次
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const playoffGroup = confirmed.groups.find(group => group.stageId === 'stage-playoff')!;
    expect(playoffGroup.players.length).toBeGreaterThan(0);
    expect(buildFinalStandings(confirmed)).toEqual([]);
  });

  it('routes every rule to the stage the referee picked', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));

    const preview = computeStageAdvancement(competition, 'stage-group');

    // 小组赛同时指向突围赛与淘汰赛，箭头方向与晋级去向一致。
    expect(preview.targetStageIds).toEqual(['stage-breakout', 'stage-playoff']);
    const direct = preview.seats.filter(seat => seat.route === 'direct');
    expect(direct).toHaveLength(8);
    expect(direct.every(seat => seat.targetStageId === 'stage-playoff')).toBe(true);
    const breakoutSeats = preview.seats.filter(seat => seat.route !== 'direct');
    expect(breakoutSeats.length).toBeGreaterThan(0);
    expect(breakoutSeats.every(seat => seat.targetStageId === 'stage-breakout')).toBe(true);
    expect(preview.breakoutPairings.every(item => item.targetStageId === 'stage-breakout')).toBe(true);
  });

  it('sends everyone to the only downstream stage when a rule has no target', () => {
    const group = groupStageDraft([
      { id: 'all', fromRank: 1, toRank: 2, targetStageId: '' },
    ]);
    const final: MultiStageDraftStage = {
      id: 'stage-final',
      name: '决赛',
      kind: 'single_elimination',
      groupCount: 1,
      playerCountPerGroup: 8,
      rounds: 3,
      gameType: 'bo5',
      roundGameTypes: ['bo3', 'bo5', 'bo7'],
    };
    const competition = finishGroupStage(createMultiStageCompetition('单下游', [group, final]));

    // 目标赛段没有声明来源，但被晋级规则指到，仍应视为下游。
    expect(competition.stages?.[1].sourceStageIds).toBeUndefined();
    expect(getDownstreamStages(competition, 'stage-group').map(stage => stage.id)).toEqual(['stage-final']);
    expect(getUpstreamStageIds(competition, 'stage-final')).toEqual(['stage-group']);
    expect(getUnconfirmedUpstreamStageIds(competition, 'stage-final')).toEqual(['stage-group']);

    const preview = computeStageAdvancement(competition, 'stage-group');
    expect(preview.errors).toEqual([]);
    expect(preview.seats).toHaveLength(8);
    expect(preview.seats.every(seat => seat.targetStageId === 'stage-final')).toBe(true);
  });

  it('honours custom cross-group pairings', () => {
    const competition = finishGroupStage(buildCompetition(
      [
        { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
        { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
      ],
      [[3, 4], [5, 6]]
    ));

    const preview = computeStageAdvancement(competition, 'stage-group');
    const groupA = competition.groups.find(group => group.name === 'A组')!;
    const codes = rankingNames(groupA);
    const pairs = preview.breakoutPairings
      .filter(item => item.sourceGroupId === groupA.id)
      .map(item => [
        groupA.players.find(player => player.id === item.player1Id)?.participantCode,
        groupA.players.find(player => player.id === item.player2Id)?.participantCode,
      ]);

    expect(pairs).toEqual([
      [codes[2], codes[3]],
      [codes[4], codes[5]],
    ]);
  });

  it('keeps every advancer when the bracket table only covers part of them', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const trimmed: TournamentCompetition = {
      ...competition,
      stages: (competition.stages ?? []).map(stage =>
        stage.id === 'stage-playoff'
          ? { ...stage, seedRules: S3_SEED_RULES.slice(0, 4) }
          : stage
      ),
    };

    const preview = computeStageAdvancement(trimmed, 'stage-group');
    const seeded = preview.seats.filter(seat => seat.route === 'direct');

    expect(seeded).toHaveLength(8);
    expect(new Set(seeded.map(seat => seat.targetSlot)).size).toBe(8);
  });

  it('advances the top rank directly when only three qualify for the breakout', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      {
        id: 'breakout-4-1',
        fromRank: 3,
        toRank: 6,
        minWins: 4,
        maxWins: 4,
        targetStageId: 'stage-breakout',
      },
    ]));
    const groupA = competition.groups.find(group => group.name === 'A组')!;
    const codes = rankingNames(groupA);

    const preview = computeStageAdvancement(competition, 'stage-group');
    expect(preview.breakoutPairings.filter(item => item.sourceGroupId === groupA.id)).toHaveLength(1);
    expect(
      preview.seats
        .filter(seat => seat.route === 'breakout_direct' && seat.sourceGroupId === groupA.id)
        .map(seat => seat.participantCode)
    ).toEqual([codes[2]]);
    expect(
      preview.seats
        .filter(seat => seat.route === 'breakout' && seat.sourceGroupId === groupA.id)
        .map(seat => seat.participantCode)
    ).toEqual([codes[3], codes[4]]);

    const updated = confirmStageAdvancement(competition, preview);
    const breakoutGroup = updated.groups.find(group => group.stageId === 'stage-breakout')!;
    expect(breakoutGroup.players).toHaveLength(12);
    expect(breakoutGroup.eliminationBracket?.slots.filter(Boolean)).toHaveLength(12);
  });

  it('replays a synthetic v8 backup through both advancement confirmations and fixed playoff seats', () => {
    const legacy = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout-4-1', fromRank: 3, toRank: 6, minWins: 4, maxWins: 4, targetStageId: 'stage-breakout' },
    ]));
    const legacyBreakout = legacy.stages!.find(stage => stage.id === 'stage-breakout')!;
    delete legacyBreakout.seating!.fillPolicy;
    const importResult = prepareImportedCompetitionWithNotices({ version: 8, data: legacy });
    const imported = importResult.competition;
    expect(importResult.notices).toEqual(['rank-pairs-fill-policy-defaulted-to-advance']);
    const explicitBye = JSON.parse(JSON.stringify(legacy)) as TournamentCompetition;
    explicitBye.stages!.find(stage => stage.id === 'stage-breakout')!.seating!.fillPolicy = 'bye';
    const byeImport = prepareImportedCompetitionWithNotices({ version: 8, data: explicitBye });
    expect(byeImport.notices).toEqual([]);
    expect(byeImport.competition.stages!.find(stage => stage.id === 'stage-breakout')!.seating!.fillPolicy).toBe('bye');
    const [qualifyingStage, breakoutStage, playoffStage] = getOrderedStages(imported);
    expect(breakoutStage.seating?.fillPolicy).toBe('advance');

    const qualifying = computeStageAdvancement(imported, qualifyingStage.id);
    expect(qualifying.errors).toEqual([]);
    const directEntrants = qualifying.seats.filter(seat => seat.targetStageId === playoffStage.id);
    expect(directEntrants.map(seat => seat.finalRank).sort()).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
    const confirmed = confirmStageAdvancement(imported, qualifying);
    const [breakout] = getStageGroups(confirmed, breakoutStage);
    const [partialPlayoff] = getStageGroups(confirmed, playoffStage);
    expect(breakout.players).toHaveLength(8);
    expect(partialPlayoff.players).toHaveLength(12);
    expect(getUnconfirmedUpstreamStageIds(confirmed, playoffStage.id)).toEqual([breakoutStage.id]);

    const results = createEliminationFirstRoundMatches(breakout, breakout.eliminationBracket!).map(match => ({
      ...match, result: 'player2' as const, player1Games: 0, player2Games: 2,
    }));
    expect(results).toHaveLength(4);
    expect(results.every(match => !match.isBye)).toBe(true);
    const played = {
      ...confirmed,
      groups: confirmed.groups.map(group => group.id === breakout.id
        ? { ...group, status: 'completed' as const, currentRound: 1, matches: results }
        : group),
    };
    const { competition: replayed, notices } = prepareImportedCompetitionTextWithNotices(serializeCompetitionBackup(played));
    expect(notices).toEqual([]);
    expect(confirmStageAdvancement(replayed, qualifying)).toBe(replayed);
    const actions = createAdvancementActions(
      () => { throw new Error('Locked advancement must not change state'); },
      () => ({ ...useTournamentStore.getInitialState(), competition: replayed })
    );
    expect(actions.revertStageAdvancement(qualifyingStage.id)).toBe(false);

    const preview = computeStageAdvancement(replayed, breakoutStage.id);
    expect(preview.errors).toEqual([]);
    expect(preview.seats.map(seat => seat.playerId).sort()).toEqual(results.map(match => match.player2Id).sort());
    const final = confirmStageAdvancement(replayed, preview);
    const [playoff] = getStageGroups(final, playoffStage);
    const records = final.stageAdvancements ?? [];
    expect(records.map(record => record.sourceStageId)).toEqual([qualifyingStage.id, breakoutStage.id]);
    const seats = records.flatMap(record => record.seats).filter(seat => seat.targetStageId === playoffStage.id);
    expect(seats).toHaveLength(16);
    expect(new Set(seats.map(seat => seat.participantCode)).size).toBe(16);
    const entrants = playoff.eliminationBracket!.slots.map(id => playoff.players.find(player => player.id === id)?.participantCode);
    expect(entrants).toEqual([
      'A01', 'B05', 'C02', 'D03', 'B01', 'C05', 'D02', 'A03',
      'C01', 'D05', 'A02', 'B03', 'D01', 'A05', 'B02', 'C03',
    ]);
  });

  it('assigns each rank to only one downstream stage when rules overlap', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'direct', fromRank: 1, toRank: 4, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 4, targetStageId: 'stage-breakout' },
    ]));

    const preview = computeStageAdvancement(competition, 'stage-group');
    const playoffCodes = preview.seats
      .filter(seat => seat.targetStageId === 'stage-playoff')
      .map(seat => seat.participantCode);
    const breakoutCodes = preview.seats
      .filter(seat => seat.targetStageId === 'stage-breakout')
      .map(seat => seat.participantCode);
    const allCodes = [...playoffCodes, ...breakoutCodes];

    // 第一条规则已经领走名次后，后续规则不能把同一名选手再送进另一个下游。
    expect(breakoutCodes).toEqual([]);
    expect(new Set(allCodes).size).toBe(allCodes.length);
  });

  it('rejects duplicate participant seats instead of silently dropping one', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const preview = computeStageAdvancement(competition, 'stage-group');
    const seat = preview.seats.find(item => item.targetStageId === 'stage-playoff')!;
    const duplicated: typeof preview = {
      ...preview,
      seats: [...preview.seats, { ...seat, targetSlot: 15 }],
    };

    expect(confirmStageAdvancement(competition, duplicated)).toBe(competition);
  });

  it('leaves advanced brackets editable until the stage is started', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const updated = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );

    for (const stageId of ['stage-breakout', 'stage-playoff']) {
      const group = updated.groups.find(item => item.stageId === stageId)!;
      expect(group.eliminationBracket).toBeTruthy();
      expect(group.eliminationBracket?.lockedAt).toBeUndefined();
    }

    // 未锁定时改签动作可以真正落到签位上（store 的守卫只拦 lockedAt）。
    const playoff = updated.groups.find(item => item.stageId === 'stage-playoff')!;
    const bracket = playoff.eliminationBracket!;
    const swapped = swapEliminationBracketSlots(bracket, 0, 1);
    expect(swapped.slots[0]).toBe(bracket.slots[1]);
    expect(swapped.slots[1]).toBe(bracket.slots[0]);
  });

  it('refuses to confirm the same advancement again once the downstream stage has results', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );

    // 模拟淘汰赛已经开打并录了一轮结果。
    const breakoutIndex = confirmed.groups.findIndex(
      group => group.stageId === 'stage-breakout'
    );
    const started: TournamentCompetition = {
      ...confirmed,
      groups: confirmed.groups.map((group, index) =>
        index === breakoutIndex
          ? {
              ...group,
              status: 'in_progress' as const,
              currentRound: 1,
              matches: [
                {
                  id: 'breakout-1',
                  round: 1,
                  player1Id: group.players[0].id,
                  player2Id: group.players[1].id,
                  result: 'player1' as const,
                },
              ],
            }
          : group
      ),
    };

    const preview = computeStageAdvancement(started, 'stage-group');
    expect(preview.errors.some(error => error.includes('锁定'))).toBe(true);
    expect(preview.seats).toHaveLength(0);

    const again = confirmStageAdvancement(started, preview);
    expect(again).toBe(started);
    const breakout = again.groups.find(group => group.stageId === 'stage-breakout')!;
    expect(breakout.status).toBe('in_progress');
    expect(breakout.matches).toHaveLength(1);
    expect(again.groups.filter(group => group.stageId === 'stage-playoff')[0].players.length).toBeGreaterThan(0);
  });

  it('rejects writing advancers into a group that already has matches', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );

    // 下游只有未录结果的编排（currentRound 仍为 0、status 仍为 setup）：
    // 这种状态不算"已开赛"，但同样不能被晋级名单静默清空。
    const breakoutIndex = confirmed.groups.findIndex(
      group => group.stageId === 'stage-breakout'
    );
    const scheduled: TournamentCompetition = {
      ...confirmed,
      groups: confirmed.groups.map((group, index) =>
        index === breakoutIndex
          ? {
              ...group,
              matches: [
                {
                  id: 'breakout-pending',
                  round: 1,
                  player1Id: group.players[0].id,
                  player2Id: group.players[1].id,
                  result: 'pending' as const,
                },
              ],
            }
          : group
      ),
    };

    const preview = computeStageAdvancement(scheduled, 'stage-group');
    expect(preview.errors).toEqual([]);
    const blocked = confirmStageAdvancement(scheduled, preview);
    expect(blocked).toBe(scheduled);
    const breakout = blocked.groups.find(group => group.stageId === 'stage-breakout')!;
    expect(breakout.matches).toHaveLength(1);
  });

  it('advances players who share a name when neither has a QQ', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const groupA = competition.groups.find(group => group.name === 'A组')!;
    const topTwoCodes = rankingNames(groupA).slice(0, 2);

    // 同组前两名同名、都没有 QQ（旧实现按 name#qq 去重会丢掉第二个人）。
    const renamed = structuredClone(competition);
    const renamedA = renamed.groups.find(group => group.name === 'A组')!;
    for (const player of renamedA.players) {
      player.name = '张三';
      player.profile = {};
    }

    const preview = computeStageAdvancement(renamed, 'stage-group');
    expect(preview.errors).toEqual([]);
    const updated = confirmStageAdvancement(renamed, preview);
    const playoff = updated.groups.find(group => group.stageId === 'stage-playoff')!;
    const codes = playoff.players.map(player => player.participantCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of topTwoCodes) expect(codes).toContain(code);
  });

  it('blocks advancement into a downstream stage that has several groups', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const playoffGroup = competition.groups.find(group => group.stageId === 'stage-playoff')!;
    const multi: TournamentCompetition = {
      ...competition,
      groups: [
        ...competition.groups,
        { ...structuredClone(playoffGroup), id: 'stage-playoff-b', name: '淘汰赛B组' },
      ],
      stages: (competition.stages ?? []).map(stage =>
        stage.id === 'stage-playoff'
          ? { ...stage, groupIds: [...stage.groupIds, 'stage-playoff-b'] }
          : stage
      ),
    };

    const preview = computeStageAdvancement(multi, 'stage-group');
    expect(preview.errors.some(error => error.includes('多个小组'))).toBe(true);
  });

  it('only writes a bracket into single-elimination target groups', () => {
    const competition = finishGroupStage(buildCompetition([
      { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
      { id: 'breakout', fromRank: 3, toRank: 6, targetStageId: 'stage-breakout' },
    ]));
    const swiss = structuredClone(competition);
    const playoffGroup = swiss.groups.find(group => group.stageId === 'stage-playoff')!;
    playoffGroup.pairingType = 'swiss';
    const playoffStage = (swiss.stages ?? []).find(stage => stage.id === 'stage-playoff')!;
    playoffStage.kind = 'swiss';

    const preview = computeStageAdvancement(swiss, 'stage-group');
    expect(preview.warnings.some(warning => warning.includes('不是单败淘汰赛'))).toBe(true);

    const updated = confirmStageAdvancement(swiss, preview);
    const target = updated.groups.find(group => group.stageId === 'stage-playoff')!;
    expect(target.players.length).toBeGreaterThan(0);
    expect(target.eliminationBracket).toBeUndefined();
  });
});

describe('rankPairs fill policy', () => {
  // 每组打完：[5,4,4,4,4,3,2,1]，按胜场筛名次 3-6 后只剩 3/4/5 三人。
  const fillPolicyRules: MultiStageDraftStage['advancementRules'] = [
    { id: 'top-two', fromRank: 1, toRank: 2, targetStageId: 'stage-playoff' },
    {
      id: 'breakout-4-1',
      fromRank: 3,
      toRank: 6,
      minWins: 4,
      maxWins: 4,
      targetStageId: 'stage-breakout',
    },
  ];

  function buildFillPolicyCompetition(fillPolicy: 'bye' | 'advance'): TournamentCompetition {
    const competition = finishGroupStage(buildCompetition(fillPolicyRules));
    return {
      ...competition,
      stages: (competition.stages ?? []).map(stage =>
        stage.id === 'stage-breakout' && stage.seating
          ? { ...stage, seating: { ...stage.seating, fillPolicy } }
          : stage
      ),
    };
  }

  it('sends unpaired players straight to the downstream stage when fillPolicy is advance', () => {
    const competition = buildFillPolicyCompetition('advance');
    const preview = computeStageAdvancement(competition, 'stage-group');

    expect(preview.errors).toEqual([]);
    // 每组 4v5 成一对、第 3 名单挑：四场对局，单挑的不在本赛段占签位。
    expect(preview.breakoutPairings).toHaveLength(4);
    const breakoutSeats = preview.seats.filter(seat => seat.targetStageId === 'stage-breakout');
    const playoffSeats = preview.seats.filter(seat => seat.targetStageId === 'stage-playoff');
    expect(breakoutSeats).toHaveLength(8);
    expect(playoffSeats).toHaveLength(12);
    expect(preview.warnings).toContain('赛段「淘汰赛」还有 4 个固定签位等待上游结果。');
  });

  it('seats the forwarded players on their own group rank slot', () => {
    const competition = buildFillPolicyCompetition('advance');
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(confirmed);
    const breakoutGroup = getStageGroups(confirmed, stages[1])[0];
    const playoffGroup = getStageGroups(confirmed, stages[2])[0];

    expect(breakoutGroup.players).toHaveLength(8);
    expect(breakoutGroup.eliminationBracket?.size).toBe(8);
    expect(playoffGroup.players).toHaveLength(12);
    expect(playoffGroup.eliminationBracket?.size).toBe(16);

    const slots = playoffGroup.eliminationBracket?.slots ?? [];
    const emptySlots = slots.flatMap((slot, index) => (slot ? [] : [index]));
    expect(emptySlots).toEqual([1, 5, 9, 13]);

    // 各组第 3 名落到共鸣杯固定签位（A组 7 / B组 11 / C组 15 / D组 3）。
    const thirdPlaces: Record<string, string> = {};
    for (const group of competition.groups) {
      const player = buildRankedGroup(group).players[2];
      if (player) thirdPlaces[group.name] = player.participantCode ?? player.name;
    }
    const codeAtSlot = (slot: number) => {
      const playerId = slots[slot];
      if (!playerId) return undefined;
      const player = playoffGroup.players.find(item => item.id === playerId);
      return player?.participantCode ?? player?.name;
    };
    expect(codeAtSlot(3)).toBe(thirdPlaces['D组']);
    expect(codeAtSlot(7)).toBe(thirdPlaces['A组']);
    expect(codeAtSlot(11)).toBe(thirdPlaces['B组']);
    expect(codeAtSlot(15)).toBe(thirdPlaces['C组']);
  });

  it('keeps parking unpaired players in the current stage when fillPolicy is bye', () => {
    const competition = buildFillPolicyCompetition('bye');
    const preview = computeStageAdvancement(competition, 'stage-group');

    const breakoutSeats = preview.seats.filter(seat => seat.targetStageId === 'stage-breakout');
    const playoffSeats = preview.seats.filter(seat => seat.targetStageId === 'stage-playoff');
    expect(breakoutSeats).toHaveLength(12);
    expect(breakoutSeats.filter(seat => seat.route === 'breakout_direct')).toHaveLength(4);
    expect(playoffSeats).toHaveLength(8);
  });

  /** 把突围赛的对局全部按 player2 胜出打完，得到可以直接确认的赛事对象。 */
  function decideBreakout(confirmed: TournamentCompetition): TournamentCompetition {
    const stages = getOrderedStages(confirmed);
    const breakoutGroup = getStageGroups(confirmed, stages[1])[0];
    return {
      ...confirmed,
      groups: confirmed.groups.map(group =>
        group.id === breakoutGroup.id
          ? {
              ...group,
              status: 'completed' as const,
              currentRound: 1,
              matches: group.matches.map(match => ({
                ...match,
                result: 'player2' as const,
                player1Games: 0,
                player2Games: 2,
              })),
            }
          : group
      ),
    };
  }

  it('does not warn about playoff slots the group stage already filled', () => {
    const competition = buildFillPolicyCompetition('advance');
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(confirmed);
    const preview = computeStageAdvancement(decideBreakout(confirmed), stages[1].id);

    // 淘汰赛剩下的空位全由小组赛直进的 12 席填满，不该再提示「等待上游结果」。
    expect(preview.errors).toEqual([]);
    expect(preview.warnings).toEqual([]);
  });

  it('fills the remaining playoff slots with the breakout winners', () => {
    const competition = buildFillPolicyCompetition('advance');
    const confirmed = confirmStageAdvancement(
      competition,
      computeStageAdvancement(competition, 'stage-group')
    );
    const stages = getOrderedStages(confirmed);
    const decided = decideBreakout(confirmed);

    const preview = computeStageAdvancement(decided, stages[1].id);
    expect(preview.errors).toEqual([]);
    expect(preview.seats).toHaveLength(4);

    const updated = confirmStageAdvancement(decided, preview);
    const playoffGroup = getStageGroups(updated, stages[2])[0];
    expect(playoffGroup.players).toHaveLength(16);
    expect(playoffGroup.eliminationBracket?.slots.filter(Boolean)).toHaveLength(16);

    // 突破赛胜者补的是各组第 4 名签位：A组 13 / B组 1 / C组 5 / D组 9。
    const expectedSlots: Record<string, number> = { 'A组': 13, 'B组': 1, 'C组': 5, 'D组': 9 };
    const record = (updated.stageAdvancements ?? []).find(
      item => item.sourceStageId === stages[1].id
    );
    expect(record?.seats).toHaveLength(4);
    for (const seat of record?.seats ?? []) {
      expect(seat.targetSlot).toBe(expectedSlots[seat.originGroupName ?? '']);
      expect(seat.originRank).toBe(4);
    }
  });
});
