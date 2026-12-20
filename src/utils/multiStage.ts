import type {
  GameType,
  GraphNode,
  GraphOutcome,
  MatchGraph,
  PairingType,
  SeatingPlan,
  StageAdvancementPlan,
  StageAdvancementRule,
  StageBreakoutConfig,
  StageSeedRule,
  TiebreakRule,
  TournamentCompetition,
  TournamentGroup,
  TournamentStage,
} from '../types';

export type CompetitionKind = 'single_stage' | 'multi_stage' | 'poetry_cup_s3' | 'poetry_cup_s4' | 'resonance_cup';

/** 设置向导里单个赛段的草稿配置。 */
export interface MultiStageDraftStage {
  id: string;
  name: string;
  kind: PairingType;
  graph?: MatchGraph;
  groupCount: number;
  groupNames?: string[];
  playerCountPerGroup: number;
  rounds: number;
  /** 模板固定的轮数（例如突围赛只打一轮），设置后不再按人数自动计算。 */
  fixedRounds?: number;
  /** 瑞士轮手动设置过轮数：为 true 时不再覆盖 `rounds`，清空后恢复自动推导。 */
  roundsManual?: boolean;
  gameType: GameType;
  roundGameTypes: GameType[];
  tiebreakRules?: TiebreakRule[];
  /** 名单来自哪些上游赛段；缺省表示手动导入。 */
  sourceStageIds?: string[];
  /** 该赛段的晋级计划：谁晋级、去哪个赛段（优先于旧 advancementRules）。 */
  advancementPlan?: StageAdvancementPlan;
  /** 本赛段接收晋级者时的落位方式（优先于旧 breakout/seedRules）。 */
  seating?: SeatingPlan;
  /** @deprecated 旧版晋级规则，仅用于兼容旧草稿。 */
  advancementRules?: StageAdvancementRule[];
  /** @deprecated 旧版突围配对，仅用于兼容旧草稿。 */
  breakout?: StageBreakoutConfig;
  /** @deprecated 旧版固定签位，仅用于兼容旧草稿。 */
  seedRules?: StageSeedRule[];
}

export const POETRY_CUP_S3_NAME = '诗意杯S3';
export const POETRY_CUP_S4_NAME = '诗意杯S4';
export const RESONANCE_CUP_NAME = '共鸣杯';

/** 共鸣杯与诗意杯新建预设共用的 16 人淘汰赛签位。 */
export const RESONANCE_CUP_SEED_RULES: StageSeedRule[] = [
  { sourceGroupName: 'A组', rank: 1, targetSlot: 0 },
  { sourceGroupName: 'B组', rank: 4, targetSlot: 1 },
  { sourceGroupName: 'C组', rank: 2, targetSlot: 2 },
  { sourceGroupName: 'D组', rank: 3, targetSlot: 3 },
  { sourceGroupName: 'B组', rank: 1, targetSlot: 4 },
  { sourceGroupName: 'C组', rank: 4, targetSlot: 5 },
  { sourceGroupName: 'D组', rank: 2, targetSlot: 6 },
  { sourceGroupName: 'A组', rank: 3, targetSlot: 7 },
  { sourceGroupName: 'C组', rank: 1, targetSlot: 8 },
  { sourceGroupName: 'D组', rank: 4, targetSlot: 9 },
  { sourceGroupName: 'A组', rank: 2, targetSlot: 10 },
  { sourceGroupName: 'B组', rank: 3, targetSlot: 11 },
  { sourceGroupName: 'D组', rank: 1, targetSlot: 12 },
  { sourceGroupName: 'A组', rank: 4, targetSlot: 13 },
  { sourceGroupName: 'B组', rank: 2, targetSlot: 14 },
  { sourceGroupName: 'C组', rank: 3, targetSlot: 15 },
];

export const S3_SEED_RULES = RESONANCE_CUP_SEED_RULES;

/** 赛段草稿里每个小组的显示名（与创建赛事时的命名规则一致）。 */
export function getDraftGroupNames(stage: MultiStageDraftStage): string[] {
  const count = Math.max(1, Math.floor(stage.groupCount));
  return Array.from({ length: count }, (_, index) => {
    const explicit = stage.groupNames?.[index]?.trim();
    if (explicit) return explicit;
    if (count <= 1) return stage.name;
    return `${stage.name}${String.fromCharCode(65 + index)}组`;
  });
}

export function getCompetitionKind(competition: TournamentCompetition): CompetitionKind {
  if (competition.format !== 'multi_stage') return 'single_stage';
  if (competition.workflow === 'poetry_cup_s3') return 'poetry_cup_s3';
  if (competition.workflow === 'poetry_cup_s4') return 'poetry_cup_s4';
  if (competition.workflow === 'resonance_cup') return 'resonance_cup';
  return 'multi_stage';
}

