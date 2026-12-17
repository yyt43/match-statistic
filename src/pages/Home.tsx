import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Navigate } from 'react-router-dom';
import { Header } from '../components/common/Header';
import { PlayerRanking } from '../components/players/PlayerRanking';
import { GraphBoard } from '../components/matches/GraphBoard';
import { MatchList } from '../components/matches/MatchList';
import { ControlPanel, type SetupSection } from '../components/competition/ControlPanel';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { StorageBanner } from '../components/common/StorageBanner';
import { WriterLockBanner } from '../components/common/WriterLockBanner';
import { AppUpdatePrompt } from '../components/common/AppUpdatePrompt';
import { OnboardingModal } from '../components/common/OnboardingModal';
import { getOrderedStages, getStageGroups } from '../utils/multiStage';
import { StageGroupSwitcher } from '../components/competition/StageGroupSwitcher';
import { CommandPalette } from '../components/common/CommandPalette';
import { hasOpenedCompetition, useTournamentStore, useCurrentGroup } from '../store/useTournamentStore';
import { useStorageSync } from '../hooks/useStorageSync';
import { generatePairings, getRoundGameType } from '../utils/swissPairing';
import { getEliminationBracketView } from '../utils/elimination';
import { Camera, Trophy, FileSpreadsheet, HelpCircle, AlertTriangle, Scale, UserX, Users, Undo2, Redo2, Swords, Languages, RefreshCw, Download, Settings, Database, type LucideIcon } from 'lucide-react';
import { useLanguagePreference } from '../i18n/context';
import { formatText } from '../i18n/data';
import {
  classifyHomeShortcut,
  hasOpenOverlay,
  isEditableShortcutTarget,
  resolveHomeShortcut,
} from '../hooks/shortcutGuards';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { exportCompetitionToFile } from '../utils/export/fileStorage';

const ImageExportModal = lazy(() => import('../components/export/ImageExportModal').then(module => ({ default: module.ImageExportModal })));
const ExcelExportModal = lazy(() => import('../components/export/ExcelExportModal').then(module => ({ default: module.ExcelExportModal })));
const HelpPage = lazy(() => import('../components/help/HelpPage').then(module => ({ default: module.HelpPage })));
const PlayerPreviewModal = lazy(() => import('../components/players/PlayerPreviewModal').then(module => ({ default: module.PlayerPreviewModal })));
const ONBOARDING_KEY = 'tournament-onboarding-v1';

