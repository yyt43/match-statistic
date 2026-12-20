import { useState } from 'react';
import { ChevronDown, ChevronUp, Dice3, GitBranch, List as ListIcon, Swords } from 'lucide-react';
import { useLanguagePreference } from '../../i18n/context';
import { useCurrentGroup, useTournamentStore } from '../../store/useTournamentStore';
import { graphImpact, graphVacancies, resolveGraph } from '../../utils/matchGraph';
import { findAdvancementRecord } from '../../utils/advancement';
import type { GraphSource, Match } from '../../types';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { GraphBracketTree } from '../competition/GraphBracketTree';

type Change = { id: string; a?: number; b?: number; impact: string[]; preDrop: boolean };

const matchPanel = 'workspace-panel workspace-panel-primary min-w-0 rounded-2xl p-3 sm:p-4';
const headerAction = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-slate-700/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400';

function getWinner(match: Match | undefined): string | null {
  if (!match || match.result === 'pending') return null;
  if (match.isBye) return match.player1Id;
  if (match.result === 'player1') return match.player1Id;
  if (match.result === 'player2') return match.player2Id;
  return null;
}

export function GraphBoard({ preview = false, testMode = false }: { preview?: boolean; testMode?: boolean }) {
  const group = useCurrentGroup();
  const event = useTournamentStore(s => s.competition);
  const score = useTournamentStore(s => s.scoreGraph);
  const randomGenerateAllGroups = useTournamentStore(s => s.randomGenerateAllGroups);
  const randomGenerateCurrentRoundAllGroups = useTournamentStore(s => s.randomGenerateCurrentRoundAllGroups);
  const readOnly = useTournamentStore(s => s.isReadOnly);
  const isRandomGenerating = useTournamentStore(s => s.isRandomGenerating);
  const randomGenerateProgress = useTournamentStore(s => s.randomGenerateProgress);
  const en = useLanguagePreference().language === 'en';
  const [change, setChange] = useState<Change>();
  const [filter, setFilter] = useState('');
  const [ready, setReady] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'bracket'>(preview ? 'bracket' : 'list');
  const graph = group.graph;
  if (!graph) return null;

  const locked = !!group.stageId && !!findAdvancementRecord(event, group.stageId);
  const displayGroup = preview || group.status === 'setup' || group.matches.length === 0
    ? resolveGraph({ ...group, matches: [], status: 'in_progress' }, { skipStats: true })
    : group;
  const playerMap = new Map(group.players.map(player => [player.id, player]));
  const matches = new Map(
    displayGroup.matches
      .filter(match => !!match.bracketNodeId)
      .map(match => [match.bracketNodeId!, match]),
  );
  const seats = displayGroup.graphSlots ?? group.players.map(player => player.id);
  const labels = en
    ? { upper: 'Upper', lower: 'Lower', final: 'Final', reset: 'Reset', custom: 'Bracket' }
    : { upper: '胜者组', lower: '败者组', final: '总决赛', reset: '重置决赛', custom: '对阵' };
  const sourceLabel = (source: GraphSource): string => {
    if ('slot' in source) {
      const player = playerMap.get(seats[source.slot] ?? '');
      return player ? getPlayerDisplayName(player) : (en ? `Slot ${source.slot + 1}` : `签位 ${source.slot + 1}`);
    }
    return `${source.node} ${source.result === 'winner'
      ? (en ? 'winner' : '胜者')
      : (en ? 'loser' : '败者')}`;
  };
  const vacant = graphVacancies(displayGroup);
  const submit = (match: Match, left?: number, right?: number, preDrop = false) => {
    const id = match.bracketNodeId!;
    const result = left === undefined || right === undefined ? 'pending' : left === right ? 'draw' : left > right ? 'player1' : 'player2';
    if (match.result !== 'pending' && (result !== match.result || preDrop !== !!match.preDrop)) {
      const impact = graphImpact(group, id);
      if (impact.length > 0) {
        setChange({ id, a: left, b: right, impact, preDrop });
        return;
      }
    }
    score(id, left, right, [], preDrop);
  };
  const pending = displayGroup.matches.filter(match => match.result === 'pending').length;
  const gameTypes = [...new Set(graph.nodes.map(node => node.gameType.toUpperCase()))];
  const visibleNodes = graph.nodes.filter(node => {
    const match = matches.get(node.id);
    if (ready && match?.result !== 'pending') return false;
    const first = match ? playerMap.get(match.player1Id) : undefined;
    const second = match ? playerMap.get(match.player2Id) : undefined;
    const haystack = [
      node.id,
      sourceLabel(node.a),
      sourceLabel(node.b),
      first ? getPlayerDisplayName(first) : '',
      second ? getPlayerDisplayName(second) : '',
      first?.participantCode ?? '',
      second?.participantCode ?? '',
      first?.profile?.uid ?? '',
      second?.profile?.uid ?? '',
    ].join(' ').toLowerCase();
    return haystack.includes(filter.trim().toLowerCase());
  });

  const renderPlayer = (
    playerId: string | null,
    fallback: string,
    side: 1 | 2,
    match: Match | undefined,
  ) => {
    const player = playerId && playerId !== 'bye' ? playerMap.get(playerId) : undefined;
    const winner = !!playerId && getWinner(match) === playerId;
    const loser = match?.result !== 'pending' && !!playerId && !!match && !winner && !match.isBye;
    const name = playerId === 'bye'
      ? (en ? 'Bye' : '轮空')
      : player ? getPlayerDisplayName(player) : fallback;
    const uid = player?.profile?.uid?.trim() ?? '';
    const code = player?.participantCode?.trim() ?? '';
    const record = player ? `${player.wins}-${player.losses}` : '';
    const right = side === 2;
    return (
      <div className={right ? 'min-w-0 text-right' : 'min-w-0'}>
        <div className={`flex items-start gap-1 ${right ? 'flex-row-reverse' : ''}`}>
          <span className={`line-clamp-2 min-w-0 break-words text-sm font-semibold leading-tight ${
            loser || playerId === 'bye' || !player ? 'text-slate-300' : 'text-slate-50'
          }`}>
            {name}
          </span>
        </div>
        {(winner || loser || record) && (
          <div className={`mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-tight ${right ? 'justify-end' : ''}`}>
            {winner && <span className="font-semibold text-emerald-300">{en ? 'Win' : '胜'}</span>}
            {loser && <span className="text-slate-300">{en ? 'Loss' : '负'}</span>}
            {record && <span className="tabular-nums text-slate-400">{record}</span>}
          </div>
        )}
        {(code || uid) && (
          <div className={`mt-0.5 flex flex-wrap gap-x-1.5 text-[10px] leading-tight text-slate-400 ${right ? 'justify-end' : ''}`}>
            {code && <span className="font-mono">{code}</span>}
            {uid && <span className="truncate font-mono" title={`UID ${uid}`}>UID {uid}</span>}
          </div>
        )}
      </div>
    );
  };

  const renderScoreOptions = (nodeId: string, match: Match) => {
    const node = graph.nodes.find(item => item.id === nodeId);
    const gameType = node?.gameType ?? group.gameType;
    const wins = (Number(gameType.slice(2)) + 1) / 2;
    const minimum = node?.side === 'final' && graph.finalMode === 'advantage' ? graph.advantage ?? 1 : 0;
    const leftOptions = Array.from({ length: wins - minimum }, (_, index) => [wins, minimum + index] as const);
    const rightOptions = Array.from({ length: wins - minimum }, (_, index) => [minimum + index, wins] as const);
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-2">
            <div className="px-1 text-center text-[10px] font-medium text-emerald-400/80">
              {en ? 'Left wins' : '左侧获胜'}
            </div>
            {leftOptions.map(([left, right]) => (
              <button
                key={`left-${left}-${right}`}
                onClick={() => submit(match, left, right)}
                className="w-full rounded-lg border border-emerald-500/30 bg-emerald-500/20 px-2 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/30"
              >
                {en ? `Left ${left}-${right}` : `左侧 ${left}-${right}`}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <div className="px-1 text-center text-[10px] font-medium text-emerald-400/80">
              {en ? 'Right wins' : '右侧获胜'}
            </div>
            {rightOptions.map(([left, right]) => (
              <button
                key={`right-${left}-${right}`}
                onClick={() => submit(match, left, right)}
                className="w-full rounded-lg border border-emerald-500/30 bg-emerald-500/20 px-2 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/30"
              >
                {en ? `Right ${left}-${right}` : `右侧 ${left}-${right}`}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <button className="rounded-lg border border-rose-500/30 py-2 text-rose-300 hover:bg-rose-500/10"
            onClick={() => submit(match, 0, wins, true)}>{en ? 'Left forfeits' : '左侧弃赛'}</button>
          <button className="rounded-lg border border-orange-500/30 py-2 text-orange-300 hover:bg-orange-500/10"
            onClick={() => submit(match, 0, 0)}>{en ? 'Double loss' : '双负（0:0）'}</button>
          <button className="rounded-lg border border-rose-500/30 py-2 text-rose-300 hover:bg-rose-500/10"
            onClick={() => submit(match, wins, 0, true)}>{en ? 'Right forfeits' : '右侧弃赛'}</button>
        </div>
        {match.result !== 'pending' && (
          <button
            onClick={() => submit(match)}
            className="w-full rounded-lg border border-slate-700/60 px-2 py-2 text-xs text-rose-300 hover:bg-rose-500/10"
          >
            {en ? 'Clear result' : '撤回赛果'}
          </button>
        )}
      </div>
    );
  };

  return (
    <section className={matchPanel}>
      <header className="mb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h2 className="workspace-panel-heading flex min-w-0 items-center gap-2">
              <Swords aria-hidden="true" className="workspace-panel-icon size-5 shrink-0" />
              <span>{group.name} · {group.pairingType === 'double_elimination' ? (en ? 'Double elimination match list' : '双败淘汰对阵表') : (en ? 'Custom bracket match list' : '自定义签表对阵表')}</span>
            </h2>
            <span className="rounded-md bg-slate-950/35 px-2 py-1 text-xs font-medium leading-tight text-slate-300">
              {gameTypes.join(' / ')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setViewMode(mode => mode === 'list' ? 'bracket' : 'list')} className={headerAction}>
              {viewMode === 'bracket'
                ? <><ListIcon className="size-3.5" />{en ? 'Match list' : '对阵列表'}</>
                : <><GitBranch className="size-3.5" />{en ? 'Bracket' : '签表总览'}</>}
            </button>
            {viewMode === 'list' && !preview && (
              <button type="button" aria-pressed={ready} onClick={() => setReady(value => !value)} className={`${headerAction} aria-pressed:text-gold-400`}>
                {ready ? (en ? 'Show all' : '显示全部') : (en ? `Pending (${pending})` : `只看待进行 (${pending})`)}
              </button>
            )}
          </div>
        </div>

        {locked && <p className="text-xs text-amber-200">{en ? 'Revert advancement before editing.' : '已确认晋级，改分前须先回退晋级。'}</p>}
        {group.status === 'completed' && <p className="text-xs text-emerald-300">{en ? 'Stage complete' : '本赛段已结束'}</p>}

        {testMode && !preview && group.status === 'in_progress' && (
          <div className="space-y-1.5">
            {isRandomGenerating && (
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-300">
                <span>{en ? 'Generating results...' : '随机生成中...'} {randomGenerateProgress.current}/{randomGenerateProgress.total}</span>
                <span>{randomGenerateProgress.total > 0 ? Math.round((randomGenerateProgress.current / randomGenerateProgress.total) * 100) : 0}%</span>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <button disabled={isRandomGenerating} onClick={() => void randomGenerateCurrentRoundAllGroups()} className={`${headerAction} disabled:cursor-not-allowed disabled:opacity-50`}>
                <Dice3 className="size-3.5" />{en ? 'Randomize pending matches' : '随机生成当前待进行结果'}
              </button>
              <button disabled={isRandomGenerating} onClick={() => void randomGenerateAllGroups()} className={`${headerAction} disabled:cursor-not-allowed disabled:opacity-50`}>
                <Dice3 className="size-3.5" />{en ? 'Randomize all results' : '随机生成全部赛果'}
              </button>
            </div>
          </div>
        )}

        {viewMode === 'list' && !preview && (
          <input
            type="search"
            aria-label={en ? 'Search match or player' : '搜索场次或选手'}
            className="w-full rounded-lg border border-slate-700/60 bg-slate-950/35 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500"
            placeholder={en ? 'Search match ID, player, code or UID' : '搜索场号、选手、编号或 UID'}
            value={filter}
            onChange={event => setFilter(event.target.value)}
          />
        )}
      </header>

      {viewMode === 'bracket' ? (
        <GraphBracketTree group={group} isEnglish={en} />
      ) : visibleNodes.length === 0 ? (
        <div className="py-10 text-center text-slate-400">
          <Swords aria-hidden="true" className="workspace-panel-icon mx-auto mb-3 size-8" />
          <p className="text-sm">{en ? 'No matching matches' : '暂无符合条件的数据'}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleNodes.map(node => {
            const match = matches.get(node.id);
            const canEditMatch = !preview && !locked && !readOnly && !isRandomGenerating
              && group.status !== 'setup' && !!match && !match.isBye;
            const isExpanded = expandedId === node.id;
            const firstId = match?.player1Id ?? null;
            const secondId = match?.player2Id ?? null;
            const firstScore = firstId && firstId !== 'bye' ? match?.player1Games : undefined;
            const secondScore = secondId && secondId !== 'bye' ? match?.player2Games : undefined;
            const hasScore = !!match && match.result !== 'pending' && (firstScore !== undefined || secondScore !== undefined);
            const status = vacant.has(node.id) ? (en ? 'Vacant' : '空签')
              : match?.result === 'draw' ? (en ? 'Double loss' : '双负')
              : match?.preDrop ? (en ? 'Forfeit' : '弃赛') : !match
              ? (group.status === 'completed' ? (en ? 'Not played' : '未进行') : (en ? 'Waiting' : '待晋级'))
              : match.isBye
                ? (en ? 'Bye' : '轮空')
                : match.result === 'pending'
                  ? (en ? 'Pending' : '待进行')
                  : (en ? 'Completed' : '已完成');
            return (
              <div
                key={node.id}
                data-node={node.id}
                className={`group rounded-xl border bg-slate-950/35 transition-colors ${
                  isExpanded ? 'border-slate-600/90' : 'border-slate-700/60'
                } ${canEditMatch ? 'hover:bg-slate-900/80' : ''}`}
              >
                <div
                  role={canEditMatch ? 'button' : undefined}
                  tabIndex={canEditMatch ? 0 : undefined}
                  aria-expanded={canEditMatch ? isExpanded : undefined}
                  onClick={() => canEditMatch && setExpandedId(isExpanded ? null : node.id)}
                  onKeyDown={event => {
                    if (!canEditMatch) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setExpandedId(isExpanded ? null : node.id);
                    }
                  }}
                  className={`rounded-xl px-2.5 py-2 sm:px-3 ${canEditMatch ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400' : ''}`}
                >
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] font-medium leading-tight">
                      <span className="font-mono text-gold-300">#{node.id}</span>
                      <span className="text-slate-300">{labels[node.side]} R{node.round} · {node.gameType.toUpperCase()}</span>
                      {node.side === 'final' && graph.finalMode === 'advantage' && (
                        <span className="text-amber-300">+{graph.advantage ?? 1}</span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px]">
                      <span className="font-medium text-slate-300">{status}</span>
                      {canEditMatch && (
                        <span className="inline-flex items-center gap-1 text-slate-300 group-hover:text-white">
                          {match?.result === 'pending' ? (en ? 'Enter score' : '录分') : (en ? 'Edit result' : '改分')}
                          {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                    {renderPlayer(firstId, sourceLabel(node.a), 1, match)}
                    {hasScore ? (
                      <div className="flex min-w-10 items-center justify-center gap-1 whitespace-nowrap text-xl font-semibold leading-none tabular-nums">
                        <span className={getWinner(match) !== firstId ? 'text-slate-300' : 'text-slate-50'}>{firstScore ?? '—'}</span>
                        <span className="text-sm font-normal text-slate-400">:</span>
                        <span className={getWinner(match) !== secondId ? 'text-slate-300' : 'text-slate-50'}>{secondScore ?? '—'}</span>
                      </div>
                    ) : (
                      <div className="min-w-10 text-center text-[11px] font-semibold tracking-wide text-slate-400">VS</div>
                    )}
                    {renderPlayer(secondId, match?.isBye ? (en ? 'Bye' : '轮空') : sourceLabel(node.b), 2, match)}
                  </div>
                  {match && ('node' in node.a || 'node' in node.b) && (
                    <div className="mt-1.5 text-center text-[10px] text-slate-500">
                      {sourceLabel(node.a)} / {node.b && ('node' in node.b || !match.isBye) ? sourceLabel(node.b) : (en ? 'Bye' : '轮空')}
                    </div>
                  )}
                </div>
                {isExpanded && canEditMatch && match && (
                  <div className="border-t border-slate-700/60 px-2.5 py-2.5 sm:px-3">
                    {renderScoreOptions(node.id, match)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!!group.graphHistory?.length && (
        <details className="mt-3 text-xs text-slate-400">
          <summary>{en ? 'Score history' : '录分与改判记录'}</summary>
          {group.graphHistory.slice().reverse().map((history, index) => (
            <p className="mt-2" key={`${history.at}-${index}`}>
              {new Date(history.at).toLocaleString()} · {history.node} {history.before} → {history.after}
              {history.cleared.length > 0 && ` ${en ? 'Cleared' : '回退'}: ${history.cleared.join(', ')}`}
            </p>
          ))}
        </details>
      )}

      <ConfirmDialog
        isOpen={!!change}
        title={`${change?.id} · ${en ? 'Change result?' : '改判或撤回赛果？'}`}
        message={change?.impact.length
          ? `${en ? 'These scores will be cleared' : '将清除以下下游赛果'}：${change.impact.join('、')}`
          : (en ? 'No downstream scores will be lost.' : '没有需要清除的下游赛果。')}
        onClose={() => setChange(undefined)}
        onConfirm={() => {
          if (change) score(change.id, change.a, change.b, change.impact, change.preDrop);
          setChange(undefined);
        }}
      />
    </section>
  );
}
