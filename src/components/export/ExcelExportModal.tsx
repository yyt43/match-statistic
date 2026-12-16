import { useState, useEffect, useMemo, useRef } from 'react';
import type { TournamentCompetition } from '../../types';
import type { AppLanguage } from '../../i18n/data';
import { X, Download, FileSpreadsheet, Trophy, Swords, Users, Calendar, Layers, AlertTriangle, Loader2, GitBranch } from 'lucide-react';
import { useTournamentStore, useCurrentGroup } from '../../store/useTournamentStore';
import {
  getRankingTableData,
  getMatchTableData,
  getEliminationBracketTableData,
  exportAllGroupsRankingToExcel,
  exportStageRankingToExcel,
  exportAllGroupsCurrentRoundMatchesToExcel,
  exportAllGroupsToExcel,
  exportAllGroupsBracketsToExcel,
  exportEliminationBracketToExcel,
  exportGroupSummaryToExcel,
  exportSingleSheetToExcel,
  buildMultiStageSummarySheets,
} from '../../utils/export/excelExport';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import type { TournamentGroup } from '../../types';
import { useLanguagePreference } from '../../i18n/context';
import { formatText } from '../../i18n/data';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { isAbortError } from '../../utils/async';
import { getGroupDisplayName, getOrderedStages, getStageGroups, isMultiStageCompetition } from '../../utils/multiStage';
import { buildFinalStandings } from '../../utils/advancement';
import { clampPreviewRound, resolvePreviewGroup } from './exportPreviewState';

/** 多阶段导出：工作表名带赛段，并把汇总工作表并入同一个工作簿。 */
function buildExportExtras(competition: TournamentCompetition, language: AppLanguage) {
  return {
    groupLabel: (group: TournamentGroup) => getGroupDisplayName(competition, group),
    extraSheets: buildMultiStageSummarySheets(
      buildFinalStandings(competition),
      competition.stageAdvancements ?? [],
      new Map(getOrderedStages(competition).map(stage => [stage.id, stage.name])),
      language
    ),
  };
}

type ExportType = 'ranking' | 'match' | 'summary' | 'bracket';

interface ExcelExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: ExportType;
}