export default function Home() {
  const {
    competition,
    initCompetition,
    startTournament,
    updateMatchResult,
    loadSavedCompetition,
  } = useTournamentStore(useShallow(state => ({
    competition: state.competition,
    initCompetition: state.initCompetition,
    startTournament: state.startTournament,
    updateMatchResult: state.updateMatchResult,
    loadSavedCompetition: state.loadSavedCompetition,
  })));
  const undo = useTournamentStore(state => state.undo);
  const redo = useTournamentStore(state => state.redo);
  const currentGroup = useCurrentGroup();
  const { language, setLanguage, t } = useLanguagePreference();
  // 界面布局按“当前赛段”决定：上一阶段打完、切到下一阶段时回到设置风格界面。
  const stageList = getOrderedStages(competition);
  const activeStage = stageList.find(stage => stage.groupIds.includes(currentGroup.id));
  const activeStageGroups = activeStage
    ? getStageGroups(competition, activeStage)
    : competition.groups;
  const isCurrentStageSetup = activeStageGroups.every(group => group.status === 'setup');
  const {
    lastSavedAt,
    syncedFromOtherTab,
    conflict,
    loadOtherTabVersion,
    keepLocalVersion,
  } = useStorageSync();
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportType, setExportType] = useState<'ranking' | 'match'>('ranking');
  const [exportAllGroups, setExportAllGroups] = useState(false);
  const [isExcelOpen, setIsExcelOpen] = useState(false);
  const [excelType, setExcelType] = useState<'ranking' | 'match'>('ranking');
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmType, setConfirmType] = useState<'single' | 'all'>('single');
  const [testMode, setTestMode] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showPlayerPreview, setShowPlayerPreview] = useState(false);
  const [historyToast, setHistoryToast] = useState<{ type: 'undo' | 'redo'; label: string } | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(
    () => localStorage.getItem(ONBOARDING_KEY) !== '1'
  );
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  // 是否已有赛事数据：加载示例赛事会覆盖主备存档并清空撤销历史，需要先二次确认。
  const hasCompetition = useTournamentStore(hasOpenedCompetition);
  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const actionError = useTournamentStore(state => state.actionError);
  const clearActionError = useTournamentStore(state => state.clearActionError);

  // 生成赛程和随机赛果必须经过现有的确认入口，不绑定全局快捷键。
  useKeyboardShortcuts(hasCompetition ? {
    save: () => useTournamentStore.getState().saveCurrentCompetition(),
    openExcelExport: () => {
      setExcelType('ranking');
      setIsExcelOpen(true);
    },
    exportJson: () => {
      exportCompetitionToFile(useTournamentStore.getState().competition);
    },
  } : undefined);

  useEffect(() => {
    if (hasCompetition) return;
    let active = true;
    void loadSavedCompetition().then(loaded => {
      if (active && !loaded) setWorkspaceLoadFailed(true);
    }).catch(() => {
      if (active) setWorkspaceLoadFailed(true);
    });
    return () => {
      active = false;
    };
  }, [hasCompetition, loadSavedCompetition]);

  useEffect(() => {
    const handleCommandShortcut = (event: KeyboardEvent) => {
      const intent = classifyHomeShortcut(event);
      if (!intent) return;
      // 任一弹窗打开时快捷键不生效，避免命令面板叠在其它弹窗上（P1-15）。
      const shortcut = resolveHomeShortcut(intent, {
        hasOpenOverlay: hasOpenOverlay(document),
        targetEditable: isEditableShortcutTarget(event.target as HTMLElement | null),
      });
      if (shortcut !== 'open-command-palette') return;
      event.preventDefault();
      setShowCommandPalette(true);
    };
    document.addEventListener('keydown', handleCommandShortcut);
    return () => document.removeEventListener('keydown', handleCommandShortcut);
  }, []);

  const commandActions = useMemo(() => [
    {
      id: 'help',
      label: t.help,
      keywords: 'help guide',
      icon: <HelpCircle className="h-4 w-4" />,
      run: () => setShowHelp(true),
    },
    {
      id: 'players',
      label: t.previewPlayers,
      keywords: 'players preview roster',
      icon: <Users className="h-4 w-4" />,
      run: () => setShowPlayerPreview(true),
    },
    {
      id: 'image-export',
      label: t.exportImage,
      keywords: 'image png export',
      icon: <Camera className="h-4 w-4" />,
      run: () => {
        setExportType('ranking');
        setExportAllGroups(false);
        setIsExportOpen(true);
      },
    },
    {
      id: 'excel-export',
      label: t.exportExcel,
      keywords: 'excel sheet export',
      icon: <FileSpreadsheet className="h-4 w-4" />,
      run: () => {
        setExcelType('ranking');
        setIsExcelOpen(true);
      },
    },
    {
      id: 'language',
      label: t.switchLanguage,
      keywords: 'language english chinese',
      icon: <Languages className="h-4 w-4" />,
      run: () => setLanguage(language === 'en' ? 'zh' : 'en'),
    },
    {
      id: 'onboarding',
      label: t.viewOnboarding,
      keywords: 'onboarding guide demo',
      icon: <HelpCircle className="h-4 w-4" />,
      run: () => setShowOnboarding(true),
    },
  ], [language, setLanguage, t]);

  const completeOnboarding = () => {
    localStorage.setItem(ONBOARDING_KEY, '1');
    setShowOnboarding(false);
  };

  // 工作区中的赛事已有存档或已由入口页创建，演示数据替换前需要确认。
  const hasExistingEvent = hasCompetition;

  const loadDemo = () => {
    initCompetition(t.demoEventName, 1, 8, 3, 'bo1', 'swiss');
    startTournament(3);
    const demoGroup = useTournamentStore.getState().competition.groups[0];
    for (const match of demoGroup.matches.filter(item => item.round === 1 && !item.isBye)) {
      const player1Wins = Math.random() >= 0.5;
      updateMatchResult(match.id, player1Wins ? 'player1' : 'player2', player1Wins ? 1 : 0, player1Wins ? 0 : 1);
    }
    completeOnboarding();
  };

  // Ctrl+Z / Cmd+Z 撤销上一操作，Ctrl+Shift+Z / Ctrl+Y 重做。
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const intent = classifyHomeShortcut(e);
      if (!intent) return;
      // 用 DOM 信号统一判断弹窗：任何弹窗（含子组件内部弹窗）打开时都不触发撤销/重做。
      const shortcut = resolveHomeShortcut(intent, {
        hasOpenOverlay: hasOpenOverlay(document),
        targetEditable: isEditableShortcutTarget(e.target as HTMLElement | null),
      });
      if (shortcut !== 'undo' && shortcut !== 'redo') return;

      const isRedo = shortcut === 'redo';
      const state = useTournamentStore.getState();
      if (state.isReadOnly) return;
      const label = isRedo
        ? state.historyFuture[0]?.label
        : state.historyPast[state.historyPast.length - 1]?.label;
      if (!label) return;
      e.preventDefault();
      const succeeded = isRedo ? redo() : undo();
      if (!succeeded) return;
      setHistoryToast({ type: isRedo ? 'redo' : 'undo', label });
      window.setTimeout(() => setHistoryToast(null), 1800);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [redo, undo]);

  const onShowConfirm = (type: 'single' | 'all') => {
    setConfirmType(type);
    setShowConfirm(true);
  };

  const previewAction = (
    <button type="button" className={workspaceAction} onClick={() => setShowPlayerPreview(true)}>
      <Users aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
      {t.previewPlayers}
    </button>
  );
  const exportActions = (
    <>
      {previewAction}
      <button
        type="button"
        className={workspaceAction}
        disabled={currentGroup.currentRound === 0}
        onClick={() => { setExportType('ranking'); setExportAllGroups(false); setIsExportOpen(true); }}
      >
        <Camera aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
        {t.exportImage}
      </button>
      <button
        type="button"
        className={workspaceAction}
        disabled={currentGroup.currentRound === 0}
        onClick={() => { setExcelType('ranking'); setIsExcelOpen(true); }}
      >
        <FileSpreadsheet aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
        {t.exportExcel}
      </button>
    </>
  );

  if (!hasCompetition) {
    return workspaceLoadFailed ? <Navigate to="/" replace /> : <div className="min-h-screen" />;
  }

  return (
    <div className="workspace-shell relative flex min-w-0 flex-col">
      {/* Storage status banner */}
      <StorageBanner />
      <WriterLockBanner />
      <AppUpdatePrompt />
      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 fixed app-notice-bottom left-3 right-3 z-40 mx-auto max-w-xl rounded-xl border border-rose-500/30 bg-rose-950 shadow-lg px-4 py-3 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span className="flex-1 leading-relaxed">
            {actionError[language]}
          </span>
          <button
            type="button"
            onClick={clearActionError}
            className="shrink-0 min-h-11 rounded px-2 text-rose-200 hover:bg-rose-500/20"
          >
            {t.close}
          </button>
        </div>
      )}

      <Header
        lastSavedAt={lastSavedAt}
        testMode={testMode}
        onShowHelp={() => setShowHelp(true)}
        onToggleTestMode={() => setTestMode(value => !value)}
      />

      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-4 sm:px-6">
        <div className="mb-4 flex min-w-0 items-center justify-between gap-3">
          <div className="w-full min-w-0 max-w-3xl">
            <StageGroupSwitcher />
          </div>
          {!isCurrentStageSetup && (
            <div className="hidden shrink-0 items-center justify-end gap-2 xl:flex">
              {exportActions}
            </div>
          )}
        </div>

        <WorkspacePanels
          key={isCurrentStageSetup ? 'setup' : 'running'}
          isSetup={isCurrentStageSetup}
          testMode={testMode}
          previewAction={previewAction}
          exportActions={exportActions}
          onShowConfirm={onShowConfirm}
        />
      </main>

      <footer className="py-4 text-center text-xs text-slate-600 space-y-0.5">
        <div>{t.appName}</div>
        <div>{t.footerCopyright}</div>
        <button
          onClick={() => setShowOnboarding(true)}
          className="text-[11px] text-slate-500 underline hover:text-gold-400"
        >
          {t.viewOnboarding}
        </button>
      </footer>

      <Suspense fallback={null}>
        <ImageExportModal
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          initialType={exportType}
          exportAllGroups={exportAllGroups}
        />

        <ExcelExportModal
          isOpen={isExcelOpen}
          onClose={() => setIsExcelOpen(false)}
          initialType={excelType}
        />
      </Suspense>

      <OnboardingModal
        isOpen={showOnboarding}
        onClose={completeOnboarding}
        onLoadDemo={loadDemo}
        hasExistingEvent={hasExistingEvent}
      />
      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        actions={commandActions}
      />

      <ConfirmDialog
        isOpen={showConfirm}
        onClose={() => setShowConfirm(false)}
        title={confirmType === 'single' ? t.confirmNextRoundTitleSingle : t.confirmNextRoundTitleAll}
        message={
          confirmType === 'single'
            ? formatText(t.confirmNextRoundMsgSingle, { group: currentGroup.name, round: currentGroup.currentRound + 1 })
            : t.confirmNextRoundMsgAll
        }
        onConfirm={() => {
          setShowConfirm(false);
          if (confirmType === 'single') {
            const event = new CustomEvent('generate-next-round');
            window.dispatchEvent(event);
          } else {
            const event = new CustomEvent('generate-next-round-all');
            window.dispatchEvent(event);
          }
        }}
      >
        <RoundSummaryInfo confirmType={confirmType} />
        <PairingPreview confirmType={confirmType} />
      </ConfirmDialog>

      <Suspense fallback={null}>
        <HelpPage isOpen={showHelp} onClose={() => setShowHelp(false)} />

        <PlayerPreviewModal isOpen={showPlayerPreview} onClose={() => setShowPlayerPreview(false)} />
      </Suspense>

      {/* 撤回成功提示 toast */}
      {historyToast && (
        <div className="fixed app-notice-bottom left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-orange-500/20 border border-orange-500/40 text-orange-300 text-sm flex items-center gap-2 backdrop-blur-sm shadow-lg pointer-events-none" role="status" aria-live="polite">
          {historyToast.type === 'redo' ? <Redo2 className="w-4 h-4" /> : <Undo2 className="w-4 h-4" />}
          {formatText(
            historyToast.type === 'redo' ? t.historyRedoToast : t.historyUndoToast,
            { label: historyToast.label }
          )}
        </div>
      )}

      {syncedFromOtherTab && (
        <div className="fixed app-notice-bottom left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-300 text-sm flex items-center gap-2 backdrop-blur-sm shadow-lg pointer-events-none" role="status" aria-live="polite">
          <RefreshCw className="w-4 h-4" />
          {t.syncedFromOtherTab}
        </div>
      )}

      {conflict && (
        <div className="fixed app-notice-bottom left-1/2 -translate-x-1/2 z-50 w-[min(92vw,560px)] rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-100 text-sm backdrop-blur-sm shadow-lg p-4" role="alert" aria-live="assertive">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="flex-1">
              <p>{t.conflictChoice}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={keepLocalVersion}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 text-xs"
                >
                  {t.keepMyVersion}
                </button>
                <button
                  onClick={() => void loadOtherTabVersion()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs"
                >
                  {t.useOtherVersion}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const workspaceAction = 'inline-flex min-h-11 min-w-0 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-800/80 px-3 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50';

type RunningSection = 'matches' | 'ranking' | 'settings' | 'exports';
type WorkspaceSection = SetupSection | RunningSection;

type WorkspaceDestination = {
  id: WorkspaceSection;
  zh: string;
  en: string;
  icon: LucideIcon;
};

const setupDestinations = [
  { id: 'format', zh: '赛制', en: 'Format', icon: Settings },
  { id: 'players', zh: '选手', en: 'Players', icon: Users },
  { id: 'data', zh: '准备', en: 'Prepare', icon: Database },
] as const satisfies readonly WorkspaceDestination[];

const runningDestinations = [
  { id: 'matches', zh: '对阵', en: 'Matches', icon: Swords },
  { id: 'ranking', zh: '排名', en: 'Ranking', icon: Trophy },
  { id: 'settings', zh: '管理', en: 'Manage', icon: Scale },
  { id: 'exports', zh: '导出', en: 'Export', icon: Download },
] as const satisfies readonly WorkspaceDestination[];

function WorkspacePanels({ isSetup, testMode, previewAction, exportActions, onShowConfirm }: {
  isSetup: boolean;
  testMode: boolean;
  previewAction: ReactNode;
  exportActions: ReactNode;
  onShowConfirm: (type: 'single' | 'all') => void;
}) {
  const { language } = useLanguagePreference();
  const isEnglish = language === 'en';
  const [activeSection, setActiveSection] = useState<WorkspaceSection>(isSetup ? 'format' : 'matches');
  const graphGroup = useCurrentGroup();
  const destinations = isSetup ? setupDestinations : runningDestinations;
  const setupSection = setupDestinations.find(({ id }) => id === activeSection)?.id;

  // 切换赛前 / 运行期会重新挂载分区，回到新布局的顶部。
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const controls = {
    onShowConfirm: () => onShowConfirm('single'),
    onShowConfirmAll: () => onShowConfirm('all'),
  };
  const panelVisibility = (section: RunningSection) => activeSection === section ? 'block' : 'hidden';

  return (
    <>
      <nav
        className="workspace-navigation fixed inset-x-0 bottom-0 z-40 border-t border-slate-700/80 bg-slate-950 xl:hidden"
        aria-label={isEnglish ? 'Workspace sections' : '工作区导航'}
      >
        <div className={'mx-auto grid max-w-xl gap-1 ' + (isSetup ? 'grid-cols-3' : 'grid-cols-4')}>
          {destinations.map(({ id, icon: Icon, ...label }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                aria-controls={'workspace-' + id}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => { setActiveSection(id); window.scrollTo(0, 0); }}
                className={[
                  'flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-lg px-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400',
                  isActive ? 'bg-slate-800 font-semibold text-slate-50' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100',
                ].join(' ')}
              >
                <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                {label[language]}
              </button>
            );
          })}
        </div>
      </nav>

      {isSetup ? (
        <ControlPanel {...controls} setupLayout setupSection={setupSection} setupPreview={previewAction} />
      ) : (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
          <section
            id="workspace-matches"
            aria-label={isEnglish ? 'Matches' : '对阵'}
            className={'min-w-0 xl:col-start-2 xl:row-start-1 xl:block ' + panelVisibility('matches')}
          >
            {graphGroup.graph ? <GraphBoard key={graphGroup.id} testMode={testMode} /> : <MatchList testMode={testMode} />}
          </section>
          <section
            id="workspace-ranking"
            aria-label={isEnglish ? 'Ranking' : '排行榜'}
            className={'min-w-0 xl:col-start-1 xl:row-start-1 xl:block ' + panelVisibility('ranking')}
          >
            <PlayerRanking />
          </section>
          <section
            id="workspace-settings"
            aria-label={isEnglish ? 'Tournament management' : '赛事管理'}
            className={'min-w-0 xl:col-start-3 xl:row-start-1 xl:block ' + panelVisibility('settings')}
          >
            <ControlPanel {...controls} />
          </section>
          <section
            id="workspace-exports"
            aria-labelledby="workspace-exports-heading"
            className={'workspace-panel min-w-0 rounded-xl p-4 xl:hidden ' + panelVisibility('exports')}
          >
            <h2 id="workspace-exports-heading" className="workspace-panel-heading mb-4 flex items-center gap-2">
              <Download aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              {isEnglish ? 'Share this event' : '分享本场赛事'}
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {exportActions}
              <button
                type="button"
                className={workspaceAction}
                onClick={() => exportCompetitionToFile(useTournamentStore.getState().competition)}
              >
                <Download aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
                {isEnglish ? 'Export JSON' : '导出 JSON'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function RoundSummaryInfo({ confirmType }: { confirmType: 'single' | 'all' }) {
  const competition = useTournamentStore(state => state.competition);
  const currentGroup = useCurrentGroup();
  const { t } = useLanguagePreference();

  const groupsToShow = confirmType === 'single' ? [currentGroup] : competition.groups.filter(g => {
    if (g.status !== 'in_progress') return false;
    if (g.currentRound >= g.totalRounds) return false;
    const matches = g.matches.filter(m => m.round === g.currentRound);
    return matches.length > 0 && matches.every(m => m.result !== 'pending');
  });

  const totalDraws = groupsToShow.reduce((sum, g) => sum + g.matches.filter(m => m.round === g.currentRound && m.result === 'draw').length, 0);
  const totalByes = groupsToShow.reduce((sum, g) => sum + g.matches.filter(m => m.round === g.currentRound && m.isBye).length, 0);
  const totalDropped = groupsToShow.reduce((sum, g) => sum + g.players.filter(p => p.dropped).length, 0);

  return (
    <div className="mb-5 border-y border-slate-700/50 py-4">
      <div className="space-y-3 max-h-64 overflow-y-auto pr-1 -mr-1">
        {groupsToShow.map(group => {
          const drawMatches = group.matches.filter(m => m.round === group.currentRound && m.result === 'draw');
          const byeMatches = group.matches.filter(m => m.round === group.currentRound && m.isBye);
          const droppedPlayers = group.players.filter(p => p.dropped);

          if (drawMatches.length === 0 && byeMatches.length === 0 && droppedPlayers.length === 0) return null;

          const playerMap = new Map(group.players.map(p => [p.id, p.name]));

          return (
            <div key={group.id} className="space-y-2">
              {groupsToShow.length > 1 && (
                <div className="text-xs font-medium text-slate-300 sticky top-0 bg-slate-800/90 backdrop-blur-sm py-1 -my-1 rounded z-10">
                  {formatText(t.roundSummaryGroup, { group: group.name, round: group.currentRound })}
                </div>
              )}

              {drawMatches.length > 0 && (
                <div className="bg-orange-500/10 border border-orange-500/20 rounded-lg p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Scale className="w-4 h-4 text-orange-400 shrink-0" />
                    <span className="text-xs font-medium text-orange-300">{formatText(t.drawMatchesCount, { count: drawMatches.length })}</span>
                  </div>
                  <div className="text-xs text-orange-400/80 space-y-0.5 pl-6 max-h-28 overflow-y-auto">
                    {drawMatches.map(m => (
                      <div key={m.id}>
                        {playerMap.get(m.player1Id) || t.unknown} vs {playerMap.get(m.player2Id) || t.unknown}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {byeMatches.length > 0 && (
                <div className="bg-slate-600/20 border border-slate-600/30 rounded-lg p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-xs font-medium text-slate-300">{formatText(t.byeCount, { count: byeMatches.length })}</span>
                  </div>
                  <div className="text-xs text-slate-400 space-y-0.5 pl-6 max-h-28 overflow-y-auto">
                    {byeMatches.map(m => (
                      <div key={m.id}>
                        {playerMap.get(m.player1Id) || t.unknown}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {droppedPlayers.length > 0 && (
                <div className="bg-rose-500/10 border border-rose-500/20 rounded-lg p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <UserX className="w-4 h-4 text-rose-400 shrink-0" />
                    <span className="text-xs font-medium text-rose-300">{formatText(t.droppedPlayersCount, { count: droppedPlayers.length })}</span>
                  </div>
                  <div className="text-xs text-rose-400/80 space-y-0.5 pl-6 max-h-28 overflow-y-auto">
                    {droppedPlayers.map(p => (
                      <div key={p.id}>{p.name}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {totalDraws === 0 && totalByes === 0 && totalDropped === 0 && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-medium text-emerald-300">{t.cleanRound}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 下一轮配对预览：在确认弹窗中提前展示即将生成的对阵，
 * 用户可据此判断是否需要调整（如手动弃赛、调整人数）后再确认生成。
 * 单小组模式直接展示当前小组的预览；全部小组模式仅展示当前小组作为样例。
 */
function PairingPreview({ confirmType }: { confirmType: 'single' | 'all' }) {
  const currentGroup = useCurrentGroup();
  const competition = useTournamentStore(state => state.competition);
  const { t } = useLanguagePreference();

  // 选择要预览的小组：单小组模式预览当前小组；全部小组模式找第一个待生成下一轮的小组作为样例
  const previewGroup = useMemo(() => {
    if (confirmType === 'single') return currentGroup;
    return competition.groups.find(g => {
      if (g.status !== 'in_progress') return false;
      if (g.currentRound >= g.totalRounds) return false;
      const ms = g.matches.filter(m => m.round === g.currentRound);
      return ms.length > 0 && ms.every(m => m.result !== 'pending');
    }) ?? currentGroup;
  }, [confirmType, currentGroup, competition.groups]);

  const previewMatches = useMemo(() => {
    // 仅当小组处于进行中、当前轮已完赛、且还有下一轮时才预览
    if (previewGroup.status !== 'in_progress') return [];
    if (previewGroup.currentRound >= previewGroup.totalRounds) return [];
    const currentRoundMatches = previewGroup.matches.filter(m => m.round === previewGroup.currentRound);
    if (currentRoundMatches.length === 0 || !currentRoundMatches.every(m => m.result !== 'pending')) return [];

    const nextRound = previewGroup.currentRound + 1;
    if (previewGroup.eliminationBracket?.lockedAt) {
      const view = getEliminationBracketView(previewGroup);
      const nodes = view.rounds.find(item => item.round === nextRound)?.nodes ?? [];
      return nodes
        .filter(node => node.player1Id || node.player2Id)
        .map(node => ({
          id: node.id,
          round: nextRound,
          player1Id: node.player1Id ?? 'bye',
          player2Id: node.player2Id ?? 'bye',
          result: 'pending' as const,
          isBye: !node.player1Id || !node.player2Id,
          bracketNodeId: node.id,
        }));
    }
    const roundGameType = getRoundGameType(previewGroup, nextRound);
    try {
      const { matches } = generatePairings(
        previewGroup.players,
        nextRound,
        roundGameType,
        previewGroup.pairingType,
        previewGroup.matches,
        previewGroup.tiebreakRules
      );
      return matches;
    } catch {
      return [];
    }
  }, [previewGroup]);

  if (previewMatches.length === 0) return null;

  const playerMap = new Map(previewGroup.players.map(p => [p.id, p]));
  const playerName = (id: string) => id === 'bye' ? t.bye : (playerMap.get(id)?.name ?? t.unknown);
  const byeCount = previewMatches.filter(m => m.isBye).length;
  const nextRound = previewGroup.currentRound + 1;

  // 排序：普通对阵在前，轮空在后
  const sorted = [...previewMatches].sort((a, b) => {
    if (a.isBye && !b.isBye) return 1;
    if (!a.isBye && b.isBye) return -1;
    return 0;
  });

  return (
    <div className="mb-5 border border-slate-700/50 rounded-lg overflow-hidden">
      <div className="bg-slate-800/60 px-3 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Swords className="w-3.5 h-3.5 text-gold-400" />
          <span className="text-xs font-medium text-slate-200">
            {formatText(t.pairingPreviewTitle, { round: nextRound })}
            {confirmType === 'all' && <span className="ml-1 text-slate-500">{formatText(t.pairingPreviewSample, { group: previewGroup.name })}</span>}
          </span>
        </div>
        <span className="text-[10px] text-slate-500">
          {formatText(t.pairingPreviewMatchesCount, { count: previewMatches.length, byeCount })}
        </span>
      </div>
      <div className="max-h-48 overflow-y-auto p-2 space-y-1 bg-slate-900/40">
        {sorted.map((m, idx) => (
          <div
            key={m.id}
            className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs ${
              m.isBye ? 'bg-amber-500/10 border border-amber-500/20' : 'bg-slate-800/40'
            }`}
          >
            <span className="text-slate-500 font-mono w-6 shrink-0">#{String(idx + 1).padStart(2, '0')}</span>
            <span className={`flex-1 truncate ${m.isBye ? 'text-amber-300' : 'text-slate-200'}`}>
              {playerName(m.player1Id)}
            </span>
            <span className="text-slate-500 text-[10px]">vs</span>
            <span className={`flex-1 truncate text-right ${m.isBye ? 'text-amber-300' : 'text-slate-200'}`}>
              {playerName(m.player2Id)}
            </span>
          </div>
        ))}
      </div>
      <div className="px-3 py-1.5 text-[10px] text-slate-500 bg-slate-900/60 border-t border-slate-700/40">
        {t.pairingPreviewNote}
      </div>
    </div>
  );
}
