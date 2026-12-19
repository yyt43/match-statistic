import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  GitFork,
  Layers,
  Plus,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-react';
import type {
  AdvanceSelector,
  FillPolicy,
  GameType,
  PairingType,
  SameGroupMode,
  SeatingMode,
  StageAdvancementPlan,
  GraphOutcome,
} from '../types';
import { useLanguagePreference } from '../i18n/context';
import { useTournamentStore } from '../store/useTournamentStore';
import { createDefaultStageDraft, createMultiStageCompetition } from '../store/multiStageFactory';
import {
  POETRY_CUP_S3_NAME,
  RESONANCE_CUP_NAME,
  createPoetryCupS3DraftStages,
  createResonanceCupDraftStages,
  createPoetryCupS4DraftStages,
  POETRY_CUP_S4_NAME,
  getDraftGroupNames,
  type MultiStageDraftStage,
} from '../utils/multiStage';
import {
  DEFAULT_RANK_PAIRS,
  createAdvanceSlot,
  createSelector,
  createWinsSelector,
  getFillPolicy,
  getSameGroupMode,
  normalizeAdvancementPlan,
  normalizeSeatingPlan,
} from '../utils/advancementPlan';
import { validateStageDrafts } from '../utils/stageDraftValidation';
import { getSingleEliminationRounds } from '../utils/swissPairing';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { SetupPageHeader } from '../components/common/SetupPageHeader';
import { StorageBanner } from '../components/common/StorageBanner';
import { WriterLockBanner } from '../components/common/WriterLockBanner';
import { EventFlowDiagram } from '../components/competition/EventFlowDiagram';
import { GraphEditor, OutcomeSelect } from '../components/competition/GraphEditor';
import {
  applyGraphLaneRoundGameTypes,
  applyGraphRoundGameTypes,
  createStandardDoubleGraph,
  getGraphLaneGameTypes,
  getGraphLaneRounds,
  getGraphRoundCount,
  getGraphRoundGameTypes,
  graphSizeForPlayers,
} from '../utils/matchGraph';

type DraftSeed = { sourceGroupName: string; rank: number; targetSlot: number; sourceStageId?: string; outcome?: GraphOutcome };

const HelpPage = lazy(() => import('../components/help/HelpPage').then(module => ({ default: module.HelpPage })));

const GAME_TYPES: GameType[] = ['bo1', 'bo3', 'bo5', 'bo7'];

const fieldClass = 'min-h-10 min-w-0 max-w-full rounded-md border border-slate-700/60 bg-[#0b1320] px-2 text-base text-slate-100 outline-none focus-visible:border-slate-400 focus-visible:ring-1 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm';
const buttonClass = 'inline-flex min-h-10 max-w-full items-center justify-center gap-2 rounded-md py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-35';
const neutralButton = buttonClass + ' text-slate-300 hover:bg-slate-700/40 hover:text-white';
const secondaryButton = neutralButton + ' px-3';
const choiceButton = neutralButton + ' border border-slate-700/60 aria-pressed:border-gold-500/40 aria-pressed:bg-gold-500/20 aria-pressed:text-gold-300';
const addButton = secondaryButton + ' border border-dashed border-slate-600/70';
const removeButton = buttonClass + ' px-3 text-rose-300 hover:bg-rose-500/10';
const stageIconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-700/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-30';

function fitRoundGameTypes(
  values: GameType[] | undefined,
  length: number,
  fallback: GameType
): GameType[] {
  const next = (values ?? []).slice(0, length);
  while (next.length < length) next.push(fallback);
  return next;
}

function effectiveRounds(stage: MultiStageDraftStage): number {
  if (stage.graph) return stage.graph.nodes.reduce((max, node) => Math.max(max, node.round), 1);
  if (stage.fixedRounds !== undefined) return stage.fixedRounds;
  return stage.kind === 'single_elimination'
    ? getSingleEliminationRounds(stage.playerCountPerGroup)
    : stage.rounds;
}

/** 一个赛段至少会有多少人到达：有上游时按上游最少晋级人数累计，否则按小组数 × 每组人数。 */
function minIncomingPlayers(stage: MultiStageDraftStage, stages: MultiStageDraftStage[]): number {
  if (!stage.sourceStageIds?.length) {
    return Math.max(2, stage.groupCount * stage.playerCountPerGroup);
  }
  const incoming = stage.sourceStageIds.reduce((total, sourceId) => {
    const source = stages.find(item => item.id === sourceId);
    if (!source) return total;
    const plan = normalizeAdvancementPlan(source);
    const perGroup = plan?.slots.reduce((sum, slot) => {
      const selectorTotal = slot.selectors.reduce((acc, selector) => {
        if (selector.mode === 'wins') return acc + 1;
        return acc + Math.max(1, selector.toRank - selector.fromRank + 1);
      }, 0);
      return sum + Math.max(1, selectorTotal);
    }, 0) ?? 1;
    return total + Math.max(1, source.groupCount * Math.max(1, perGroup));
  }, 0);
  return Math.max(2, incoming);
}

/**
 * 一个赛段最多可能到达多少人：按胜场取人时人数不固定，这里按「整个来源小组都可能晋级」估算上限，
 * 让下游单败赛段的自动轮数足够覆盖最坏情况。
 */
function maxIncomingPlayers(stage: MultiStageDraftStage, stages: MultiStageDraftStage[]): number {
  if (!stage.sourceStageIds?.length) {
    return Math.max(2, stage.groupCount * stage.playerCountPerGroup);
  }
  const incoming = stage.sourceStageIds.reduce((total, sourceId) => {
    const source = stages.find(item => item.id === sourceId);
    if (!source) return total;
    const plan = normalizeAdvancementPlan(source);
    const sourceGroupSize = Math.max(
      2,
      Math.ceil(maxIncomingPlayers(source, stages) / Math.max(1, source.groupCount))
    );
    const perGroup = plan?.slots.reduce((sum, slot) => {
      const selectorTotal = slot.selectors.reduce((acc, selector) => {
        if (selector.mode === 'wins') return acc + sourceGroupSize;
        return acc + Math.max(1, selector.toRank - selector.fromRank + 1);
      }, 0);
      return sum + Math.max(1, selectorTotal);
    }, 0) ?? sourceGroupSize;
    const takeCaps = (plan?.slots ?? []).flatMap(slot =>
      slot.selectors.map(selector => selector.take).filter((take): take is number => typeof take === 'number')
    );
    const possible = Math.max(1, source.groupCount * Math.max(1, perGroup));
    return total + (takeCaps.length > 0 ? Math.min(possible, Math.min(...takeCaps)) : possible);
  }, 0);
  // 再按赛段自身声明的容量封顶：固定签位按最大签位算，否则按小组数 × 每组人数。
  const capacity = Math.max(2, stage.groupCount * stage.playerCountPerGroup);
  const seating = normalizeSeatingPlan(stage);
  const slotCapacity = seating.mode === 'fixedSlots' && seating.slots?.length
    ? Math.max(...seating.slots.map(slot => slot.slot)) + 1
    : capacity;
  return Math.max(2, Math.min(incoming, capacity, slotCapacity));
}

/**
 * 轮数默认值：
 * - 瑞士轮按每组人数取 ceil(log2 n)；
 * - 单败淘汰按最多可能到达人数取 ceil(log2 n)，保证签表放得下，但用户可以手动指定轮数
 *   （例如 16 人签表只打 1 轮取前 8 晋级，此时固定 1 轮，不再按签表大小推算）。
 */
function autoRounds(stage: MultiStageDraftStage, stages: MultiStageDraftStage[]): number {
  if (stage.kind === 'single_elimination' && getSameGroupMode(normalizeSeatingPlan(stage)) === 'rankPairs') {
    return 1;
  }
  const players = stage.kind === 'swiss'
    ? Math.max(2, stage.playerCountPerGroup)
    : maxIncomingPlayers(stage, stages);
  const max = stage.kind === 'swiss' ? 20 : 8;
  return Math.min(max, Math.max(1, Math.ceil(Math.log2(players))));
}

/** 各轮局制是否一致；不一致时返回 'custom'，供「每轮局数」下拉展示。 */
function commonGameType(stage: MultiStageDraftStage): GameType | 'custom' {
  if (stage.kind === 'double_elimination' && stage.graph) {
    const types = Array.from(new Set(stage.graph.nodes.map(node => node.gameType)));
    return types.length === 1 ? types[0] : 'custom';
  }
  const length = effectiveRounds(stage);
  const first = stage.roundGameTypes[0] ?? stage.gameType;
  for (let index = 1; index < length; index += 1) {
    if ((stage.roundGameTypes[index] ?? stage.gameType) !== first) return 'custom';
  }
  return first;
}

/**
 * 一个赛段的上游来源：既看它声明的「名单来源」，也看实际有晋级去向指向它的赛段，
 * 避免用户只在来源赛段配了去向、没在这边点「名单来源」时，接收方看不到落位设置。
 */
function upstreamStagesOf(target: MultiStageDraftStage, stages: MultiStageDraftStage[]): MultiStageDraftStage[] {
  return stages.filter(item => item.id !== target.id && (
    (target.sourceStageIds ?? []).includes(item.id)
    || (normalizeAdvancementPlan(item)?.slots ?? []).some(slot => slot.targetStageId === target.id)
  ));
}

interface NumberFieldProps {
  value: number | undefined;
  onCommit: (next: number | undefined) => void;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
}

/**
 * 数字输入框：编辑时保留用户输入（可以整段清空），
 * 失焦或回车时才把合法值写回，避免「删空立刻跳回 1」。
 */