export function ExcelExportModal({ isOpen, onClose, initialType = 'ranking' }: ExcelExportModalProps) {
  const [activeType, setActiveType] = useState<ExportType>(initialType);
  const [exportAllGroups, setExportAllGroups] = useState(false);
  // 多阶段赛事：按赛段批量导出排行榜（一个赛段 = 该赛段全部小组）。
  const [stageFilterId, setStageFilterId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportPhase, setExportPhase] = useState<'idle' | 'loading' | 'building' | 'saving'>('idle');
  const [exportProgress, setExportProgress] = useState(0);
  // 预览小组/轮次只改弹窗本地状态，不再改全局 currentGroupIndex/viewRound（P1-15）。
  // 初始值直接取当前全局组，避免首次渲染闪一下第 1 组。
  const [previewGroupIndex, setPreviewGroupIndex] = useState(
    () => useTournamentStore.getState().competition.currentGroupIndex,
  );
  const [previewRound, setPreviewRound] = useState(() => useTournamentStore.getState().viewRound);
  const currentGroup = useCurrentGroup();
  const competition = useTournamentStore(state => state.competition);
  const { language, t } = useLanguagePreference();
  const dialogRef = useRef<HTMLDivElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  // 导出进度节流：百分比变化 ≥2 或距上次更新 ≥100ms 才写 state，避免每 tick 重渲染整表。
  const progressThrottleRef = useRef({ percent: 0, at: 0 });
  const updateExportProgress = (percent: number) => {
    const next = Math.max(0, Math.min(100, Math.round(percent)));
    const now = performance.now();
    const previous = progressThrottleRef.current;
    if (next - previous.percent < 2 && now - previous.at < 100) return;
    progressThrottleRef.current = { percent: next, at: now };
    setExportProgress(next);
  };

  useEscapeClose(isOpen && !isExporting, onClose);
  useFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    if (isOpen) {
      const state = useTournamentStore.getState();
      const groups = state.competition.groups;
      const activeGroup = groups[state.competition.currentGroupIndex] ?? groups[0];
      setActiveType(initialType);
      setExportAllGroups(false);
      setStageFilterId(null);
      setExportProgress(0);
      progressThrottleRef.current = { percent: 0, at: 0 };
      setPreviewGroupIndex(Math.max(0, groups.findIndex(group => group.id === activeGroup.id)));
      setPreviewRound(clampPreviewRound(activeGroup, state.viewRound));
    }
  }, [isOpen, initialType]);

  // 只有「排行榜」支持按赛段导出；切到其它类型时清空赛段选择。
  useEffect(() => {
    if (activeType !== 'ranking') setStageFilterId(null);
  }, [activeType]);

  useEffect(() => () => exportAbortRef.current?.abort(), []);

  // Hook 必须在 isOpen 提前 return 之前调用；关闭时这些派生值只算不用。
  const allGroups = competition.groups;
  const availableGroups = allGroups.filter(g => g.currentRound > 0);
  const hasBracket = (group: TournamentGroup) => Boolean(group.eliminationBracket || group.graph);
  const previewGroup = resolvePreviewGroup(allGroups, previewGroupIndex, currentGroup);
  const isRanking = activeType === 'ranking';
  const isSummary = activeType === 'summary';
  const isBracket = activeType === 'bracket';
  const tableData = useMemo(
    () => (isRanking
      ? getRankingTableData(previewGroup, language)
      : isSummary
        ? getRankingTableData(previewGroup, language)
        : isBracket
          ? getEliminationBracketTableData(previewGroup, language)
          : getMatchTableData(previewGroup, previewRound, language)),
    [isRanking, isSummary, isBracket, previewGroup, previewRound, language],
  );

  if (!isOpen) return null;

  const hasMultipleGroups = allGroups.length > 1;
  const hasAvailableGroups = availableGroups.length > 1;

  const isGroupRoundComplete = (g: TournamentGroup): boolean => {
    if (g.currentRound === 0) return false;
    const ms = g.matches.filter(m => m.round === g.currentRound);
    return ms.length > 0 && ms.every(m => m.result !== 'pending');
  };
  const allAvailableGroupsRoundComplete = availableGroups.every(isGroupRoundComplete);

  // 按赛段导出：只列出多阶段赛事的赛段，赛段全部小组完成才可选。
  const multiStage = isMultiStageCompetition(competition);
  const orderedStages = multiStage ? getOrderedStages(competition) : [];
  const selectedStage = orderedStages.find(stage => stage.id === stageFilterId) ?? null;
  const stageGroups = selectedStage ? getStageGroups(competition, selectedStage) : [];
  const stageGroupsWithData = stageGroups.filter(group => group.currentRound > 0);
  const isStageCompleted = (stage: (typeof orderedStages)[number]): boolean => {
    const groups = getStageGroups(competition, stage);
    return groups.length > 0 && groups.every(group => group.status === 'completed');
  };

  const canExportRanking = selectedStage
    ? stageGroups.length > 0 && stageGroups.every(group => group.status === 'completed')
    : exportAllGroups
      ? allAvailableGroupsRoundComplete
      : isGroupRoundComplete(previewGroup);
  const rankingBlockedReason = !canExportRanking
    ? (selectedStage
        ? t.stageNotCompleted
        : exportAllGroups ? t.blockedReasonAllExcel : t.blockedReasonSingleExcel)
    : '';

  const handlePreviewGroup = (idx: number) => {
    const targetGroup = allGroups[idx];
    if (!targetGroup) return;
    setExportAllGroups(false);
    setStageFilterId(null);
    setPreviewGroupIndex(idx);
    setPreviewRound(Math.max(1, targetGroup.currentRound));
  };

  const handleSelectStage = (stageId: string) => {
    setActiveType('ranking');
    setExportAllGroups(true);
    setStageFilterId(stageId);
  };

  const handleDownload = async () => {
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    setExportPhase('loading');
    setExportProgress(0);
    progressThrottleRef.current = { percent: 0, at: 0 };
    const options = {
      signal: controller.signal,
      onProgress: (progress: { percent: number }) => updateExportProgress(progress.percent),
    };

    try {
      if (isSummary) {
        if (exportAllGroups) {
          await exportAllGroupsToExcel(
            availableGroups,
            competition.name,
            language,
            options,
            buildExportExtras(competition, language)
          );
        } else {
          await exportGroupSummaryToExcel(
            previewGroup,
            competition.name,
            language,
            options,
            buildExportExtras(competition, language)
          );
        }
        return;
      }

      if (isBracket) {
        if (!hasBracket(previewGroup)) {
          alert(language === 'en' ? 'This group has no fixed bracket.' : '该小组暂无数据。');
          return;
        }
        setExportPhase('saving');
        const extras = buildExportExtras(competition, language);
        if (exportAllGroups) {
          await exportAllGroupsBracketsToExcel(availableGroups, competition.name, language, options, extras);
        } else {
          await exportEliminationBracketToExcel(previewGroup, competition.name, language, options);
        }
        return;
      }

      setExportPhase('building');
      const extras = buildExportExtras(competition, language);
      if (selectedStage && isRanking) {
        await exportStageRankingToExcel(
          stageGroupsWithData,
          competition.name,
          selectedStage.name,
          language,
          options,
          extras
        );
        return;
      }
      if (exportAllGroups) {
        if (isRanking) {
          await exportAllGroupsRankingToExcel(availableGroups, competition.name, language, options, extras);
        } else {
          await exportAllGroupsCurrentRoundMatchesToExcel(availableGroups, competition.name, language, options, extras);
        }
      } else {
        setExportPhase('saving');
        const { headers, rows } = isRanking
          ? getRankingTableData(previewGroup, language)
          : getMatchTableData(previewGroup, previewRound, language);
        const data: (string | number)[][] = [headers, ...rows];
        const sheetName = isRanking ? t.ranking : formatText(t.roundN, { round: previewRound });
        const fileName = isRanking
          ? `${competition.name}-${previewGroup.name}-${t.ranking}.xlsx`
          : `${competition.name}-${previewGroup.name}-${formatText(t.roundN, { round: previewRound })} ${t.matchTable}.xlsx`;
        await exportSingleSheetToExcel(sheetName, data, fileName, options, {
          extraSheets: buildExportExtras(competition, language).extraSheets,
        });
      }
    } catch (err) {
      if (!isAbortError(err)) {
        console.error('Excel export failed:', err);
        alert(t.exportFailedAlert);
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
        setIsExporting(false);
        setExportPhase('idle');
        setExportProgress(0);
      }
    }
  };

  const exportPhaseText: Record<typeof exportPhase, string> = {
    idle: '',
    loading: t.exportingLoading,
    building: t.exportingBuilding,
    saving: t.exportingSaving,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1} className="relative w-full max-w-5xl max-h-[90vh] bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            {t.excelExportTitle}
          </h3>
          <button
            onClick={onClose}
            disabled={isExporting}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-700 space-y-3">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveType('ranking')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeType === 'ranking'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Trophy className="w-4 h-4" />
              {t.ranking}
            </button>
            <button
              onClick={() => setActiveType('match')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeType === 'match'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Swords className="w-4 h-4" />
              {t.matchTable}
            </button>
            <button
              onClick={() => setActiveType('summary')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeType === 'summary'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Layers className="w-4 h-4" />
              {t.summary}
            </button>
            <button
              onClick={() => setActiveType('bracket')}
              disabled={!hasBracket(previewGroup)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                activeType === 'bracket'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <GitBranch className="w-4 h-4" />
              {language === 'en' ? 'Bracket' : '淘汰签表'}
            </button>
          </div>

          {multiStage && isRanking && (
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-xs text-slate-500 shrink-0">{t.exportByStage}</span>
              <div className="flex gap-1.5 flex-wrap">
                {orderedStages.map(stage => {
                  const completed = isStageCompleted(stage);
                  const active = stageFilterId === stage.id;
                  return (
                    <button
                      key={stage.id}
                      onClick={() => handleSelectStage(stage.id)}
                      disabled={!completed}
                      title={completed ? stage.name : t.stageNotCompleted}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 border border-transparent'
                      }`}
                    >
                      {stage.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasMultipleGroups && (
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500 shrink-0" />
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => { setStageFilterId(null); setExportAllGroups(true); }}
                  disabled={!hasAvailableGroups}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                    exportAllGroups && !selectedStage
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 border border-transparent'
                  }`}
                >
                  {t.allGroups}
                </button>
                {allGroups.map((group, idx) => (
                  <button
                    key={group.id}
                    onClick={() => handlePreviewGroup(idx)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                      !exportAllGroups && !selectedStage && idx === previewGroupIndex
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    {getGroupDisplayName(competition, group)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeType === 'match' && !exportAllGroups && previewGroup.currentRound > 0 && !isSummary && (
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
              <div className="flex gap-1.5 flex-wrap">
                {Array.from({ length: previewGroup.currentRound }, (_, i) => i + 1).map(round => (
                  <button
                    key={round}
                    onClick={() => setPreviewRound(round)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                      previewRound === round
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    {formatText(t.roundN, { round })}
                    {round === previewGroup.currentRound && (
                      <span className="ml-1 text-[10px] text-emerald-400">{t.current}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-auto p-5 bg-slate-950/50">
          {(isRanking || isSummary) && !canExportRanking && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-300/90 leading-relaxed">
                {rankingBlockedReason}
              </div>
            </div>
          )}
          {selectedStage ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Layers className="w-12 h-12 text-emerald-400/50 mb-4" />
              <p className="text-slate-300 font-medium mb-2">
                {formatText(t.exportStageExcelInfo, {
                  stage: selectedStage.name,
                  count: stageGroupsWithData.length,
                })}
              </p>
              <div className="max-w-md space-y-1.5 text-slate-500 text-sm">
                <p>· {t.exportAllGroupsTip1}</p>
                <p>· {t.exportAllGroupsTip2}</p>
                <p>· {formatText(t.exportAllGroupsTip4, { count: stageGroupsWithData.length })}</p>
              </div>
            </div>
          ) : exportAllGroups ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Users className="w-12 h-12 text-emerald-400/50 mb-4" />
              <p className="text-slate-300 font-medium mb-2">
                {formatText(
                  isRanking
                    ? t.exportAllGroupsExcelRankingInfo
                    : isSummary
                      ? t.exportAllGroupsExcelSummaryInfo
                      : isBracket
                        ? (language === 'en'
                            ? `Will export brackets for up to ${availableGroups.length} groups`
                            : `将导出全部 ${availableGroups.length} 个小组中的固定签表`)
                        : t.exportAllGroupsExcelMatchInfo,
                  { count: availableGroups.length }
                )}
              </p>
              <div className="max-w-md space-y-1.5 text-slate-500 text-sm">
                <p>· {t.exportAllGroupsTip1}</p>
                <p>· {t.exportAllGroupsTip2}</p>
                {isSummary && <p>· {t.exportAllGroupsTip3Summary}</p>}
                {!isRanking && !isSummary && (
                  <p>· {isBracket
                    ? (language === 'en'
                        ? 'Only groups with fixed brackets are included.'
                        : '仅包含已生成固定签表的小组。')
                    : t.exportAllGroupsTip3Match}</p>
                )}
                <p>· {formatText(t.exportAllGroupsTip4, { count: availableGroups.length })}</p>
              </div>
            </div>
          ) : previewGroup.currentRound === 0 ? (
            <div className="text-center text-slate-500 py-20">
              {t.noRankingData}
            </div>
          ) : (
            <div className="flex justify-center">
              <div className="inline-block">
                <div className="mb-3 text-sm text-slate-400">
                  {previewGroup.name}
                  {isRanking && ` · ${t.ranking}`}
                  {isSummary && ` · ${t.summary}`}
                  {isBracket && ` · ${language === 'en' ? 'Bracket' : '淘汰签表'}`}
                  {!isRanking && !isSummary && !isBracket && ` · ${formatText(t.roundN, { round: previewRound })}`}
                </div>
                <table className="border-collapse bg-slate-800/60 rounded-lg overflow-hidden">
                  <thead>
                    <tr>
                      {tableData.headers.map((h, i) => (
                        <th
                          key={i}
                          className="px-4 py-2.5 text-left text-xs font-semibold text-slate-300 bg-slate-700/50 border-b border-slate-700 whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tableData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={tableData.headers.length} className="px-4 py-8 text-center text-slate-500 text-sm">
                          {t.noData}
                        </td>
                      </tr>
                    ) : (
                      tableData.rows.map((row, ri) => (
                        <tr key={ri} className="border-b border-slate-700/40 last:border-0">
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`px-4 py-2 text-sm text-slate-200 whitespace-nowrap ${
                                ci === 0 ? 'text-slate-400 font-medium' : ''
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-slate-700">
          {isExporting && (
            <div className="mr-auto flex items-center gap-2" role="status" aria-live="polite">
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-200"
                  style={{ width: `${Math.max(4, exportProgress)}%` }}
                />
              </div>
              <span className="min-w-8 text-xs tabular-nums text-slate-400">{exportProgress}%</span>
            </div>
          )}
          <button
            onClick={isExporting ? () => exportAbortRef.current?.abort() : onClose}
            className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            {isExporting ? t.cancelExport : t.cancel}
          </button>
          <button
            onClick={handleDownload}
            disabled={isExporting || ((isRanking || isSummary) && !canExportRanking) || (isBracket && !hasBracket(previewGroup))}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {exportPhaseText[exportPhase] || t.exportingSimple}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                {(isRanking || isSummary) && !canExportRanking
                  ? t.roundNotFinished
                  : isBracket && !hasBracket(previewGroup)
                    ? (language === 'en' ? 'No fixed bracket' : '暂无数据')
                    : t.downloadExcel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
