import type {
  CompetitionWorkflow,
  GameType,
  TournamentCompetition,
  TournamentGroup,
  TournamentStage,
} from '../types';
import { createNewGroup, generateId } from './tournamentFactory';
import { getDefaultPlayerFields, getParticipantCodePrefix } from '../utils/playerProfiles';
import {
  POETRY_CUP_S3_NAME,
  POETRY_CUP_S4_NAME,
  RESONANCE_CUP_NAME,
  createPoetryCupS3DraftStages,
  createPoetryCupS4DraftStages,
  createResonanceCupDraftStages,
  getDraftGroupNames,
  type MultiStageDraftStage,
} from '../utils/multiStage';
import { normalizeAdvancementPlan, normalizeSeatingPlan } from '../utils/advancementPlan';

export type { MultiStageDraftStage };

export function createDefaultStageDraft(stageNumber: number): MultiStageDraftStage {
  return {
    id: generateId(),
    name: `赛段${stageNumber}`,
    kind: 'swiss',
    groupCount: 1,
    playerCountPerGroup: 32,
    rounds: 5,
    gameType: 'bo3',
    roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3', 'bo3'],
    // 默认：本组前 2 名直接晋级，裁判可在设置页调整。
    advancementRules: [
      { id: `rule-${generateId()}`, fromRank: 1, toRank: 2, targetStageId: '' },
    ],
  };
}

function fitRoundGameTypes(
  values: GameType[] | undefined,
  length: number,
  fallback: GameType
): GameType[] {
  const next = (values ?? []).slice(0, length);
  while (next.length < length) next.push(fallback);
  return next;
}

/**
 * 按赛段草稿创建多阶段赛事：每个赛段的小组都进入同一个 groups 数组，
 * 由 stageId 关联，单阶段流程照旧按 currentGroupIndex 操作。
 */
export function createMultiStageCompetition(
  name: string,
  stages: MultiStageDraftStage[],
  options: { workflow?: CompetitionWorkflow; locked?: boolean } = {}
): TournamentCompetition {
  const groups: TournamentGroup[] = [];
  const stageRecords: TournamentStage[] = [];
  let playerIndex = 1;

  stages.forEach((stage, stageIndex) => {
    const stageId = stage.id?.trim() || generateId();
    const groupCount = Math.max(1, Math.floor(stage.groupCount));
    const playerCount = Math.max(2, Math.floor(stage.playerCountPerGroup));
    const graph = stage.kind === 'custom' || stage.kind === 'double_elimination' ? stage.graph : undefined;
    const rounds = graph
      ? graph.nodes.reduce((max, node) => Math.max(max, node.round), 1)
      : Math.max(1, Math.floor(stage.rounds));
    const groupIds: string[] = [];
    const groupNames = getDraftGroupNames(stage);

    for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
      const groupName = groupNames[groupIndex] ?? `${stage.name}${String.fromCharCode(65 + groupIndex)}组`;
      const group = createNewGroup(
        groupName,
        playerCount,
        rounds,
        stage.gameType,
        stage.kind,
        playerIndex,
        getParticipantCodePrefix(groupName, groups.length)
      );
      groups.push({
        ...group,
        stageId,
        // 名单来自上游赛段时先留空，等晋级确认或裁判手动导入后再填充。
        players: stage.sourceStageIds?.length ? [] : group.players,
        plannedPlayerCount: playerCount,
        totalRounds: graph ? rounds : stage.fixedRounds ?? group.totalRounds,
        roundsLocked: Boolean(graph) || stage.fixedRounds !== undefined,
        ...(graph && { graph: structuredClone(graph) }),
        roundGameTypes: graph
          ? Array.from({ length: rounds }, (_, i) => graph.nodes.find(node => node.round === i + 1)?.gameType ?? stage.gameType)
          : fitRoundGameTypes(stage.roundGameTypes, stage.fixedRounds ?? group.totalRounds, stage.gameType),
        tiebreakRules: stage.tiebreakRules ? [...stage.tiebreakRules] : group.tiebreakRules,
      });
      groupIds.push(group.id);
      playerIndex += playerCount;
    }

    // 新模型字段优先；草稿仍用旧字段时先归一化，保证引擎只走一条路径。
    const normalizedPlan = normalizeAdvancementPlan({
      advancementPlan: stage.advancementPlan,
      advancementRules: stage.advancementRules,
    });
    const hasLegacySeating = Boolean(stage.seating)
      || Boolean(stage.breakout)
      || Boolean(stage.seedRules?.length);
    const normalizedSeating = hasLegacySeating
      ? normalizeSeatingPlan({
          seating: stage.seating,
          seedRules: stage.seedRules,
          breakout: stage.breakout,
        })
      : undefined;

    stageRecords.push({
      id: stageId,
      name: stage.name.trim() || `赛段${stageIndex + 1}`,
      order: stageIndex + 1,
      kind: stage.kind,
      ...(graph && { graph: structuredClone(graph) }),
      groupIds,
      sourceStageIds: stage.sourceStageIds?.length ? [...stage.sourceStageIds] : undefined,
      locked: options.locked,
      advancementPlan: normalizedPlan && normalizedPlan.slots.length > 0
        ? {
            slots: normalizedPlan.slots.map(slot => ({
              id: slot.id,
              targetStageId: slot.targetStageId,
              selectors: slot.selectors.map(selector => ({ ...selector })),
            })),
          }
        : undefined,
      seating: normalizedSeating
        ? {
            mode: normalizedSeating.mode,
            sameGroup: normalizedSeating.sameGroup,
            fillPolicy: normalizedSeating.fillPolicy,
            pairs: normalizedSeating.pairs?.map(pair => [...pair] as [number, number]),
            slots: normalizedSeating.slots?.map(slot => ({ ...slot })),
          }
        : undefined,
      advancementRules: stage.advancementRules?.map(rule => ({ ...rule })),
      breakout: stage.breakout
        ? { pairings: stage.breakout.pairings.map(pair => [...pair] as [number, number]) }
        : undefined,
      seedRules: stage.seedRules?.map(rule => ({ ...rule })),
    });
  });

  return {
    id: generateId(),
    name: name.trim() || '多阶段赛事',
    groups,
    currentGroupIndex: 0,
    createdAt: new Date().toISOString(),
    playerSchemaId: 'generic',
    playerFields: getDefaultPlayerFields('generic'),
    format: 'multi_stage',
    workflow: options.workflow ?? 'standard',
    stages: stageRecords,
  };
}

/** 诗意杯 S3：锁定的小组赛 → 突围赛 → 淘汰赛三赛段模板。 */
export function createResonanceCupCompetition(
  name: string = RESONANCE_CUP_NAME
): TournamentCompetition {
  return createMultiStageCompetition(name, createResonanceCupDraftStages(), {
    workflow: 'resonance_cup',
    locked: true,
  });
}

export function createPoetryCupS3Competition(
  name: string = POETRY_CUP_S3_NAME
): TournamentCompetition {
  return createMultiStageCompetition(name, createPoetryCupS3DraftStages(), {
    workflow: 'poetry_cup_s3',
    locked: true,
  });
}

export function createPoetryCupS4Competition(
  name: string = POETRY_CUP_S4_NAME
): TournamentCompetition {
  return createMultiStageCompetition(name, createPoetryCupS4DraftStages(), { workflow: 'poetry_cup_s4' });
}
