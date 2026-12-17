import { useState } from 'react';
import type { GraphNode, MatchGraph, GraphSource, GraphOutcome, GameType } from '../../types';
import { generateDouble, validateGraph } from '../../utils/matchGraph';

const field = 'min-h-10 max-w-full rounded border border-slate-700 bg-[#0b1320] px-2 text-sm text-slate-100';
const games: GameType[] = ['bo1', 'bo3', 'bo5', 'bo7'];
const sides = { upper: '胜者组', lower: '败者组', final: '总决赛', reset: '重置决赛', custom: '自定义' };

function sourceLabel(source: GraphSource, en: boolean) {
  if ('slot' in source) return (en ? 'Slot ' : '签位 ') + (source.slot + 1);
  return source.node + (source.result === 'winner' ? (en ? ' winner' : ' 胜') : (en ? ' loser' : ' 负'));
}

export function OutcomeSelect({ graph, value, onChange, en, label }: {
  graph?: MatchGraph; value?: GraphOutcome; onChange: (result?: GraphOutcome) => void; en: boolean; label: string;
}) {
  if (!graph && !value) return null;
  const missing = value && !graph?.nodes.some(n => n.id === value.node);
  return <select className={field} aria-label={label} value={value ? value.result + ':' + value.node : ''}
    onChange={e => {
      const key = e.target.value;
      onChange(key ? { node: key.slice(key.indexOf(':') + 1), result: key.startsWith('winner:') ? 'winner' : 'loser' } : undefined);
    }}>
    <option value=''>{en ? 'No match filter' : '不限场次'}</option>
    {missing && <option value={value.result + ':' + value.node}>{sourceLabel(value, en)} ⚠</option>}
    {graph?.nodes.map(n => <optgroup key={n.id} label={n.id}>
      <option value={'winner:' + n.id}>{sourceLabel({node:n.id, result:'winner'}, en)}</option>
      <option value={'loser:' + n.id}>{sourceLabel({node:n.id, result:'loser'}, en)}</option>
    </optgroup>)}
  </select>;
}

function nextId(nodes: GraphNode[]) {
  let number = nodes.length + 1;
  while (nodes.some(node => node.id === 'N' + number)) number++;
  return 'N' + number;
}

function finalMode(graph: MatchGraph, mode: MatchGraph['finalMode']): MatchGraph {
  const nodes = graph.nodes.filter(n => n.side !== 'reset');
  const final = nodes.find(n => n.side === 'final');
  if (mode === 'reset' && final) nodes.push({
    id: nextId(nodes), round: final.round + 1, side: 'reset', gameType: final.gameType,
    a: { node: final.id, result: 'winner' }, b: { node: final.id, result: 'loser' }, winnerRank: 1, loserRank: 2,
  });
  return { ...graph, nodes, finalMode: mode, advantage: mode === 'advantage' ? 1 : undefined };
}

