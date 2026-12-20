import { BarChart2, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { useLanguagePreference } from '../../i18n/context';
import { useCurrentGroup, useTournamentStore } from '../../store/useTournamentStore';
import {
  bracketPlacements, getEliminationPlacement, placementTitle, getEliminatedRound, getPlayerMatchHistory, type MatchHistoryResult,
} from '../../utils/ranking';
import { getRankedPlayers, detectTieGroups } from '../../utils/swissPairing';
import { VirtualizedList } from '../common/VirtualizedList';
import { graphRanks } from '../../utils/matchGraph';
import { getCumulativeStats } from '../../utils/export/cumulativeStats';

const resultStyles = {
  win: ['W', 'bg-emerald-950/60 text-emerald-200'],
  loss: ['L', 'bg-rose-950/60 text-rose-200'],
  draw: ['D', 'bg-slate-700/70 text-slate-200'],
  bye: ['B', 'bg-sky-950/60 text-sky-200'],
};
const RESULTS_PER_LINE = 10;
const rankingColumns = 'grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-2';
const rankingViewport = 'max-h-[min(58dvh,30rem)] xl:max-h-[32rem] [scrollbar-gutter:stable]';

function ResultBlock({ result }: { result: MatchHistoryResult }) {
  const [letter, colors] = resultStyles[result];
  return (
    <span className={`inline-flex size-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold leading-none ${colors}`}>
      {letter}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return rank === 1 ? (
    <span className="flex items-center justify-center text-gold-400">
      <Trophy aria-hidden="true" className="size-4" />
      <span className="sr-only">1</span>
    </span>
  ) : (
    <span className="text-center text-xs font-medium tabular-nums text-slate-400">{rank}</span>
  );
}

function WinRate({ label, title, rate }: { label: string; title: string; rate: number }) {
  return (
    <div title={title}>
      <dt className="text-slate-400">{label}</dt>
      <dd className="font-medium tabular-nums text-slate-200">{(rate * 100).toFixed(1)}%</dd>
    </div>
  );
}

export function PlayerRanking() {
  const currentGroup = useCurrentGroup();
  const competition = useTournamentStore(state => state.competition);
  const { language, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const isCompleted = currentGroup.status === 'completed';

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

  // 检测平分选手（仅比赛完成且瑞士轮时）
  const tieGroups = useMemo(() => {
    if (!isCompleted || currentGroup.pairingType !== 'swiss') return [];
    return detectTieGroups(
      currentGroup.players,
      currentGroup.gameType,
      currentGroup.tiebreakRules
    );
  }, [
    isCompleted,
    currentGroup.pairingType,
    currentGroup.players,
    currentGroup.gameType,
    currentGroup.tiebreakRules,
  ]);

  const tiedPlayerIds = useMemo(() => {
    return new Set(tieGroups.flat().map(p => p.id));
  }, [tieGroups]);

  const isMultiGame = currentGroup.gameType !== 'bo1';
  const isSingleElimination = currentGroup.pairingType === 'single_elimination'
    || currentGroup.pairingType === 'double_elimination'
    || currentGroup.pairingType === 'custom';
  const showEliminated = !(isCompleted && isSingleElimination);
  const participants = rankedPlayers.filter(player => !player.dropped && (showEliminated || !player.eliminated)).length;
  const eliminated = showEliminated ? rankedPlayers.filter(player => player.eliminated).length : 0;
  const dropped = rankedPlayers.filter(player => player.dropped).length;
  const hasSwissStatuses = !isSingleElimination && rankedPlayers.some(player =>
    player.dropped || (player.eliminated && !isCompleted) || tiedPlayerIds.has(player.id) || (player.playoffWins ?? 0) > 0
  );
  // Keep each virtual row tall enough for its history without widening the sidebar.
  const historyLines = Math.max(1, Math.ceil(currentGroup.currentRound / RESULTS_PER_LINE));
  const swissRowHeight = 88 + (historyLines - 1) * 18 + (hasSwissStatuses ? 28 : 0);
  const isStarted = currentGroup.currentRound > 0;
  const cumulative = useMemo(() => new Map(rankedPlayers.map(player => [player.id, getCumulativeStats(competition, player)])), [competition, rankedPlayers]);

  return (
    <section className="workspace-panel min-w-0 rounded-xl p-4">
      <header className="mb-4 space-y-2">
        <h2 className="workspace-panel-heading flex items-center gap-2">
          <BarChart2 aria-hidden="true" className="workspace-panel-icon size-4 shrink-0" />
          {isEnglish ? 'Leaderboard' : '排行榜'}
        </h2>
        {isStarted && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
            <span className="font-medium text-slate-200">{participants} {isEnglish ? 'players' : '人参赛'}</span>
            {eliminated > 0 && <span>{eliminated} {isEnglish ? 'eliminated' : '淘汰'}</span>}
            {dropped > 0 && <span>{dropped} {isEnglish ? 'dropped' : '弃赛'}</span>}
            {tiedPlayerIds.size > 0 && (
              <span className="text-slate-300" title={isEnglish ? `${tiedPlayerIds.size} players have identical tiebreak stats and need a playoff to decide placement.` : `${tiedPlayerIds.size} 名选手所有破分指标完全相同，需加赛区分名次`}>
                {tiedPlayerIds.size} {isEnglish ? 'need playoff' : '人需加赛'}
              </span>
            )}
          </div>
        )}
      </header>

      {!isStarted ? (
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-slate-200">{isEnglish ? 'Tournament has not started yet' : '比赛尚未开始'}</p>
          <p className="mt-1 text-xs text-slate-400">{isEnglish ? 'The ranking will appear once matches begin.' : '开始比赛后将显示排名'}</p>
        </div>
      ) : (
        <>
          {isSingleElimination ? (
            <>
              <div className={`${rankingColumns} border-b border-slate-700/50 px-2 pb-2 text-xs font-medium text-slate-400 [scrollbar-gutter:stable] overflow-y-auto`}>
                <span className="text-center">#</span>
                <span>{isEnglish ? 'Player' : '选手'}</span>
                <span>{isEnglish ? 'Record' : '战绩'}</span>
              </div>
              <VirtualizedList
                items={rankedPlayers}
                itemHeight={64}
                getKey={player => player.id}
                className={rankingViewport}
                renderItem={(player, index) => {
                  const rank = places ? places.get(player.id) ?? 0 : index + 1;
                  const eliminatedRound = currentGroup.graph ? null : getEliminatedRound(player.id, currentGroup.matches);
                  const title = isCompleted && rank ? placementTitle(currentGroup, rank, language) : null;
                  const elimination = eliminatedRound !== null
                    ? (isEnglish ? `Round ${eliminatedRound}` : `第${eliminatedRound}轮`)
                    : isCompleted && rank === 1 && !currentGroup.graph ? (isEnglish ? 'Champion' : '冠军') : null;

                  return (
                    <div className={`${rankingColumns} absolute inset-0 content-center gap-y-1 border-b border-slate-700/40 px-2 ${rank === 1 ? 'bg-slate-800/50' : ''}`}>
                      {rank ? <RankBadge rank={isCompleted && !places ? getEliminationPlacement(rank) : rank} /> : <span>—</span>}
                      <span className={`truncate text-sm font-semibold ${rank === 1 ? 'text-gold-400' : 'text-white'} ${player.dropped ? 'line-through' : ''}`} title={player.name}>
                        {player.name}
                      </span>
                      <span className="justify-self-end text-sm font-semibold tabular-nums text-white">{player.wins}-{player.losses}</span>
                      <div className="col-start-2 col-end-4 flex flex-wrap items-center gap-x-2 text-[11px] leading-4 text-slate-400">
                        {(() => { const c = cumulative.get(player.id); return c && c.history.length > currentGroup.matches.length ? <span title={isEnglish ? 'Cross-stage cumulative record' : '跨赛段累计战绩'}>Σ {c.wins}-{c.losses} · {c.totalGames}G</span> : null; })()}
                        {title && <span title={isEnglish ? 'Title' : '头衔'} className={rank === 1 ? 'font-medium text-gold-400' : 'text-slate-200'}>{title}</span>}
                        {elimination && elimination !== title && (
                          <span title={isEnglish ? 'Elim. round' : '淘汰轮'} className={rank === 1 && eliminatedRound === null ? 'text-gold-400' : 'text-slate-300'}>{elimination}</span>
                        )}
                        {player.eliminated && !isCompleted && <span>{isEnglish ? 'Eliminated' : '淘汰'}</span>}
                        {player.dropped && <span>{isEnglish ? 'Dropped' : '弃赛'}</span>}
                      </div>
                     </div>
                  );
                }}
              />
            </>
          ) : (
            <VirtualizedList
              items={rankedPlayers}
              itemHeight={swissRowHeight}
              getKey={player => player.id}
              className={rankingViewport}
              renderItem={(player, index) => {
                const rank = index + 1;
                const history = getPlayerMatchHistory(player.id, currentGroup.matches, currentGroup.totalRounds);

                return (
                  <div className={`absolute inset-0 space-y-1 border-b border-slate-700/40 px-2 py-2 ${rank === 1 ? 'bg-slate-800/50' : ''}`}>
                    <div className={rankingColumns}>
                      <RankBadge rank={rank} />
                      <span className={`truncate text-sm font-semibold ${rank === 1 ? 'text-gold-400' : 'text-white'} ${player.dropped ? 'line-through' : ''}`} title={player.name}>
                        {player.name}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-white">{player.wins}-{player.losses}</span>
                     </div>
                     {(() => { const c = cumulative.get(player.id); return c && c.history.length > history.length ? <div className="text-[10px] text-slate-500" title={c.opponents.join(', ')}>{isEnglish ? 'All stages' : '全赛段'} Σ {c.wins}-{c.losses} · {c.totalGames} {isEnglish ? 'games' : '局'} · {c.opponents.length} {isEnglish ? 'opponents' : '名对手'} · {c.history.map(h => h.result).join('')}</div> : null; })()}
                    <dl className={`grid gap-x-1.5 text-[11px] leading-3 ${isMultiGame ? 'grid-cols-3' : 'grid-cols-2'}`}>
                      <WinRate label={isEnglish ? 'Opp. W' : '对胜'} title={isEnglish ? 'Opponent win rate' : '对手胜率'} rate={player.opponentWinRate} />
                      {isMultiGame ? (
                        <>
                          <WinRate label={isEnglish ? 'Game W' : '局胜'} title={isEnglish ? 'Game win rate' : '局胜率'} rate={player.gameWinRate} />
                          <WinRate label={isEnglish ? 'Opp. GW' : '对局胜'} title={isEnglish ? 'Opponent game win rate' : '对手局胜率'} rate={player.opponentGameWinRate} />
                        </>
                      ) : (
                        <WinRate label={isEnglish ? 'Opp. opp. W' : '对对胜'} title={isEnglish ? 'Opponents-of-opponents win rate' : '对手对手胜率'} rate={player.opponentOpponentWinRate} />
                      )}
                    </dl>
                    <div className="grid w-fit grid-cols-[repeat(10,1rem)] gap-0.5">
                      {history.length > 0 ? history.map(({ round, result }) => (
                        <ResultBlock key={round} result={result} />
                      )) : <span className="col-span-full text-[11px] leading-4 text-slate-400">{t.none}</span>}
                    </div>
                    {hasSwissStatuses && (
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] leading-3 text-slate-300">
                        {player.eliminated && !isCompleted && <span>{isEnglish ? 'Eliminated' : '淘汰'}</span>}
                        {player.dropped && <span>{isEnglish ? 'Dropped' : '弃赛'}</span>}
                        {tiedPlayerIds.has(player.id) && (
                          <span title={isEnglish ? 'All tiebreak stats are identical; a playoff is needed to decide placement.' : '所有破分指标完全相同，需加赛区分名次'}>
                            {isEnglish ? 'Playoff' : '需加赛'}
                          </span>
                        )}
                        {(player.playoffWins || 0) > 0 && (
                          <span title={isEnglish ? 'Playoff wins (not counted toward regular scores, only used to separate rankings).' : '加赛胜场（不计入常规小分，仅用于区分名次）'}>
                            {isEnglish ? `Playoff ${player.playoffWins}W` : `加赛${player.playoffWins}胜`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              }}
            />
          )}

          <footer className="space-y-2 pt-3 text-xs leading-relaxed text-slate-400">
            {!isSingleElimination && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-slate-300">
                <span className="font-medium">{t.matchHistory}:</span>
                <span className="inline-flex items-center gap-1"><ResultBlock result="win" />{t.winLegend}</span>
                <span className="inline-flex items-center gap-1"><ResultBlock result="loss" />{t.lossLegend}</span>
                <span className="inline-flex items-center gap-1"><ResultBlock result="draw" />{t.drawLegend}</span>
                <span className="inline-flex items-center gap-1"><ResultBlock result="bye" />{t.byeLegend}</span>
              </div>
            )}
            <p>
              {isSingleElimination
                ? (isEnglish ? 'Ranking criteria: remaining rounds → wins → losses → name' : '排名依据：未被淘汰轮次 → 胜场数 → 败场数 → 姓名')
                : (isEnglish ? `Ranking criteria: wins → opponent win rate ${isMultiGame ? '→ personal game win rate → opponent game win rate' : '→ opponents-of-opponents win rate'}` : `排名依据：胜场数 → 对手胜率 ${isMultiGame ? '→ 本人局胜率 → 对手局胜率' : '→ 对手对手胜率'}`)}
            </p>
          </footer>
        </>
      )}
    </section>
  );
}
