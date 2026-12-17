import type { GraphSource, Match, TournamentGroup } from '../../types';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { resolveGraph } from '../../utils/matchGraph';
import {
  GRAPH_BRACKET_HEADER_HEIGHT,
  buildGraphBracketLayout,
} from '../../utils/graphBracketLayout';

interface GraphBracketTreeProps {
  group: TournamentGroup;
  isEnglish: boolean;
}

function getMatchWinner(match: Match | undefined): string | null {
  if (!match || match.result === 'pending') return null;
  if (match.isBye) return match.player1Id;
  if (match.result === 'player1') return match.player1Id;
  if (match.result === 'player2') return match.player2Id;
  return null;
}

export function GraphBracketTree({ group, isEnglish }: GraphBracketTreeProps) {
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
  const matches = new Map(
    displayGroup.matches
      .filter(match => !!match.bracketNodeId)
      .map(match => [match.bracketNodeId!, match]),
  );
  const slots = displayGroup.graphSlots ?? displayGroup.players.map(player => player.id);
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
  const isWinner = (match: Match | undefined, playerId: string | null): boolean =>
    !!playerId && getMatchWinner(match) === playerId;

  return (
    <div className="space-y-2" data-testid="graph-bracket-tree">
      <div className="overflow-auto pb-2">
        <div
          className="relative"
          style={{ width: layout.width, height: GRAPH_BRACKET_HEADER_HEIGHT + layout.height }}
        >
          {layout.rounds.map(round => (
            <div
              key={round.round}
              className="absolute top-0 flex h-8 items-center justify-center rounded-md border border-slate-700/60 bg-slate-900/95 px-2 text-xs font-medium text-slate-300"
              style={{ left: round.x, width: round.width }}
            >
              {isEnglish ? `Round ${round.round}` : `第 ${round.round} 轮`}
            </div>
          ))}

          <div
            className="relative"
            style={{ marginTop: GRAPH_BRACKET_HEADER_HEIGHT, width: layout.width, height: layout.height }}
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0"
              width={layout.width}
              height={layout.height}
            >
              {layout.edges.map(edge => (
                <path
                  key={`${edge.to.node.id}-${edge.result}-${edge.from.node.id}`}
                  data-graph-edge={`${edge.from.node.id}-${edge.result}-${edge.to.node.id}`}
                  d={edge.path}
                  fill="none"
                  stroke={edge.result === 'winner' ? 'rgb(52 211 153 / 0.55)' : 'rgb(245 158 11 / 0.55)'}
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                />
              ))}
            </svg>

            {layout.nodes.map(({ node, x, y, width, height }) => {
              const match = matches.get(node.id);
              const first = match?.player1Id ?? null;
              const second = match?.player2Id ?? null;
              const firstName = match ? playerName(first, sourceLabel(node.a)) : sourceLabel(node.a);
              const secondName = match ? playerName(second, sourceLabel(node.b)) : sourceLabel(node.b);
              const firstWinner = isWinner(match, first);
              const secondWinner = isWinner(match, second);
              const renderSide = (
                playerId: string | null,
                name: string,
                side: 1 | 2,
                winner: boolean,
              ) => {
                const score = side === 1 ? match?.player1Games : match?.player2Games;
                return (
                  <div
                    className={`flex min-w-0 items-center justify-between gap-2 rounded-md border px-2 py-1.5 ${
                      winner
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-700/50 bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`truncate text-xs font-medium ${winner ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {name}
                      </div>
                      <div className="truncate font-mono text-[9px] text-slate-500">
                        {playerMeta(playerId) || (match ? '' : side === 1 ? 'A' : 'B')}
                      </div>
                    </div>
                    {match && match.result !== 'pending' && score !== undefined && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">{score}</span>
                    )}
                  </div>
                );
              };

              return (
                <div
                  key={node.id}
                  data-graph-node={node.id}
                  data-bracket-round={node.round}
                  className="absolute z-10 rounded-lg border border-slate-700/60 bg-slate-900/95 p-2 shadow-sm"
                  style={{ left: x, top: y, width, height }}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5 text-[9px] text-slate-500">
                    <span className="truncate">
                      <b className="font-mono text-gold-300">{node.id}</b>
                      {' · '}{sideLabels[node.side]} R{node.round} · {node.gameType.toUpperCase()}
                    </span>
                    {match?.isBye && <span className="shrink-0 text-amber-400">{isEnglish ? 'Bye' : '轮空'}</span>}
                    {match?.preDrop && <span className="shrink-0 text-rose-400">{isEnglish ? 'Forfeit' : '弃权'}</span>}
                  </div>
                  <div className="space-y-1">
                    {renderSide(first, firstName, 1, firstWinner)}
                    {renderSide(second, secondName, 2, secondWinner)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
