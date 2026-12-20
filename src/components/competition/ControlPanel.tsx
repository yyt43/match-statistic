import { PlayoffPanel } from './PlayoffPanel';
import { lazy, Suspense, useState, useEffect, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguagePreference } from '../../i18n/context';
import { formatText } from '../../i18n/data';
import {
  Users, Play, RotateCcw, Settings, AlertTriangle, Trophy, Edit2,
  Undo2, Download, FileUp, History,
  ShieldCheck, Swords
} from 'lucide-react';
import { useTournamentStore, useCurrentGroup, useIsCurrentRoundComplete } from '../../store/useTournamentStore';
import { useShallow } from 'zustand/react/shallow';
import type { GameType, MatchGraph, PairingType, TiebreakRule, TiebreakTemplate, TournamentGroup } from '../../types';
import { exportCompetitionToFile } from '../../utils/export/fileStorage';
import { getSingleEliminationRounds } from '../../utils/swissPairing';
import {
  applyGraphLaneRoundGameTypes,
  applyGraphRoundGameTypes,
  createStandardDoubleGraph,
  getGraphLaneGameTypes,
  getGraphLaneRounds,
  getGraphRoundCount,
  getGraphRoundGameTypes,
  graphSizeForPlayers,
  validateGraph,
} from '../../utils/matchGraph';
import { isGraphBracketType } from '../../utils/graphBracketSetup';
import { validateRoster } from '../../utils/playerProfiles';
import {
  getDefaultTiebreakRules,
  getDefaultTiebreakTemplate,
  normalizeTiebreakRules,
} from '../../utils/tiebreak';
import { GraphEditor } from './GraphEditor';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { BackupManager } from '../data/BackupManager';
import { AuditLogManager } from '../data/AuditLogManager';
import { DropoutManager } from '../players/DropoutManager';
import { PlayerManagerList } from '../players/PlayerManager';
import { TiebreakSettings } from './TiebreakSettings';
import { resolveRoundUndoMode } from './roundUndoMode';
import { EliminationBracketConfirmModal } from './EliminationBracketConfirmModal';
import { CompetitionRulesSummary } from './CompetitionRulesSummary';
import { StageAdvancementPanel } from './StageAdvancementPanel';
import { FinalStandingsPanel } from './FinalStandingsPanel';
import { getCompetitionKind, getCurrentStageGroupIndices, getOrderedStages, getStageGroups } from '../../utils/multiStage';
import { getUnconfirmedUpstreamStageIds } from '../../utils/advancement';
import { isFinalRoundScored } from '../../store/competitionState';

const QuickScoreModal = lazy(() =>
  import('../matches/QuickScoreModal').then(module => ({ default: module.QuickScoreModal }))
);
const MatchResultImportModal = lazy(() =>
  import('../matches/MatchResultImportModal').then(module => ({ default: module.MatchResultImportModal }))
);
const RosterProfilePanel = lazy(() =>
  import('../players/RosterProfilePanel').then(module => ({ default: module.RosterProfilePanel }))
);
const StorageHealthModal = lazy(() =>
  import('../data/StorageHealthModal').then(module => ({ default: module.StorageHealthModal }))
);
const HistoryManager = lazy(() =>
  import('../data/HistoryManager').then(module => ({ default: module.HistoryManager }))
);

export type SetupSection = 'format' | 'players' | 'data';

