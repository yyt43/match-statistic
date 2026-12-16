import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Download, FileUp, Layers, PlayCircle, Trophy } from 'lucide-react';
import type { TournamentCompetition } from '../types';
import { useLanguagePreference } from '../i18n/context';
import { useTournamentStore } from '../store/useTournamentStore';
import { getCompetitionKind } from '../utils/multiStage';
import { importCompetitionWithNoticesFromFile } from '../utils/export/fileStorage';
import type { PreparedCompetitionImport } from '../utils/import/competitionBackup';
import { useToastStore } from '../components/common/toast/useToast';
import { describeImportError } from '../utils/export/importErrorText';
import { downloadBlob } from '../utils/export/download';
import { isAbortError } from '../utils/async';
import { collectStoredRawRecords, loadCompetitionResult } from '../utils/storage/storage';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { StorageBanner } from '../components/common/StorageBanner';
import { WriterLockBanner } from '../components/common/WriterLockBanner';
import { AppUpdatePrompt } from '../components/common/AppUpdatePrompt';
import { SetupPageHeader } from '../components/common/SetupPageHeader';

const HelpPage = lazy(() => import('../components/help/HelpPage').then(module => ({ default: module.HelpPage })));

type EntryKind = 'single_stage' | 'multi_stage';

interface EntryOption {
  kind: EntryKind;
  title: string;
  description: string;
  highlights: string[];
}