export function isMultiStageCompetition(competition: TournamentCompetition): boolean {
  return getCompetitionKind(competition) !== 'single_stage';
}

export function getOrderedStages(competition: TournamentCompetition): TournamentStage[] {
  return [...(competition.stages ?? [])].sort((a, b) => a.order - b.order);
}

export function getStageGroups(
  competition: TournamentCompetition,
  stage: TournamentStage
): TournamentGroup[] {
  return stage.groupIds
    .map(groupId => competition.groups.find(group => group.id === groupId))
    .filter((group): group is TournamentGroup => Boolean(group));
}

/** 导出与列表里统一显示「赛段 · 小组」；单阶段赛事保持原样。 */
export function getGroupDisplayName(
  competition: TournamentCompetition,
  group: TournamentGroup
): string {
  const stage = getOrderedStages(competition).find(item => item.groupIds.includes(group.id));
  return stage ? `${stage.name} · ${group.name}` : group.name;
}

/**
 * 当前小组所属赛段在 competition.groups 里的下标；单阶段赛事返回 undefined。
 * 开赛、轮次推进都只作用于这些小组。
 */
export function getCurrentStageGroupIndices(
  competition: TournamentCompetition
): number[] | undefined {
  const stages = getOrderedStages(competition);
  if (stages.length === 0) return undefined;

  const currentGroup = competition.groups[competition.currentGroupIndex];
  const stage = stages.find(item => item.groupIds.includes(currentGroup?.id ?? '')) ?? stages[0];
  const indices = stage.groupIds
    .map(groupId => competition.groups.findIndex(group => group.id === groupId))
    .filter(index => index >= 0);
  return indices.length > 0 ? indices : undefined;
}

export function formatGameType(gameType: GameType | undefined): string {
  return gameType ? gameType.toUpperCase() : '';
}

export function describeGroupGameTypes(group: TournamentGroup): string {
  if (group.graph) return [...new Set(group.graph.nodes.map(node => formatGameType(node.gameType)))].join(' / ');
  const rounds = group.roundGameTypes ?? [];
  if (rounds.length === 0) return formatGameType(group.gameType);
  const unique = Array.from(new Set(rounds));
  if (unique.length === 1) return formatGameType(unique[0]);
  return rounds.map(formatGameType).join(' / ');
}

export function describeGroupConfig(group: TournamentGroup, isEnglish: boolean): string {
  const playerLabel = group.players.length > 0
    ? (isEnglish ? `${group.players.length} players` : `${group.players.length} 人`)
    : group.plannedPlayerCount
      ? (isEnglish
          ? `${group.plannedPlayerCount} slots pending`
          : `${group.plannedPlayerCount} 个位置待定`)
      : (isEnglish ? 'No roster' : '暂无数据');
  const roundLabel = isEnglish ? `${group.totalRounds} rounds` : `${group.totalRounds} 轮`;
  return `${playerLabel} · ${roundLabel} · ${describeGroupGameTypes(group)}`;
}

export function describeStageKind(kind: PairingType, isEnglish: boolean): string {
  if (kind === 'single_elimination') return isEnglish ? 'Single elimination' : '单败淘汰';
  if (kind === 'double_elimination') return isEnglish ? 'Double elimination' : '双败淘汰';
  if (kind === 'custom') return isEnglish ? 'Custom bracket' : '自定义对阵';
  return isEnglish ? 'Swiss' : '瑞士轮';
}

