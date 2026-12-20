import type { GraphSource, Match, TournamentGroup } from '../../types';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { resolveGraph, graphVacancies } from '../../utils/matchGraph';
import {
  GRAPH_BRACKET_HEADER_HEIGHT,
  buildGraphBracketLayout,
  type GraphBracketLaneId,
} from '../../utils/graphBracketLayout';

interface GraphBracketTreeProps {
  group: TournamentGroup;
  isEnglish: boolean;
  editable?: boolean;
  selectedSlotIndex?: number | null;
  onSelectSlot?: (slotIndex: number) => void;
}

function getMatchWinner(match: Match | undefined): string | null {
  if (!match || match.result === 'pending') return null;
  if (match.isBye) return match.player1Id;
  if (match.result === 'player1') return match.player1Id;
  if (match.result === 'player2') return match.player2Id;
  return null;
}

export function GraphBracketTree({
  group,
  isEnglish,
  editable = false,
  selectedSlotIndex = null,
  onSelectSlot,
}: GraphBracketTreeProps) {
  const graph = group.graph;
  if (!graph) return null;

  const displayGroup = group.status === 'setup' || group.matches.length === 0
    ? resolveGraph({ ...group, matches: [], status: 'in_progress' }, { skipStats: true })
    : group;
  const layout = buildGraphBracketLayout(graph);
  if (layout.nodes.length === 0) {
    return (
      <div className="flex min-h-48 w-full items-center justify-center py-12 text-sm text-slate-500">
        {isEnglish ? 'No bracket yet' : '暂无数据'}
      </div>
    );
  }

  const playerMap = new Map(displayGroup.players.map(player => [player.id, player]));
  const vacant = graphVacancies(displayGroup);
  const matches = new Map(
    displayGroup.matches
      .filter(match => !!match.bracketNodeId)
      .map(match => [match.bracketNodeId!, match]),
  );
  const slots = displayGroup.graphSlots ?? displayGroup.players.map(player => player.id);
  const laneLabels: Record<GraphBracketLaneId, string> = isEnglish
    ? { upper: 'Upper bracket', lower: 'Lower bracket', custom: 'Custom bracket', final: 'Grand final' }
    : { upper: '胜者组', lower: '败者组', custom: '自定义签表', final: '总决赛' };
  const sideLabels = isEnglish
    ? { upper: 'Upper', lower: 'Lower', final: 'Final', reset: 'Reset', custom: 'Bracket' }
    : { upper: '胜者组', lower: '败者组', final: '总决赛', reset: '重置决赛', custom: '对阵' };
  const sourceLabel = (source: GraphSource): string => {
    if ('slot' in source) {
      const player = playerMap.get(slots[source.slot] ?? '');
      return player ? getPlayerDisplayName(player) : (isEnglish ? `Slot ${source.slot + 1}` : `签位 ${source.slot + 1}`);
    }
    return `${source.node} ${source.result === 'winner'
      ? (isEnglish ? 'winner' : '胜者')
      : (isEnglish ? 'loser' : '败者')}`;
  };
  const playerName = (playerId: string | null, fallback: string): string => {
    if (!playerId) return fallback;
    if (playerId === 'bye') return isEnglish ? 'Bye' : '轮空';
    const player = playerMap.get(playerId);
    return player ? getPlayerDisplayName(player) : fallback;
  };
  const playerMeta = (playerId: string | null): string => {
    if (!playerId || playerId === 'bye') return '';
    const player = playerMap.get(playerId);
    if (!player) return '';
    const code = player.participantCode?.trim();
    const uid = player.profile?.uid?.trim();
    return [code, uid ? `UID ${uid}` : ''].filter(Boolean).join(' · ');
  };
  const roundLabel = (lane: GraphBracketLaneId, round: number, node?: (typeof graph.nodes)[number]) => {
    if (lane === 'final') {
      return node?.side === 'reset'
        ? (isEnglish ? 'Reset final' : '重置决赛')
        : (isEnglish ? 'Grand final' : '总决赛');
    }
    return isEnglish ? `Round ${round}` : `第 ${round} 轮`;
  };

  return (
    <div className="space-y-2" data-testid="graph-bracket-tree">
      <div className="overflow-auto pb-2">
        <div
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          {layout.lanes.map(lane => (
            <div
              key={`lane-bg-${lane.id}`}
              className={`absolute rounded-xl border ${
                lane.id === 'upper'
                  ? 'border-emerald-500/15 bg-emerald-500/[0.035]'
                  : lane.id === 'lower'
                    ? 'border-amber-500/15 bg-amber-500/[0.035]'
                    : lane.id === 'final'
                      ? 'border-gold-500/25 bg-gold-500/[0.04]'
                      : 'border-slate-700/50 bg-slate-800/20'
              }`}
              style={{
                left: lane.x,
                top: lane.y,
                width: lane.width,
                height: lane.height,
              }}
            />
          ))}

          {layout.lanes.filter(lane => lane.id !== 'final').map(lane => (
            <div
              key={`lane-label-${lane.id}`}
              className={`absolute z-10 flex items-center justify-center rounded-md border text-[11px] font-semibold tracking-[0.2em] ${
                lane.id === 'upper'
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                  : lane.id === 'lower'
                    ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                    : 'border-slate-700 bg-slate-800/60 text-slate-300'
              }`}
              style={{
                left: lane.x + 4,
                top: lane.contentY,
                width: 26,
                height: lane.height - GRAPH_BRACKET_HEADER_HEIGHT - 8,
                writingMode: 'vertical-rl',
              }}
            >
              {laneLabels[lane.id]}
            </div>
          ))}

          {layout.rounds.map(round => {
            const labelNode = graph.nodes.find(node => node.round === round.round && (
              round.lane === 'final'
                ? node.side === 'final' || node.side === 'reset'
                : node.side === round.lane
            ));
            return (
              <div
                key={`round-${round.lane}-${round.round}-${round.x}`}
                className="absolute z-10 flex h-7 items-center justify-center rounded-md border border-slate-700/50 bg-slate-900/90 px-2 text-[11px] font-medium text-slate-300"
                style={{ left: round.x, top: round.y, width: round.width }}
              >
                {roundLabel(round.lane, round.round, labelNode)}
              </div>
            );
          })}

          {layout.dropLinks && (
            <div
              className="absolute z-10 rounded-lg border border-emerald-500/20 bg-slate-900/90 p-3"
              style={{
                left: layout.dropLinks.x,
                top: layout.dropLinks.y,
                width: layout.dropLinks.width,
                height: layout.dropLinks.height,
              }}
            >
              <div className="mb-2 text-xs font-semibold text-emerald-300">
                {isEnglish ? 'Cross-region progression and drop mapping' : '跨区晋级与落场对应'}
              </div>
              <div className="grid grid-cols-4 gap-x-4 gap-y-1.5 font-mono text-[11px] text-slate-300">
                {layout.dropLinks.links.map(link => (
                  <span key={`${link.fromNodeId}-${link.fromResult}-${link.toNodeId}`}>
                    {link.fromNodeId}{link.kind === 'region'
                      ? ''
                      : link.fromResult === 'loser'
                        ? (isEnglish ? ' L' : '负')
                        : (isEnglish ? ' W' : '胜')}
                    {' → '}{link.toNodeId}
                  </span>
                ))}
              </div>
            </div>
          )}

          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            width={layout.width}
            height={layout.height}
          >
            {[...layout.edges, ...layout.finalEdges].map(edge => (
              <path
                key={`${edge.to.node.id}-${edge.result}-${edge.from.node.id}`}
                data-graph-edge={`${edge.from.node.id}-${edge.result}-${edge.to.node.id}`}
                d={edge.path}
                fill="none"
                stroke={edge.result === 'winner' ? 'rgb(52 211 153 / 0.55)' : 'rgb(245 158 11 / 0.6)'}
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
            ))}
          </svg>

          {layout.nodes.map(({ node, x, y, width, height }) => {
            const match = matches.get(node.id);
            const firstId = match?.player1Id ?? null;
            const secondId = match?.player2Id ?? null;
            const firstName = match ? playerName(firstId, sourceLabel(node.a)) : sourceLabel(node.a);
            const secondName = match ? playerName(secondId, sourceLabel(node.b)) : sourceLabel(node.b);
            const winnerId = getMatchWinner(match);
            const renderSide = (
              playerId: string | null,
              name: string,
              side: 1 | 2,
              source: GraphSource,
            ) => {
              const score = side === 1 ? match?.player1Games : match?.player2Games;
              const winner = !!playerId && winnerId === playerId;
              const slotIndex = 'slot' in source ? source.slot : null;
              const selectable = editable && slotIndex !== null && group.status === 'setup';
              const selected = selectable && selectedSlotIndex === slotIndex;
              return (
                <button
                  key={`${node.id}-${side}`}
                  type="button"
                  disabled={!selectable}
                  data-graph-slot={slotIndex ?? undefined}
                  onClick={() => selectable && slotIndex !== null && onSelectSlot?.(slotIndex)}
                  className={`flex h-[54px] w-full min-w-0 items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${
                    selected
                      ? 'border-gold-500/70 bg-gold-500/15'
                      : winner
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-700/50 bg-slate-800/55'
                  } ${selectable ? 'cursor-pointer hover:border-gold-500/50 hover:bg-slate-700/60' : 'cursor-default'}`}
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate text-xs font-semibold leading-4 ${winner ? 'text-emerald-300' : 'text-slate-200'}`}
                      style={{ height: 16, lineHeight: '16px' }}
                    >
                      {name}
                    </div>
                    <div
                      className="truncate font-mono text-[9px] leading-3 text-slate-500"
                      style={{ height: 12, lineHeight: '12px' }}
                    >
                      {playerMeta(playerId) || (match ? '' : side === 1 ? 'A' : 'B')}
                    </div>
                  </div>
                  {match && match.result !== 'pending' && score !== undefined && (
                    <span className="shrink-0 font-mono text-[11px] text-slate-400">{score}</span>
                  )}
                </button>
              );
            };

            return (
              <div
                key={node.id}
                data-graph-node={node.id}
                data-graph-lane={laneForNode(node)}
                data-bracket-round={node.round}
                className="absolute z-10 box-border rounded-lg border border-slate-700/60 bg-slate-900/95 p-2 shadow-sm"
                style={{ left: x, top: y, width, height }}
              >
                <div
                  className="mb-1.5 flex h-5 items-center justify-between gap-2 px-0.5 text-[9px] text-slate-500"
                  style={{ lineHeight: '20px' }}
                >
                  <span className="truncate">
                    <b className="font-mono text-gold-300">{node.id}</b>
                    {' · '}{sideLabels[node.side]} · {node.gameType.toUpperCase()}
                  </span>
                  {vacant.has(node.id) && <span className="text-slate-400">{isEnglish ? 'Vacant' : '空签'}</span>}
                  {match?.result === 'draw' && <span className="text-orange-300">{isEnglish ? 'Double loss' : '双负'}</span>}
                  {match?.isBye && <span className="shrink-0 text-amber-400">{isEnglish ? 'Bye' : '轮空'}</span>}
                  {match?.preDrop && <span className="shrink-0 text-rose-400">{isEnglish ? 'Forfeit' : '弃权'}</span>}
                </div>
                <div className="space-y-1">
                  {renderSide(firstId, firstName, 1, node.a)}
                  {renderSide(secondId, secondName, 2, node.b)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function laneForNode(node: { side: string }): GraphBracketLaneId {
  if (node.side === 'upper') return 'upper';
  if (node.side === 'lower') return 'lower';
  if (node.side === 'final' || node.side === 'reset') return 'final';
  return 'custom';
}