export default function EntryPage() {
  const navigate = useNavigate();
  const { language, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const competition = useTournamentStore(state => state.competition);
  const isReadOnly = useTournamentStore(state => state.isReadOnly);
  const initCompetition = useTournamentStore(state => state.initCompetition);
  const importCompetition = useTournamentStore(state => state.importCompetition);
  const loadSavedCompetition = useTournamentStore(state => state.loadSavedCompetition);

  const [hasSavedEvent, setHasSavedEvent] = useState(false);
  const [loadStatus, setLoadStatus] = useState<'loading' | 'ok' | 'empty' | 'corrupt' | 'recovery'>('loading');
  const [corruptReason, setCorruptReason] = useState<string | null>(null);
  const [recoveryCompetition, setRecoveryCompetition] = useState<TournamentCompetition | null>(null);
  const [pendingKind, setPendingKind] = useState<EntryKind | null>(null);
  const [pendingImport, setPendingImport] = useState<PreparedCompetitionImport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void loadCompetitionResult()
      .then(async result => {
        if (!active) return;
        if (result.status !== 'ok') {
          // 数据损坏：不写入 store、不覆盖任何记录，提示用户导出原始数据。
          setLoadStatus(result.status);
          setCorruptReason(result.error ?? null);
          setRecoveryCompetition(result.status === 'recovery' ? result.competition ?? null : null);
          return;
        }
        const loaded = await loadSavedCompetition();
        if (!active) return;
        setHasSavedEvent(loaded);
        setLoadStatus(loaded ? 'ok' : 'empty');
      })
      .catch(error => {
        console.error('[entry] Failed to inspect saved competition:', error);
        if (active) setLoadStatus('empty');
      });
    return () => {
      active = false;
    };
  }, [loadSavedCompetition]);

  /** 把主/备镜像里的原始记录打包下载，避免损坏数据被新建赛事覆盖后彻底丢失。 */
  const downloadRecoveredData = async (): Promise<boolean> => {
    try {
      const records = await collectStoredRawRecords();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const payload = {
        exportedAt: new Date().toISOString(),
        reason: loadStatus === 'recovery'
          ? 'indexeddb-primary-unverified'
          : 'stored-competition-data-corrupt',
        records,
      };
      downloadBlob(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
        `recovered-${stamp}.json`
      );
      return true;
    } catch (error) {
      console.error('[entry] Failed to export recovered data:', error);
      return false;
    }
  };

  /** 覆盖损坏数据前自动留一份原始记录。 */
  const backupCorruptDataBeforeOverwrite = async (): Promise<boolean> => {
    if (loadStatus !== 'corrupt' && loadStatus !== 'recovery') return true;
    const exported = await downloadRecoveredData();
    if (!exported) {
      setImportError(isEnglish
        ? 'Could not export the existing records. The event was not replaced.'
        : '无法导出原始记录，本次未替换赛事。');
    }
    return exported;
  };

  const restoreRecoveryCopy = async () => {
    if (!recoveryCompetition || isReadOnly) return;
    const exported = await downloadRecoveredData();
    if (!exported) return;
    importCompetition(recoveryCompetition);
    navigate('/workspace');
  };

  /** 离开页面时终止仍在解析的后台任务。 */
  useEffect(() => () => {
    importAbortRef.current?.abort();
  }, []);

  const openKind = async (kind: EntryKind) => {
    if (isReadOnly) return;
    // 覆盖/离开前先备份损坏数据，包括进入多阶段设置页（那里也可能重新保存赛事）。
    if (!await backupCorruptDataBeforeOverwrite()) return;
    if (kind === 'multi_stage') {
      navigate('/multi-stage');
      return;
    }
    initCompetition('新建赛事');
    navigate('/workspace');
  };

  const chooseKind = (kind: EntryKind) => {
    if (isReadOnly) return;
    if (loadStatus === 'corrupt' || loadStatus === 'recovery') {
      void openKind(kind);
      return;
    }
    if (hasSavedEvent) {
      setPendingKind(kind);
      return;
    }
    void openKind(kind);
  };

  const importedKindLabel = (competition: TournamentCompetition) => {
    const kind = getCompetitionKind(competition);
    if (kind === 'poetry_cup_s4') return isEnglish ? 'Poetry Cup S4 preset' : '诗意杯 S4 预设';
    if (kind === 'poetry_cup_s3') return isEnglish ? 'Poetry Cup S3 preset' : '诗意杯 S3 预设';
    if (kind === 'multi_stage') return isEnglish ? 'Multi-stage event' : '多阶段赛事';
    return isEnglish ? 'Single-stage event' : '单阶段赛事';
  };

  const applyImported = (result: PreparedCompetitionImport) => {
    if (isReadOnly) return;
    importCompetition(result.competition);
    if (result.notices.includes('rank-pairs-fill-policy-defaulted-to-advance')) {
      useToastStore.getState().addToast(
        'warning',
        isEnglish ? 'Legacy backup setting applied' : '旧备份设置已兼容处理',
        isEnglish
          ? 'A rank-paired stage had no unpaired-player setting. It was imported as direct advancement to the next stage.'
          : '旧备份的组内名次配对赛段未记录落单选手去向，已按「直接晋级下一赛段」导入。',
        10000
      );
    }
    navigate('/workspace');
  };

  const handleImportFile = async (file: File) => {
    if (isReadOnly) return;
    importAbortRef.current?.abort();
    const controller = new AbortController();
    importAbortRef.current = controller;
    setIsImporting(true);
    setImportError(null);
    try {
      const data = await importCompetitionWithNoticesFromFile(file, { signal: controller.signal });
      // 导入会覆盖当前存储，损坏状态下先自动下载原始数据。
      if (!await backupCorruptDataBeforeOverwrite()) return;
      if (hasSavedEvent) {
        setPendingImport(data);
        return;
      }
      applyImported(data);
    } catch (error) {
      if (isAbortError(error)) return;
      setImportError(describeImportError(error, isEnglish));
    } finally {
      if (importAbortRef.current === controller) {
        importAbortRef.current = null;
        setIsImporting(false);
      }
    }
  };

  const options: EntryOption[] = [
    {
      kind: 'single_stage',
      title: isEnglish ? 'Single-stage event' : '单阶段赛事',
      description: isEnglish
        ? 'Use one stage with one or more groups. Choose Swiss, single-elimination, double-elimination, or a custom bracket for each group.'
        : '在同一赛段内组织一个或多个小组；每组都可选择瑞士轮、单败淘汰、双败淘汰或自定义签表。',
      highlights: isEnglish
        ? ['Set formats independently for each group', 'Use the advanced editor only when needed', 'Import player rosters with automatic numbering']
        : ['各小组可独立设置赛制', '需要时再展开高级签表编辑器', '导入选手名单并自动补齐编号'],
    },
    {
      kind: 'multi_stage',
      title: isEnglish ? 'Multi-stage event' : '多阶段赛事',
      description: isEnglish
        ? 'Connect stages and decide how players advance between them.'
        : '组合多个赛段，设置选手的晋级去向和落位规则，适合小组赛、突围赛与淘汰赛等组合赛制。',
      highlights: isEnglish
        ? ['Define stages, groups and advancement rules', 'Poetry Cup S3, S4 and Resonance Cup presets']
        : ['自定义赛段、小组与晋级规则', '内置诗意杯 S3、S4 与共鸣杯预设'],
    },
  ];
  const isBusy = loadStatus === 'loading' || isImporting;
  const writeDisabled = isReadOnly || isBusy;

  return (
    <div className="setup-shell flex flex-col">
      <StorageBanner />
      <WriterLockBanner />
      <AppUpdatePrompt />
      <SetupPageHeader
        title={t.appName}
        description={isEnglish ? 'Choose how to organize your tournament or open a saved event.' : '选择赛事类型开始设置，或继续已有赛事。'}
        icon={Trophy}
        onShowHelp={() => setShowHelp(true)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        {loadStatus === 'corrupt' && (
          <section className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-4">
            <div className="text-sm font-semibold text-rose-200">
              {isEnglish ? 'Saved event data is corrupted' : '已保存的赛事数据损坏'}
            </div>
            <p className="text-sm leading-relaxed text-rose-200/80">
              {isEnglish
                ? 'A stored record exists but cannot be read. Creating a new event or importing a file will overwrite it, so the original records are downloaded as recovered-*.json first. You can also export them now.'
                : '检测到本地存在赛事记录，但内容无法读取。新建赛事或导入文件会覆盖原有记录，继续前会自动把原始数据下载为 recovered-*.json；也可以现在手动导出。'}
            </p>
            {corruptReason && (
              <p className="break-all text-xs text-rose-300">
                {isEnglish ? 'Detected in: ' : '损坏位置：'}
                {corruptReason}
              </p>
            )}
            <button
              onClick={() => void downloadRecoveredData()}
              type="button"
              className="flex min-h-11 items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60"
            >
              <Download className="size-4 shrink-0" aria-hidden="true" />
              {isEnglish ? 'Export raw records' : '导出原始数据'}
            </button>
          </section>
        )}

        {loadStatus === 'recovery' && (
          <section className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
            <div className="text-sm font-semibold text-amber-100">
              {isEnglish ? 'The newest saved version could not be verified' : '无法确认最新赛事存档'}
            </div>
            <p className="text-sm leading-relaxed text-amber-100/80">
              {isEnglish
                ? 'The browser database could not be read. Any available local copy may be older, so it was not opened automatically. Export the raw records before replacing them.'
                : '浏览器数据库读取失败。当前可读的本地副本可能不是最新版本，因此没有自动载入。替换赛事前会先导出原始记录。'}
            </p>
            {corruptReason && (
              <p className="break-all text-xs text-amber-200">{corruptReason}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void downloadRecoveredData()}
                type="button"
                className="flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100 transition-colors hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
              >
                <Download className="size-4 shrink-0" aria-hidden="true" />
                {isEnglish ? 'Export raw records' : '导出原始数据'}
              </button>
              {recoveryCompetition && (
                <button
                  onClick={() => void restoreRecoveryCopy()}
                  disabled={isReadOnly || isImporting}
                  type="button"
                  className="flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-300/50 bg-amber-300/15 px-3 py-2 text-xs text-amber-50 transition-colors hover:bg-amber-300/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PlayCircle className="size-4 shrink-0" aria-hidden="true" />
                  {isEnglish ? 'Use available local copy' : '使用可读的本地副本'}
                </button>
              )}
            </div>
          </section>
        )}

        {hasSavedEvent && (
          <section aria-label={isEnglish ? 'Saved event' : '本地赛事'} className="workspace-panel workspace-panel-primary flex flex-col gap-4 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                <PlayCircle className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-medium text-slate-400">{isEnglish ? 'Current saved event' : '当前赛事存档'}</h2>
                <p className="mt-1 break-words text-lg font-semibold leading-snug text-slate-100">{competition.name}</p>
                <p className="mt-1 text-xs text-slate-400">{importedKindLabel(competition)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/workspace')}
              disabled={isImporting}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-stretch rounded-lg border border-gold-500/30 bg-gold-500/15 px-4 py-2 text-sm font-medium text-gold-300 transition-colors hover:bg-gold-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/60 disabled:cursor-not-allowed disabled:opacity-50 sm:self-center"
            >
              {isEnglish ? 'Continue current event' : '继续当前赛事'}
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </button>
          </section>
        )}

        {loadStatus === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-400">
            <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-slate-500 border-t-transparent" aria-hidden="true" />
            {isEnglish ? 'Checking local event data…' : '正在检查本地赛事存档…'}
          </p>
        )}

        <section aria-labelledby="entry-create-heading" className="space-y-3">
          <h2 id="entry-create-heading" className="workspace-panel-heading">{isEnglish ? 'New event' : '新建赛事'}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {options.map(option => (
              <section key={option.kind} className="workspace-panel flex min-w-0 flex-col rounded-xl p-4 sm:p-6" aria-label={option.title}>
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300 sm:size-12">
                    {option.kind === 'single_stage'
                      ? <Trophy className="size-5" aria-hidden="true" />
                      : <Layers className="size-5" aria-hidden="true" />}
                  </span>
                  <h3 className="text-lg font-semibold text-slate-100 sm:text-xl">{option.title}</h3>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-400">{option.description}</p>
                <ul className="mt-4 flex-1 space-y-2.5 text-sm text-slate-300">
                  {option.highlights.map(highlight => (
                    <li key={highlight} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => chooseKind(option.kind)}
                  disabled={writeDisabled}
                  className="mt-5 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-gold-500/30 bg-gold-500/15 px-4 py-2 text-sm font-medium text-gold-300 transition-colors hover:bg-gold-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400/60 disabled:cursor-not-allowed disabled:opacity-50 sm:mt-6"
                >
                  {isEnglish ? 'Open setup' : '进入设置'}
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </button>
              </section>
            ))}
          </div>
        </section>

        <section className="workspace-panel flex flex-col gap-3 rounded-xl p-4 sm:p-5" aria-labelledby="entry-import-heading">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                <FileUp className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="entry-import-heading" className="font-semibold text-slate-100">
                  {isEnglish ? 'Import tournament data' : '导入赛事数据'}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  {isEnglish
                    ? 'Choose an exported JSON file to restore an event. Its type is detected automatically.'
                    : '选择之前导出的 JSON 文件，自动识别赛事类型并恢复赛事。'}
                </p>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              disabled={writeDisabled}
              onChange={event => {
                const file = event.target.files?.[0];
                if (fileInputRef.current) fileInputRef.current.value = '';
                if (file) void handleImportFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={writeDisabled}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-700/60 bg-slate-800/60 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileUp className="size-4 shrink-0" aria-hidden="true" />
              {isEnglish ? 'Choose JSON' : '选择 JSON 文件'}
            </button>
          </div>
          {isImporting && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-800/50 p-3 text-sm text-slate-300" role="status">
              <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" aria-hidden="true" />
              <span className="min-w-0 flex-1">{isEnglish ? 'Parsing backup file…' : '正在解析备份文件…'}</span>
              <button
                type="button"
                onClick={() => importAbortRef.current?.abort()}
                className="min-h-11 shrink-0 rounded-lg border border-slate-600/70 px-3 text-xs text-slate-200 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {isEnglish ? 'Cancel import' : '取消导入'}
              </button>
            </div>
          )}
          {importError && (
            <p role="alert" className="break-words rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">{importError}</p>
          )}
        </section>
      </main>

      <footer className="px-3 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-center text-xs text-slate-500">
        {t.footerCopyright}
      </footer>

      <ConfirmDialog
        isOpen={pendingKind !== null || pendingImport !== null}
        onClose={() => {
          setPendingKind(null);
          setPendingImport(null);
        }}
        title={isEnglish ? 'Replace current event' : '替换当前赛事'}
        message={
          pendingImport
            ? (isEnglish
                ? `Detected ${importedKindLabel(pendingImport.competition)}. Importing will replace "${competition.name}".${pendingImport.notices.includes('rank-pairs-fill-policy-defaulted-to-advance') ? ' A legacy rank-paired stage will use direct advancement for unpaired players.' : ''} Continue?`
                : `识别为${importedKindLabel(pendingImport.competition)}。导入后将替换当前赛事「${competition.name}」，是否继续？${pendingImport.notices.includes('rank-pairs-fill-policy-defaulted-to-advance') ? ' 旧版组内名次配对赛段的落单选手将按直接晋级下一赛段处理。' : ''}`)
            : (isEnglish
                ? `The current event "${competition.name}" will be replaced. Continue?`
                : `当前赛事「${competition.name}」将被替换，是否继续？`)
        }
        confirmText={isEnglish ? 'Continue' : '继续'}
        onConfirm={() => {
          if (pendingImport) {
            applyImported(pendingImport);
            setPendingImport(null);
            return;
          }
          const kind = pendingKind;
          setPendingKind(null);
          if (kind) void openKind(kind);
        }}
      />

      <Suspense fallback={null}>
        <HelpPage isOpen={showHelp} onClose={() => setShowHelp(false)} />
      </Suspense>
    </div>
  );
}