export function describeStageSource(
  competition: TournamentCompetition,
  stage: TournamentStage,
  isEnglish: boolean
): string {
  const sourceIds = stage.sourceStageIds ?? [];
  if (sourceIds.length === 0) return isEnglish ? 'Manual roster' : '手动导入名单';
  const names = sourceIds
    .map(id => competition.stages?.find(item => item.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  if (names.length === 0) return isEnglish ? 'Manual roster' : '手动导入名单';
  return isEnglish ? `From ${names.join(', ')}` : `来自${names.join('、')}`;
}

const POETRY_CUP_S3_RULE_TEXT = {
  zh: [
    '小组赛：A-D 四组，每组 32 人，5 轮瑞士轮，每轮 BO3。',
    '小组赛每组前 2 名直接进入淘汰赛，共 8 人。',
    '小组赛第 3-6 名中取得 4-1 的选手进入突围赛，不顺延给 3-2。',
    '突围赛只设一个小组，最多 16 人（每个来源小组最多 4 人），只打一轮；配对按来源小组进行：4 人时 3 对 6、4 对 5；3 人时 4 对 5、第 3 名单挑即直接晋级；2 人或 1 人时全部直接晋级。',
    '配不成对的选手不再在本赛段轮空占位，而是直接晋级淘汰赛（落位按其在来源小组的名次），所以突围赛只保留真正要打的场次。',
    '淘汰赛共 16 人：小组赛直进 8 人 + 突围赛产出 8 人（其中未配对的选手整轮直接晋级，不与队友自相消耗）。',
    '淘汰赛固定签位：A1-B4、C2-D3、B1-C4、D2-A3、C1-D4、A2-B3、D1-A4、B2-C3，人数不足时按实际人数轮空。',
    '淘汰赛逐轮赛制：BO3、BO5、BO5、BO7。',
  ],
  en: [
    'Group stage: groups A-D, 32 players each, 5 Swiss rounds, BO3 every round.',
    'The top 2 of every group advance directly to the playoffs, 8 players in total.',
    'Players at 4-1 among ranks 3-6 of every group enter the breakout stage, with no extension to 3-2.',
    'The breakout stage is a single group holding at most 16 entrants (at most 4 per source group) and plays a single round; pairings follow the source group: with 4 entrants it pairs 3 vs 6 and 4 vs 5; with 3 entrants 4 meets 5 and rank 3 advances; with 2 or 1 entrants everyone advances.',
    'An entrant without a partner no longer takes a bye slot in this stage: it advances straight to the playoffs at its source rank, so only real matches stay in the breakout bracket.',
    'The playoffs hold 16 players: 8 direct qualifiers from the group stage plus 8 produced by the breakout stage (the unpaired ones pass through without consuming a teammate).',
    'Playoff seeds: A1-B4, C2-D3, B1-C4, D2-A3, C1-D4, A2-B3, D1-A4, B2-C3, with byes by actual player count.',
    'Playoff series by round: BO3, BO5, BO5, BO7.',
  ],
} as const;

export function getPoetryCupS3Rules(isEnglish: boolean): string[] {
  return [...(isEnglish ? POETRY_CUP_S3_RULE_TEXT.en : POETRY_CUP_S3_RULE_TEXT.zh)];
}

/** 共鸣杯：四组瑞士轮直接进入 16 人淘汰赛。 */
export function createResonanceCupDraftStages(): MultiStageDraftStage[] {
  return [
    {
      id: 'resonance-group',
      name: '晋级赛',
      kind: 'swiss',
      groupCount: 4,
      groupNames: ['A组', 'B组', 'C组', 'D组'],
      playerCountPerGroup: 32,
      rounds: 5,
      gameType: 'bo3',
      roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3', 'bo3'],
      tiebreakRules: ['opponentWinRate', 'gameWinRate', 'opponentGameWinRate'],
      advancementPlan: {
        slots: [{
          id: 'resonance-top-four',
          targetStageId: 'resonance-playoff',
          selectors: [{ fromRank: 1, toRank: 4 }],
        }],
      },
    },
    {
      id: 'resonance-playoff',
      name: '淘汰赛',
      kind: 'single_elimination',
      groupCount: 1,
      playerCountPerGroup: 16,
      rounds: 4,
      gameType: 'bo5',
      roundGameTypes: ['bo3', 'bo5', 'bo5', 'bo7'],
      sourceStageIds: ['resonance-group'],
      seating: {
        mode: 'fixedSlots',
        slots: RESONANCE_CUP_SEED_RULES.map(rule => ({
          sourceGroupName: rule.sourceGroupName,
          rank: rule.rank,
          slot: rule.targetSlot,
        })),
      },
      seedRules: RESONANCE_CUP_SEED_RULES,
    },
  ];
}

/** 诗意杯 S3 锁定的三个阶段模板。 */
export function createPoetryCupS3DraftStages(): MultiStageDraftStage[] {
  return [
    {
      id: 's3-group',
      name: '小组赛',
      kind: 'swiss',
      groupCount: 4,
      groupNames: ['A组', 'B组', 'C组', 'D组'],
      playerCountPerGroup: 32,
      rounds: 5,
      gameType: 'bo3',
      roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3', 'bo3'],
      tiebreakRules: ['opponentWinRate', 'gameWinRate', 'opponentGameWinRate'],
      advancementPlan: {
        slots: [
          {
            id: 's3-top-two',
            targetStageId: 's3-playoff',
            selectors: [{ fromRank: 1, toRank: 2 }],
          },
          {
            id: 's3-breakout-4-1',
            targetStageId: 's3-breakout',
            selectors: [{ fromRank: 3, toRank: 6, minWins: 4, maxWins: 4 }],
          },
        ],
      },
      advancementRules: [
        { id: 's3-top-two', fromRank: 1, toRank: 2, targetStageId: 's3-playoff' },
        {
          id: 's3-breakout-4-1',
          fromRank: 3,
          toRank: 6,
          minWins: 4,
          maxWins: 4,
          targetStageId: 's3-breakout',
        },
      ],
    },
    {
      id: 's3-breakout',
      name: '突围赛',
      kind: 'single_elimination',
      groupCount: 1,
      playerCountPerGroup: 16,
      rounds: 1,
      fixedRounds: 1,
      gameType: 'bo3',
      roundGameTypes: ['bo3'],
      sourceStageIds: ['s3-group'],
      seating: {
        mode: 'ordered',
        sameGroup: 'rankPairs',
        pairs: [[3, 6], [4, 5]],
        fillPolicy: 'advance',
      },
      breakout: { pairings: [[3, 6], [4, 5]] },
    },
    {
      id: 's3-playoff',
      name: '淘汰赛',
      kind: 'single_elimination',
      groupCount: 1,
      playerCountPerGroup: 16,
      rounds: 4,
      gameType: 'bo5',
      roundGameTypes: ['bo3', 'bo5', 'bo5', 'bo7'],
      sourceStageIds: ['s3-group', 's3-breakout'],
      seating: {
        mode: 'fixedSlots',
        slots: S3_SEED_RULES.map(rule => ({
          sourceGroupName: rule.sourceGroupName,
          rank: rule.rank,
          slot: rule.targetSlot,
        })),
      },
      seedRules: S3_SEED_RULES,
    },
  ];
}

export function getPoetryCupS4Rules(isEnglish: boolean): string[] {
  return isEnglish ? [
    'Two independent groups of 32 play four BO3 Swiss rounds. The top two per group start in the upper bracket.',
    'Of the remaining players with at least three wins, take up to eight. If more qualify, play off for the last spot, including players tied across the cut.',
    'Two BO3 matches per entrant: 2–0 goes upper, 1–1 goes lower, 0–2 is out. The fixed bracket starts with eight players on each side.',
    'G1–G8: BO3. G9–G21: BO5. G22: one BO7, no head start or reset. Record final scores only.',
  ] : [
    'A、B 两组各 32 人，独立进行四轮 BO3 瑞士轮。每组前两名直通胜者组。',
    '其余至少三胜者每组最多 8 人突围。超过 8 人时第 8 名及以后加赛，跨线完全同分者一并参加。不递补两胜者。',
    '突围赛跨组首战，次轮胜者对胜者、败者对败者，均为 BO3。两胜进胜者组，一胜进败者组，两负出局。',
    '固定签表，胜败组各 8 人。G1–G8 为 BO3，G9–G21 为 BO5，G22 单场 BO7，无起始优势、不重置。只录裁判核定的最终比分。',
  ];
}

/** 诗意杯 S4 手册 V1.1：签位从 0 起，M/G 场号与公示签表保持一致。 */
export function createPoetryCupS4DraftStages(): MultiStageDraftStage[] {
  const swiss = 's4-swiss';
  const breakout = 's4-breakout';
  const finals = 's4-finals';
  const seed = (sourceGroupName: string, rank: number) => ({ sourceStageId: swiss, sourceGroupName, rank });
  const result = (node: string, result: GraphOutcome['result']): GraphOutcome => ({ node, result });
  const fromM = (n: number, side: GraphOutcome['result'] = 'winner') => ({
    sourceStageId: breakout, sourceGroupName: '突围赛', rank: 1, outcome: result(`M${n}`, side),
  });
  const mSeeds = [
    seed('A组', 3), seed('B组', 10), seed('A组', 6), seed('B组', 7),
    seed('A组', 5), seed('B组', 8), seed('A组', 4), seed('B组', 9),
    seed('B组', 3), seed('A组', 10), seed('B组', 6), seed('A组', 7),
    seed('B组', 5), seed('A组', 8), seed('B组', 4), seed('A组', 9),
  ];
  const gSeeds = [
    seed('A组', 1), fromM(12), seed('B组', 2), fromM(9),
    seed('B组', 1), fromM(10), seed('A组', 2), fromM(11),
    fromM(9, 'loser'), fromM(14), fromM(11, 'loser'), fromM(16),
    fromM(12, 'loser'), fromM(15), fromM(10, 'loser'), fromM(13),
  ];
  const firstRound = (prefix: 'M' | 'G'): GraphNode[] => Array.from({ length: 8 }, (_, i) => {
    // Upper seeds stay first in the slot editor; V1.1 numbers lower matches first.
    const slot = (prefix === 'G' ? (i + 4) % 8 : i) * 2;
    return {
      id: prefix + (i + 1), round: 1, side: prefix === 'M' ? 'custom' : i < 4 ? 'lower' : 'upper',
      a: { slot }, b: { slot: slot + 1 }, gameType: 'bo3',
      ...(prefix === 'G' && i < 4 ? { loserRank: 13 } : {}),
    };
  });
  const m = firstRound('M');
  for (let n = 9; n <= 16; n++) {
    const first = 1 + 2 * ((n - 9) % 4);
    const side = n <= 12 ? 'winner' : 'loser';
    m.push({
      id: `M${n}`, round: 2, side: 'custom', gameType: 'bo3',
      a: result(`M${first}`, side), b: result(`M${first + 1}`, side),
      winnerRank: n <= 12 ? 1 : 5, loserRank: n <= 12 ? 5 : 13,
    });
  }
  const g = firstRound('G');
  const win = (n: number) => result(`G${n}`, 'winner');
  const loss = (n: number) => result(`G${n}`, 'loser');
  function match(id: string, round: number, side: GraphNode['side'], a: GraphOutcome, b: GraphOutcome, loserRank?: number) {
    g.push({ id, round, side, a, b, loserRank, gameType: side === 'final' ? 'bo7' : 'bo5',
      ...(side === 'final' ? { winnerRank: 1 } : {}),
    });
  }
  match('G9', 2, 'lower', loss(5), win(1), 9);
  match('G10', 2, 'lower', loss(6), win(2), 9);
  match('G11', 2, 'lower', loss(7), win(3), 9);
  match('G12', 2, 'lower', loss(8), win(4), 9);
  match('G13', 3, 'lower', win(9), win(10), 7);
  match('G14', 3, 'lower', win(11), win(12), 7);
  match('G15', 2, 'upper', win(5), win(6));
  match('G16', 2, 'upper', win(7), win(8));
  match('G17', 4, 'lower', win(13), loss(16), 5);
  match('G18', 4, 'lower', win(14), loss(15), 5);
  match('G19', 5, 'lower', win(17), win(18), 4);
  match('G20', 3, 'upper', win(15), win(16));
  match('G21', 6, 'lower', loss(20), win(19), 3);
  match('G22', 7, 'final', win(20), win(21), 2);

  return [
    {
      id: swiss, name: '瑞士轮', kind: 'swiss', groupNames: ['A组', 'B组'], groupCount: 2,
      playerCountPerGroup: 32, rounds: 4, roundsManual: true, gameType: 'bo3',
      roundGameTypes: ['bo3', 'bo3', 'bo3', 'bo3'],
      tiebreakRules: ['opponentWinRate', 'gameWinRate', 'opponentGameWinRate'],
      advancementPlan: { slots: [
        { id: 's4-direct', targetStageId: finals, selectors: [
          { fromRank: 1, toRank: 2, minWins: 3, qualificationPlayoff: true },
        ] },
        { id: 's4-three-wins', targetStageId: breakout, selectors: [
          { fromRank: 3, toRank: 10, minWins: 3, maxWins: 4, perGroup: 8, qualificationPlayoff: true },
        ] },
      ] },
    },
    {
      id: breakout, name: '突围赛', kind: 'custom', groupCount: 1, groupNames: ['突围赛'],
      playerCountPerGroup: 16, rounds: 2, gameType: 'bo3', roundGameTypes: ['bo3', 'bo3'],
      graph: { size: 16, nodes: m }, sourceStageIds: [swiss],
      seating: { mode: 'fixedSlots', slots: mSeeds.map((entry, slot) => ({ ...entry, slot })) },
      advancementPlan: { slots: [{
        id: 's4-breakout-results', targetStageId: finals,
        selectors: gSeeds.flatMap(entry => 'outcome' in entry
          ? [{ fromRank: 1, toRank: 16, outcome: entry.outcome as GraphOutcome, sourceGroupName: entry.sourceGroupName }] : []),
      }] },
    },
    {
      id: finals, name: '双败淘汰赛', kind: 'double_elimination', groupCount: 1,
      playerCountPerGroup: 16, rounds: 7, gameType: 'bo5',
      roundGameTypes: ['bo3', 'bo5', 'bo5', 'bo5', 'bo5', 'bo5', 'bo7'],
      graph: { size: 16, nodes: g, finalMode: 'single' }, sourceStageIds: [swiss, breakout],
      seating: { mode: 'fixedSlots', slots: gSeeds.map((entry, slot) => ({ ...entry, slot })) },
    },
  ];
}
