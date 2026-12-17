import { useState } from 'react';
import { useLanguagePreference } from '../../i18n/context';
import { useCurrentGroup, useTournamentStore } from '../../store/useTournamentStore';
import { graphImpact } from '../../utils/matchGraph';
import { findAdvancementRecord } from '../../utils/advancement';
import type { GraphSource, Match } from '../../types';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { ConfirmDialog } from '../common/ConfirmDialog';

type Change = { id: string; a?: number; b?: number; impact: string[] };

export function GraphBoard({ preview = false, testMode = false }: { preview?: boolean; testMode?: boolean }) {
  const group = useCurrentGroup();
  const event = useTournamentStore(s => s.competition);
  const score = useTournamentStore(s => s.scoreGraph);
  const randomGenerateAllGroups = useTournamentStore(s => s.randomGenerateAllGroups);
  const randomGenerateCurrentRoundAllGroups = useTournamentStore(s => s.randomGenerateCurrentRoundAllGroups);
  const readOnly = useTournamentStore(s => s.isReadOnly);
  const en = useLanguagePreference().language === 'en';
  const [change, setChange] = useState<Change>();
  const [filter, setFilter] = useState('');
  const [ready, setReady] = useState(false);
  const graph = group.graph;
  if (!graph) return null;
  const locked = !!group.stageId && !!findAdvancementRecord(event, group.stageId);
  const names = new Map(group.players.map(p => [p.id, getPlayerDisplayName(p)]));
  const uids = new Map(group.players.map(p => [p.id, p.profile?.uid?.trim() ?? '']));
  const matches = new Map(group.matches.map(m => [m.bracketNodeId, m]));
  const seats = group.graphSlots ?? group.players.map(p => p.id);
  const vacant = en ? 'Empty' : '空签';
  const source = (s: GraphSource) => {
    if ('slot' in s) return names.get(seats[s.slot] ?? '') ?? (preview && !group.players.length ? `#${s.slot + 1}` : vacant);
    return `${s.node} ${s.result === 'winner' ? (en ? 'W' : '胜') : (en ? 'L' : '负')}`;
  };
  const labels = en ? { upper: 'Upper', lower: 'Lower', final: 'Final', reset: 'Reset', custom: 'Round' } : { upper: '胜者组', lower: '败者组', final: '总决赛', reset: '重置决赛', custom: '对阵' };
  const submit = (m: Match, a?: number, b?: number) => {
    const id = m.bracketNodeId!;
    const result = a === undefined || b === undefined ? 'pending' : a > b ? 'player1' : 'player2';
    if (m.result !== 'pending' && result !== m.result) setChange({ id, a, b, impact: graphImpact(group, id) });
    else score(id, a, b);
  };
  const pending = group.matches.filter(m => m.result === 'pending').length;
  return <section className="workspace-panel min-w-0 space-y-3 rounded-xl p-3 text-sm text-slate-200">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{group.name} · {en ? 'Bracket' : '签表'}</h2>
      <div className="flex flex-wrap gap-2">
        {testMode && !preview && group.status === 'in_progress' && (
          <>
            <button className="rounded-lg bg-slate-800 px-3 py-2 text-xs" onClick={() => randomGenerateCurrentRoundAllGroups()}>
              {en ? 'Randomize ready matches' : '随机生成待赛结果'}
            </button>
            <button className="rounded-lg bg-slate-800 px-3 py-2 text-xs" onClick={() => randomGenerateAllGroups()}>
              {en ? 'Randomize all results' : '随机生成全部赛果'}
            </button>
          </>
        )}
        {!preview && <button aria-pressed={ready} className="rounded-lg bg-slate-800 px-3 py-2 text-xs aria-pressed:text-gold-400" onClick={() => setReady(!ready)}>{ready ? (en ? 'Show all' : '显示全部') : (en ? `Ready (${pending})` : `只看待赛 (${pending})`)}</button>}
      </div>
    </header>
    {locked && <p className="text-xs text-amber-200">{en ? 'Revert advancement before editing.' : '已确认晋级，改分前须先回退晋级。'}</p>}
    {group.status === 'completed' && <p className="text-emerald-300">{en ? 'Stage complete' : '本赛段已结束'}</p>}
    <input type="search" className="w-full rounded-lg bg-slate-800 p-2 text-xs" placeholder={en ? 'Match ID or player' : '搜索场号或选手'} value={filter} onChange={e => setFilter(e.target.value)} />
    <div className="space-y-2">
      {graph.nodes.map(n => {
        const m = matches.get(n.id);
        if (ready && m?.result !== 'pending') return null;
        const a = m ? names.get(m.player1Id) : source(n.a);
        const b = m?.isBye ? (en ? 'Bye' : '轮空') : m ? names.get(m.player2Id) : source(n.b);
        if (!`${n.id} ${a} ${b}`.toLowerCase().includes(filter.trim().toLowerCase())) return null;
        const wins = (Number(n.gameType.slice(2)) + 1) / 2;
        const initial = n.side === 'final' && graph.finalMode === 'advantage' ? graph.advantage ?? 1 : 0;
        const status = preview ? '' : !m ? (group.status === 'completed' ? (en ? 'Not played' : '未进行') : (en ? 'Waiting' : '待晋级')) : m.result === 'pending' ? (en ? 'Ready' : '待赛') : `${m.player1Games ?? '–'} : ${m.player2Games ?? '–'}`;
        const playerUid = (id: string | undefined) => id && uids.get(id) ? `UID ${uids.get(id)}` : '';
        return <article key={n.id} data-node={n.id} className="rounded-lg border border-slate-700/60 bg-slate-800/40 p-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span><b className="text-gold-400">{n.id}</b> · {labels[n.side]} {n.round} · {n.gameType.toUpperCase()} {initial > 0 && ` (+${initial})`}</span>
            <strong className="text-slate-100">{status}</strong>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3 break-all"><span>{a}{m && <small className="mt-0.5 block text-[11px] text-slate-400">{playerUid(m.player1Id)}</small>}</span><small className="text-slate-500">vs</small><span className="text-right">{b}{m && !m.isBye && <small className="mt-0.5 block text-[11px] text-slate-400">{playerUid(m.player2Id)}</small>}</span></div>
          {m && ('node' in n.a || 'node' in n.b) && <div className="mt-1 text-xs text-slate-400">{source(n.a)} / {source(n.b)}</div>}
          {m && !m.isBye && !preview && !locked && !readOnly && <div className="mt-2 flex flex-wrap gap-1">
            {Array.from({ length: wins }, (_, i) => [wins, i]).concat(Array.from({ length: wins - initial }, (_, i) => [wins - i - 1, wins])).map(([x, y]) => (
              <button key={`${x}:${y}`} aria-label={`${n.id} ${x}:${y}`} aria-pressed={m.player1Games === x && m.player2Games === y} className="min-h-9 rounded-md bg-slate-700 px-3 text-xs hover:bg-slate-600 aria-pressed:bg-gold-400 aria-pressed:text-slate-950" onClick={() => submit(m, x, y)}>{x}:{y}</button>
            ))}
            {m.result !== 'pending' && <button className="ml-auto px-2 text-xs text-rose-300" onClick={() => submit(m)}>{en ? 'Clear' : '撤回'}</button>}
          </div>}
        </article>;
      })}
    </div>
    {!!group.graphHistory?.length && <details className="text-xs text-slate-400"><summary>{en ? 'Score history' : '录分与改判记录'}</summary>
      {group.graphHistory.slice().reverse().map((h, i) => <p className="mt-2" key={i}>{new Date(h.at).toLocaleString()} · {h.node} {h.before} → {h.after} {h.cleared.length > 0 && `${en ? 'Cleared' : '回退'}: ${h.cleared.join(', ')}`}</p>)}
    </details>}
    <ConfirmDialog isOpen={!!change} title={`${change?.id} · ${en ? 'Change result?' : '改判或撤回赛果？'}`} message={change?.impact.length ? `${en ? 'These scores will be cleared' : '将清除以下下游赛果'}：${change.impact.join('、')}` : (en ? 'No downstream scores will be lost.' : '没有需要清除的下游赛果。')} onClose={() => setChange(undefined)} onConfirm={() => {
      if (change) score(change.id, change.a, change.b, change.impact);
      setChange(undefined);
    }} />
  </section>;
}
