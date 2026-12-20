import { Swords, Trophy, Award, Medal, ChevronDown, ChevronUp, Dice3, Pencil, GripVertical } from 'lucide-react';
import { useTournamentStore, useCurrentGroup } from '../../store/useTournamentStore';
import { useShallow } from 'zustand/react/shallow';
import { RoundTabs } from '../competition/RoundTabs';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { formatRecordedDoubleLoss, matchNumber } from '../../utils/matchResult';
import type { Match, MatchResult } from '../../types';
import { useId, useMemo, useRef, useState, useEffect } from 'react';
import { useLanguagePreference } from '../../i18n/context';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { ResultButtons } from './ResultButtons';
import { RoundEditor } from './RoundEditor';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { EliminationBracketTree } from '../competition/EliminationBracketTree';

const matchPanel = 'workspace-panel workspace-panel-primary min-w-0 rounded-2xl p-3 sm:p-4';
const headerAction = 'inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-700/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400';

interface MatchListProps {
  testMode?: boolean;
}
export function MatchList({ testMode = false }: MatchListProps) {
  const currentGroup = useCurrentGroup();
  const {
    viewRound,
    updateMatchResult,
    competition,
    randomGenerateAllGroups,
    randomGenerateCurrentRoundAllGroups,
    batchUpdateRoundMatches,
    reorderMatches,
    isRandomGenerating,
    randomGenerateProgress,
    overrideMatchResult,
  } = useTournamentStore(useShallow(state => ({
    viewRound: state.viewRound,
    updateMatchResult: state.updateMatchResult,
    competition: state.competition,
    randomGenerateAllGroups: state.randomGenerateAllGroups,
    randomGenerateCurrentRoundAllGroups: state.randomGenerateCurrentRoundAllGroups,
    batchUpdateRoundMatches: state.batchUpdateRoundMatches,
    reorderMatches: state.reorderMatches,
    isRandomGenerating: state.isRandomGenerating,
    randomGenerateProgress: state.randomGenerateProgress,
    overrideMatchResult: state.overrideMatchResult,
  })));
  const [expandedMatch, setExpandedMatch] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [bracketView, setBracketView] = useState(false);
  // 拖拽改序状态
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  // 统一确认弹窗（替代 window.confirm）
  const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; message: string; onConfirm: () => void }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  const [overrideRequest, setOverrideRequest] = useState<{
    matchId: string;
    result: Exclude<MatchResult, 'pending'>;
    player1Games?: number;
    player2Games?: number;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const overrideDialogRef = useRef<HTMLDivElement>(null);
  const overrideTitleId = useId();
  const overrideDescId = useId();
  useEscapeClose(overrideRequest !== null, () => setOverrideRequest(null));
  useFocusTrap(overrideRequest !== null, overrideDialogRef);

  useEffect(() => {
    if (currentGroup.currentRound === 0) {
      setEditMode(false);
      setExpandedMatch(null);
    }
  }, [currentGroup.currentRound]);
  
  const matches = useMemo(() => {
    return currentGroup.matches.filter(m => m.round === viewRound);
  }, [currentGroup.matches, viewRound]);
  
  const playerMap = useMemo(() => {
    const map = new Map();
    currentGroup.players.forEach(p => map.set(p.id, p));
    return map;
  }, [currentGroup.players]);

  const { language } = useLanguagePreference();
  const isEnglish = language === 'en';

  const getPlayerName = (id: string) => {
    if (id === 'bye') return isEnglish ? 'Bye' : '轮空';
    const player = playerMap.get(id);
    return player ? getPlayerDisplayName(player) : (isEnglish ? 'Unknown player' : '未知选手');
  };

  const getPlayerUid = (id: string) => {
    if (id === 'bye') return '';
    return playerMap.get(id)?.profile?.uid ?? '';
  };

  const getPlayerRank = (id: string) => {
    if (id === 'bye') return null;
    return playerMap.get(id)?.previousRank;
  };

  const getPlayerRecord = (id: string) => {
    if (id === 'bye') return null;
    const p = playerMap.get(id);
    return `${p?.wins || 0}-${p?.losses || 0}`;
  };

  const canEdit = (match: Match) => {
    if (match.isBye) return false;
    if (hasFixedBracket && match.round > currentGroup.currentRound) return false;
    if (hasFixedBracket && match.bracketNodeId && match.result !== 'pending') {
      const downstreamPlayed = currentGroup.matches.some(candidate =>
        candidate.bracketNodeId
        && candidate.round > match.round
        && !candidate.isBye && candidate.result !== 'pending'
      );
      if (downstreamPlayed) return false;
    }
    // 加赛比赛始终允许编辑（即使比赛已结束）
    if (match.isPlayoff) return !!match.playoffBracketId;
    if (currentGroup.status === 'completed') return false;
    if (viewRound !== currentGroup.currentRound) return false;
    return true;
  };

  const isWinner = (match: Match, playerNum: 1 | 2) => {
    if (match.result === 'player1') return playerNum === 1;
    if (match.result === 'player2') return playerNum === 2;
    return false;
  };

  const isLoser = (match: Match, playerNum: 1 | 2) => {
    if (match.result === 'player1') return playerNum === 2;
    if (match.result === 'player2') return playerNum === 1;
    return false;
  };

  const isDraw = (match: Match) => match.result === 'draw';

  const getEvidenceStatusLabel = (status: Match['evidenceVerificationStatus']) => {
    const labels = isEnglish
      ? {
          not_required: 'Optional',
          pending: 'Pending',
          verified: 'Verified',
          mismatch: 'Mismatch',
          unreadable: 'Unreadable',
          missing: 'Missing',
        }
      : {
          not_required: '无需核验',
          pending: '待核验',
          verified: '已核验',
          mismatch: '证据不符',
          unreadable: '图片不清',
          missing: '缺少截图',
        };
    return status ? labels[status] : '';
  };

  const getRankIcon = (rank: number | undefined) => {
    if (!rank) return null;
    if (rank === 1) return <Trophy aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-gold-300" />;
    if (rank === 2) return <Medal aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-slate-300" />;
    if (rank === 3) return <Award aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-slate-400" />;
    return null;
  };

  const getResultText = (match: Match) => {
    if (match.isBye) return isEnglish ? 'Bye' : '轮空';
    if (match.result === 'pending' && match.round > currentGroup.currentRound) {
      return isEnglish ? 'Future round' : '后续轮次';
    }
    if (match.isPlayoff && match.playoffBracketId) {
      const bracket = currentGroup.playoffBrackets?.find(b => b.id === match.playoffBracketId);
      return isEnglish
        ? `${bracket?.startRank ?? '?'}th-place tie group · Stage ${match.playoffStage} · ${match.playoffRole === 'placement' ? '3rd/4th place match · ' : ''}${match.result === 'pending' ? 'Pending' : 'Completed'}`
        : `第${bracket?.startRank ?? '?'}名同分组 · 第${match.playoffStage}阶段 · ${match.playoffRole === 'placement' ? '第3/4名赛 · ' : ''}${match.result === 'pending' ? '待进行' : '已完成'}`;
    }
    if (match.result === 'pending') return isEnglish ? 'Pending' : '待进行';
    if (match.preDrop) return isEnglish ? 'Pre-drop' : '赛前弃赛';
    return isEnglish ? 'Completed' : '已完成';
  };

  const renderPlayer = (match: Match, side: 1 | 2) => {
    const id = side === 1 ? match.player1Id : match.player2Id;
    const name = getPlayerName(id);
    const uid = getPlayerUid(id);
    const record = getPlayerRecord(id);
    const winner = id !== 'bye' && isWinner(match, side);
    const loser = !match.isBye && id !== 'bye' && isLoser(match, side);
    const right = side === 2;

    return (
      <div className={right ? 'min-w-0 text-right' : 'min-w-0'}>
        <div className={`flex items-start gap-1 ${right ? 'flex-row-reverse' : ''}`}>
          {getRankIcon(getPlayerRank(id))}
          <span title={name} className={`line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight ${loser || id === 'bye' ? 'text-slate-300' : 'text-slate-50'}`}>
            {name}
          </span>
        </div>
        {(winner || loser || record) && (
          <div className={`mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-tight ${right ? 'justify-end' : ''}`}>
            {winner && <span className="font-semibold text-emerald-300">{isEnglish ? 'Win' : '胜'}</span>}
            {loser && <span className="text-slate-300">{isEnglish ? 'Loss' : '负'}</span>}
            {record && <span className="tabular-nums text-slate-400">{record}</span>}
          </div>
        )}
        {uid && <div title={`UID ${uid}`} className="mt-0.5 truncate font-mono text-[11px] leading-tight text-slate-400">UID {uid}</div>}
      </div>
    );
  };

  // 赛前弃赛时的弃赛方文本（在卡片底部展示）
  const getPreDropNote = (match: Match): string | null => {
    if (!match.preDrop) return null;
    if (match.result === 'player1') {
      return isEnglish
        ? `${getPlayerName(match.player2Id) || 'Right side'} pre-dropped · ${getPlayerName(match.player1Id) || 'Left side'} wins`
        : `${getPlayerName(match.player2Id) || '右侧'} 赛前弃赛 · ${getPlayerName(match.player1Id) || '左侧'}直接获胜`;
    }
    if (match.result === 'player2') {
      return isEnglish
        ? `${getPlayerName(match.player1Id) || 'Left side'} pre-dropped · ${getPlayerName(match.player2Id) || 'Right side'} wins`
        : `${getPlayerName(match.player1Id) || '左侧'} 赛前弃赛 · ${getPlayerName(match.player2Id) || '右侧'}直接获胜`;
    }
    return null;
  };

  const handleSetResult = (matchId: string, result: MatchResult, player1Games?: number, player2Games?: number, preDrop?: boolean) => {
    const match = currentGroup.matches.find(m => m.id === matchId);
    if (
      match
      && hasFixedBracket
      && match.bracketNodeId
      && match.result !== 'pending'
      && !canEdit(match)
    ) {
      setConfirmState({
        open: true,
        title: isEnglish ? 'Cannot change result' : '无法修改赛果',
        message: isEnglish
          ? 'A later-round match already has a result. Undo those later rounds before changing this result.'
          : '后续轮次已有赛果。请先撤回后续轮次，再修改本场结果。',
        onConfirm: () => {},
      });
      return;
    }
    if (match && match.result !== 'pending'
      && (match.resultSource === 'import' || match.resultSource === 'referee_override')
      && (match.result !== result || match.player1Games !== player1Games || match.player2Games !== player2Games)) {
      if (result === 'pending') {
        setConfirmState({
          open: true,
          title: isEnglish ? 'Reset imported result' : '重置导入结果',
          message: isEnglish
            ? 'Imported results cannot be reset directly. Use the referee override path with a new result.'
            : '导入结果不能直接清空，请通过裁判改判写入新的正式结果。',
          onConfirm: () => {},
        });
        return;
      }
      setOverrideRequest({
        matchId,
        result: result as Exclude<MatchResult, 'pending'>,
        player1Games,
        player2Games,
      });
      setOverrideReason('');
      return;
    }
    if (match?.isPlayoff && (result !== match.result || !!preDrop !== !!match.preDrop)
      && currentGroup.matches.some(m => m.isPlayoff && (m.playoffBracketId === match.playoffBracketId
        ? (m.playoffStage ?? 1) > (match.playoffStage ?? 1)
        : currentGroup.playoffBrackets?.some(b => b.id === match.playoffBracketId && b.cut === 'direct')))) {
      setConfirmState({
        open: true,
        title: isEnglish ? 'Change playoff result' : '修改加赛结果',
        message: isEnglish ? 'Dependent playoff matches and scores will be cleared.' : '将清除依赖本场的后续加赛对阵与赛果。',
        onConfirm: () => updateMatchResult(matchId, result, player1Games, player2Games, preDrop),
      });
      return;
    }
    updateMatchResult(matchId, result, player1Games, player2Games, preDrop);
  };

  const handleToggleExpand = (matchId: string) => {
    if (!canEdit(currentGroup.matches.find(m => m.id === matchId)!)) return;
    setExpandedMatch(expandedMatch === matchId ? null : matchId);
  };

  const isSingleElimination = currentGroup.pairingType === 'single_elimination';
  const hasFixedBracket = !!currentGroup.eliminationBracket?.lockedAt;

  useEffect(() => {
    if (!currentGroup.eliminationBracket) setBracketView(false);
  }, [currentGroup.eliminationBracket]);

  const canEditRound = useMemo(() => {
    if (!isSingleElimination || hasFixedBracket) return false;
    if (viewRound !== currentGroup.currentRound) return false;
    if (currentGroup.status === 'completed') return false;
    const roundMatches = currentGroup.matches.filter(m => m.round === viewRound);
    return roundMatches.length > 0 && roundMatches.some(m => m.result === 'pending');
  }, [isSingleElimination, hasFixedBracket, viewRound, currentGroup.currentRound, currentGroup.status, currentGroup.matches]);

  if (currentGroup.currentRound === 0) {
    return (
      <section className={matchPanel}>
        <h2 className="workspace-panel-heading flex items-center gap-2">
          <Swords aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
          {isEnglish ? 'Match list' : '对阵表'}
        </h2>
        <div className="px-2 py-10 text-center sm:py-12">
          <Swords aria-hidden="true" className="workspace-panel-icon mx-auto mb-3 size-8" />
          <p className="text-sm font-medium text-slate-200">{isEnglish ? 'Tournament has not started yet' : '比赛尚未开始'}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            {isEnglish ? 'Use “Start match” in tournament controls to generate pairings.' : '在赛事管理中点击“开始比赛”生成对阵。'}
          </p>
        </div>
      </section>
    );
  }

  const isPlayoffView = viewRound === 0;
  const roundGameType = isPlayoffView
    ? currentGroup.gameType
    : currentGroup.roundGameTypes?.[viewRound - 1] ?? currentGroup.gameType;
  const gameTypeLabel = currentGroup.pairingType === 'single_elimination'
    ? (isEnglish ? `Single elimination ${roundGameType.toUpperCase()}` : `单败淘汰 ${roundGameType.toUpperCase()}`)
    : roundGameType.toUpperCase();

  return (
    <section className={matchPanel}>
      <header className="mb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h2 className="workspace-panel-heading flex min-w-0 items-center gap-2">
              <Swords aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              <span>{isPlayoffView ? (isEnglish ? 'Playoff match list' : '加赛对阵表') : (isEnglish ? `Round ${viewRound} match list` : `第 ${viewRound} 轮对阵表`)}</span>
            </h2>
            <span className="rounded-md bg-slate-950/35 px-2 py-1 text-xs font-medium leading-tight text-slate-300">{gameTypeLabel}</span>
          </div>
          {isSingleElimination && (currentGroup.eliminationBracket || (canEditRound && !editMode)) && (
            <div className="flex flex-wrap items-center gap-2">
              {currentGroup.eliminationBracket && (
                <button type="button" onClick={() => setBracketView(value => !value)} className={headerAction}>
                  {bracketView ? (isEnglish ? 'Match list' : '对阵列表') : (isEnglish ? 'Bracket' : '签表总览')}
                </button>
              )}
              {canEditRound && !editMode && (
                <button type="button" onClick={() => setEditMode(true)} className={headerAction}>
                  <Pencil aria-hidden="true" className="size-3.5" />
                  {isEnglish ? 'Edit pairings' : '编辑对阵'}
                </button>
              )}
            </div>
          )}
        </div>
        {!editMode && <RoundTabs />}
      </header>

      {testMode && currentGroup.currentRound > 0 && !editMode && (
        <div className="mb-3 space-y-1.5">
          {isRandomGenerating && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 px-1 text-[11px] font-medium text-slate-300">
              <span>{isEnglish ? 'Generating results...' : '随机生成中...'} {randomGenerateProgress.current}/{randomGenerateProgress.total}</span>
              <span>{randomGenerateProgress.total > 0 ? Math.round((randomGenerateProgress.current / randomGenerateProgress.total) * 100) : 0}%</span>
            </div>
          )}
          {isRandomGenerating && (
            <div className="w-full h-1 rounded-full bg-slate-700/60 overflow-hidden mb-2">
              <div
                className="h-1 bg-slate-400 transition-[width]"
                style={{
                  width: `${randomGenerateProgress.total > 0 ? Math.min(100, (randomGenerateProgress.current / randomGenerateProgress.total) * 100) : 0}%`,
                }}
              />
            </div>
          )}
          <button
            disabled={isRandomGenerating}
            onClick={() => {
              if (isRandomGenerating) return;
              const currentMatches = currentGroup.matches.filter(
                m => m.round === currentGroup.currentRound && m.result === 'pending' && !m.isBye
              );
              for (const match of currentMatches) {
                const roundGt = currentGroup.roundGameTypes?.[currentGroup.currentRound - 1] ?? currentGroup.gameType;
                const winScore = roundGt === 'bo7' ? 4 : roundGt === 'bo5' ? 3 : roundGt === 'bo3' ? 2 : 1;
                if (roundGt === 'bo1') {
                  const roll = Math.random();
                  const result: MatchResult = roll < 0.5 ? 'player1' : 'player2';
                  updateMatchResult(match.id, result, result === 'player1' ? 1 : 0, result === 'player2' ? 1 : 0);
                } else {
                  const isP1Win = Math.random() < 0.5;
                  const loserGames = Math.floor(Math.random() * winScore);
                  if (isP1Win) {
                    updateMatchResult(match.id, 'player1', winScore, loserGames);
                  } else {
                    updateMatchResult(match.id, 'player2', loserGames, winScore);
                  }
                }
              }
            }}
            className={`${headerAction} w-full justify-center disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Dice3 className={`w-3 h-3 ${isRandomGenerating ? 'animate-spin' : ''}`} />
            {isEnglish ? 'Randomize current round results' : '随机生成当前轮结果'}
          </button>

          {competition.groups.filter(g => g.status === 'in_progress' && g.currentRound > 0).length > 1 && (
            <button
              disabled={isRandomGenerating}
              onClick={() => {
                if (isRandomGenerating) return;
                setConfirmState({
                  open: true,
                  title: isEnglish ? 'Confirm random generation' : '确认随机生成',
                  message: isEnglish ? 'Are you sure you want to randomize all groups for the current round?' : '确定要随机生成所有小组当前轮次的结果吗？',
                  onConfirm: () => randomGenerateCurrentRoundAllGroups(),
                });
              }}
              className={`${headerAction} w-full justify-center disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <Dice3 className={`w-3 h-3 ${isRandomGenerating ? 'animate-spin' : ''}`} />
              {isEnglish ? 'Randomize all groups current round' : '随机生成所有小组当前轮结果'}
            </button>
          )}

          {competition.groups.some(g => g.status === 'in_progress') && (() => {
            const inProgressCount = competition.groups.filter(g => g.status === 'in_progress').length;
            const isSingleGroup = inProgressCount <= 1;
            const btnText = isEnglish
              ? (isSingleGroup ? 'Randomize all rounds of match results' : 'Randomize all groups match results')
              : (isSingleGroup ? '随机生成所有轮次比赛结果' : '随机生成所有小组比赛结果');
            const confirmText = isEnglish
              ? (isSingleGroup ? 'Are you sure you want to randomize all match results for every round? This action cannot be undone.' : 'Are you sure you want to randomize all match results for every group and every round? This action cannot be undone.')
              : (isSingleGroup ? '确定要随机生成所有轮次的比赛结果吗？此操作不可恢复。' : '确定要随机生成所有小组的所有轮次比赛结果吗？此操作不可恢复。');
            return (
              <button
                disabled={isRandomGenerating}
                onClick={() => {
                  if (isRandomGenerating) return;
                  setConfirmState({
                    open: true,
                    title: isEnglish ? 'Confirm random generation' : '确认随机生成',
                    message: confirmText,
                    onConfirm: () => randomGenerateAllGroups(),
                  });
                }}
                className={`${headerAction} w-full justify-center disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <Dice3 className={`w-3 h-3 ${isRandomGenerating ? 'animate-spin' : ''}`} />
                {btnText}
              </button>
            );
          })()}
        </div>
      )}

      {bracketView && isSingleElimination && currentGroup.eliminationBracket ? (
        <div className="min-w-0">
          <EliminationBracketTree
            group={currentGroup}
            isEnglish={isEnglish}
          />
        </div>
      ) : editMode && canEditRound ? (
        <RoundEditor
          matches={matches}
          players={currentGroup.players}
          isEnglish={isEnglish}
          onCancel={() => setEditMode(false)}
          onSave={(updates) => {
            batchUpdateRoundMatches(viewRound, updates);
            setEditMode(false);
          }}
        />
      ) : null}

      {!editMode && !bracketView && (
        <div>
          {matches.length === 0 ? (
            <div className="py-10 text-center text-slate-400">
              <Swords aria-hidden="true" className="workspace-panel-icon mx-auto mb-3 size-8" />
              <p className="text-sm">{isEnglish ? 'No match information yet' : '暂无数据'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {matches.map((match, index) => {
                const isExpanded = expandedMatch === match.id;
                const canEditMatch = canEdit(match);
                const isDragged = draggedId === match.id;
                const isDragOver = dragOverId === match.id && draggedId !== null && draggedId !== match.id;
                const hasDoubleLoss = isDraw(match) && !match.isBye;
                const leftScore = match.player1Id !== 'bye' ? match.player1Games ?? (hasDoubleLoss ? 0 : undefined) : undefined;
                const rightScore = match.player2Id !== 'bye' ? match.player2Games ?? (hasDoubleLoss ? 0 : undefined) : undefined;
                const hasScore = match.result !== 'pending' && (leftScore !== undefined || rightScore !== undefined);
                const preDropNote = getPreDropNote(match);

                return (
                  <div
                    key={match.id}
                    draggable={!editMode}
                    onDragStart={(e) => {
                      if (editMode) return;
                      setDraggedId(match.id);
                      e.dataTransfer.effectAllowed = 'move';
                      try { e.dataTransfer.setData('text/plain', match.id); } catch { /* ignore */ }
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    onDragOver={(e) => {
                      if (editMode || !draggedId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverId !== match.id) setDragOverId(match.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === match.id) setDragOverId(null);
                    }}
                    onDrop={(e) => {
                      if (editMode || !draggedId) return;
                      e.preventDefault();
                      if (draggedId !== match.id) {
                        reorderMatches(viewRound, draggedId, match.id);
                      }
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                    className={`
                      group rounded-xl border bg-slate-950/35 transition-colors
                      ${isExpanded ? 'border-slate-600/90' : 'border-slate-700/60'}
                      ${canEditMatch ? 'hover:bg-slate-900/80' : ''}
                      ${isDragged ? 'opacity-40' : ''}
                      ${isDragOver ? 'ring-2 ring-slate-400/70' : ''}
                    `}
                  >
                    <div
                      role={canEditMatch ? 'button' : undefined}
                      tabIndex={canEditMatch ? 0 : undefined}
                      aria-expanded={canEditMatch ? isExpanded : undefined}
                      className={`rounded-xl px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 sm:px-3 ${canEditMatch ? 'cursor-pointer' : ''}`}
                      onClick={() => canEditMatch && handleToggleExpand(match.id)}
                      onKeyDown={(event) => {
                        if (!canEditMatch) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleToggleExpand(match.id);
                        }
                      }}
                    >
                      <div className="mb-1.5 flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] font-medium leading-tight">
                          <span className="inline-flex shrink-0 items-center gap-1 font-mono tabular-nums text-slate-400">
                            <span title={isEnglish ? 'Drag to reorder' : '拖拽调整顺序'} className="hidden cursor-grab active:cursor-grabbing sm:inline-flex">
                              <GripVertical aria-hidden="true" className="size-3" />
                            </span>
                            #{String(matchNumber(currentGroup, match, index)).padStart(2, '0')}
                          </span>
                          <span className={match.preDrop ? 'text-rose-300' : 'text-slate-300'}>{getResultText(match)}</span>
                        </div>
                        {canEditMatch && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium leading-tight text-slate-300 group-hover:text-white">
                            {match.result === 'pending' ? (isEnglish ? 'Enter score' : '录分') : (isEnglish ? 'Edit result' : '改分')}
                            {isExpanded ? <ChevronUp aria-hidden="true" className="size-3.5" /> : <ChevronDown aria-hidden="true" className="size-3.5" />}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                        {renderPlayer(match, 1)}
                        {hasScore ? (
                          <div className="flex min-w-10 items-center justify-center gap-1 whitespace-nowrap text-xl font-semibold leading-none tabular-nums">
                            <span className={isLoser(match, 1) ? 'text-slate-300' : 'text-slate-50'}>{leftScore ?? '—'}</span>
                            <span className="text-sm font-normal text-slate-400">:</span>
                            <span className={isLoser(match, 2) ? 'text-slate-300' : 'text-slate-50'}>{rightScore ?? '—'}</span>
                          </div>
                        ) : (
                          <div className="min-w-10 text-center text-[11px] font-semibold tracking-wide text-slate-400">VS</div>
                        )}
                        {renderPlayer(match, 2)}
                      </div>
                      {(preDropNote || hasDoubleLoss) && (
                        <div className={`mt-1.5 break-words text-center text-[11px] leading-snug ${preDropNote ? 'text-rose-300' : 'text-slate-300'}`}>
                          {preDropNote || formatRecordedDoubleLoss(match, isEnglish)}
                        </div>
                      )}
                    </div>

                    {isExpanded && canEditMatch && (
                      <div className="space-y-2 border-t border-slate-700/60 px-2.5 py-2.5 sm:px-3">
                        {(match.evidenceVerificationStatus || match.publicResultStatus || match.resultSource) && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                            {match.resultSource && (
                              <span className="rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                                {match.resultSource === 'import' ? (isEnglish ? 'Imported result' : '导入结果') : match.resultSource === 'referee_override' ? (isEnglish ? 'Referee override' : '裁判改判') : (isEnglish ? 'Manual entry' : '手工录入')}
                              </span>
                            )}
                            {match.evidenceVerificationStatus && (
                              <span className={`rounded border px-1.5 py-0.5 ${
                                match.evidenceVerificationStatus === 'verified'
                                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                                  : 'border-slate-700 bg-slate-800/60 text-slate-300'
                              }`}>
                                {isEnglish ? 'Evidence' : '截图'}：{getEvidenceStatusLabel(match.evidenceVerificationStatus)}
                              </span>
                            )}
                            {match.evidenceRefs?.[0] && (
                              <span className="max-w-full truncate rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 font-mono text-slate-400">
                                {match.evidenceRefs[0]}
                              </span>
                            )}
                          </div>
                        )}
                        <div>
                          <div className="mb-2 text-center text-xs text-slate-300">{match.isPlayoff
                            ? (isEnglish
                              ? `Playoff stage ${match.playoffStage ?? 1} · ${match.playoffRole === 'placement' ? '3rd/4th place' : match.playoffRole === 'final' ? 'final' : 'opening bracket match'}`
                              : `加赛第${match.playoffStage ?? 1}阶段 · ${match.playoffRole === 'placement' ? '第3/4名赛' : match.playoffRole === 'final' ? '决胜场' : '首场抽签对阵'}`)
                            : (isEnglish ? 'Select match result' : '选择比赛结果')}</div>
                          <ResultButtons
                            gameType={roundGameType}
                            playoff={!!match.isPlayoff}
                            isEnglish={isEnglish}
                            onResult={(result, p1g, p2g, preDrop) => handleSetResult(match.id, result, p1g, p2g, preDrop)}
                          />
                        </div>
                        {match.preDrop && (
                          <div className="rounded-md bg-rose-500/10 px-2 py-1.5 text-center text-xs text-rose-300">
                            {isEnglish ? 'This match is marked as a pre-drop; it does not count toward opponent win rate. Choose any normal score above to clear this flag.' : '当前标记为赛前弃赛（该场不计入对手胜率）。选择上方任意"正常比分"按钮即可取消标记。'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmState.open}
        onClose={() => setConfirmState(s => ({ ...s, open: false }))}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={isEnglish ? 'Confirm' : '确认'}
        onConfirm={() => {
          confirmState.onConfirm();
          setConfirmState(s => ({ ...s, open: false }));
        }}
      />

      {overrideRequest && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
          <div
            ref={overrideDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={overrideTitleId}
            aria-describedby={overrideDescId}
            tabIndex={-1}
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
          >
            <h3 id={overrideTitleId} className="text-sm font-semibold text-white">
              {isEnglish ? 'Referee result override' : '裁判改判'}
            </h3>
            <p id={overrideDescId} className="mt-1 text-xs text-slate-400">
              {isEnglish
                ? 'This match came from an import. A reason is required, and unplayed later rounds will be invalidated.'
                : '该场来自结果导入。必须填写改判原因；尚未开赛的后续轮次会失效并重新计算。'}
            </p>
            <textarea
              value={overrideReason}
              onChange={event => setOverrideReason(event.target.value)}
              aria-label={isEnglish ? 'Override reason' : '改判原因'}
              className="mt-3 h-24 w-full resize-none rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-rose-500/40 focus-visible:ring-1 focus-visible:ring-rose-400/50"
              placeholder={isEnglish ? 'Reason and evidence reference...' : '填写改判原因和证据引用...'}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setOverrideRequest(null)}
                className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {isEnglish ? 'Cancel' : '取消'}
              </button>
              <button
                disabled={!overrideReason.trim()}
                onClick={() => {
                  const targetMatch = currentGroup.matches.find(item => item.id === overrideRequest.matchId);
                  const applied = overrideMatchResult(
                    overrideRequest.matchId,
                    overrideRequest.result,
                    overrideRequest.player1Games,
                    overrideRequest.player2Games,
                    overrideReason,
                    targetMatch?.evidenceRefs
                  );
                  if (!applied) {
                    setConfirmState({
                      open: true,
                      title: isEnglish ? 'Cannot override' : '无法改判',
                      message: isEnglish
                        ? 'Later rounds already contain played matches. Manual tournament-director handling is required.'
                        : '后续轮次已经有已开赛结果，不能自动重排，需要赛事总负责人处理。',
                      onConfirm: () => {},
                    });
                  }
                  setOverrideRequest(null);
                }}
                className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60 disabled:opacity-40"
              >
                {isEnglish ? 'Confirm override' : '确认改判'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
