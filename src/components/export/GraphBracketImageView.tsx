import type { GraphSource, Match, TournamentGroup } from '../../types';
import { getPlayerDisplayName } from '../../utils/playerProfiles';
import { resolveGraph, graphVacancies } from '../../utils/matchGraph';
import {
  buildGraphBracketLayout,
  type GraphBracketLaneId,
} from '../../utils/graphBracketLayout';

const COLORS = {
  paper: '#080E1D',
  card: '#16203A',
  cardBorder: '#2E3F63',
  cardShadow: 'rgba(1, 4, 12, 0.6)',
  divider: 'rgba(86, 108, 150, 0.45)',
  winnerRow: 'rgba(52, 211, 153, 0.16)',
  winnerBorder: 'rgba(52, 211, 153, 0.75)',
  winnerText: '#7CF3C0',
  text: '#EEF3FB',
  muted: '#9DB0CE',
  faint: '#8296BA',
  upper: '#3FE0A6',
  lower: '#F7C142',
  neutral: '#8CA0C0',
};

function getMatchWinner(match: Match | undefined): string | null {
  if (!match || match.result === 'pending') return null;
  if (match.isBye) return match.player1Id;
  if (match.result === 'player1') return match.player1Id;
  if (match.result === 'player2') return match.player2Id;
  return null;
}