export function GraphEditor({ graph, onChange, en, gameType, mode = 'custom' }: {
  graph: MatchGraph; onChange: (graph: MatchGraph) => void; en: boolean; gameType: GameType; mode?: 'double' | 'custom';
}) {
  const issues = validateGraph(graph);
  const update = (id: string, patch: Partial<GraphNode>) => onChange({ ...graph,
    nodes: graph.nodes.map(n => n.id === id ? { ...n, ...patch } : n),
  });
  function regenerate() {
    if (graph.nodes.length && !window.confirm(en ? 'Replace this bracket with a double-elimination template?' : '用双败模板替换当前签表？')) return;
    const next = generateDouble(graph.size);
    onChange({ ...next, nodes: next.nodes.map(node => ({ ...node, gameType })) });
  }
  function chooseBlank() {
    if (graph.nodes.length && !window.confirm(en ? 'Clear all matches and start blank?' : '清空全部场次并从空白签表开始？')) return;
    onChange({ size: graph.size, nodes: [], finalMode: 'single' });
  }
  function addMatch() {
    const used = new Set(graph.nodes.flatMap(n => [n.a, n.b]).flatMap(s => 'slot' in s ? [s.slot] : []));
    const available: GraphSource[] = Array.from({ length: graph.size }, (_, slot) => ({ slot })).filter(s => !used.has(s.slot));
    const consumed = new Set(graph.nodes.flatMap(n => [n.a, n.b]).flatMap(s => 'node' in s ? [s.result + ':' + s.node] : []));
    for (const result of ['winner', 'loser'] as const) for (const n of graph.nodes) {
      if (!consumed.has(result + ':' + n.id)) available.push({ node: n.id, result });
    }
    const [a = { slot: 0 }, b = { slot: 1 }] = available;
    const round = 1 + Math.max(0, ...[a,b].map(s => 'node' in s ? graph.nodes.find(n => n.id === s.node)?.round ?? 0 : 0));
    onChange({ ...graph, nodes: [...graph.nodes, { id: nextId(graph.nodes), side: 'custom', round, a, b, gameType }] });
  }
  const final = graph.nodes.find(n => n.side === 'final');
  const finalOptions = (
    <div className='flex flex-wrap items-center gap-2'>
      <label>{en ? 'Grand final ' : '总决赛 '}<select className={field} value={graph.finalMode ?? 'single'} onChange={e => onChange(finalMode(graph, e.target.value as MatchGraph['finalMode']))}>
        <option value='single'>{en ? 'Single series' : '单场决胜'}</option>
        <option value='advantage'>{en ? 'Upper advantage' : '胜者组优势'}</option>
        <option value='reset'>{en ? 'Reset if B wins' : 'B 胜时重置'}</option>
      </select></label>
      {graph.finalMode === 'advantage' && <label>{en ? 'Starting score A ' : 'A 起始比分 '}<input type='number' className={field + ' w-16'} min={1} max={3} value={graph.advantage ?? 1} onChange={e => onChange({ ...graph, advantage: Number(e.target.value) })} /></label>}
      {final && (
        <label>
          {en ? 'Grand final length ' : '总决赛局数 '}
          <select
            className={field}
            value={final.gameType}
            onChange={event => onChange({
              ...graph,
              nodes: graph.nodes.map(node => node.side === 'final' || node.side === 'reset'
                ? { ...node, gameType: event.target.value as GameType }
                : node),
            })}
          >
            {games.map(game => <option key={game} value={game}>{game.toUpperCase()}</option>)}
          </select>
        </label>
      )}
      <span className='text-xs'>{en ? 'A: upper champion · B: lower champion' : 'A 为胜者组冠军，B 为败者组冠军'}</span>
    </div>
  );
  return <div className='space-y-3 text-sm text-slate-300'>
    {mode === 'double' ? (
      <>
        <p className='text-xs leading-relaxed text-slate-400'>{en ? 'Standard double-elimination structure with fixed match routes. Configure only the grand-final rule here.' : '标准双败结构，场次去向固定；这里只设置总决赛规则。'}</p>
        {finalOptions}
        <p>{graph.nodes.length} {en ? 'standard matches' : '场标准双败对阵'}</p>
      </>
    ) : (
      <>
        <p className='text-xs leading-relaxed text-slate-400'>{en ? 'Add, remove, and connect matches freely. Start blank or insert a double-elimination template.' : '可自由添加、删除并连接场次；可从空白开始或插入双败模板。'}</p>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={field} onClick={chooseBlank}>{en ? 'Start blank' : '从空白开始'}</button>
          <button type='button' className={field} onClick={regenerate}>{en ? 'Use double-elimination template' : '使用双败模板'}</button>
        </div>
        {(final || graph.finalMode === 'reset' || graph.finalMode === 'advantage') && finalOptions}
        {issues.slice(0, 4).map((issue, index) => <p className='text-rose-300' key={index}>{issue}</p>)}
        <p>{graph.nodes.length} {en ? 'matches · edit sources, rounds, length, and ranks' : '场 · 可编辑来源、轮次、局制和名次'}</p>
        <div className='max-h-[32rem] divide-y divide-slate-700 overflow-y-auto'>
          {graph.nodes.map(n => <MatchEditor key={n.id} graph={graph} n={n} en={en} update={patch => update(n.id, patch)}
            remove={() => onChange({ ...graph, nodes: graph.nodes.filter(item => item.id !== n.id) })} />)}
        </div>
        <button type='button' className={field} onClick={addMatch}>{en ? '+ Add match' : '＋ 添加场次'}</button>
      </>
    )}
  </div>;
}

function MatchEditor({ graph, n, en, update, remove }: {
  graph: MatchGraph; n: GraphNode; en: boolean; update: (patch: Partial<GraphNode>) => void; remove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const sources: GraphSource[] = [];
  if (open) {
    for (let slot = 0; slot < graph.size; slot++) sources.push({ slot });
    for (const node of graph.nodes) if (node.id !== n.id) sources.push({ node: node.id, result: 'winner' }, { node: node.id, result: 'loser' });
  }
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className='cursor-pointer py-3'><b className='text-gold-300'>{n.id}</b> · {en ? n.side : sides[n.side]} R{n.round} · {sourceLabel(n.a, en)} vs {sourceLabel(n.b, en)} · {n.gameType.toUpperCase()}</summary>
    {open && <div className='flex flex-wrap items-center gap-2 pb-3'>
      {(['a', 'b'] as const).map(key => {
        const value = n[key];
        const selected = sources.findIndex(s => 'slot' in value ? 'slot' in s && s.slot === value.slot : 'node' in s && s.node === value.node && s.result === value.result);
        return <label key={key}>{key.toUpperCase()} <select className={field} value={selected} onChange={e => update({ [key]: sources[Number(e.target.value)] })}>
          {selected < 0 && <option value={-1} disabled>{sourceLabel(value, en)} ⚠</option>}
          {sources.map((s, i) => <option key={i} value={i}>{sourceLabel(s, en)}</option>)}
        </select></label>;
      })}
      <label>{en ? 'Bracket ' : '分区 '}<select className={field} value={n.side} onChange={e => update({ side: e.target.value as GraphNode['side'] })}>
        {Object.entries(sides).map(([key, name]) => <option key={key} value={key}>{en ? key : name}</option>)}
      </select></label>
      <label>{en ? 'Length ' : '局制 '}<select className={field} value={n.gameType} onChange={e => update({ gameType: e.target.value as GameType })}>
        {games.map(game => <option key={game} value={game}>{game.toUpperCase()}</option>)}
      </select></label>
      {(['round', 'winnerRank', 'loserRank'] as const).map(key => <label key={key}>
        {en ? {round:'Round', winnerRank:'Winner rank', loserRank:'Loser rank'}[key] : {round:'轮次', winnerRank:'胜者名次', loserRank:'败者名次'}[key]}{' '}
        <input className={field + ' w-20'} type='number' min={1} placeholder='—' value={n[key] ?? ''}
          onChange={e => update({ [key]: e.target.value ? Math.max(1, Math.trunc(Number(e.target.value))) : key === 'round' ? 1 : undefined })} />
      </label>)}
      <button type='button' className='min-h-10 text-rose-300' onClick={remove}>{en ? 'Delete match' : '删除场次'}</button>
    </div>}
  </details>;
}
