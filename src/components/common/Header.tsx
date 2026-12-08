import { FlaskConical, HelpCircle, Languages, Redo2, Trophy, Undo2 } from 'lucide-react';
import { useTournamentStore, useCurrentGroup } from '../../store/useTournamentStore';
import { useLanguagePreference } from '../../i18n/context';
import { formatText } from '../../i18n/data';
import { getOrderedStages, getStageGroups } from '../../utils/multiStage';

const toolButton = 'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-35 aria-pressed:bg-slate-800 aria-pressed:text-gold-300';

interface HeaderProps {
  lastSavedAt?: string | null;
  testMode: boolean;
  onShowHelp: () => void;
  onToggleTestMode: () => void;
}

export function Header({ lastSavedAt, testMode, onShowHelp, onToggleTestMode }: HeaderProps) {
  const currentGroup = useCurrentGroup();
  const competition = useTournamentStore(state => state.competition);
  const canUndo = useTournamentStore(state => state.historyPast.length > 0);
  const canRedo = useTournamentStore(state => state.historyFuture.length > 0);
  const isReadOnly = useTournamentStore(state => state.isReadOnly);
  const undo = useTournamentStore(state => state.undo);
  const redo = useTournamentStore(state => state.redo);
  const { language, setLanguage, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const languageLabel = isEnglish ? 'Switch to Chinese' : 'Switch to English';
  // 概览统计只算当前赛段：单阶段赛事没有赛段，等同整场。
  const stages = getOrderedStages(competition);
  const currentStage = stages.find(stage => stage.groupIds.includes(currentGroup.id));
  const stageGroups = currentStage ? getStageGroups(competition, currentStage) : competition.groups;
  const isStarted = currentGroup.currentRound > 0;
  const isSetup = currentGroup.status === 'setup';
  const totalPlayers = stageGroups.reduce((sum, group) => sum + group.players.length, 0);
  const titleText = isStarted ? `${competition.name} - ${currentGroup.name}` : t.appName;
  const savedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString(language === 'en' ? 'en-US' : 'zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : null;

  const statusText = {
    setup: t.setup,
    in_progress: t.inProgress,
    completed: t.finished,
  }[currentGroup.status];

  const statusColor = {
    setup: 'bg-slate-800 text-slate-300',
    in_progress: 'bg-emerald-500/10 text-emerald-300',
    completed: 'bg-slate-800 text-slate-200',
  }[currentGroup.status];

  const stats = isSetup
    ? [
        { label: t.players, value: currentGroup.players.length },
        { label: t.totalPlayersLabel, value: totalPlayers },
        { label: t.groupCountLabel, value: stageGroups.length },
      ]
    : [
        { label: t.players, value: currentGroup.players.length },
        { label: t.completedMatches, value: currentGroup.matches.filter(match => match.result !== 'pending').length },
      ];

  return (
    <header className="border-b border-slate-800/80 bg-[#101927]">
      <div className="mx-auto grid w-full min-w-0 max-w-7xl items-center gap-3 px-3 py-3 sm:px-6 sm:py-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-3 lg:row-span-2">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300 sm:size-12">
            <Trophy aria-hidden="true" className="size-5 sm:size-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold leading-tight text-slate-50 sm:text-2xl" title={titleText}>
              {titleText}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className={'rounded-md px-2 py-0.5 font-medium ' + statusColor}>
                {statusText}
              </span>
              {isStarted && (
                <span className="whitespace-nowrap font-medium tabular-nums text-gold-300">
                  {formatText(t.roundN, { round: currentGroup.currentRound + ' / ' + currentGroup.totalRounds })}
                </span>
              )}
              {savedTime && <span className="whitespace-nowrap text-slate-400">{formatText(t.lastSaved, { time: savedTime })}</span>}
            </div>
          </div>
        </div>

        <div className="order-3 flex flex-wrap items-center justify-between gap-1 lg:order-none lg:justify-end">
          <div className="flex shrink-0 items-center gap-1" role="group" aria-label={isEnglish ? 'Edit history' : '编辑历史'}>
            <button type="button" onClick={() => { undo(); }} disabled={!canUndo || isReadOnly} className={toolButton} title={t.undoAction} aria-label={t.undoAction}>
              <Undo2 aria-hidden="true" className="size-4" />
            </button>
            <button type="button" onClick={() => { redo(); }} disabled={!canRedo || isReadOnly} className={toolButton} title={t.redoAction} aria-label={t.redoAction}>
              <Redo2 aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1 border-l border-slate-700/60 pl-1">
            <button type="button" onClick={() => setLanguage(isEnglish ? 'zh' : 'en')} className={toolButton} title={languageLabel} aria-label={languageLabel}>
              <Languages aria-hidden="true" className="size-4" />{t.swapLanguage}
            </button>
            <button type="button" onClick={onShowHelp} className={toolButton} title={t.help} aria-label={t.help}>
              <HelpCircle aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">{t.help}</span>
            </button>
            <button type="button" onClick={onToggleTestMode} className={toolButton} title={testMode ? t.testModeOn : t.testModeOff} aria-pressed={testMode} aria-label={isEnglish ? 'Test mode' : '测试模式'}>
              <FlaskConical aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">{isEnglish ? 'Test mode' : '测试模式'}</span>
            </button>
          </div>
        </div>

        <dl className={'grid divide-x divide-slate-700/50 border-t border-slate-800/80 pt-2 lg:justify-self-end lg:border-0 lg:pt-0 ' + (isSetup ? 'grid-cols-3' : 'grid-cols-2')}>
          {stats.map(({ label, value }) => (
            <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 px-2 first:pl-0 sm:px-4 lg:whitespace-nowrap">
              <dt className="text-xs text-slate-400">{label}</dt>
              <dd className="text-sm font-semibold tabular-nums text-slate-100">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}