interface ControlPanelProps {
  onShowConfirm: () => void;
  onShowConfirmAll?: () => void;
  setupLayout?: boolean;
  setupSection?: SetupSection;
  setupPreview?: ReactNode;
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

function renderStartConfirmGroup(group: TournamentGroup, isEnglish: boolean) {
  const roundTypes = fitRoundGameTypes(
    group.roundGameTypes,
    group.totalRounds,
    group.gameType
  );
  const willStart = group.status === 'setup' && group.players.length >= 2;
  const statusLabel = group.status === 'setup'
    ? willStart
      ? (isEnglish ? 'Will start' : '将开赛')
      : (isEnglish ? 'Needs at least 2 players' : '人数不足，无法开赛')
    : group.status === 'in_progress'
      ? (isEnglish ? 'Already started' : '已经开赛')
      : (isEnglish ? 'Completed' : '已完成');
  const uniformGameType = roundTypes.every(type => type === roundTypes[0]);
  const tiebreakLabel = group.tiebreakTemplate === 'standard_bo1'
    ? (isEnglish ? 'Standard BO1' : '标准 BO1')
    : group.tiebreakTemplate === 'custom'
      ? (isEnglish ? 'Custom' : '自定义')
      : (isEnglish ? 'Standard multi-game' : '标准多局');

  return (
    <div
      key={group.id}
      className={`rounded-lg p-3 ${
        willStart
          ? 'bg-slate-800/60'
          : 'bg-slate-900/30'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-100">{group.name}</span>
        <span className={`rounded px-2 py-1 text-[11px] ${
          willStart
            ? 'bg-slate-700/50 text-slate-200'
            : 'bg-slate-700/40 text-slate-400'
        }`}>
          {statusLabel}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <span className="text-slate-300">
          {group.players.length}{isEnglish ? ' players' : '人'}
        </span>
        <span className="text-slate-300">
          {group.graph ? (group.pairingType === 'custom' ? (isEnglish ? 'Custom' : '自定义对阵') : (isEnglish ? 'Double elimination' : '双败淘汰')) : group.pairingType === 'swiss'
            ? (isEnglish ? 'Swiss' : '瑞士轮')
            : (isEnglish ? 'Single elimination' : '单败淘汰')}
        </span>
        <span className="text-slate-300">
          {group.totalRounds}{isEnglish ? ' rounds' : '轮'}
        </span>
        <span className="text-slate-300">
          {group.graph ? [...new Set(group.graph.nodes.map(n => n.gameType.toUpperCase()))].join(' / ') : uniformGameType
            ? roundTypes[0]?.toUpperCase()
            : roundTypes.map(type => type.toUpperCase()).join(' / ')}
        </span>
        {group.pairingType === 'swiss' && (
          <span className="text-slate-300">
            {isEnglish ? 'Tiebreak: ' : '破分链：'}{tiebreakLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function ControlPanel({
  onShowConfirm,
  onShowConfirmAll,
  setupLayout = false,
  setupSection = 'format',
  setupPreview,
}: ControlPanelProps) {
  const currentGroup = useCurrentGroup();
  const isCurrentRoundComplete = useIsCurrentRoundComplete();
  const navigate = useNavigate();
  const { language, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const {
    competition,
    startAllGroups,
    confirmStartBracketsAndStartAll,
    generateNextRound,
    generateNextRoundAllGroups,
    undoLastRound,
    returnToPreviousRound,
    returnToSetup,
    confirmGroupFinish,
    undoGroupFinish,
    resetCompetition,
    updateCompetitionName,
    applyGroupConfiguration,
  } = useTournamentStore(useShallow(state => ({
    competition: state.competition,
    startAllGroups: state.startAllGroups,
    confirmStartBracketsAndStartAll: state.confirmStartBracketsAndStartAll,
    generateNextRound: state.generateNextRound,
    generateNextRoundAllGroups: state.generateNextRoundAllGroups,
    undoLastRound: state.undoLastRound,
    returnToPreviousRound: state.returnToPreviousRound,
    returnToSetup: state.returnToSetup,
    confirmGroupFinish: state.confirmGroupFinish,
    undoGroupFinish: state.undoGroupFinish,
    resetCompetition: state.resetCompetition,
    updateCompetitionName: state.updateCompetitionName,
    applyGroupConfiguration: state.applyGroupConfiguration,
  })));

  const competitionKind = getCompetitionKind(competition);
  const rulesTabLabel = competitionKind === 'poetry_cup_s3'
    ? (isEnglish ? 'S3 rules' : 'S3 规则说明')
    : competitionKind === 'multi_stage' || competitionKind === 'poetry_cup_s4'
      ? (isEnglish ? 'Rules' : '规则说明')
      : null;
  const setupPanelClass = (section: SetupSection) =>
    `workspace-panel min-w-0 rounded-xl p-4 xl:block ${setupSection === section ? 'block' : 'hidden'}`;
  const stageList = useMemo(() => getOrderedStages(competition), [competition]);
  const currentStage = useMemo(
    () => stageList.find(stage => stage.groupIds.includes(currentGroup.id)),
    [stageList, currentGroup.id],
  );
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showUndoConfirm, setShowUndoConfirm] = useState(false);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [showBackupManager, setShowBackupManager] = useState(false);
  const [showStorageHealth, setShowStorageHealth] = useState(false);
  const [showHistoryManager, setShowHistoryManager] = useState(false);
  const [showQuickScore, setShowQuickScore] = useState(false);
  const [showResultImport, setShowResultImport] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [nameInput, setNameInput] = useState(competition.name);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftPairingType, setDraftPairingType] = useState<PairingType>(currentGroup.pairingType);
  const [draftGameType, setDraftGameType] = useState<GameType>(currentGroup.gameType);
  const [draftGraph, setDraftGraph] = useState<MatchGraph | undefined>(currentGroup.graph);
  const [draftRoundGameTypes, setDraftRoundGameTypes] = useState<GameType[]>(() =>
    fitRoundGameTypes(currentGroup.roundGameTypes, currentGroup.totalRounds, currentGroup.gameType)
  );
  const [draftTiebreakTemplate, setDraftTiebreakTemplate] = useState<TiebreakTemplate>(
    currentGroup.tiebreakTemplate ?? getDefaultTiebreakTemplate(currentGroup.gameType)
  );
  const [draftTiebreakRules, setDraftTiebreakRules] = useState<TiebreakRule[]>(() =>
    normalizeTiebreakRules(currentGroup.tiebreakRules, currentGroup.gameType)
  );
  const [startConfirmTarget, setStartConfirmTarget] = useState<'single' | 'all' | null>(null);
  const [bracketConfirmIndices, setBracketConfirmIndices] = useState<number[] | null>(null);
  const [bracketConfirmAll, setBracketConfirmAll] = useState(false);
  // 数字输入框字符串缓冲（允许清空编辑中间态）
  const [playerCountInput, setPlayerCountInput] = useState<string>(String(currentGroup.players.length));
  const [totalRoundsInput, setTotalRoundsInput] = useState<string>(String(currentGroup.totalRounds));

  useEffect(() => {
    setNameInput(competition.name);
  }, [competition.name]);

  // 赛事被重置或替换时，清除赛事名编辑态，避免残留 stale state
  useEffect(() => {
    setIsEditingName(false);
  }, [competition.id]);

  // 同步当前小组配置到赛制草稿。
  useEffect(() => {
    setPlayerCountInput(String(currentGroup.players.length));
    setTotalRoundsInput(String(currentGroup.totalRounds));
    setDraftPairingType(currentGroup.pairingType);
    setDraftGameType(currentGroup.gameType);
    setDraftGraph(currentGroup.graph);
    setDraftRoundGameTypes(
      fitRoundGameTypes(currentGroup.roundGameTypes, currentGroup.totalRounds, currentGroup.gameType)
    );
    setDraftTiebreakTemplate(
      currentGroup.tiebreakTemplate ?? getDefaultTiebreakTemplate(currentGroup.gameType)
    );
    setDraftTiebreakRules(
      normalizeTiebreakRules(currentGroup.tiebreakRules, currentGroup.gameType)
    );
  }, [
    currentGroup.id,
    currentGroup.players.length,
    currentGroup.totalRounds,
    currentGroup.pairingType,
    currentGroup.gameType,
    currentGroup.graph,
    currentGroup.roundGameTypes,
    currentGroup.tiebreakTemplate,
    currentGroup.tiebreakRules,
  ]);

  useEffect(() => {
    const handleGenerateNext = () => {
      generateNextRound();
    };
    const handleGenerateNextAll = () => {
      generateNextRoundAllGroups();
    };
    window.addEventListener('generate-next-round', handleGenerateNext);
    window.addEventListener('generate-next-round-all', handleGenerateNextAll);
    return () => {
      window.removeEventListener('generate-next-round', handleGenerateNext);
      window.removeEventListener('generate-next-round-all', handleGenerateNextAll);
    };
  }, [generateNextRound, generateNextRoundAllGroups]);

  const isSetup = currentGroup.status === 'setup';
  const isInProgress = currentGroup.status === 'in_progress';
  const isCompleted = currentGroup.status === 'completed';
  // 最后一轮录满后不再自动结束，这里给用户一个显式的确认入口。
  const finishScopeGroups = useMemo(() => {
    const indices = getCurrentStageGroupIndices(competition) ?? [competition.currentGroupIndex];
    return indices.map(index => competition.groups[index]).filter(Boolean);
  }, [competition]);
  const canConfirmFinish = finishScopeGroups.length > 0
    && finishScopeGroups.every(group => group.status === 'completed' || isFinalRoundScored(group));
  const roundUndoMode = resolveRoundUndoMode(currentGroup.currentRound, currentGroup.matches);
  // 底部录分入口只看当前小组：后续赛段还没开赛时不应出现录入按钮。
  const currentGroupHasRound = currentGroup.currentRound > 0;
  const draftPlayerCount = Math.max(
    2,
    Math.min(200, parseInt(playerCountInput, 10) || currentGroup.players.length)
  );
  const draftRounds = Math.max(
    1,
    Math.min(20, parseInt(totalRoundsInput, 10) || currentGroup.totalRounds)
  );
  const draftEffectiveRounds = draftPairingType === 'single_elimination'
    ? getSingleEliminationRounds(draftPlayerCount)
    : draftPairingType === 'double_elimination' && draftGraph
      ? getGraphRoundCount(draftGraph)
      : draftRounds;
  const normalizedDraftRoundGameTypes = fitRoundGameTypes(
    draftRoundGameTypes,
    draftEffectiveRounds,
    draftGameType
  );
  const rosterValidation = useMemo(() => validateRoster(competition), [competition]);
  const customGraphIssues = draftPairingType === 'custom' && draftGraph
    ? validateGraph(draftGraph)
    : [];
  useEffect(() => {
    if (!draftGraph) return;
    if (draftPairingType === 'double_elimination' && draftGraph.size !== graphSizeForPlayers(draftPlayerCount)) {
      const nextGraph = createStandardDoubleGraph(draftPlayerCount, draftGameType, draftGraph);
      setDraftGraph(nextGraph);
      setDraftRoundGameTypes(getGraphRoundGameTypes(nextGraph, draftGameType));
    } else if (draftPairingType === 'custom' && draftGraph.nodes.length === 0 && draftGraph.size !== draftPlayerCount) {
      setDraftGraph({ ...draftGraph, size: draftPlayerCount });
    }
  }, [draftPairingType, draftPlayerCount, draftGameType, draftGraph]);
  // 开赛弹窗只列当前赛段的小组：其它赛段（例如还没打到的突围赛/淘汰赛）不应出现在这里。
  const startScopeGroups = useMemo(() => (
    stageList.length > 0
      ? (currentStage ? getStageGroups(competition, currentStage) : [])
      : competition.groups
  ), [stageList.length, currentStage, competition]);
  const groupsForStart = useMemo(
    () => (startConfirmTarget === 'all' ? startScopeGroups : [currentGroup]),
    [startConfirmTarget, startScopeGroups, currentGroup],
  );
  const startableGroupCount = startScopeGroups.filter(group =>
    group.status === 'setup' && group.players.length >= 2
  ).length;
  const startScopeBracketIndices = competition.groups
    .map((group, index) => ({ group, index }))
    .filter(({ group, index }) =>
      startScopeGroups.some(item => item.id === group.id)
      && index >= 0
      && (group.pairingType === 'single_elimination' || isGraphBracketType(group.pairingType))
      && group.status === 'setup'
      && group.players.length >= 2
    )
    .map(({ index }) => index);

  const startConfirmRows = useMemo(
    () => groupsForStart.map(group => renderStartConfirmGroup(group, isEnglish)),
    [groupsForStart, isEnglish],
  );

  const handleDraftGameTypeChange = (gameType: GameType) => {
    setDraftGameType(gameType);
    setDraftRoundGameTypes(new Array(draftEffectiveRounds).fill(gameType));
    if (draftPairingType === 'double_elimination') {
      setDraftGraph(graph => graph ? { ...graph, nodes: graph.nodes.map(node => ({ ...node, gameType })) } : graph);
    }
    if (draftTiebreakTemplate === 'custom') {
      setDraftTiebreakRules(current => normalizeTiebreakRules(current, gameType));
    } else {
      setDraftTiebreakTemplate(getDefaultTiebreakTemplate(gameType));
      setDraftTiebreakRules(getDefaultTiebreakRules(gameType));
    }
  };

  const handleDraftRoundGameTypeChange = (round: number, gameType: GameType) => {
    const next = [...normalizedDraftRoundGameTypes];
    next[round - 1] = gameType;
    setDraftRoundGameTypes(next);
    if (draftPairingType === 'double_elimination') {
      setDraftGraph(graph => graph ? applyGraphRoundGameTypes(graph, next, draftGameType) : graph);
    }
  };

  const handleDraftLaneGameTypeChange = (
    side: 'upper' | 'lower',
    laneRound: number,
    gameType: GameType,
  ) => {
    if (!draftGraph) return;
    const current = getGraphLaneGameTypes(draftGraph, side, draftGameType);
    const next = [...current];
    next[laneRound - 1] = gameType;
    const nextGraph = applyGraphLaneRoundGameTypes(draftGraph, side, next, draftGameType);
    setDraftGraph(nextGraph);
    setDraftRoundGameTypes(getGraphRoundGameTypes(nextGraph, draftGameType));
  };

  const handleDraftGraphChange = (nextGraph: MatchGraph) => {
    setDraftGraph(nextGraph);
    if (draftPairingType === 'double_elimination') {
      setDraftRoundGameTypes(getGraphRoundGameTypes(nextGraph, draftGameType));
    }
  };

  const applyDraftConfiguration = (target: 'current' | 'all') => {
    applyGroupConfiguration(
      {
        playerCount: draftPlayerCount,
        rounds: draftRounds,
        gameType: draftGameType,
        pairingType: draftPairingType,
        roundGameTypes: normalizedDraftRoundGameTypes,
        tiebreakTemplate: draftTiebreakTemplate,
        tiebreakRules: draftTiebreakRules,
        graph: draftGraph,
      },
      target
    );
  };

  const systemTools = useMemo(() => (
    <div className="space-y-2 border-t border-slate-700/40 pt-3">
      <h3 className="text-xs font-medium text-slate-400">{isEnglish ? 'System tools' : '系统工具'}</h3>
      <div className="grid grid-cols-2 gap-2">
      <button
        onClick={() => setShowStorageHealth(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-md min-h-9 bg-slate-800/50 px-2 py-2 text-xs text-slate-300 transition-colors hover:bg-slate-700/70 hover:text-white"
      >
        <ShieldCheck className="w-3.5 h-3.5" />
        {isEnglish ? 'Storage health' : '存储体检'}
      </button>
      <button
        onClick={() => setShowBackupManager(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-md min-h-9 bg-slate-800/50 px-2 py-2 text-xs text-slate-300 transition-colors hover:bg-slate-700/70 hover:text-white"
      >
        <History className="w-3.5 h-3.5" />
        {isEnglish ? 'Backup manager' : '备份管理'}
      </button>
      <button
        onClick={() => setShowAuditLog(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-md min-h-9 bg-slate-800/50 px-2 py-2 text-xs text-slate-300 transition-colors hover:bg-slate-700/70 hover:text-white"
      >
        <History className="w-3.5 h-3.5" />
        {t.auditLog}
      </button>
      <button
        onClick={() => setShowHistoryManager(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-md min-h-9 bg-slate-800/50 px-2 py-2 text-xs text-slate-300 transition-colors hover:bg-slate-700/70 hover:text-white"
      >
        <History className="w-3.5 h-3.5" />
        {isEnglish ? 'Operation history' : '操作历史'}
      </button>
      <button
        onClick={() => setShowResetConfirm(true)}
        className="col-span-2 flex w-full items-center justify-center gap-1.5 rounded-md min-h-9 px-2 py-2 text-xs text-rose-300 transition-colors hover:bg-rose-500/10 hover:text-rose-200"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {isEnglish ? 'Reset tournament' : '重置比赛'}
      </button>
      </div>
    </div>
  ), [isEnglish, t.auditLog]);

  // 开赛入口：开赛设置页与运行页都要能用（多阶段赛事的后续赛段在运行页里开赛）。
  const pendingUpstreamNames = (currentGroup.stageId
    ? getUnconfirmedUpstreamStageIds(competition, currentGroup.stageId)
    : []
  )
    .map(stageId => stageList.find(stage => stage.id === stageId)?.name)
    .filter((name): name is string => Boolean(name));
  const canStartCurrentStage = rosterValidation.valid && pendingUpstreamNames.length === 0;
  const startEventSection = isSetup && currentGroup.players.length >= 2
    ? (
      <section className="space-y-2 border-t border-slate-700/40 pt-4">
        <div className="text-xs font-medium text-slate-300">
          {isEnglish ? 'Start event' : '开始比赛'}
        </div>
        {pendingUpstreamNames.length > 0 && (
          <div className="rounded-md bg-slate-800/70 p-2 text-xs leading-relaxed text-slate-300">
            {isEnglish
              ? `Waiting for ${pendingUpstreamNames.join(', ')} to confirm its advancers.`
              : `等待${pendingUpstreamNames.join('、')}确认晋级后才能开赛。`}
          </div>
        )}
        {!rosterValidation.valid && (
          <div className="rounded-md bg-rose-950/30 p-2 text-xs leading-relaxed text-rose-200">
            {isEnglish
              ? `${rosterValidation.issues.length} roster issues must be resolved before starting.`
              : `还有 ${rosterValidation.issues.length} 项选手档案异常，处理后才能开赛。`}
          </div>
        )}
        <button
          onClick={() => {
            setStartConfirmTarget('all');
          }}
          disabled={!canStartCurrentStage}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-gold-400 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-gold-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
          {isEnglish ? 'Start all groups' : '全部小组同时开赛'}
        </button>
      </section>
    )
    : null;

  const competitionDataContent = (
    <div className="space-y-4">
      <section className="space-y-3">
        {/* 设置布局下由分区标题标识赛事数据。 */}
        {!setupLayout && (
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Settings className="h-3.5 w-3.5 workspace-panel-icon" />
            {isEnglish ? 'Start preparation' : '开赛准备'}
          </div>
        )}

        {isEditingName ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label={isEnglish ? 'Tournament name' : '赛事名称'}
              value={nameInput}
              onChange={e => setNameInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  updateCompetitionName(nameInput);
                  setIsEditingName(false);
                }
                if (e.key === 'Escape') setIsEditingName(false);
              }}
              autoFocus
              className="min-w-0 flex-1 rounded-lg border border-slate-500/60 bg-slate-700 px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-slate-400"
            />
            <button
              onClick={() => { updateCompetitionName(nameInput); setIsEditingName(false); }}
              className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-600"
            >
              {isEnglish ? 'Save' : '保存'}
            </button>
          </div>
        ) : (
          <button
            onClick={() => setIsEditingName(true)}
            className="flex w-full items-center justify-between rounded-lg bg-slate-800/50 px-3 py-2.5 text-left text-sm text-slate-200 transition-colors hover:bg-slate-700/50"
          >
            <span className="min-w-0 truncate font-medium text-slate-100" title={competition.name}>{competition.name}</span>
            <Edit2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>
        )}
      </section>

      {isSetup && (
        <section className="border-t border-slate-700/40 pt-4">
          <Suspense fallback={null}>
            <RosterProfilePanel />
          </Suspense>
        </section>
      )}

      {startEventSection}

      {setupPreview}
      {systemTools}
    </div>
  );

  return (
    <div className={setupLayout ? 'min-w-0' : 'workspace-panel min-w-0 rounded-xl'}>
      {/* 赛事名称 */}
      {!setupLayout && (
      <header className="space-y-3 px-4 pt-4">
        <h2 className="workspace-panel-heading flex items-center gap-2">
          <Settings aria-hidden="true" className="workspace-panel-icon size-4 shrink-0" />
          {isEnglish ? 'Tournament settings' : '赛事设置'}
        </h2>

        {isEditingName ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label={isEnglish ? 'Tournament name' : '赛事名称'}
              value={nameInput}
              onChange={e => setNameInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  updateCompetitionName(nameInput);
                  setIsEditingName(false);
                }
                if (e.key === 'Escape') setIsEditingName(false);
              }}
              autoFocus
              className="min-w-0 flex-1 px-3 py-1.5 bg-slate-700 border border-slate-500/60 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-slate-400"
            />
            <button
              onClick={() => { updateCompetitionName(nameInput); setIsEditingName(false); }}
              className="px-3 py-2 rounded-lg bg-slate-700 text-slate-100 hover:bg-slate-600 text-xs font-medium"
            >
              {isEnglish ? 'Save' : '保存'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsEditingName(true)}
            className="flex w-full items-center justify-between rounded-lg bg-slate-800/50 px-3 py-2.5 text-left text-sm text-slate-200 cursor-pointer hover:bg-slate-700/50 transition-colors"
          >
            <span className="min-w-0 truncate font-medium text-slate-100" title={competition.name}>{competition.name}</span>
            <Edit2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          </button>
        )}

        {/* 文件操作 */}
        <div className="flex gap-2">
          <button
            onClick={() => exportCompetitionToFile(competition)}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800/60 text-slate-200 hover:bg-slate-700/80 hover:text-white transition-colors text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            {isEnglish ? 'Export tournament data' : '导出比赛数据'}
          </button>
        </div>
      </header>
      )}

      {!setupLayout && isSetup && (
        <div className="mt-4 px-4">
          <Suspense fallback={null}>
            <RosterProfilePanel />
          </Suspense>
        </div>
      )}

      <div className={setupLayout ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]' : 'space-y-4 p-4'}>
        {isSetup && (
          <section
            id={setupLayout ? 'workspace-format' : undefined}
            aria-labelledby={setupLayout ? 'workspace-format-heading' : undefined}
            className={setupLayout ? setupPanelClass('format') : 'space-y-3'}
          >
            {setupLayout && (
              <h2 id="workspace-format-heading" className="workspace-panel-heading mb-4 flex items-center gap-2">
                {rulesTabLabel
                  ? <ShieldCheck aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
                  : <Settings aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />}
                {rulesTabLabel ?? (isEnglish ? 'Format' : '赛制管理')}
              </h2>
            )}
            {rulesTabLabel ? <CompetitionRulesSummary /> : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300">{isEnglish ? 'Pairing type' : '配对方式'}</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setDraftPairingType('swiss')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftPairingType === 'swiss'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      {isEnglish ? 'Swiss' : '瑞士轮'}
                    </button>
                    <button
                      onClick={() => setDraftPairingType('single_elimination')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftPairingType === 'single_elimination'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      {isEnglish ? 'Single elimination' : '单败淘汰'}
                    </button>
                    {(['double_elimination', 'custom'] as PairingType[]).map(type => (
                      <button
                        key={type}
                        onClick={() => {
                          if (type === draftPairingType) return;
                          const priorGraph = draftGraph;
                          setDraftPairingType(type);
                          const nextGraph = type === 'double_elimination'
                            ? createStandardDoubleGraph(draftPlayerCount, draftGameType)
                            : draftPairingType === 'double_elimination' && priorGraph
                              ? priorGraph
                              : { size: draftPlayerCount, nodes: [], finalMode: 'single' as const };
                          setDraftGraph(nextGraph);
                          if (type === 'double_elimination') {
                            setDraftRoundGameTypes(
                              new Array(getGraphRoundCount(nextGraph)).fill(draftGameType)
                            );
                          }
                        }}
                        className={`py-2 rounded-lg text-xs font-medium transition-colors ${draftPairingType === type ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'}`}
                      >
                        {type === 'double_elimination' ? (isEnglish ? 'Double elimination' : '双败淘汰') : (isEnglish ? 'Custom bracket' : '自定义签表')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300">{draftPairingType === 'custom'
                    ? (isEnglish ? 'Default length for added matches' : '新增场次默认局数')
                    : (isEnglish ? 'Match length' : '比赛局数')}</label>
                  <div className="grid grid-cols-4 gap-2">
                    <button
                      onClick={() => handleDraftGameTypeChange('bo1')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftGameType === 'bo1'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      BO1
                    </button>
                    <button
                      onClick={() => handleDraftGameTypeChange('bo3')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftGameType === 'bo3'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      BO3
                    </button>
                    <button
                      onClick={() => handleDraftGameTypeChange('bo5')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftGameType === 'bo5'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      BO5
                    </button>
                    <button
                      onClick={() => handleDraftGameTypeChange('bo7')}
                      className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                        draftGameType === 'bo7'
                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      BO7
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300">{t.setPlayerCount}</label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range" min="2" max="100"
                      value={draftPlayerCount}
                      onChange={e => setPlayerCountInput(e.target.value)}
                      className="min-w-0 flex-1 accent-slate-400"
                    />
                    <input
                      type="text" inputMode="numeric" pattern="[0-9]*"
                      value={playerCountInput}
                      onChange={e => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setPlayerCountInput('');
                          return;
                        }
                        if (!/^\d+$/.test(raw)) return;
                        const num = parseInt(raw, 10);
                        if (isNaN(num)) return;
                        const v = Math.max(2, Math.min(100, num));
                        setPlayerCountInput(String(v));
                      }}
                      onBlur={() => {
                        const num = parseInt(playerCountInput, 10);
                        if (isNaN(num) || num < 2) {
                          setPlayerCountInput(String(currentGroup.players.length));
                        } else {
                          setPlayerCountInput(String(Math.max(2, Math.min(100, num))));
                        }
                      }}
                      className="w-14 px-2 py-1.5 bg-slate-800/50 border border-slate-700/50 rounded-lg text-center tabular-nums text-slate-100 font-semibold text-sm focus:outline-none focus:border-slate-400"
                    />
                  </div>
                </div>

                {draftPairingType !== 'single_elimination' && draftPairingType !== 'double_elimination' ? (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-300">{isEnglish ? 'Set rounds' : '设置轮次'}</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="range" min="1" max="20"
                        value={draftRounds}
                        onChange={e => setTotalRoundsInput(e.target.value)}
                        className="min-w-0 flex-1 accent-slate-400"
                      />
                      <input
                        type="text" inputMode="numeric" pattern="[0-9]*"
                        value={totalRoundsInput}
                        disabled={currentGroup.status !== 'setup'}
                        onChange={e => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setTotalRoundsInput('');
                            return;
                          }
                          if (!/^\d+$/.test(raw)) return;
                          const num = parseInt(raw, 10);
                          if (isNaN(num)) return;
                          const v = Math.max(1, Math.min(20, num));
                          setTotalRoundsInput(String(v));
                        }}
                        onBlur={() => {
                          const num = parseInt(totalRoundsInput, 10);
                          if (isNaN(num) || num < 1) {
                            setTotalRoundsInput(String(currentGroup.totalRounds));
                          } else {
                            setTotalRoundsInput(String(Math.max(1, Math.min(20, num))));
                          }
                        }}
                        className="w-14 px-2 py-1.5 bg-slate-800/50 border border-slate-700/50 rounded-lg text-center tabular-nums text-slate-100 font-semibold text-sm focus:outline-none focus:border-slate-400 disabled:opacity-30 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-300">{isEnglish ? 'Rounds (auto-calculated)' : '轮次（自动计算）'}</label>
                    <div className="px-3 py-2 bg-slate-800/30 rounded-lg text-sm text-slate-400">
                      {isEnglish
                        ? draftPairingType === 'double_elimination'
                          ? `Total ${draftEffectiveRounds} rounds (calculated from the double-elimination bracket)`
                          : `Total ${draftEffectiveRounds} rounds (auto-calculated from ${draftPlayerCount} players)`
                        : (
                          <>
                            共 <span className="tabular-nums text-slate-100 font-semibold">{draftEffectiveRounds}</span>
                            {' '}轮（{draftPairingType === 'double_elimination' ? '根据双败签表结构计算' : `根据 ${draftPlayerCount} 人自动计算`}）
                          </>
                        )}
                    </div>
                  </div>
                )}

                {draftPairingType === 'single_elimination' && (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-300">{isEnglish ? 'Match length per round' : '每轮比赛局数'}</label>
                    <div className="space-y-1.5">
                      {Array.from({ length: draftEffectiveRounds }, (_, i) => i + 1).map(round => (
                        <div key={round} className="flex items-center gap-2">
                          <span className="w-12 shrink-0 text-xs text-slate-300">{isEnglish ? `Round ${round}` : `第${round}轮`}</span>
                          <div className="min-w-0 flex-1 grid grid-cols-4 gap-1.5">
                            {(['bo1', 'bo3', 'bo5', 'bo7'] as GameType[]).map(gt => (
                              <button
                                key={gt}
                                onClick={() => handleDraftRoundGameTypeChange(round, gt)}
                                className={`py-1.5 rounded text-[11px] font-medium transition-colors ${
                                  normalizedDraftRoundGameTypes[round - 1] === gt
                                    ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                                    : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                                }`}
                              >
                                {gt.toUpperCase()}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {draftPairingType === 'double_elimination' && draftGraph && (
                  <div className="space-y-3">
                    {(['upper', 'lower'] as const).map(side => {
                      const laneRoundCount = getGraphLaneRounds(draftGraph, side).length;
                      const laneTypes = getGraphLaneGameTypes(draftGraph, side, draftGameType);
                      return (
                        <div key={side} className="space-y-2">
                          <label className="text-xs font-medium text-slate-300">
                            {side === 'upper'
                              ? (isEnglish ? 'Winners bracket match length per round' : '胜者组每轮比赛局数')
                              : (isEnglish ? 'Losers bracket match length per round' : '败者组每轮比赛局数')}
                          </label>
                          <div className="space-y-1.5">
                            {Array.from({ length: laneRoundCount }, (_, index) => index + 1).map(round => (
                              <div key={round} className="flex items-center gap-2">
                                <span className="w-20 shrink-0 text-xs text-slate-300">
                                  {side === 'upper'
                                    ? (isEnglish ? `Upper R${round}` : `胜者组第${round}轮`)
                                    : (isEnglish ? `Lower R${round}` : `败者组第${round}轮`)}
                                </span>
                                <div className="min-w-0 flex-1 grid grid-cols-4 gap-1.5">
                                  {(['bo1', 'bo3', 'bo5', 'bo7'] as GameType[]).map(gt => (
                                    <button
                                      key={gt}
                                      onClick={() => handleDraftLaneGameTypeChange(side, round, gt)}
                                      aria-pressed={laneTypes[round - 1] === gt}
                                      className={`py-1.5 rounded text-[11px] font-medium transition-colors ${
                                        laneTypes[round - 1] === gt
                                          ? 'bg-slate-700 text-white ring-1 ring-inset ring-slate-500/60'
                                          : 'bg-slate-800/60 text-slate-300 hover:bg-slate-700/80'
                                      }`}
                                    >
                                      {gt.toUpperCase()}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {draftPairingType === 'swiss' && (
                  <TiebreakSettings
                    gameType={draftGameType}
                    template={draftTiebreakTemplate}
                    rules={draftTiebreakRules}
                    onChange={(template, rules) => {
                      setDraftTiebreakTemplate(template);
                      setDraftTiebreakRules(rules);
                    }}
                  />
                )}

                {draftPairingType === 'double_elimination' && draftGraph && (
                  <div className="space-y-2 border-t border-slate-700/40 pt-4">
                    <div className="text-xs font-medium text-slate-300">
                      {isEnglish ? 'Double-elimination final rules' : '双败总决赛规则'}
                    </div>
                    <GraphEditor
                      graph={draftGraph}
                      onChange={handleDraftGraphChange}
                      en={isEnglish}
                      gameType={draftGameType}
                      mode="double"
                    />
                  </div>
                )}

                {draftPairingType === 'custom' && draftGraph && (
                  <details className="border-t border-slate-700/40 pt-4" open={draftPairingType === 'custom'}>
                    <summary className="cursor-pointer text-xs font-medium text-slate-200">
                      {isEnglish ? 'Advanced bracket editor' : '高级签表编辑器'}
                    </summary>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">
                      {isEnglish
                        ? 'Edit match sources, rounds, match lengths, and placements for the custom bracket.'
                        : '自由编辑自定义签表的场次来源、轮次、局制和名次。'}
                    </p>
                    <div className="mt-3">
                      <GraphEditor
                        graph={draftGraph}
                        onChange={handleDraftGraphChange}
                        en={isEnglish}
                        gameType={draftGameType}
                        mode="custom"
                      />
                    </div>
                  </details>
                )}
                {customGraphIssues.length > 0 && (
                  <p role="alert" className="text-xs text-rose-300">
                    {isEnglish ? 'Complete a valid custom bracket before applying this format.' : '请先完成有效的自定义签表，再应用此赛制。'}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 border-t border-slate-700/40 pt-4">
                  <button
                    onClick={() => applyDraftConfiguration('current')}
                    disabled={customGraphIssues.length > 0}
                    className="rounded-lg bg-slate-700 px-3 py-2.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-600"
                  >
                    {isEnglish ? 'Apply to this group' : '适用于本小组'}
                  </button>
                  <button
                    onClick={() => applyDraftConfiguration('all')}
                    disabled={customGraphIssues.length > 0}
                    className="rounded-lg bg-slate-800/60 px-3 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    {isEnglish ? 'Apply to all groups' : '适用于全部小组'}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {isSetup && (
          <section
            id={setupLayout ? 'workspace-players' : undefined}
            aria-labelledby={setupLayout ? 'workspace-players-heading' : undefined}
            data-testid="player-management-scroll"
            className={setupLayout ? setupPanelClass('players') : undefined}
          >
            {setupLayout && (
              <h2 id="workspace-players-heading" className="workspace-panel-heading mb-4 flex items-center gap-2">
                <Users aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
                {isEnglish ? 'Players' : '选手管理'}
              </h2>
            )}
            <PlayerManagerList />
          </section>
        )}

        {setupLayout && (
          <section id="workspace-data" aria-labelledby="workspace-data-heading" className={setupPanelClass('data')}>
            <h2 id="workspace-data-heading" className="workspace-panel-heading mb-4 flex items-center gap-2">
              <History aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              {isEnglish ? 'Start preparation' : '开赛准备'}
            </h2>
            {competitionDataContent}
          </section>
        )}

        {/* 比赛控制 */}
        {!setupLayout && (
          <div className="space-y-3">
          {isInProgress && !currentGroup.graph && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                <span className="font-semibold text-gold-400">
                  {isEnglish ? `Round ${currentGroup.currentRound}/${currentGroup.totalRounds}` : `第 ${currentGroup.currentRound}/${currentGroup.totalRounds} 轮`}
                </span>
                <span className="text-slate-100 font-semibold tabular-nums">
                  {currentGroup.matches.filter(m => m.round === currentGroup.currentRound && m.result !== 'pending').length} / {currentGroup.matches.filter(m => m.round === currentGroup.currentRound).length} {isEnglish ? 'matches complete' : '场完成'}
                </span>
              </div>

              {roundUndoMode !== 'none' && (
                <button
                  onClick={() => setShowUndoConfirm(true)}
                  className="flex min-h-9 w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
                  title={roundUndoMode === 'clear-results'
                    ? (isEnglish
                        ? 'Clear this round results and keep the pairings for re-entry.'
                        : '清除本轮赛果并保留对阵，便于重新录入。')
                    : roundUndoMode === 'return-previous'
                      ? (isEnglish
                          ? 'No result has been entered in this round; remove its pairings and return to the previous round.'
                          : '本轮尚未录入赛果，将删除本轮对阵并退回上一轮。')
                      : (isEnglish
                          ? 'No result has been entered in round one; return to the pre-start setup.'
                          : '第一轮尚未录入赛果，将返回开赛前设置。')}
                >
                  <Undo2 aria-hidden="true" className="size-4 shrink-0" />
                  {roundUndoMode === 'clear-results'
                    ? (isEnglish
                        ? `Clear round ${currentGroup.currentRound} results`
                        : `撤回第${currentGroup.currentRound}轮赛果`)
                    : roundUndoMode === 'return-previous'
                      ? (isEnglish
                          ? `Return to round ${currentGroup.currentRound - 1}`
                          : `撤回至第${currentGroup.currentRound - 1}轮`)
                      : (isEnglish ? 'Return to setup' : '撤回至开赛设置')}
                </button>
              )}

              {!isCurrentRoundComplete && currentGroup.currentRound > 0 && (
                <div className="text-xs leading-relaxed text-slate-300 bg-slate-800/60 rounded-lg py-2.5 px-3">
                  <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                  {isEnglish ? 'Please finish all matches in the current round first.' : '请先完成当前轮所有比赛'}
                </div>
              )}

              {canConfirmFinish && (
                <>
                  <div className="text-xs text-slate-300 bg-slate-800/60 rounded-lg py-2.5 px-3 leading-relaxed">
                    <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    {t.finishReadyHint}
                  </div>
                  <button
                    onClick={() => setShowFinishConfirm(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg min-h-10 bg-gold-400 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-gold-500"
                  >
                    <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
                    {t.confirmFinishNow}
                  </button>
                </>
              )}
            </div>
          )}

          <DropoutManager />
          {startEventSection}
          <StageAdvancementPanel />
          <FinalStandingsPanel />

          {isCompleted && !currentGroup.graph && (
            <div className="text-center py-3">
              <Trophy className="w-6 h-6 workspace-panel-icon mx-auto mb-1.5" />
              <p className="text-slate-100 font-semibold text-sm">{t.matchEnded}</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {formatText(t.matchEndedRounds, { rounds: currentGroup.totalRounds })}
              </p>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed">{t.undoFinishHint}</p>
              <button
                onClick={() => undoGroupFinish()}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg min-h-9 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
              >
                <Undo2 aria-hidden="true" className="size-4 shrink-0" />
                {t.undoFinishTournament}
              </button>
              {currentGroup.pairingType === 'swiss' && <PlayoffPanel key={currentGroup.id} />}
            </div>
          )}

          {systemTools}
          </div>
        )}
      </div>

      {/* 比赛操作：录分、导入结果和生成下一轮 */}
      {!currentGroup.graph && (
        (currentGroupHasRound && !isCompleted)
        || (isInProgress && isCurrentRoundComplete && !isFinalRoundScored(currentGroup) && currentGroup.currentRound < currentGroup.totalRounds)
      ) && (
        <div className="space-y-2 px-4 pb-4">
          {currentGroupHasRound && !isCompleted && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setShowQuickScore(true)}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white"
              >
                <Swords aria-hidden="true" className="size-4 shrink-0" />
                {isEnglish ? 'Quick score entry' : '快速录分'}
              </button>
              <button
                onClick={() => setShowResultImport(true)}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white"
              >
                <FileUp aria-hidden="true" className="size-4 shrink-0" />
                {isEnglish ? 'Import results' : '导入赛果'}
              </button>
            </div>
          )}

          {isInProgress && isCurrentRoundComplete && !isFinalRoundScored(currentGroup) && currentGroup.currentRound < currentGroup.totalRounds && (
            <>
              <button
                onClick={onShowConfirm}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-gold-400 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-gold-500"
              >
                <Play aria-hidden="true" className="size-4 shrink-0" />
                {t.generateNextRound}
              </button>
              {startScopeGroups.length > 1 && startScopeGroups.some(group => {
                if (group.status !== 'in_progress') return false;
                if (group.currentRound >= group.totalRounds) return false;
                const matches = group.matches.filter(match => match.round === group.currentRound);
                return matches.length > 0 && matches.every(match => match.result !== 'pending');
              }) && (
                <button
                  onClick={() => { onShowConfirmAll?.(); }}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white"
                >
                  <Play aria-hidden="true" className="size-4 shrink-0" />
                  {t.allGroupsNextRound}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* 结束比赛确认 */}
      <ConfirmDialog
        isOpen={showFinishConfirm}
        onClose={() => setShowFinishConfirm(false)}
        title={finishScopeGroups.length > 1 ? (isEnglish ? 'Confirm all groups finished' : '确认全部小组结束比赛') : t.confirmFinishTitle}
        message={finishScopeGroups.length > 1
          ? (isEnglish
            ? `This will lock results for all ${finishScopeGroups.length} groups in the current stage.`
            : `确认后将锁定当前赛段全部 ${finishScopeGroups.length} 个小组的赛果。`)
          : formatText(t.confirmFinishMsg, { round: currentGroup.currentRound })}
        confirmText={t.confirmFinishNow}
        onConfirm={() => {
          setShowFinishConfirm(false);
          confirmGroupFinish();
        }}
      />

      {/* 重置确认（统一使用自制 ConfirmDialog） */}
      <ConfirmDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title={t.confirmResetTitle}
        message={t.confirmResetMsg}
        confirmText={t.resetNow}
        onConfirm={() => {
          resetCompetition();
          navigate('/');
        }}
      />

      {/* 撤回确认（替代 window.confirm） */}
      <ConfirmDialog
        isOpen={showUndoConfirm}
        onClose={() => setShowUndoConfirm(false)}
        title={roundUndoMode === 'clear-results'
          ? t.confirmUndoTitle
          : roundUndoMode === 'return-previous'
            ? (isEnglish ? 'Return to previous round' : '撤回至上一轮')
            : (isEnglish ? 'Return to setup' : '撤回至开赛设置')}
        message={roundUndoMode === 'clear-results'
          ? formatText(t.confirmUndoMsg, { round: currentGroup.currentRound })
          : roundUndoMode === 'return-previous'
            ? (isEnglish
                ? `No result has been entered in round ${currentGroup.currentRound}. Remove its pairings and return to round ${currentGroup.currentRound - 1}?`
                : `第 ${currentGroup.currentRound} 轮尚未录入赛果，确定删除本轮对阵并退回第 ${currentGroup.currentRound - 1} 轮吗？`)
            : (isEnglish
                ? 'No result has been entered in round one. Remove the first-round pairings and return to setup?'
                : '第一轮尚未录入赛果，确定删除第一轮对阵并返回开赛前设置吗？')}
        confirmText={roundUndoMode === 'clear-results'
          ? t.undoNow
          : (isEnglish ? 'Return' : '确认撤回')}
        onConfirm={() => {
          if (roundUndoMode === 'return-previous') returnToPreviousRound();
          else if (roundUndoMode === 'return-setup') returnToSetup();
          else undoLastRound();
        }}
      />

      {/* 开赛前赛事信息确认 */}
      <ConfirmDialog
        isOpen={startConfirmTarget !== null}
        onClose={() => setStartConfirmTarget(null)}
        title={isEnglish ? 'Confirm tournament information' : '确认赛事信息'}
        message={isEnglish
          ? 'Review the event information below. Confirming locks the roster and generates the first-round pairings.'
          : '请确认以下赛事信息。确认后将锁定选手档案并生成第一轮对阵。'}
        confirmText={isEnglish ? 'Confirm and start' : '确认并开始比赛'}
        onConfirm={() => {
          setStartConfirmTarget(null);
          if (startScopeBracketIndices.length > 0) {
            setBracketConfirmAll(true);
            setBracketConfirmIndices(startScopeBracketIndices);
          } else {
            startAllGroups();
          }
        }}
      >
        <div className="space-y-3 pb-2">
          <div className="rounded-lg bg-slate-900/30 p-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-400">
              {isEnglish ? 'Tournament' : '赛事名称'}
            </div>
            <div className="mt-1 text-sm font-medium text-slate-100">{competition.name}</div>
          </div>

          <div className="space-y-2">
            <div className="rounded-lg bg-slate-800/50 px-3 py-2 text-xs text-slate-400">
              {isEnglish
                ? `${startScopeGroups.length} groups in this stage, ${startableGroupCount} ready to start together.`
                : `本赛段共 ${startScopeGroups.length} 个小组，其中 ${startableGroupCount} 个将同时开始比赛。`}
            </div>
            {startConfirmRows}
          </div>
        </div>
      </ConfirmDialog>

      <EliminationBracketConfirmModal
        isOpen={bracketConfirmIndices !== null}
        onClose={() => setBracketConfirmIndices(null)}
        groupIndices={bracketConfirmIndices ?? []}
        title={bracketConfirmIndices && bracketConfirmIndices.length > 1
          ? (isEnglish ? 'Set elimination brackets' : '设置淘汰赛签表')
          : bracketConfirmIndices?.some(index => competition.groups[index]?.pairingType === 'double_elimination')
            ? (isEnglish ? 'Set double-elimination bracket' : '设置双败淘汰签表')
            : bracketConfirmIndices?.some(index => competition.groups[index]?.pairingType === 'custom')
              ? (isEnglish ? 'Set custom bracket' : '设置自定义签表')
              : (isEnglish ? 'Set elimination bracket' : '设置淘汰赛签表')}
        confirmLabel={bracketConfirmIndices && bracketConfirmIndices.length > 1
          ? (isEnglish ? 'Confirm all and start' : '确认全部并开始')
          : (isEnglish ? 'Confirm and start' : '确认并开始')}
        onConfirm={() => {
          if (!bracketConfirmIndices) return;
          if (bracketConfirmAll) {
            confirmStartBracketsAndStartAll(bracketConfirmIndices);
          } else {
            useTournamentStore.getState().confirmStartBracket(bracketConfirmIndices[0]);
          }
          setBracketConfirmIndices(null);
        }}
      />

      {/* 备份管理面板 */}
      <BackupManager
        isOpen={showBackupManager}
        onClose={() => setShowBackupManager(false)}
      />
      <Suspense fallback={null}>
        <StorageHealthModal
          isOpen={showStorageHealth}
          onClose={() => setShowStorageHealth(false)}
        />
        <HistoryManager
          isOpen={showHistoryManager}
          onClose={() => setShowHistoryManager(false)}
        />
        <QuickScoreModal
          isOpen={showQuickScore}
          onClose={() => setShowQuickScore(false)}
        />
        <MatchResultImportModal
          isOpen={showResultImport}
          onClose={() => setShowResultImport(false)}
        />
      </Suspense>
      <AuditLogManager
        isOpen={showAuditLog}
        onClose={() => setShowAuditLog(false)}
      />
    </div>
  );
}