function NumberField({
  value,
  onCommit,
  min = 1,
  max = 64,
  allowEmpty = false,
  ariaLabel,
  placeholder,
  className = fieldClass + ' w-14 text-center tabular-nums',
}: NumberFieldProps) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value === undefined ? '' : String(value));
  }, [value, focused]);

  const commitDraft = () => {
    const raw = draft.trim();
    if (raw === '') {
      if (!allowEmpty) setDraft(value === undefined ? '' : String(value));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(value === undefined ? '' : String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.floor(parsed)));
    setDraft(String(clamped));
    onCommit(clamped);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={event => {
        const raw = event.target.value;
        setDraft(raw);
        if (raw === '' && allowEmpty) onCommit(undefined);
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commitDraft();
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          (event.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}

/** 选手从 sourceStageId 晋级到 targetStageId 后，目标赛段的名单就来自这个上游。 */
function linkTargetSource(
  stages: MultiStageDraftStage[],
  sourceStageId: string,
  targetStageId: string
): MultiStageDraftStage[] {
  if (!targetStageId) return stages;
  return stages.map(stage => {
    if (stage.id !== targetStageId) return stage;
    const sources = stage.sourceStageIds ?? [];
    if (sources.includes(sourceStageId)) return stage;
    return { ...stage, sourceStageIds: [...sources, sourceStageId] };
  });
}

export default function MultiStageSetup() {
  const navigate = useNavigate();
  const { language } = useLanguagePreference();
  const isEnglish = language === 'en';
  const initMultiStageCompetition = useTournamentStore(state => state.initMultiStageCompetition);
  const isReadOnly = useTournamentStore(state => state.isReadOnly);
  const loadSavedCompetition = useTournamentStore(state => state.loadSavedCompetition);
  const competition = useTournamentStore(state => state.competition);

  const [nameInput, setNameInput] = useState('新建赛事');
  const [stages, setStages] = useState<MultiStageDraftStage[]>(() => [createDefaultStageDraft(1)]);
  // 预设只影响草稿内容；套用后仍可在下面逐项修改。
  const [preset, setPreset] = useState<'blank' | 'poetry_cup_s3' | 'resonance_cup' | 'poetry_cup_s4'>('blank');
  // 已有赛事（存档或内存中）时，开始搭建会覆盖它，需要二次确认。
  const [hasSavedEvent, setHasSavedEvent] = useState(false);
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // 赛段卡默认收起，只留一行摘要；单赛段时始终展开。
  const [expandedStageIds, setExpandedStageIds] = useState<Set<string>>(() => new Set());

  const toggleStageExpanded = (stageId: string) => {
    setExpandedStageIds(current => {
      const next = new Set(current);
      if (next.has(stageId)) next.delete(stageId);
      else next.add(stageId);
      return next;
    });
  };

  const expandAllStages = () => setExpandedStageIds(new Set(stages.map(stage => stage.id)));
  const collapseAllStages = () => setExpandedStageIds(new Set());

  // 「逐轮不同」：选中后展开并定位到逐轮局数编辑区（<details> 用 DOM 展开，避免受控属性反复触发 toggle）。
  const openRoundRules = (stageId: string) => {
    const element = document.getElementById(`round-rules-${stageId}`);
    if (element instanceof HTMLDetailsElement) element.open = true;
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollToStage = (stageId: string) => {
    document.getElementById(`stage-card-${stageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    let active = true;
    void loadSavedCompetition().then(loaded => {
      if (active) setHasSavedEvent(Boolean(loaded));
    });
    return () => {
      active = false;
    };
  }, [loadSavedCompetition]);

  const hasExistingEvent =
    hasSavedEvent ||
    competition.groups.some(group => group.players.length > 0 || group.matches.length > 0);

  const updateStage = (stageId: string, patch: Partial<MultiStageDraftStage>) => {
    setStages(current => current.map(stage => {
      if (stage.id !== stageId) return stage;
      const next = { ...stage, ...patch };
      if (next.kind === 'double_elimination') {
        const size = graphSizeForPlayers(next.playerCountPerGroup);
        const previousGraph = stage.graph;
        if (!next.graph || stage.kind !== 'double_elimination' || next.graph.size !== size) {
          next.graph = createStandardDoubleGraph(
            next.playerCountPerGroup,
            next.gameType,
            previousGraph,
          );
        }
        if (patch.roundGameTypes && next.graph) {
          next.graph = applyGraphRoundGameTypes(next.graph, patch.roundGameTypes, next.gameType);
        } else if (patch.gameType && next.graph) {
          next.graph = applyGraphRoundGameTypes(
            next.graph,
            new Array(getGraphRoundCount(next.graph)).fill(patch.gameType),
            patch.gameType,
          );
        }
        const rounds = getGraphRoundCount(next.graph);
        return {
          ...next,
          rounds,
          fixedRounds: undefined,
          roundGameTypes: getGraphRoundGameTypes(next.graph, next.gameType),
        };
      }
      if (next.kind === 'custom') {
        const size = next.playerCountPerGroup;
        if (!next.graph || stage.kind !== 'custom') {
          next.graph = { size, nodes: [], finalMode: 'single' };
        } else if (size !== next.graph.size) {
          next.graph = { ...next.graph, size };
        }
        const rounds = effectiveRounds(next);
        return {
          ...next,
          rounds,
          fixedRounds: undefined,
          roundGameTypes: fitRoundGameTypes(next.roundGameTypes, rounds, next.gameType),
        };
      }
      next.graph = undefined;
      const length = effectiveRounds(next);
      return {
        ...next,
        graph: undefined,
        roundGameTypes: fitRoundGameTypes(next.roundGameTypes, length, next.gameType),
      };
    }));
  };

  // 轮数默认按赛制推导：瑞士轮按每组人数、单败淘汰按最多可能到达人数。
  // 两种赛制都允许手动指定（瑞士轮用 rounds + roundsManual，单败用 fixedRounds）；手动值优先，但都会被上限收敛：
  // 单败淘汰的上限是理论轮数（例如 16 人最多 4 轮），瑞士轮的上限是每组人数 - 1（最多 20 轮）。
  useEffect(() => {
    setStages(current => {
      let changed = false;
      const next = current.map(stage => {
        if (stage.graph) return stage;
        const auto = autoRounds(stage, current);
        const maxRounds = stage.kind === 'single_elimination'
          ? Math.max(1, auto)
          : Math.max(auto, Math.min(20, Math.max(2, stage.playerCountPerGroup) - 1));
        const rounds = stage.kind === 'single_elimination'
          ? Math.min(stage.fixedRounds ?? auto, maxRounds)
          : stage.roundsManual
            ? Math.min(stage.rounds, maxRounds)
            : auto;
        const fixedRounds = stage.kind === 'single_elimination' && stage.fixedRounds !== undefined
          ? Math.min(stage.fixedRounds, maxRounds)
          : stage.fixedRounds;
        if (stage.rounds === rounds && stage.fixedRounds === fixedRounds) return stage;
        changed = true;
        return {
          ...stage,
          rounds,
          fixedRounds,
          roundGameTypes: fitRoundGameTypes(stage.roundGameTypes, rounds, stage.gameType),
        };
      });
      return changed ? next : current;
    });
  }, [stages]);

  /** 修改晋级计划；目标赛段变化时自动补上「名单来自上游」的依赖。 */
  const updateAdvancementPlan = (
    stageId: string,
    updater: (plan: StageAdvancementPlan) => StageAdvancementPlan
  ) => {
    setStages(current => current.map(stage => {
      if (stage.id !== stageId) return stage;
      const plan = normalizeAdvancementPlan(stage) ?? { slots: [] };
      return { ...stage, advancementPlan: updater(plan) };
    }));
  };

  /** 新增一条去向（默认选中第一个候选下游赛段；单败淘汰来源默认按淘汰轮次选人）。 */
  const addPlanSlot = (stageId: string, targetStageId: string, sourceKind?: PairingType) => {
    const slot = createAdvanceSlot(targetStageId);
    if (sourceKind === 'single_elimination') {
      slot.selectors = [createWinsSelector()];
    }
    updateAdvancementPlan(stageId, plan => ({
      slots: [...plan.slots, slot],
    }));
    if (targetStageId) {
      setStages(current => linkTargetSource(current, stageId, targetStageId));
    }
  };

  const removePlanSlot = (stageId: string, slotId: string) => {
    updateAdvancementPlan(stageId, plan => ({
      slots: plan.slots.filter(slot => slot.id !== slotId),
    }));
  };

  const setPlanSlotTarget = (stageId: string, slotId: string, targetStageId: string) => {
    updateAdvancementPlan(stageId, plan => ({
      slots: plan.slots.map(slot => (slot.id === slotId ? { ...slot, targetStageId } : slot)),
    }));
    if (targetStageId) {
      setStages(current => linkTargetSource(current, stageId, targetStageId));
    }
  };

  const addSelector = (stageId: string, slotId: string, stage: MultiStageDraftStage) => {
    const selector = stage.kind === 'single_elimination'
      ? createWinsSelector(0)
      : createSelector();
    updateAdvancementPlan(stageId, plan => ({
      slots: plan.slots.map(slot =>
        slot.id === slotId ? { ...slot, selectors: [...slot.selectors, selector] } : slot
      ),
    }));
  };

  const updateSelector = (
    stageId: string,
    slotId: string,
    selectorIndex: number,
    patch: Partial<AdvanceSelector>
  ) => {
    updateAdvancementPlan(stageId, plan => ({
      slots: plan.slots.map(slot =>
        slot.id === slotId
          ? {
              ...slot,
              selectors: slot.selectors.map((selector, index) =>
                index === selectorIndex ? { ...selector, ...patch } : selector
              ),
            }
          : slot
      ),
    }));
  };

  const removeSelector = (stageId: string, slotId: string, selectorIndex: number) => {
    updateAdvancementPlan(stageId, plan => ({
      slots: plan.slots.map(slot =>
        slot.id === slotId
          ? { ...slot, selectors: slot.selectors.filter((_, index) => index !== selectorIndex) }
          : slot
      ),
    }));
  };

  /** 「接收名单落位」：在接收方赛段卡片里配置——上游晋级的选手到达本赛段后怎么排。 */
  const renderLandingControls = (targetStageId: string) => {
    const target = stages.find(item => item.id === targetStageId);
    if (!target) return null;
    const seating = normalizeSeatingPlan(target);
    const sameGroupMode = getSameGroupMode(seating);
    const seatingPairs = sameGroupMode === 'rankPairs' ? seating.pairs ?? [] : [];
    const seatingSlots = seating.mode === 'fixedSlots' ? seating.slots ?? [] : [];
    const upstream = upstreamStagesOf(target, stages);
    const owners = upstream.flatMap(stage => getDraftGroupNames(stage).map(name => ({ stage, name })));
    const upstreamGroupNames = owners.map(item => item.name);

    return (
      <div className="space-y-3">
        <div className="grid gap-3 text-sm text-slate-400 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span>{isEnglish ? 'Arrangement' : '落位'}</span>
            <select
              value={seating.mode}
              onChange={event => changeSeatingMode(target.id, event.target.value as SeatingMode)}
              aria-label={isEnglish ? 'Arrangement' : '落位方式'}
              className={fieldClass}
            >
              <option value="ordered">{isEnglish ? 'In order' : '顺序填入'}</option>
              <option value="snake">{isEnglish ? 'Seeded spread' : '种子分散'}</option>
              <option value="fixedSlots">{isEnglish ? 'Pin slots' : '手动指定签位'}</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span>{isEnglish ? 'Same group' : '同组'}</span>
            <select
              value={sameGroupMode}
              disabled={seating.mode === 'fixedSlots'}
              onChange={event => changeSameGroupMode(target.id, event.target.value as SameGroupMode)}
              aria-label={isEnglish ? 'Same group handling' : '同组处理'}
              className={fieldClass}
            >
              <option value="none">{isEnglish ? 'No special rule' : '不特殊处理'}</option>
              <option value="avoid">{isEnglish ? 'Avoid round 1' : '首轮回避同组'}</option>
              <option value="rankPairs">{isEnglish ? 'Pair by rank' : '组内按名次配对'}</option>
            </select>
          </label>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">
          {seating.mode === 'snake'
            ? (isEnglish
              ? 'Seeded spread: standard bracket distribution, so strong players meet as late as possible (8 players: 1, 8, 5, 4, 3, 6, 7, 2).'
              : '种子分散：按标准签表铺开，强手尽量晚相遇（8 人签位：1、8、5、4、3、6、7、2）。')
            : seating.mode === 'fixedSlots'
              ? (isEnglish
                ? 'Pin slots: pin "group + rank" to an exact slot; anyone not pinned fills the remaining slots in order.'
                : '手动指定签位：把「某组第几名」钉到指定签位，没列出的按顺序补进空位。')
              : (isEnglish
                ? 'In order: fills the roster or bracket by source group, then rank — A1, A2, B1, B2…'
                : '顺序填入：按来源小组顺序、再按名次依次填进名单或签表（A1、A2、B1、B2……）。')}
          {seating.mode !== 'fixedSlots' && sameGroupMode === 'avoid' && (isEnglish
            ? ' Round 1 avoids same-group pairs by swapping a few slots.'
            : ' 首轮会自动交换少量签位，避免同组两人相遇。')}
          {seating.mode !== 'fixedSlots' && sameGroupMode === 'rankPairs' && (isEnglish
            ? ' Same-group ranks play a play-in (3rd vs 6th, 4th vs 5th); winners take 3rd/4th place. Anyone left without a partner follows the policy below.'
            : ' 同组名次先打附加赛（3 名对 6 名、4 名对 5 名），胜者拿该组第 3、4 名；没人可配的按下面的策略处理。')}
        </p>

        {sameGroupMode === 'rankPairs' && seating.mode !== 'fixedSlots' && (
          <div className="space-y-1">
            {seatingPairs.map((pair, pairIndex) => (
              <div key={`pair-${pairIndex}`} className="flex flex-wrap items-center gap-1.5 text-sm text-slate-400">
                <span>{isEnglish ? 'rank' : '名次'}</span>
                <NumberField
                  value={pair[0]}
                  min={1}
                  max={64}
                  onCommit={next => updateBreakoutPair(target.id, pairIndex, 0, next ?? 1)}
                  ariaLabel={isEnglish ? `Pairing ${pairIndex + 1} first rank` : `第${pairIndex + 1}组配对的第一个名次`}
                />
                <span>vs</span>
                <NumberField
                  value={pair[1]}
                  min={1}
                  max={64}
                  onCommit={next => updateBreakoutPair(target.id, pairIndex, 1, next ?? 1)}
                  ariaLabel={isEnglish ? `Pairing ${pairIndex + 1} second rank` : `第${pairIndex + 1}组配对的第二个名次`}
                />
                <button
                  type="button"
                  onClick={() => removeBreakoutPair(target.id, pairIndex)}
                  aria-label={isEnglish ? `Remove pairing ${pairIndex + 1}` : `删除第${pairIndex + 1}组配对`}
                  className={removeButton}
                >
                  {isEnglish ? 'Remove' : '删除'}
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => addBreakoutPair(target.id)}
              disabled={seatingPairs.length >= 4}
              className={addButton}
            >
              {isEnglish ? 'Add pairing' : '添加配对'}
            </button>
            <label className="flex flex-wrap items-center gap-1.5 border-t border-slate-700/40 pt-1.5 text-sm text-slate-400">
              <span>{isEnglish ? 'Unpaired player' : '配不成对的选手'}</span>
              <select
                value={getFillPolicy(seating)}
                onChange={event => changeFillPolicy(target.id, event.target.value === 'advance' ? 'advance' : 'bye')}
                aria-label={isEnglish ? 'Where unpaired players go' : '配不成对选手的去向'}
                className={fieldClass}
              >
                <option value="bye">{isEnglish ? 'Take a bye here' : '本赛段轮空占位'}</option>
                <option value="advance">{isEnglish ? 'Advance straight' : '直接晋级下一赛段'}</option>
              </select>
            </label>
            <p className="text-xs leading-relaxed text-slate-400">
              {isEnglish
                ? 'With "advance straight" an odd player out is placed in the downstream stage at its source rank and takes no bye slot here, so the next bracket only waits for matches that are really played.'
                : '选「直接晋级下一赛段」时，落单选手按其来源名次直接进入下游赛段，不再在本赛段占轮空位，下一阶段只会等真正要打的场次出结果。'}
            </p>
          </div>
        )}

        {seating.mode === 'fixedSlots' && (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                {isEnglish ? 'Pinned slots' : '固定签位'}
              </span>
              <button
                type="button"
                onClick={() => updateSeedRules(target.id, rules => [
                  ...rules,
                  { sourceGroupName: upstreamGroupNames[0] ?? '', rank: 1, targetSlot: rules.length },
                ])}
                className={addButton}
              >
                {isEnglish ? 'Add slot' : '添加对位'}
              </button>
            </div>
            {seatingSlots.map((rule, seedIndex) => (
              <div key={`seed-${seedIndex}`} className="flex flex-wrap items-center gap-1.5 text-sm text-slate-400">
                {upstreamGroupNames.length > 0 ? (
                  <select
                    value={owners.findIndex(o => o.name === rule.sourceGroupName && (!rule.sourceStageId || rule.sourceStageId === o.stage.id))}
                    onChange={event => {
                      const owner = owners[Number(event.target.value)];
                      updateSeedRules(target.id, rules => rules.map((item, index) => index === seedIndex
                        ? { ...item, sourceGroupName: owner.name, sourceStageId: owner.stage.id, outcome: undefined } : item));
                    }}
                    aria-label={isEnglish ? `Pinned slot ${seedIndex + 1} source group` : `固定签位第${seedIndex + 1}位的来源小组`}
                    className={fieldClass}
                  >
                    <option disabled value={-1}>{rule.sourceGroupName}</option>
                    {owners.map(({ stage, name }, i) => (
                      <option key={i} value={i}>{stage.name} · {name}</option>
                    ))}
                  </select>
                ) : (
                  // 目标赛段还没声明来源小组时，允许手动填写小组名，避免固定签位表无处可填。
                  <input
                    value={rule.sourceGroupName}
                    onChange={event => updateSeedRules(target.id, rules => rules.map((item, index) =>
                      index === seedIndex ? { ...item, sourceGroupName: event.target.value } : item
                    ))}
                    placeholder={isEnglish ? 'Group name' : '小组名'}
                    aria-label={isEnglish ? `Pinned slot ${seedIndex + 1} source group` : `固定签位第${seedIndex + 1}位的来源小组`}
                    className={fieldClass + ' w-28'}
                  />
                )}
                <OutcomeSelect en={isEnglish} value={rule.outcome}
                  label={isEnglish ? `Pinned slot ${seedIndex + 1} outcome` : `固定签位第${seedIndex + 1}位的场次来源`}
                  graph={owners.find(o => o.name === rule.sourceGroupName && (!rule.sourceStageId || rule.sourceStageId === o.stage.id))?.stage.graph}
                  onChange={outcome => updateSeedRules(target.id, rules => rules.map((item, i) => i === seedIndex ? { ...item, outcome } : item))} />
                {!rule.outcome && <>
                <span>{isEnglish ? 'rank' : '第'}</span>
                <NumberField
                  value={rule.rank}
                  min={1}
                  max={64}
                  onCommit={next => updateSeedRules(target.id, rules => rules.map((item, index) =>
                    index === seedIndex ? { ...item, rank: next ?? 1 } : item
                  ))}
                  ariaLabel={isEnglish ? `Pinned slot ${seedIndex + 1} source rank` : `固定签位第${seedIndex + 1}位的来源名次`}
                />
                </>}
                <span className="text-slate-400">→</span>
                <span>{isEnglish ? 'slot' : '签位'}</span>
                <NumberField
                  value={rule.slot + 1}
                  min={1}
                  max={64}
                  onCommit={next => updateSeedRules(target.id, rules => rules.map((item, index) =>
                    index === seedIndex ? { ...item, targetSlot: (next ?? 1) - 1 } : item
                  ))}
                  ariaLabel={isEnglish ? `Pinned slot ${seedIndex + 1} target slot` : `固定签位第${seedIndex + 1}位的目标签位`}
                />
                <button
                  type="button"
                  onClick={() => updateSeedRules(target.id, rules => rules.filter((_, index) => index !== seedIndex))}
                  aria-label={isEnglish ? `Remove pinned slot ${seedIndex + 1}` : `删除第${seedIndex + 1}个固定签位`}
                  className={removeButton}
                >
                  {isEnglish ? 'Remove' : '删除'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  /** 来源赛段只读摘要：落位是接收方赛段的设置，这里只给结论 + 跳过去改。 */
  const renderLandingSummary = (targetStageId: string) => {
    const target = stages.find(item => item.id === targetStageId);
    if (!target) return null;
    const seating = normalizeSeatingPlan(target);
    const sameGroupMode = getSameGroupMode(seating);
    const modeLabel = seating.mode === 'snake'
      ? (isEnglish ? 'Seeded spread' : '种子分散')
      : seating.mode === 'fixedSlots'
        ? (isEnglish ? 'Pinned slots' : '手动指定签位')
        : (isEnglish ? 'In order' : '顺序填入');
    const sameGroupLabel = sameGroupMode === 'avoid'
      ? (isEnglish ? 'avoid round 1' : '首轮回避同组')
      : sameGroupMode === 'rankPairs'
        ? (isEnglish ? 'pair by rank' : '组内按名次配对')
        : null;
    const fillPolicyLabel = sameGroupMode === 'rankPairs'
      ? getFillPolicy(seating) === 'advance'
        ? (isEnglish ? 'unpaired players advance' : '配不成对直接晋级')
        : (isEnglish ? 'unpaired players take a bye' : '配不成对本赛段轮空')
      : null;
    return (
      <div className="flex flex-wrap items-center gap-x-2 text-sm text-slate-400">
        <span>
          {isEnglish ? 'Arrangement: ' : '落位：'}
          {modeLabel}
          {sameGroupLabel ? ` · ${sameGroupLabel}` : ''}
          {fillPolicyLabel ? ` · ${fillPolicyLabel}` : ''}
        </span>
        <button
          type="button"
          onClick={() => {
            const card = document.getElementById(`stage-card-${target.id}`);
            card?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className={secondaryButton + ' min-w-0 text-left underline underline-offset-2 [overflow-wrap:anywhere]'}
        >
          <span>{isEnglish ? `Set in "${target.name || 'untitled'}"` : `在「${target.name || '未命名赛段'}」设置`}</span>
        </button>
      </div>
    );
  };

  /** 名单来源可以多选：例如淘汰赛同时接收小组赛直进与突围赛晋级。 */
  const toggleSourceStage = (stageId: string, sourceStageId: string) => {
    setStages(current => current.map(stage => {
      if (stage.id !== stageId) return stage;
      const sources = stage.sourceStageIds ?? [];
      const next = sources.includes(sourceStageId)
        ? sources.filter(id => id !== sourceStageId)
        : [...sources, sourceStageId];
      return { ...stage, sourceStageIds: next.length > 0 ? next : undefined };
    }));
  };

  /** 落位方式：接收方赛段把进来的席位排成名单/签表的方式。 */
  const updateSeating = (stageId: string, updater: (stage: MultiStageDraftStage) => MultiStageDraftStage['seating']) => {
    setStages(current => current.map(stage => (
      stage.id === stageId ? { ...stage, seating: updater(stage) } : stage
    )));
  };

  /** 问题一：落位方式——接进来的名单按什么顺序铺开。 */
  const changeSeatingMode = (stageId: string, mode: SeatingMode) => {
    if (mode === 'rankPairs') return;
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      const currentPairs = current.pairs && current.pairs.length > 0
        ? current.pairs.map(pair => [...pair] as [number, number])
        : DEFAULT_RANK_PAIRS.map(pair => [...pair] as [number, number]);
      if (mode === 'fixedSlots') {
        return { mode, sameGroup: 'none', slots: current.slots ?? [] };
      }
      const sameGroup = getSameGroupMode(current);
      return sameGroup === 'rankPairs'
        ? { mode, sameGroup, pairs: currentPairs, fillPolicy: current.fillPolicy }
        : { mode, sameGroup };
    });
  };

  /** 问题二：同一个来源小组的人怎么处理。 */
  const changeSameGroupMode = (stageId: string, sameGroup: SameGroupMode) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      if (current.mode === 'fixedSlots') return stage.seating;
      if (sameGroup === 'rankPairs') {
        const pairs = current.pairs && current.pairs.length > 0
          ? current.pairs.map(pair => [...pair] as [number, number])
          : DEFAULT_RANK_PAIRS.map(pair => [...pair] as [number, number]);
        return { mode: current.mode, sameGroup, pairs, fillPolicy: current.fillPolicy };
      }
      return { mode: current.mode, sameGroup };
    });
  };

  /** 名次配对后有多余人时，留在本赛段轮空占位，还是直接送去下游赛段。 */
  const changeFillPolicy = (stageId: string, fillPolicy: FillPolicy) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      if (getSameGroupMode(current) !== 'rankPairs') return stage.seating;
      const pairs = (current.pairs && current.pairs.length > 0
        ? current.pairs
        : DEFAULT_RANK_PAIRS
      ).map(pair => [...pair] as [number, number]);
      return {
        mode: current.mode === 'fixedSlots' ? 'ordered' : current.mode,
        sameGroup: 'rankPairs',
        pairs,
        fillPolicy,
      };
    });
  };

  /** 组内名次配对：编辑「哪两个名次对阵」，默认 3 对 6、4 对 5。 */
  const updateBreakoutPair = (
    stageId: string,
    pairIndex: number,
    side: 0 | 1,
    value: number
  ) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      const pairs = (getSameGroupMode(current) === 'rankPairs' ? current.pairs ?? DEFAULT_RANK_PAIRS : DEFAULT_RANK_PAIRS)
        .map(pair => [...pair] as [number, number]);
      const pair = pairs[pairIndex];
      if (!pair) return stage.seating;
      pair[side] = Math.max(1, Math.floor(value) || 1);
      return {
        mode: current.mode === 'fixedSlots' ? 'ordered' : current.mode,
        sameGroup: 'rankPairs',
        pairs,
        fillPolicy: current.fillPolicy,
      };
    });
  };

  const addBreakoutPair = (stageId: string) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      const pairs = (getSameGroupMode(current) === 'rankPairs' ? current.pairs ?? DEFAULT_RANK_PAIRS : DEFAULT_RANK_PAIRS)
        .map(pair => [...pair] as [number, number]);
      if (pairs.length >= 4) return stage.seating;
      const first = 3 + pairs.length * 2;
      return {
        mode: current.mode === 'fixedSlots' ? 'ordered' : current.mode,
        sameGroup: 'rankPairs',
        pairs: [...pairs, [first, first + 1]],
        fillPolicy: current.fillPolicy,
      };
    });
  };

  const removeBreakoutPair = (stageId: string, pairIndex: number) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      const pairs = (getSameGroupMode(current) === 'rankPairs' ? current.pairs ?? [] : [])
        .filter((_, index) => index !== pairIndex)
        .map(pair => [...pair] as [number, number]);
      const mode = current.mode === 'fixedSlots' ? 'ordered' : current.mode;
      return pairs.length > 0
        ? { mode, sameGroup: 'rankPairs', pairs, fillPolicy: current.fillPolicy }
        : { mode, sameGroup: 'none' };
    });
  };

  /** 签表对位：来源小组的第几名站到签表第几位。 */
  const updateSeedRules = (
    stageId: string,
    updater: (rules: DraftSeed[]) => DraftSeed[]
  ) => {
    updateSeating(stageId, stage => {
      const current = normalizeSeatingPlan(stage);
      const rules = current.mode === 'fixedSlots' ? current.slots ?? [] : [];
      const next = updater(rules.map(rule => ({
        ...rule,
        targetSlot: rule.slot,
      }))).sort((a, b) => a.targetSlot - b.targetSlot);
      return {
        mode: 'fixedSlots',
        sameGroup: 'none',
        slots: next.map(rule => ({
          sourceGroupName: rule.sourceGroupName, sourceStageId: rule.sourceStageId,
          outcome: rule.outcome, rank: rule.rank, slot: rule.targetSlot,
        })),
      };
    });
  };

  const moveStage = (index: number, delta: number) => {
    setStages(current => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeStage = (stageId: string) => {
    setStages(current => (current.length <= 1 ? current : current.filter(stage => stage.id !== stageId)));
    setExpandedStageIds(current => {
      if (!current.has(stageId)) return current;
      const next = new Set(current);
      next.delete(stageId);
      return next;
    });
  };

  const addStage = () => {
    const nextStage = createDefaultStageDraft(stages.length + 1);
    setStages(current => [...current, nextStage]);
    // 新建的赛段直接展开，方便马上编辑。
    setExpandedStageIds(current => new Set(current).add(nextStage.id));
  };

  const hasInvalidStage = stages.some(stage => !stage.name.trim() || stage.playerCountPerGroup < 2);
  const ruleIssues = useMemo(() => validateStageDrafts(stages, isEnglish), [stages, isEnglish]);
  const ruleErrors = ruleIssues.filter(issue => issue.severity === 'error');
  const canStartEvent = !hasInvalidStage && ruleErrors.length === 0;

  /** 切换起点：空白搭建或套用赛事预设；预设只是填充草稿，套用后仍可逐项修改。 */
  const applyPreset = (next: 'blank' | 'poetry_cup_s3' | 'resonance_cup' | 'poetry_cup_s4') => {
    setPreset(next);
    // 换起点后所有赛段先收起，只显示摘要行，方便整体浏览。
    setExpandedStageIds(new Set());
    if (next === 'poetry_cup_s3') {
      setStages(createPoetryCupS3DraftStages());
      setNameInput(current => (current.trim() && current !== '新建赛事' ? current : POETRY_CUP_S3_NAME));
      return;
    }
    if (next === 'poetry_cup_s4') {
      setStages(createPoetryCupS4DraftStages());
      setNameInput(current => (current.trim() && current !== '新建赛事' ? current : POETRY_CUP_S4_NAME));
      return;
    }
    if (next === 'resonance_cup') {
      setStages(createResonanceCupDraftStages());
      setNameInput(current => (current.trim() && current !== '新建赛事' ? current : RESONANCE_CUP_NAME));
      return;
    }
    setStages([createDefaultStageDraft(1)]);
    setNameInput(current => (current.trim() && current !== POETRY_CUP_S3_NAME ? current : '新建赛事'));
  };

  const doStartEvent = () => {
    if (isReadOnly) return;
    const isUnmodifiedS4Preset = preset === 'poetry_cup_s4'
      && JSON.stringify(stages) === JSON.stringify(createPoetryCupS4DraftStages());
    const nextCompetition = createMultiStageCompetition(
      nameInput.trim() || '多阶段赛事',
      stages,
      preset === 'poetry_cup_s3'
        ? { workflow: 'poetry_cup_s3' }
        : isUnmodifiedS4Preset ? { workflow: 'poetry_cup_s4' }
        : preset === 'resonance_cup'
          ? { workflow: 'resonance_cup' }
          : {}
    );
    initMultiStageCompetition(nextCompetition);
    navigate('/workspace');
  };

  const startEvent = () => {
    if (!canStartEvent || isReadOnly) return;
    if (hasExistingEvent) {
      setShowReplaceConfirm(true);
      return;
    }
    doStartEvent();
  };

  return (
    <div className="setup-shell flex flex-col">
      <StorageBanner />
      <WriterLockBanner />
      <SetupPageHeader
        title={isEnglish ? 'Multi-stage rules' : '多阶段赛制设置'}
        description={isEnglish
          ? 'Set up stages, advancement, and seating before importing players.'
          : '设置赛段、晋级与落位，再进入赛事设置导入选手。'}
        icon={Layers}
        onShowHelp={() => setShowHelp(true)}
        onBack={() => navigate('/')}
        backLabel={isEnglish ? 'Back to type selection' : '返回类型选择'}
      />

      <main className="mx-auto grid w-full max-w-7xl flex-1 content-start items-start gap-5 px-3 py-4 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.46fr)]">
        <div className="min-w-0 space-y-4">
          <section className="workspace-panel min-w-0 space-y-3 rounded-xl p-4 sm:p-5">
            <label className="block text-sm font-medium text-slate-100" htmlFor="multi-stage-name">
              {isEnglish ? 'Event name' : '赛事名称'}
            </label>
            <input
              id="multi-stage-name"
              type="text"
              value={nameInput}
              onChange={event => setNameInput(event.target.value)}
              className={fieldClass + ' w-full'}
            />
            <h2 className="pt-1 text-sm font-medium text-slate-100">{isEnglish ? 'Start from' : '起点'}</h2>
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'blank' as const, label: isEnglish ? 'Blank setup' : '空白搭建' },
                { id: 'poetry_cup_s3' as const, label: isEnglish ? 'Poetry Cup S3 preset' : '诗意杯 S3 预设' },
                { id: 'resonance_cup' as const, label: isEnglish ? 'Resonance Cup preset' : '共鸣杯预设' },
                { id: 'poetry_cup_s4' as const, label: isEnglish ? 'Poetry Cup S4 preset' : '诗意杯 S4 预设' },
              ]).map(option => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => applyPreset(option.id)}
                  aria-pressed={preset === option.id}
                  className={choiceButton + ' px-3'}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              {isEnglish
                ? 'The preset fills the stages, advancement, and seating below. Every field stays editable.'
                : '预设会填充赛段、晋级与落位设置；套用后每一项仍然可以修改。'}
            </p>
          </section>

          <h2 className="workspace-panel-heading">{isEnglish ? 'Stages' : '赛段'}</h2>
          {stages.length > 1 && (
            <nav aria-label={isEnglish ? 'Stage navigation' : '赛段导航'} className="workspace-panel flex flex-wrap items-center gap-2 rounded-xl p-2">
              <div className="flex min-w-0 flex-1 basis-48 flex-wrap gap-1">
                {stages.map((stage, index) => (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => scrollToStage(stage.id)}
                    className={secondaryButton + ' min-w-0 justify-start text-left [overflow-wrap:anywhere]'}
                  >
                    <span>{index + 1}. {stage.name || (isEnglish ? 'Untitled' : '未命名')}</span>
                  </button>
                ))}
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={expandAllStages}
                  className={secondaryButton}
                >
                  {isEnglish ? 'Expand all' : '全部展开'}
                </button>
                <button
                  type="button"
                  onClick={collapseAllStages}
                  className={secondaryButton}
                >
                  {isEnglish ? 'Collapse all' : '全部收起'}
                </button>
              </div>
            </nav>
          )}

          {stages.map((stage, index) => {
            const laterStages = stages.slice(index + 1);
            const upstreamStages = (stage.sourceStageIds ?? [])
              .map(id => stages.find(item => item.id === id))
              .filter((item): item is MultiStageDraftStage => Boolean(item));
            const upstreamNames = upstreamStages.map(item => item.name);
            const plan = normalizeAdvancementPlan(stage);
            const planSlots = plan?.slots ?? [];
            const stageSeating = normalizeSeatingPlan(stage);
            const isRankPairsStage = getSameGroupMode(stageSeating) === 'rankPairs';
            const downstreamNames = stages
              .filter(target =>
                target.id !== stage.id
                && (
                  (target.sourceStageIds ?? []).includes(stage.id)
                  || planSlots.some(slot => slot.targetStageId === target.id)
                )
              )
              .map(target => target.name || (isEnglish ? 'Untitled stage' : '未命名赛段'));
            // 单赛段时始终展开，多赛段默认收起成摘要行。
            const isExpanded = expandedStageIds.has(stage.id) || stages.length === 1;
            const receivesAdvancers = upstreamStagesOf(stage, stages).length > 0;
            const formatLabel = stage.kind === 'double_elimination' ? (isEnglish ? 'Double elimination' : '双败淘汰')
              : stage.kind === 'custom' ? (isEnglish ? 'Custom bracket' : '自定义签表')
              : stage.kind === 'single_elimination'
              ? (isEnglish ? 'Single elimination' : '单败淘汰')
              : (isEnglish ? 'Swiss' : '瑞士轮');
            const sizeLabel = receivesAdvancers
              ? (isEnglish ? 'roster from upstream' : '名单由上游决定')
              : (isEnglish
                ? `${stage.groupCount} group(s) × ${stage.playerCountPerGroup}`
                : `${stage.groupCount} 组 × ${stage.playerCountPerGroup} 人`);
            const landingLabel = stageSeating.mode === 'snake'
              ? (isEnglish ? 'seeded spread' : '种子分散')
              : stageSeating.mode === 'fixedSlots'
                ? (isEnglish ? 'pinned slots' : '手动签位')
                : (isEnglish ? 'in order' : '顺序填入');
            const stageSummary = [
              formatLabel,
              sizeLabel,
              isEnglish ? `${effectiveRounds(stage)} round(s)` : `${effectiveRounds(stage)} 轮`,
              ...(laterStages.length > 0
                ? [planSlots.length > 0
                  ? (isEnglish ? `${planSlots.length} destination(s)` : `${planSlots.length} 条去向`)
                  : isRankPairsStage
                    ? (isEnglish ? 'winners advance automatically' : '胜者自动进入下游')
                    : (isEnglish ? 'no destination yet' : '未设去向')]
                : []),
              ...(receivesAdvancers ? [(isEnglish ? 'arrangement: ' : '落位：') + landingLabel] : []),
            ].join(' · ');
            return (
            <section
              key={stage.id}
              id={`stage-card-${stage.id}`}
              className="workspace-panel min-w-0 scroll-mt-4 space-y-4 rounded-xl p-3 sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-1 basis-44 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleStageExpanded(stage.id)}
                    disabled={stages.length === 1}
                    aria-expanded={isExpanded}
                    aria-label={isEnglish
                      ? (isExpanded ? `Collapse stage ${index + 1}` : `Expand stage ${index + 1}`)
                      : (isExpanded ? `收起第${index + 1}赛段` : `展开第${index + 1}赛段`)}
                    title={isEnglish
                      ? (isExpanded ? 'Collapse' : 'Expand')
                      : (isExpanded ? '收起' : '展开')}
                    className={stageIconButton}
                  >
                    {isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                  <span className="shrink-0 text-sm font-medium text-slate-200">
                    {isEnglish ? `Stage ${index + 1}` : `第${index + 1}赛段`}
                  </span>
                  <input
                    type="text"
                    value={stage.name}
                    onChange={event => updateStage(stage.id, { name: event.target.value })}
                    placeholder={isEnglish ? 'Stage name' : '赛段名称'}
                    aria-label={isEnglish ? `Stage ${index + 1} name` : `第${index + 1}赛段名称`}
                    className={fieldClass + ' w-full'}
                  />
                </div>
                <div className="ml-auto flex items-center">
                  <button
                    type="button"
                    onClick={() => moveStage(index, -1)}
                    disabled={index === 0}
                    className={stageIconButton}
                    title={isEnglish ? 'Move up' : '上移'}
                    aria-label={isEnglish ? 'Move stage up' : '上移赛段'}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveStage(index, 1)}
                    disabled={index === stages.length - 1}
                    className={stageIconButton}
                    title={isEnglish ? 'Move down' : '下移'}
                    aria-label={isEnglish ? 'Move stage down' : '下移赛段'}
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStage(stage.id)}
                    disabled={stages.length <= 1}
                    className={stageIconButton + ' hover:text-rose-300'}
                    title={isEnglish ? 'Delete stage' : '删除赛段'}
                    aria-label={isEnglish ? 'Delete stage' : '删除赛段'}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>

              {!isExpanded && (
                <p className="text-sm leading-relaxed text-slate-400">
                  {stageSummary}
                </p>
              )}

              {isExpanded && (<>
              <div className="space-y-3 border-t border-slate-700/50 pt-4">
                <span className="text-sm font-semibold text-slate-100">
                  {isEnglish ? 'Stage settings' : '赛段设置'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { kind: 'swiss' as PairingType, label: isEnglish ? 'Swiss' : '瑞士轮' },
                    { kind: 'single_elimination' as PairingType, label: isEnglish ? 'Single elimination' : '单败淘汰' },
                { kind: 'double_elimination' as PairingType, label: isEnglish ? 'Double elimination' : '双败淘汰' },
                { kind: 'custom' as PairingType, label: isEnglish ? 'Custom graph' : '自定义签表' },
                  ]).map(option => (
                    <button
                      key={option.kind}
                      type="button"
                      onClick={() => updateStage(stage.id, { kind: option.kind })}
                      aria-pressed={stage.kind === option.kind}
                      className={choiceButton + ' px-3'}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-400">{isEnglish ? 'Groups' : '小组数'}</span>
                    <select
                      value={stage.groupCount}
                      onChange={event => updateStage(stage.id, { groupCount: Number(event.target.value) })}
                      aria-label={isEnglish ? 'Number of groups' : '小组数'}
                      className={fieldClass}
                    >
                      {Array.from({ length: 8 }, (_, i) => i + 1).map(count => (
                        <option key={count} value={count}>{count}</option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-400">{isEnglish ? 'Players / group' : '每组人数'}</span>
                    {stage.sourceStageIds?.length && stage.kind !== 'custom' ? (
                      <span
                        className="flex min-h-10 items-center text-sm text-slate-400"
                        title={(() => {
                          const min = minIncomingPlayers(stage, stages);
                          const max = maxIncomingPlayers(stage, stages);
                          return isEnglish
                            ? `Estimated ${min}–${max} players arrive. The bracket sizes itself to the actual count.`
                            : `预计 ${min}–${max} 人到达，签表按实际人数生成。`;
                        })()}
                      >
                        {isEnglish ? 'By advancement' : '由晋级决定'}
                      </span>
                    ) : (
                      <NumberField
                        value={stage.playerCountPerGroup}
                        min={2}
                        max={128}
                        onCommit={next => {
                          if (next !== undefined) updateStage(stage.id, { playerCountPerGroup: next });
                        }}
                        ariaLabel={isEnglish ? 'Players per group' : '每组人数'}
                        className={fieldClass + ' w-full text-center tabular-nums'}
                      />
                    )}
                  </label>

                  {stage.kind !== 'custom' && <>
                  <label className="flex flex-col gap-1">
                    <span
                      className="text-xs text-slate-400"
                      title={stage.kind === 'single_elimination'
                        ? (isEnglish
                          ? 'Single elimination: set it yourself when you need e.g. a 1-round play-in; leave empty to estimate from the arriving players. The upper bound is the theoretical round count (16 players → at most 4 rounds); larger values are capped.'
                          : '单败淘汰可自行指定轮数（例如 16 人签表只打 1 轮取前 8 晋级）；留空则按到达人数估算。上限按理论轮数计算（16 人最多 4 轮），超出会被收敛到上限。')
                        : (isEnglish
                          ? 'Swiss rounds default to ceil(log2 players per group); you can set a different count and clear the field to go back to automatic (max: players - 1, up to 20).'
                          : '瑞士轮默认按每组人数取 ceil(log2 人数)；也可以自行设置轮数，留空恢复自动推导（上限：每组人数 - 1，最多 20 轮）。')}
                    >
                      {isEnglish ? 'Rounds' : '轮数'}
                    </span>
                    {stage.kind === 'double_elimination' ? (
                      <span className="flex min-h-10 items-center text-sm text-slate-400">
                        {isEnglish
                          ? `${effectiveRounds(stage)} rounds (from bracket)`
                          : `${effectiveRounds(stage)} 轮（根据签表计算）`}
                      </span>
                    ) : (
                      <NumberField
                        value={stage.kind === 'single_elimination'
                          ? stage.fixedRounds ?? effectiveRounds(stage)
                          : stage.rounds}
                        allowEmpty
                        min={1}
                        max={stage.kind === 'single_elimination'
                          ? Math.max(1, autoRounds(stage, stages))
                          : Math.max(1, Math.min(20, Math.max(2, stage.playerCountPerGroup) - 1))}
                        onCommit={next => updateStage(stage.id, stage.kind === 'single_elimination'
                          ? { fixedRounds: next }
                          : next === undefined
                            ? { roundsManual: false }
                            : { rounds: next, roundsManual: true })}
                        ariaLabel={isEnglish ? 'Rounds for this stage' : '赛段轮数'}
                        placeholder={isEnglish ? 'Auto' : '自动'}
                        className={fieldClass + ' w-full text-center tabular-nums'}
                      />
                    )}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-400">
                      {stage.kind === 'double_elimination'
                        ? (isEnglish ? 'Default match length' : '默认局数')
                        : (isEnglish ? 'Match length' : '每轮局数')}
                    </span>
                    <select
                      value={commonGameType(stage)}
                      onChange={event => {
                        if (event.target.value === 'custom') {
                          // 「逐轮不同」不是一种局制：展开逐轮局数编辑区，让用户逐轮点选。
                          openRoundRules(stage.id);
                          return;
                        }
                        if (stage.kind === 'double_elimination' && stage.graph) {
                          const gameType = event.target.value as GameType;
                          updateStage(stage.id, {
                            graph: applyGraphRoundGameTypes(
                              stage.graph,
                              new Array(getGraphRoundCount(stage.graph)).fill(gameType),
                              gameType,
                            ),
                          });
                          return;
                        }
                        updateStage(stage.id, {
                          roundGameTypes: Array.from(
                            { length: effectiveRounds(stage) },
                            () => event.target.value as GameType
                          ),
                        });
                      }}
                      aria-label={isEnglish ? 'Match length per round' : '每轮局数'}
                      className={fieldClass}
                    >
                      {GAME_TYPES.map(gameType => (
                        <option key={gameType} value={gameType}>{gameType.toUpperCase()}</option>
                      ))}
                      {effectiveRounds(stage) > 1 && (
                        <option value="custom">{isEnglish ? 'Custom per round' : '逐轮不同'}</option>
                      )}
                    </select>
                    {effectiveRounds(stage) > 1 && commonGameType(stage) === 'custom' && (
                      <span className="text-xs leading-tight text-slate-400">
                        {isEnglish
                          ? 'Set each round below under "Per-round match length".'
                          : '已启用逐轮不同，在下方「赛段内规则 → 逐轮局数」里逐轮设置。'}
                      </span>
                    )}
                  </label>
                  </>}
                </div>
              </div>

              {/* 赛段关系：名单从哪里来，晋级到哪里去 */}
              <div className="space-y-3 border-t border-slate-700/50 pt-4">
                <span className="text-sm font-semibold text-slate-100">
                  {isEnglish ? 'Stage relationships' : '赛段关系'}
                </span>
                {stage.kind === 'double_elimination' && stage.graph && (
                  <GraphEditor
                    graph={stage.graph}
                    gameType={stage.gameType}
                    en={isEnglish}
                    mode="double"
                    onChange={graph => updateStage(stage.id, { graph })}
                  />
                )}
                {stage.kind === 'custom' && stage.graph && (
                  <GraphEditor
                    graph={stage.graph}
                    gameType={stage.gameType}
                    en={isEnglish}
                    mode="custom"
                    onChange={graph => updateStage(stage.id, { graph })}
                  />
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-xs text-slate-400">
                      {isEnglish ? 'Roster source' : '名单来源'}
                    </span>
                    {index === 0 ? (
                      <div className="text-sm [overflow-wrap:anywhere] leading-tight text-slate-400">
                        {isEnglish ? 'Imported for this stage' : '本赛段自行导入名单'}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {stages.slice(0, index).map(previous => {
                          const active = (stage.sourceStageIds ?? []).includes(previous.id);
                          return (
                            <button
                              key={previous.id}
                              type="button"
                              onClick={() => toggleSourceStage(stage.id, previous.id)}
                              aria-pressed={active}
                              className={choiceButton + ' min-w-0 px-3 text-left [overflow-wrap:anywhere]'}
                            >
                              <span>{previous.name || (isEnglish ? 'Untitled stage' : '未命名赛段')}</span>
                            </button>
                          );
                        })}
                        {upstreamNames.length === 0 && (
                          <span className="text-xs leading-6 text-slate-400">
                            {isEnglish ? 'Not set: import a roster manually' : '未选择：自行导入名单'}
                          </span>
                        )}
                      </div>
                    )}
                    {upstreamNames.length > 0 && (
                      <span className="block text-xs text-slate-400 [overflow-wrap:anywhere]">
                        {isEnglish
                          ? `Advancers come from ${upstreamNames.join(', ')}`
                          : `晋级选手来自 ${upstreamNames.join('、')}`}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs text-slate-400">
                      {isEnglish ? 'Advancement path' : '晋级去向'}
                    </span>
                    <div className="text-sm [overflow-wrap:anywhere] leading-relaxed text-slate-400">
                      {downstreamNames.length > 0
                        ? downstreamNames.join(isEnglish ? ', ' : '、')
                        : (isEnglish ? 'No target stage yet' : '暂未指向任何赛段')}
                    </div>
                  </div>
                </div>
              </div>

              {/* 接收名单落位：从上游晋级的选手到达本赛段后怎么排 */}
              {upstreamStagesOf(stage, stages).length > 0 && (
                <div className="space-y-3 border-t border-slate-700/50 pt-4">
                  <span className="text-sm font-semibold text-slate-100">
                    {isEnglish ? 'Arrival arrangement' : '接收名单落位'}
                  </span>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {isEnglish
                      ? 'How advancers from earlier stages are arranged once they arrive here. First pick the order, then decide how players from the same group are handled.'
                      : '从上游赛段晋级的选手到达本赛段后怎么排：先决定「排成什么顺序」，再决定「同组的人怎么处理」。'}
                  </p>
                  {renderLandingControls(stage.id)}
                </div>
              )}

              {/* 赛段内规则：轮次局制、跨组配对与签表对位 */}
              {stage.kind !== 'custom' && (
              <div className="space-y-3 border-t border-slate-700/50 pt-4">
                <span className="text-sm font-semibold text-slate-100">
                  {isEnglish ? 'In-stage rules' : '赛段内规则'}
                </span>

                <details id={`round-rules-${stage.id}`} className="group">
                  <summary className="flex min-h-10 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 rounded-md py-1 text-sm text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400">
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-90" />
                    <span>{isEnglish ? 'Per-round match length' : '逐轮局数'}</span>
                    <span className="text-xs text-slate-400">
                      {stage.kind === 'double_elimination' && stage.graph
                        ? [
                          `${isEnglish ? 'Upper' : '胜者组'} ${getGraphLaneGameTypes(stage.graph, 'upper', stage.gameType).map(type => type.toUpperCase()).join('/')}`,
                          `${isEnglish ? 'Lower' : '败者组'} ${getGraphLaneGameTypes(stage.graph, 'lower', stage.gameType).map(type => type.toUpperCase()).join('/')}`,
                        ].join(' · ')
                        : Array.from({ length: effectiveRounds(stage) }, (_, i) =>
                          (stage.roundGameTypes[i] ?? stage.gameType).toUpperCase()
                        ).join(' / ')}
                    </span>
                  </summary>
                  <div className="mt-2 space-y-3">
                    {stage.kind === 'double_elimination' && stage.graph ? (
                      (['upper', 'lower'] as const).map(side => {
                        const laneTypes = getGraphLaneGameTypes(stage.graph!, side, stage.gameType);
                        const laneRounds = getGraphLaneRounds(stage.graph!, side).length;
                        return (
                          <div key={side} className="space-y-1">
                            <div className="text-xs font-medium text-slate-300">
                              {side === 'upper'
                                ? (isEnglish ? 'Winners bracket match length per round' : '胜者组每轮局数')
                                : (isEnglish ? 'Losers bracket match length per round' : '败者组每轮局数')}
                            </div>
                            {Array.from({ length: laneRounds }, (_, i) => i + 1).map(round => (
                              <div key={round} className="flex items-center gap-2">
                                <span className="w-20 shrink-0 text-xs text-slate-400">
                                  {side === 'upper'
                                    ? (isEnglish ? `Upper R${round}` : `胜者组第${round}轮`)
                                    : (isEnglish ? `Lower R${round}` : `败者组第${round}轮`)}
                                </span>
                                <div className="grid flex-1 grid-cols-4 gap-1">
                                  {GAME_TYPES.map(gameType => (
                                    <button
                                      key={gameType}
                                      type="button"
                                      onClick={() => {
                                        const next = [...laneTypes];
                                        next[round - 1] = gameType;
                                        updateStage(stage.id, {
                                          graph: applyGraphLaneRoundGameTypes(
                                            stage.graph!,
                                            side,
                                            next,
                                            stage.gameType,
                                          ),
                                        });
                                      }}
                                      aria-pressed={laneTypes[round - 1] === gameType}
                                      className={choiceButton + ' min-w-0 px-1'}
                                    >
                                      {gameType.toUpperCase()}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })
                    ) : (
                      Array.from({ length: effectiveRounds(stage) }, (_, i) => i + 1).map(round => (
                        <div key={round} className="flex items-center gap-2">
                          <span className="w-14 shrink-0 text-xs text-slate-400">
                            {isEnglish ? `Round ${round}` : `第${round}轮`}
                          </span>
                          <div className="grid flex-1 grid-cols-4 gap-1">
                            {GAME_TYPES.map(gameType => (
                              <button
                                key={gameType}
                                type="button"
                                onClick={() => {
                                  const next = [...stage.roundGameTypes];
                                  next[round - 1] = gameType;
                                  updateStage(stage.id, { roundGameTypes: next });
                                }}
                                aria-pressed={stage.roundGameTypes[round - 1] === gameType}
                                className={choiceButton + ' min-w-0 px-1'}
                              >
                                {gameType.toUpperCase()}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </details>

              </div>
              )}

              {laterStages.length > 0 && (
              <div className="space-y-3 border-t border-slate-700/50 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">
                    {isEnglish ? 'Advancement destinations' : '晋级去向'}
                  </span>
                  <span className="text-xs text-slate-400">
                    {isEnglish ? 'Who moves on, and where.' : '先决定谁能晋级，再决定晋级到哪。'}
                  </span>
                </div>

                {planSlots.length === 0 && !isRankPairsStage && (
                  <p className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs leading-relaxed text-amber-200/90">
                    {isEnglish
                      ? 'No destination configured yet — the downstream stage will receive nobody.'
                      : '还没有配置去向，下游赛段将收不到任何选手。'}
                  </p>
                )}
                {planSlots.length === 0 && isRankPairsStage && (
                  <p className="text-xs leading-relaxed text-slate-400">
                    {isEnglish
                      ? 'Nothing to configure here: the winner of each in-group pair advance to the downstream stage through its own arrival arrangement.'
                      : '这里不用配置：同组名次配对的胜者会按下游赛段的「接收名单落位」自动进入，不需要再写去向。'}
                  </p>
                )}

                {planSlots.map(slot => (
                  <div key={slot.id} className="space-y-2 border-l border-slate-700/70 pl-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="shrink-0 text-sm text-slate-400">
                        {isEnglish ? 'Goes to' : '晋级到'}
                      </span>
                      <select
                        value={slot.targetStageId}
                        onChange={event => setPlanSlotTarget(stage.id, slot.id, event.target.value)}
                        aria-label={isEnglish ? 'Destination stage' : '晋级目标赛段'}
                        className={fieldClass + ' flex-1'}
                        aria-invalid={!slot.targetStageId}
                      >
                        <option value="">{isEnglish ? 'Choose stage' : '选择赛段'}</option>
                        {laterStages.map(target => (
                          <option key={target.id} value={target.id}>
                            {target.name || (isEnglish ? 'Untitled stage' : '未命名赛段')}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removePlanSlot(stage.id, slot.id)}
                        aria-label={isEnglish ? 'Remove destination' : '删除这条去向'}
                        className={removeButton}
                      >
                        {isEnglish ? 'Remove' : '删除'}
                      </button>
                    </div>

                    {slot.targetStageId ? renderLandingSummary(slot.targetStageId) : null}

                    {slot.selectors.map((selector, selectorIndex) => {
                      const winsMode = selector.mode === 'wins';
                      // 淘汰赛按「淘汰轮次」，其它赛制（瑞士轮等）就是按胜场数。
                      const eliminationSource = stage.kind === 'single_elimination';
                      const edit = (patch: Partial<AdvanceSelector>) => updateSelector(stage.id, slot.id, selectorIndex, patch);
                      return (
                        <div
                          key={`${slot.id}-selector-${selectorIndex}`}
                          className="border-t border-slate-700/50 py-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-400">
                            {!selector.outcome && <>
                            <span>{isEnglish ? 'Pick' : '选人'}</span>
                            <div className="flex min-w-0 max-w-full flex-wrap gap-1">
                              <button
                                type="button"
                                onClick={() => updateSelector(stage.id, slot.id, selectorIndex, { mode: 'rank' })}
                                aria-pressed={!winsMode}
                                className={choiceButton + ' px-3'}
                              >
                                {isEnglish ? 'by rank' : '按名次'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelector(stage.id, slot.id, selectorIndex, {
                                    mode: 'wins',
                                    ...(selector.minWins === undefined && selector.maxWins === undefined
                                      ? { minWins: 1 }
                                      : {}),
                                  })
                                }
                                aria-pressed={winsMode}
                                className={choiceButton + ' px-3'}
                              >
                                {eliminationSource
                                  ? (isEnglish ? 'by round' : '按淘汰轮次')
                                  : (isEnglish ? 'by wins' : '按胜场')}
                              </button>
                            </div>

                            {winsMode ? (
                              <>
                                <span>{isEnglish ? 'wins' : '胜场'}</span>
                                <NumberField
                                  value={selector.minWins}
                                  allowEmpty
                                  min={0}
                                  max={20}
                                  placeholder={isEnglish ? 'any' : '不限'}
                                  onCommit={next => updateSelector(stage.id, slot.id, selectorIndex, { minWins: next })}
                                  ariaLabel={isEnglish ? 'Minimum wins' : '最低胜场'}
                                />
                                <span>-</span>
                                <NumberField
                                  value={selector.maxWins}
                                  allowEmpty
                                  min={0}
                                  max={20}
                                  placeholder={isEnglish ? 'any' : '不限'}
                                  onCommit={next => updateSelector(stage.id, slot.id, selectorIndex, { maxWins: next })}
                                  ariaLabel={isEnglish ? 'Maximum wins' : '最高胜场'}
                                />
                              </>
                            ) : (
                              <>
                                <span>{isEnglish ? 'rank' : '名次'}</span>
                                <NumberField
                                  value={selector.fromRank}
                                  min={1}
                                  max={64}
                                  onCommit={next => updateSelector(stage.id, slot.id, selectorIndex, { fromRank: next ?? 1 })}
                                  ariaLabel={isEnglish ? 'Starting rank' : '起始名次'}
                                />
                                <span>-</span>
                                <NumberField
                                  value={selector.toRank}
                                  min={1}
                                  max={64}
                                  onCommit={next => updateSelector(stage.id, slot.id, selectorIndex, { toRank: next ?? 1 })}
                                  ariaLabel={isEnglish ? 'Ending rank' : '结束名次'}
                                />
                              </>
                            )}
                            </>}

                            <span
                              title={isEnglish
                                ? 'Leave empty to take everyone who matches. Fill a number to cap the qualifiers at N, ordered by points and opponent win rate.'
                                : '留空表示符合条件的人全要；填数字则最多取 N 人（按积分与对手胜率排序），可用于固定晋级人数。'}
                            >
                              {isEnglish ? 'best' : '跨组取'}
                            </span>
                            <NumberField
                              value={selector.take}
                              allowEmpty
                              min={1}
                              max={64}
                              placeholder={isEnglish ? 'all' : '全部'}
                              onCommit={next => updateSelector(stage.id, slot.id, selectorIndex, { take: next })}
                              ariaLabel={isEnglish ? 'Take best N across groups' : '跨组取前几名'}
                            />
                            <button
                              type="button"
                              onClick={() => removeSelector(stage.id, slot.id, selectorIndex)}
                              aria-label={isEnglish ? 'Remove condition' : '删除这个条件'}
                              className={removeButton}
                            >
                              {isEnglish ? 'Remove' : '删除'}
                            </button>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                            <select className={fieldClass} value={selector.sourceGroupName ?? ''}
                              aria-label={isEnglish ? 'Source group' : '限定来源小组'} onChange={e => edit({ sourceGroupName: e.target.value || undefined })}>
                              <option value="">{isEnglish ? 'All groups' : '全部小组'}</option>
                              {getDraftGroupNames(stage).map(name => <option key={name}>{name}</option>)}
                            </select>
                            <OutcomeSelect graph={stage.graph} value={selector.outcome} en={isEnglish}
                              label={isEnglish ? 'Match result' : '指定场次胜败'} onChange={outcome => edit({ outcome })} />
                            {(['minWins', 'maxWins', 'minLosses', 'maxLosses', 'perGroup'] as const).map((field, i) => {
                              if (winsMode && !selector.outcome && i < 2) return null;
                              const label = (isEnglish ? ['Minimum wins', 'Maximum wins', 'Min losses', 'Max losses', 'Per group'] : ['最低胜场', '最高胜场', '最低负场', '最高负场', '每组上限'])[i];
                              return <label key={field}>{label} <NumberField value={selector[field]} allowEmpty
                                min={field === 'perGroup' ? 1 : 0} max={128} placeholder={isEnglish ? 'any' : '不限'}
                                ariaLabel={label} onCommit={value => edit({ [field]: value })} /></label>;
                            })}
                            <label><input type="checkbox" checked={!!selector.qualificationPlayoff}
                              onChange={e => edit({ qualificationPlayoff: e.target.checked })} /> {isEnglish ? 'Play off ties at the cut' : '同战绩跨线需加赛'}</label>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-400">
                            {winsMode
                              ? (eliminationSource
                                ? (isEnglish
                                  ? 'Counts match wins only: in single elimination, same-round losers tie on rank but differ on wins (0 = out in round 1).'
                                  : '只按赢下的场数选人：单败淘汰里同一轮出局的选手名次并列，但胜场不同（0 胜 = 首轮出局），按轮次选不会有并列歧义。')
                                : (isEnglish
                                  ? 'Counts match wins in this stage (e.g. 4-1 and above). Ties are ordered by points and opponent win rate. The number of qualifiers depends on results — use "best N" if you need a fixed count.'
                                  : '按本赛段的比赛胜场筛选（例如胜场 ≥ 4）；胜场相同的按积分与对手胜率排队。符合几人就晋级几人、人数不固定——需要固定人数时在「跨组取」填上限。'))
                              : (isEnglish
                                ? 'Ranks come from the group standings of this stage. In single elimination, same-round losers tie on rank — prefer the round mode there.'
                                : '按本赛段的小组排名选人。单败淘汰里同一轮出局的选手名次并列，这种情况建议改用「按淘汰轮次」。')}
                          </p>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => addSelector(stage.id, slot.id, stage)}
                      className={addButton}
                    >
                      {isEnglish ? 'Add condition' : '添加选人条件'}
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => addPlanSlot(stage.id, laterStages[0]?.id ?? '', stage.kind)}
                  className={addButton}
                >
                  {isEnglish ? 'Add destination' : '添加去向'}
                </button>

                <p className="text-xs leading-relaxed text-slate-400">
                  {isEnglish
                    ? 'Each condition is checked inside every source group. "Best N across groups" then keeps only the top N candidates (e.g. the best four 3rd places). A stage may point to several destinations. Arrangement (order and same-group handling) is set on the receiving stage under "Arrival arrangement".'
                    : '每个条件都会在来源赛段的每个小组里分别判定；「跨组取 N」再把所有小组的候选人按积分、胜场、胜率排一遍，只留前 N 名（例如 4 个小组只收最好的 4 个第三名）。同一赛段可以有多条去向。落位（排成什么顺序、同组怎么处理）在接收方赛段的「接收名单落位」里设置。'}
                </p>
              </div>
              )}
              </>)}
            </section>
            );
          })}

          <button
            type="button"
            onClick={addStage}
            className={addButton + ' w-full'}
          >
            <Plus className="size-4" />
            {isEnglish ? 'Add stage' : '添加赛段'}
          </button>

        </div>

        <aside className="min-w-0 space-y-4">
          {/* 规则检查：结构、赛段内规则、晋级规则与赛段关系一起体检 */}
          <section className="workspace-panel workspace-panel-primary space-y-3 rounded-xl p-4">
            <h2 className="workspace-panel-heading flex items-center gap-2">
              <ClipboardCheck aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              {isEnglish ? 'Rule check' : '规则检查'}
            </h2>
            <div aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {ruleErrors.length === 0 && ruleIssues.length === 0 && (
                <span className="text-sm text-emerald-400/80">
                  {isEnglish ? 'No problems found.' : '检查通过，可以开赛。'}
                </span>
              )}
              {ruleErrors.length > 0 && (
                <span className="text-sm text-rose-300">
                  {isEnglish
                    ? `${ruleErrors.length} blocking issue(s)`
                    : `${ruleErrors.length} 项必须修正`}
                </span>
              )}
              {ruleIssues.length - ruleErrors.length > 0 && (
                <span className="text-sm text-amber-300">
                  {isEnglish
                    ? `${ruleIssues.length - ruleErrors.length} warning(s)`
                    : `${ruleIssues.length - ruleErrors.length} 项提示`}
                </span>
              )}
            </div>
            {ruleIssues.length > 0 && (
              <ul className="space-y-1">
                {ruleIssues.map((issue, index) => (
                  <li
                    key={`${issue.stageId ?? 'global'}-${index}`}
                    className={`flex gap-2 text-sm leading-relaxed ${
                      issue.severity === 'error' ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    <span className="shrink-0">{issue.severity === 'error' ? '✕' : '!'}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {issue.stageName ? `${issue.stageName}：` : ''}
                      {issue.message}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 赛事流程图：箭头按选手的晋级方向绘制，一个赛段可以有多个下游 */}
          <section className="workspace-panel space-y-3 rounded-xl p-4">
            <h2 className="workspace-panel-heading flex items-center gap-2">
              <GitFork aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              {isEnglish ? 'Event flow' : '赛事流程图'}
            </h2>
            <p className="text-xs text-slate-400">
              {isEnglish ? 'Arrows show where players advance.' : '箭头表示选手的晋级方向。'}
            </p>
            <EventFlowDiagram
              stages={stages.map(stage => ({
                id: stage.id,
                name: stage.name,
                kind: stage.kind,
                sourceStageIds: stage.sourceStageIds,
                advancementRules: stage.advancementRules,
                advancementPlan: stage.advancementPlan,
                note: isEnglish ? `${stage.groupCount} groups` : `${stage.groupCount} 组`,
              }))}
              isEnglish={isEnglish}
              direction="vertical"
            />
          </section>
        </aside>
      </main>

      <footer className="sticky bottom-0 z-20 border-t border-slate-800/80 bg-[#101927] pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 sm:px-6">
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <Swords aria-hidden="true" className="size-4 shrink-0" />
            {isEnglish
              ? `${stages.length} stage(s) configured`
              : `已配置 ${stages.length} 个赛段`}
          </span>
          <div className="ml-auto flex max-w-full items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={secondaryButton}
            >
              {isEnglish ? 'Cancel' : '取消'}
            </button>
            <button
              type="button"
              onClick={startEvent}
              disabled={!canStartEvent || isReadOnly}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-gold-400 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-gold-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/60 disabled:cursor-not-allowed disabled:opacity-40 sm:px-4"
            >
              <Trophy aria-hidden="true" className="size-4 shrink-0" />
              {isEnglish ? 'Continue to setup' : '进入赛事设置'}
            </button>
          </div>
        </div>
      </footer>

      <ConfirmDialog
        isOpen={showReplaceConfirm}
        onClose={() => setShowReplaceConfirm(false)}
        title={isEnglish ? 'Replace current event?' : '替换当前赛事？'}
        message={
          isEnglish
            ? `Continuing replaces "${competition.name}" and its match history. This cannot be undone.`
            : `进入赛事设置会替换当前赛事「${competition.name}」及其比赛记录，且无法撤销。`
        }
        confirmText={isEnglish ? 'Replace and continue' : '替换并继续'}
        onConfirm={doStartEvent}
      />

      <Suspense fallback={null}>
        <HelpPage isOpen={showHelp} onClose={() => setShowHelp(false)} />
      </Suspense>
    </div>
  );
}