export function GraphBracketImageView({
  group,
  isEnglish,
}: {
  group: TournamentGroup;
  isEnglish: boolean;
}) {
  const graph = group.graph;
  if (!graph) return null;
  const displayGroup = group.status === 'setup' || group.matches.length === 0
    ? resolveGraph({ ...group, matches: [], status: 'in_progress' }, { skipStats: true })
    : group;
  const layout = buildGraphBracketLayout(graph);
  const playerMap = new Map(group.players.map(player => [player.id, player]));
  const vacant = graphVacancies(displayGroup);
  const matches = new Map(
    displayGroup.matches
      .filter(match => !!match.bracketNodeId)
      .map(match => [match.bracketNodeId!, match]),
  );
  const slots = displayGroup.graphSlots ?? displayGroup.players.map(player => player.id);
  const laneLabels: Record<GraphBracketLaneId, string> = isEnglish
    ? { upper: 'Upper', lower: 'Lower', custom: 'Custom', final: 'Final' }
    : { upper: '胜者组', lower: '败者组', custom: '自定义', final: '总决赛' };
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
    if (playerId === 'bye') return isEnglish ? 'BYE' : '轮空';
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

  return (
    <div
      style={{
        padding: '30px 34px 26px',
        background: COLORS.paper,
        color: COLORS.text,
        fontFamily: '"Inter", "Noto Sans SC", system-ui, sans-serif',
        width: layout.width + 68,
      }}
    >
      <div style={{ fontSize: 13, letterSpacing: '0.24em', color: COLORS.muted }}>
        MATCH STATISTIC · {isEnglish ? 'ELIMINATION BRACKET' : '淘汰签表'}
      </div>
      <div style={{ marginTop: 10, fontSize: 32, fontWeight: 800 }}>
        {group.name} · {isEnglish ? 'Bracket' : '淘汰签表'}
      </div>

      <div style={{ position: 'relative', marginTop: 22, width: layout.width, height: layout.height }}>
        {layout.lanes.map(lane => (
          <div
            key={`lane-${lane.id}`}
            style={{
              position: 'absolute',
              left: lane.x,
              top: lane.y,
              width: lane.width,
              height: lane.height,
              borderRadius: 12,
              border: `1px solid ${
                lane.id === 'upper'
                  ? 'rgba(63, 224, 166, 0.2)'
                  : lane.id === 'lower'
                    ? 'rgba(247, 193, 66, 0.2)'
                    : lane.id === 'final'
                      ? 'rgba(247, 193, 66, 0.3)'
                      : 'rgba(86, 108, 150, 0.25)'
              }`,
              background: lane.id === 'upper'
                ? 'rgba(63, 224, 166, 0.035)'
                : lane.id === 'lower'
                  ? 'rgba(247, 193, 66, 0.035)'
                  : 'rgba(22, 32, 58, 0.25)',
            }}
          />
        ))}

        {layout.lanes.filter(lane => lane.id !== 'final').map(lane => (
          <div
            key={`label-${lane.id}`}
            style={{
              position: 'absolute',
              left: lane.x + 8,
              top: lane.contentY + 8,
              width: 20,
              color: lane.id === 'upper' ? COLORS.upper : lane.id === 'lower' ? COLORS.lower : COLORS.muted,
              fontSize: 11,
              fontWeight: 700,
              lineHeight: '16px',
              textAlign: 'center',
            }}
          >
            {Array.from(laneLabels[lane.id]).map((character, index) => (
              <div key={`${character}-${index}`} style={{ height: 16 }}>{character}</div>
            ))}
          </div>
        ))}

        {layout.rounds.map(round => {
          const labelNode = graph.nodes.find(node => node.round === round.round && (
            round.lane === 'final'
              ? node.side === 'final' || node.side === 'reset'
              : node.side === round.lane
          ));
          const label = round.lane === 'final'
            ? labelNode?.side === 'reset'
              ? (isEnglish ? 'Reset final' : '重置决赛')
              : (isEnglish ? 'Grand final' : '总决赛')
            : (isEnglish ? `Round ${round.round}` : `第 ${round.round} 轮`);
          return (
            <div
              key={`round-${round.lane}-${round.round}-${round.x}`}
              style={{
                position: 'absolute',
                left: round.x,
                top: round.y,
                width: round.width,
                height: 24,
                lineHeight: '24px',
                textAlign: 'center',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: round.lane === 'upper'
                  ? COLORS.upper
                  : round.lane === 'lower'
                    ? COLORS.lower
                    : COLORS.muted,
              }}
            >
              {label}
            </div>
          );
        })}

        {layout.dropLinks && (
          <div
            style={{
              position: 'absolute',
              left: layout.dropLinks.x,
              top: layout.dropLinks.y,
              width: layout.dropLinks.width,
              height: layout.dropLinks.height,
              boxSizing: 'border-box',
              borderRadius: 10,
              border: '1px solid rgba(63, 224, 166, 0.25)',
              background: 'rgba(8, 14, 29, 0.88)',
              padding: '12px 14px',
            }}
          >
            <div style={{ height: 20, lineHeight: '20px', fontSize: 12, fontWeight: 700, color: COLORS.upper }}>
              {isEnglish ? 'Cross-region progression and drop mapping' : '跨区晋级与落场对应'}
            </div>
            {layout.dropLinks.links.map((link, index) => {
              const column = index % 4;
              const row = Math.floor(index / 4);
              return (
                <div
                  key={`${link.fromNodeId}-${link.fromResult}-${link.toNodeId}`}
                  style={{
                    position: 'absolute',
                    left: 14 + column * ((layout.dropLinks!.width - 28) / 4),
                    top: 40 + row * 24,
                    height: 20,
                    lineHeight: '20px',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 11,
                    color: COLORS.text,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {link.fromNodeId}{link.kind === 'region'
                    ? ''
                    : link.fromResult === 'loser'
                      ? (isEnglish ? ' L' : '负')
                      : (isEnglish ? ' W' : '胜')}
                  {' → '}{link.toNodeId}
                </div>
              );
            })}
          </div>
        )}

        <svg
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
          width={layout.width}
          height={layout.height}
        >
          {[...layout.edges, ...layout.finalEdges].map(edge => (
            <path
              key={`${edge.to.node.id}-${edge.result}-${edge.from.node.id}`}
              data-graph-edge={`${edge.from.node.id}-${edge.result}-${edge.to.node.id}`}
              d={edge.path}
              fill="none"
              stroke={edge.result === 'winner' ? COLORS.upper : COLORS.lower}
              strokeOpacity={0.62}
              strokeWidth={2.5}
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
            const winner = !!playerId && winnerId === playerId;
            const score = side === 1 ? match?.player1Games : match?.player2Games;
            const slot = 'slot' in source ? `S${source.slot + 1}` : '';
            return (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: side === 1 ? 24 : 82,
                  height: 58,
                  boxSizing: 'border-box',
                  padding: '4px 34px 4px 10px',
                  background: winner ? COLORS.winnerRow : 'transparent',
                  borderLeft: winner ? `2px solid ${COLORS.winnerBorder}` : '2px solid transparent',
                }}
              >
                <div
                  style={{
                    // Leave room for fallback CJK fonts and Latin descenders inside the ellipsis clip.
                    height: 26,
                    lineHeight: '26px',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                    fontSize: 14,
                    fontWeight: winner ? 700 : 600,
                    color: winner ? COLORS.winnerText : playerId ? COLORS.text : COLORS.muted,
                  }}
                >
                  {name}
                </div>
                <div
                  style={{
                    height: 20,
                    lineHeight: '20px',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 9,
                    color: COLORS.faint,
                  }}
                >
                  {[slot, playerMeta(playerId)].filter(Boolean).join(' · ')}
                </div>
                {match && match.result !== 'pending' && score !== undefined && (
                  <div
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: 8,
                      height: 22,
                      lineHeight: '22px',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: 14,
                      fontWeight: 700,
                      color: winner ? COLORS.winnerText : COLORS.text,
                    }}
                  >
                    {score}
                  </div>
                )}
              </div>
            );
          };
          return (
            <div
              key={node.id}
              data-graph-node={node.id}
              data-graph-lane={laneForNode(node)}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width,
                height,
                boxSizing: 'border-box',
                borderRadius: 10,
                border: `1.5px solid ${COLORS.cardBorder}`,
                background: COLORS.card,
                boxShadow: `0 6px 16px ${COLORS.cardShadow}`,
              }}
            >
              <div
                style={{
                  height: 22,
                  lineHeight: '22px',
                  padding: '0 10px',
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: COLORS.faint,
                }}
              >
                {node.id} · {sideLabels[node.side]} · {node.gameType.toUpperCase()}
                {vacant.has(node.id) ? (isEnglish ? ' · Vacant' : ' · 空签')
                  : match?.result === 'draw' ? (isEnglish ? ' · Double loss' : ' · 双负')
                  : match?.preDrop ? (isEnglish ? ' · Forfeit' : ' · 弃赛')
                  : match?.isBye ? (isEnglish ? ' · Bye' : ' · 轮空') : ''}
              </div>
              {renderSide(firstId, firstName, 1, node.a)}
              <div style={{ position: 'absolute', left: 0, right: 0, top: 81, height: 1, background: COLORS.divider }} />
              {renderSide(secondId, secondName, 2, node.b)}
            </div>
          );
        })}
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
