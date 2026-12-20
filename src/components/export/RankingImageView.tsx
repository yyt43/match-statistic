import { useCurrentGroup } from '../../store/useTournamentStore';
import { useMemo, useState, useEffect } from 'react';
import type { TournamentGroup } from '../../types';
import { bracketPlacements, getEliminationPlacement, placementTitle, getEliminatedRound, getPlayerMatchHistory } from '../../utils/ranking';
import { getRankedPlayers } from '../../utils/swissPairing';
import { useLanguagePreference } from '../../i18n/context';
import { formatText } from '../../i18n/data';
import { graphRanks } from '../../utils/matchGraph';
import { getCumulativeStats } from '../../utils/export/cumulativeStats';
import { useTournamentStore } from '../../store/useTournamentStore';

const EXPORT_BADGE_TEXT_OFFSET_Y = -6;
const EXPORT_LEGEND_TEXT_OFFSET_Y = -2.5;

interface RankingImageViewProps {
  /** 导出弹窗预览/批量截图时传入目标小组，不传则沿用全局当前小组。 */
  group?: TournamentGroup;
}

export function RankingImageView({ group }: RankingImageViewProps = {}) {
  const storeGroup = useCurrentGroup();
  const currentGroup = group ?? storeGroup;
  const { t, language } = useLanguagePreference();

  const places = useMemo(() => bracketPlacements(currentGroup), [currentGroup]);
  const rankedPlayers = useMemo(() => {
    const ranked = getRankedPlayers(
      currentGroup.players,
      currentGroup.gameType,
      currentGroup.pairingType,
      currentGroup.tiebreakRules
    );
    if (!['double_elimination', 'custom'].includes(currentGroup.pairingType) || !currentGroup.graph) return ranked;
    const ranks = graphRanks(currentGroup);
    return [...ranked].sort((a, b) => (ranks.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (ranks.get(b.id) ?? Number.MAX_SAFE_INTEGER));
  }, [currentGroup]);

  const isMultiGame = currentGroup.gameType !== 'bo1';
  const isSingleElimination = currentGroup.pairingType === 'single_elimination'
    || currentGroup.pairingType === 'double_elimination'
    || currentGroup.pairingType === 'custom';
  const isCompleted = currentGroup.status === 'completed';
  const competition = useTournamentStore(state => state.competition);
  const cumulative = useMemo(() => new Map(rankedPlayers.map(player => [player.id, getCumulativeStats(competition, player)])), [competition, rankedPlayers]);

  if (currentGroup.currentRound === 0) {
    return (
      <div id="ranking-image" className="p-6 bg-slate-900 min-h-[400px]">
        <div className="text-center text-slate-500 py-20">{t.noRankingData}</div>
      </div>
    );
  }

  const thStyle: React.CSSProperties = {
    padding: '10px 12px',
    fontSize: '12px',
    color: '#94a3b8',
    fontWeight: 500,
    textAlign: 'left',
    background: 'rgba(30, 41, 59, 0.8)',
    borderBottom: '1px solid rgba(51, 65, 85, 0.5)',
    verticalAlign: 'middle',
  };
  const thCenter: React.CSSProperties = { ...thStyle, textAlign: 'center' };

  const tdBase: React.CSSProperties = {
    padding: '12px',
    fontSize: '14px',
    verticalAlign: 'middle',
    lineHeight: '24px',
  };
  const tdCenter: React.CSSProperties = { ...tdBase, textAlign: 'center' };

  let colWidths: string[];
  if (isSingleElimination) {
    colWidths = ['6%', '10%', '20%', '13%', '14%', '10%', '17%'];
  } else if (isMultiGame) {
    colWidths = ['6%', '9%', '15%', '12%', '8%', '13%', '8%', '8%', '21%'];
  } else {
    colWidths = ['6%', '10%', '18%', '14%', '8%', '14%', '14%', '16%'];
  }

  return (
    <div id="ranking-image" className="p-6 bg-slate-900" style={{ width: 1280 }}>
      <div className="bg-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-3 bg-slate-700/50 border-b border-slate-700">
          <h2 className="text-lg font-bold text-white">{formatText(t.rankingImageTitle, { group: currentGroup.name })}</h2>
          <p className="text-xs text-slate-400 mt-1">
            {formatText(t.rankingImageMeta, {
              rounds: currentGroup.totalRounds,
              players: rankedPlayers.length,
              format: isSingleElimination ? t.singleElimination : t.swiss,
              gameType: currentGroup.gameType.toUpperCase(),
            })}
          </p>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: colWidths[0] }}>{t.rankCol}</th>
              <th style={{ ...thStyle, width: colWidths[1] }}>{t.participantCodeCol}</th>
              <th style={{ ...thStyle, width: colWidths[2] }}>{t.playerCol}</th>
              <th style={{ ...thStyle, width: colWidths[3] }}>{t.uidCol}</th>
              {isSingleElimination ? (
                <>
                  <th style={{ ...thCenter, width: colWidths[4] }}>{t.titleCol}</th>
                  <th style={{ ...thCenter, width: colWidths[5] }}>{t.recordCol}</th>
                  <th style={{ ...thCenter, width: colWidths[6] }}>{t.eliminatedRoundCol}</th>
                </>
              ) : isMultiGame ? (
                <>
                  <th style={{ ...thCenter, width: colWidths[4] }}>{t.recordCol}</th>
                  <th style={{ ...thCenter, width: colWidths[5] }}>{t.oppWinRateCol}</th>
                  <th style={{ ...thCenter, width: colWidths[6] }}>{t.gameWinRateCol}</th>
                  <th style={{ ...thCenter, width: colWidths[7] }}>{t.oppGameWinRateCol}</th>
                  <th style={{ ...thCenter, width: colWidths[8] }}>{t.historyCol}</th>
                </>
              ) : (
                <>
                  <th style={{ ...thCenter, width: colWidths[4] }}>{t.recordCol}</th>
                  <th style={{ ...thCenter, width: colWidths[5] }}>{t.oppWinRateCol}</th>
                  <th style={{ ...thCenter, width: colWidths[6] }}>{t.oppOppWinRateCol}</th>
                  <th style={{ ...thCenter, width: colWidths[7] }}>{t.historyCol}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rankedPlayers.map((player, index) => {
              const rank = places ? places.get(player.id) ?? 0 : index + 1;
              // 单败淘汰已完成时展示「淘汰名次」（同轮淘汰并列：冠军 1、亚军 2、四强 3、八强 5…）
              const displayRank = places ? rank || '—' : isCompleted && isSingleElimination ? getEliminationPlacement(rank) : rank;
              const history = getPlayerMatchHistory(player.id, currentGroup.matches, currentGroup.totalRounds);
              const bgColor = index % 2 === 0 ? 'rgba(30, 41, 59, 0.4)' : 'rgba(30, 41, 59, 0.7)';
              const rankColor = rank === 1 ? '#facc15' : '#cbd5e1';
              const eliminatedRound = currentGroup.graph ? null : getEliminatedRound(player.id, currentGroup.matches);
              const nameColor = rank === 1
                ? '#facc15'
                : player.dropped
                  ? '#fb7185'
                  : (isCompleted && isSingleElimination)
                    ? '#fff'
                    : player.eliminated
                      ? '#94a3b8'
                      : '#fff';

              return (
                <tr key={player.id} style={{ background: bgColor }}>
                  <td style={{ ...tdBase, color: rankColor, fontWeight: 700 }}>{displayRank}</td>
                  <td style={{ ...tdBase, color: '#facc15', fontFamily: 'monospace', fontWeight: 700 }}>
                    {player.participantCode ?? '-'}
                  </td>
                  <td style={{ ...tdBase, color: nameColor, fontWeight: 500 }}>
                    <span style={{
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                      overflowWrap: 'anywhere',
                      display: 'block',
                      verticalAlign: 'middle',
                      lineHeight: '20px',
                      paddingBottom: '4px',
                      textDecoration: player.dropped ? 'line-through' : 'none',
                    }}>
                      {player.name}
                      {(() => { const c = cumulative.get(player.id); return c && c.history.length > currentGroup.matches.length ? <span style={{ marginLeft: 6, color: '#94a3b8', fontSize: 11 }}>Σ {c.wins}-{c.losses} · {c.totalGames}G · {c.opponents.length} opp.</span> : null; })()}
                      {player.eliminated && !(isCompleted && isSingleElimination) && (
                        <span style={{
                          display: 'inline-block',
                          marginLeft: '6px',
                          padding: '1px 5px',
                          fontSize: '10px',
                          borderRadius: '3px',
                          background: 'rgba(71, 85, 105, 0.3)',
                          color: '#cbd5e1',
                          border: '1px solid rgba(71, 85, 105, 0.5)',
                          verticalAlign: 'middle',
                          lineHeight: '14px',
                        }}>
                          <span data-image-text-offset-y={EXPORT_BADGE_TEXT_OFFSET_Y}>{t.eliminatedMarkImage}</span>
                        </span>
                      )}
                      {player.dropped && (
                        <span style={{
                          display: 'inline-block',
                          marginLeft: '6px',
                          padding: '1px 5px',
                          fontSize: '10px',
                          borderRadius: '3px',
                          background: 'rgba(244, 63, 94, 0.2)',
                          color: '#fb7185',
                          border: '1px solid rgba(244, 63, 94, 0.3)',
                          verticalAlign: 'middle',
                          lineHeight: '14px',
                        }}>
                          <span data-image-text-offset-y={EXPORT_BADGE_TEXT_OFFSET_Y}>{t.droppedMarkImage}</span>
                        </span>
                      )}
                    </span>
                  </td>
                  <td style={{ ...tdBase, color: '#7dd3fc', fontFamily: 'monospace' }}>
                    {player.profile?.uid ?? '-'}
                  </td>

                  {isSingleElimination ? (
                    <>
                      <td style={tdCenter}>
                        <span style={{
                          fontWeight: 700,
                          color: rank === 1 ? '#facc15' : rank === 2 ? '#cbd5e1' : '#f59e0b',
                        }}>
                          {currentGroup.status === 'completed'
                            ? placementTitle(currentGroup, rank, language)
                            : '-'}
                        </span>
                      </td>
                      <td style={{ ...tdCenter, fontFamily: 'monospace', fontWeight: 700, color: '#fff' }}>
                        {player.wins}-{player.losses}
                      </td>
                      <td style={tdCenter}>
                        {eliminatedRound !== null ? (
                          <span style={{ color: '#cbd5e1' }}>{formatText(t.eliminatedRound, { round: eliminatedRound })}</span>
                        ) : !currentGroup.graph && currentGroup.status === 'completed' && rank === 1 ? (
                          <span style={{ color: '#facc15' }}>{t.champion}</span>
                        ) : (
                          <span style={{ color: '#64748b' }}>-</span>
                        )}
                      </td>
                    </>
                  ) : isMultiGame ? (
                    <>
                      <td style={{ ...tdCenter, fontFamily: 'monospace', fontWeight: 700, color: '#fff' }}>
                        {player.wins}-{player.losses}
                      </td>
                      <td style={{ ...tdCenter, color: '#cbd5e1', fontFamily: 'monospace' }}>{(player.opponentWinRate * 100).toFixed(2)}%</td>
                      <td style={{ ...tdCenter, color: '#cbd5e1', fontFamily: 'monospace' }}>{(player.gameWinRate * 100).toFixed(2)}%</td>
                      <td style={{ ...tdCenter, color: '#cbd5e1', fontFamily: 'monospace' }}>{(player.opponentGameWinRate * 100).toFixed(2)}%</td>
                      <td style={tdCenter}>
                        {history.length > 0 ? (
                          <HistoryBadges history={history} />
                        ) : (
                          <span style={{ fontSize: '12px', color: '#64748b' }}>{t.noResult}</span>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ ...tdCenter, fontFamily: 'monospace', fontWeight: 700, color: '#fff' }}>
                        {player.wins}-{player.losses}
                      </td>
                      <td style={{ ...tdCenter, color: '#cbd5e1', fontFamily: 'monospace' }}>{(player.opponentWinRate * 100).toFixed(2)}%</td>
                      <td style={{ ...tdCenter, color: '#cbd5e1', fontFamily: 'monospace' }}>{(player.opponentOpponentWinRate * 100).toFixed(2)}%</td>
                      <td style={tdCenter}>
                        {history.length > 0 ? (
                          <HistoryBadges history={history} />
                        ) : (
                          <span style={{ fontSize: '12px', color: '#64748b' }}>{t.noResult}</span>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{
        marginTop: '16px',
        display: 'flex',
        alignItems: 'center',
        gap: '20px',
        fontSize: '12px',
        color: '#94a3b8',
      }}>
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          color: 'rgba(100, 116, 139, 0.75)',
          letterSpacing: '0.5px',
          fontFamily: '"PingFang SC", "Microsoft YaHei", -apple-system, sans-serif',
          whiteSpace: 'nowrap',
          width: '165px',
          flexShrink: 0,
        }}>
          <span style={{
            display: 'inline-block',
            width: '4px',
            height: '4px',
            borderRadius: '50%',
            background: 'rgba(251, 191, 36, 0.7)',
          }} />
          {t.appName}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '24px', margin: '0 auto', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-flex', width: '14px', height: '14px', borderRadius: '3px', background: '#ef4444', color: '#fff', alignItems: 'center', justifyContent: 'center', fontSize: '8px', fontWeight: 700 }}><span data-image-text-offset-y={EXPORT_LEGEND_TEXT_OFFSET_Y}>{t.winCell}</span></span>{t.winLegend}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-flex', width: '14px', height: '14px', borderRadius: '3px', background: '#000', border: '1px solid #475569', color: '#fff', alignItems: 'center', justifyContent: 'center', fontSize: '8px', fontWeight: 700 }}><span data-image-text-offset-y={EXPORT_LEGEND_TEXT_OFFSET_Y}>{t.lossCell}</span></span>{t.lossLegend}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-flex', width: '14px', height: '14px', borderRadius: '3px', background: '#14b8a6', color: '#fff', alignItems: 'center', justifyContent: 'center', fontSize: '8px', fontWeight: 700 }}><span data-image-text-offset-y={EXPORT_LEGEND_TEXT_OFFSET_Y}>{t.drawCell}</span></span>{t.drawLegend}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-flex', width: '14px', height: '14px', borderRadius: '3px', background: '#f59e0b', color: '#fff', alignItems: 'center', justifyContent: 'center', fontSize: '8px', fontWeight: 700 }}><span data-image-text-offset-y={EXPORT_LEGEND_TEXT_OFFSET_Y}>{t.byeCell}</span></span>{t.byeLegend}
          </span>
          <span style={{ marginLeft: '12px', color: '#64748b' }}>
            {isSingleElimination
              ? t.rankingCriterionElim
              : isMultiGame
                ? t.rankingCriterionSwissMulti
                : t.rankingCriterionSwissBO1}
          </span>
        </span>
        <span style={{ width: '165px', flexShrink: 0 }} />
      </div>
    </div>
  );
}

function HistoryBadges({ history }: { history: { result: 'win' | 'loss' | 'draw' | 'bye' }[] }) {
  const { t } = useLanguagePreference();
  const [dataUrl, setDataUrl] = useState('');
  const labels = useMemo(() => ({
    win: t.winCell,
    loss: t.lossCell,
    draw: t.drawCell,
    bye: t.byeCell,
  }), [t]);

  useEffect(() => {
    const size = 20;
    const gap = 3;
    const count = history.length;
    const totalW = count * size + (count - 1) * gap;
    const canvas = document.createElement('canvas');
    canvas.width = totalW * 2;
    canvas.height = size * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(2, 2);
    ctx.clearRect(0, 0, totalW, size);
    history.forEach((h, i) => {
      const x = i * (size + gap);
      const y = 0;
      let bg = '#ef4444';
      let text: string = labels.win;
      let borderColor: string | null = null;
      if (h.result === 'win') { bg = '#ef4444'; text = labels.win; }
      else if (h.result === 'loss') { bg = '#000'; text = labels.loss; borderColor = '#475569'; }
      else if (h.result === 'draw') { bg = '#14b8a6'; text = labels.draw; }
      else { bg = '#f59e0b'; text = labels.bye; }
      const radius = 3;
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + size - radius, y);
      ctx.quadraticCurveTo(x + size, y, x + size, y + radius);
      ctx.lineTo(x + size, y + size - radius);
      ctx.quadraticCurveTo(x + size, y + size, x + size - radius, y + size);
      ctx.lineTo(x + radius, y + size);
      ctx.quadraticCurveTo(x, y + size, x, y + size - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      ctx.fillStyle = bg;
      ctx.fill();
      if (borderColor) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + size / 2, y + size / 2 + 0.5);
    });
    setDataUrl(canvas.toDataURL('image/png'));
  }, [history, labels]);

  const count = history.length;
  const totalW = count * 20 + (count - 1) * 3;
  return (
    <span style={{
      display: 'inline-block',
      width: `${totalW}px`,
      height: '20px',
      verticalAlign: 'middle',
      marginTop: '2px',
    }}>
      {dataUrl && (
        <img
          src={dataUrl}
          alt=""
          style={{
            display: 'block',
            width: `${totalW}px`,
            height: '20px',
          }}
        />
      )}
    </span>
  );
}
