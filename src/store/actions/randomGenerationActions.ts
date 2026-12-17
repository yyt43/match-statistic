import type { StoreGet, StoreSet } from './actionTypes';
import { getRoundGameType, PairingBlockedError } from '../../utils/swissPairing';
import { applyMatchResultFast, generateNextRoundFast, recalculateRanking, yieldToMain } from '../gameFlow';
import { scoreGraphNode } from '../scoreGraph';
import type { CompetitionState } from '../useTournamentStore';
import type { TournamentCompetition, TournamentGroup } from '../../types';

function copyGroupForGeneration(group: TournamentGroup): TournamentGroup {
  return {
    ...group,
    // 快速赛果逻辑会原地追加对手记录，计算前隔离存储里的数组。
    players: group.players.map(player => ({ ...player, playedAgainst: [...player.playedAgainst] })),
  };
}

function randomizeRound(group: TournamentGroup, round: number): TournamentGroup {
  const gameType = getRoundGameType(group, round);
  const winScore = gameType === 'bo7' ? 4 : gameType === 'bo5' ? 3 : gameType === 'bo1' ? 1 : 2;
  const pendingMatches = group.matches.filter(
    match => match.round === round && match.result === 'pending' && !match.isBye
  );

  for (const match of pendingMatches) {
    const player1Wins = Math.random() < 0.5;
    const loserScore = winScore === 1 ? 0 : Math.floor(Math.random() * winScore);
    group = applyMatchResultFast(
      group,
      match.id,
      player1Wins ? 'player1' : 'player2',
      player1Wins ? winScore : loserScore,
      player1Wins ? loserScore : winScore,
    );
  }
  return group;
}

function randomScoreForGraph(group: TournamentGroup, match: TournamentGroup['matches'][number]) {
  const node = group.graph?.nodes.find(item => item.id === match.bracketNodeId);
  if (!node) return null;
  const target = (Number(node.gameType.slice(2)) + 1) / 2;
  const minimum = node.side === 'final' && group.graph?.finalMode === 'advantage'
    ? group.graph.advantage ?? 1
    : 0;
  const loser = target <= 1 ? 0 : Math.floor(Math.random() * target);
  return Math.random() < 0.5
    ? { left: target, right: Math.max(minimum, loser) }
    : { left: Math.max(minimum, loser), right: target };
}

function randomizeGraph(competition: TournamentCompetition, groupIndex: number): TournamentCompetition {
  let next = competition;
  // A graph can expose later matches only after its predecessors are scored.
  // Keep resolving ready nodes until no pending match has two players.
  for (;;) {
    const group = next.groups[groupIndex];
    const match = group?.matches.find(item => item.result === 'pending' && !item.isBye && item.bracketNodeId
      && item.player1Id !== 'bye' && item.player2Id !== 'bye');
    if (!group || !match) return next;
    const score = randomScoreForGraph(group, match);
    if (!score) return next;
    next = scoreGraphNode({ ...next, currentGroupIndex: groupIndex }, match.bracketNodeId!, score.left, score.right);
    if (next === competition) return next;
  }
}

type RandomGenerationActionKey = 'randomGenerateAllGroups' | 'randomGenerateCurrentRoundAllGroups';

export function createRandomGenerationActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, RandomGenerationActionKey> {
  // 导入/切换赛事可重置 UI 标记，动作本身仍需等上一批收尾。
  let busy = false;

  async function runGeneration(
    competition: TournamentCompetition,
    total: number,
    label: string,
    work: (reportProgress: (current: number) => void) => Promise<{
      competition: TournamentCompetition;
      viewRound?: number;
    }>,
  ) {
    if (busy) return;
    busy = true;
    try {
      set({
        isRandomGenerating: true,
        randomGenerateProgress: { total, current: 0 },
        actionError: null,
      });
      // 先让遮罩有机会渲染，再运行第一批同步计算。
      await yieldToMain();
      const update = await work(current => set({ randomGenerateProgress: { total, current } }));
      // 计算期间允许继续操作，不能用旧快照覆盖赛事修改。
      set(state => state.competition === competition ? update : {
        actionError: {
          zh: '赛事数据已变更，本次随机赛果未应用。请重试。',
          en: 'The tournament changed. Random results were not applied. Please try again.',
        },
      }, { label });
    } catch (error) {
      if (error instanceof PairingBlockedError) {
        set({ actionError: { zh: error.zh, en: error.en } });
      } else {
        console.error('Random result generation failed:', error);
        set({ actionError: {
          zh: '随机生成赛果失败，请重试。',
          en: 'Could not generate random results. Please try again.',
        } });
      }
    } finally {
      try {
        set({ isRandomGenerating: false, randomGenerateProgress: { total: 0, current: 0 } });
      } finally {
        busy = false;
      }
    }
  }

  return {
    randomGenerateAllGroups: async () => {
      const { competition, isRandomGenerating } = get();
      if (isRandomGenerating) return;
      const totalSteps = competition.groups.reduce(
        (steps, group) => steps + (group.status === 'in_progress'
          ? group.graph
            ? group.matches.filter(match => match.result === 'pending' && !match.isBye).length
            : group.totalRounds
          : 0),
        0,
      );
      if (totalSteps === 0) return;

      await runGeneration(competition, totalSteps, '随机生成全部赛果', async reportProgress => {
        const updatedGroups = [...competition.groups];
        let doneSteps = 0;

        for (const [index, group] of competition.groups.entries()) {
          if (group.status !== 'in_progress') continue;

          if (group.graph) {
            const before = updatedGroups[index];
            const graphCompetition = randomizeGraph({ ...competition, groups: updatedGroups }, index);
            updatedGroups[index] = graphCompetition.groups[index];
            doneSteps += Math.max(1, updatedGroups[index].matches.filter(match => match.result !== 'pending').length
              - before.matches.filter(match => match.result !== 'pending').length);
            reportProgress(Math.min(doneSteps, totalSteps));
            await yieldToMain();
            continue;
          }

          let updatedGroup = copyGroupForGeneration(group);
          for (let round = 1; round <= group.totalRounds; round++) {
            if (!updatedGroup.matches.some(match => match.round === round)) {
              updatedGroup = generateNextRoundFast(updatedGroup);
            }
            updatedGroup = randomizeRound(updatedGroup, round);

            // 分批让出主线程，避免长时间阻塞。
            doneSteps++;
            if (doneSteps % 2 === 0) {
              reportProgress(doneSteps);
              await yieldToMain();
            }
          }

          updatedGroups[index] = recalculateRanking(updatedGroup);
          reportProgress(doneSteps);
          await yieldToMain();
        }

        const updated = { ...competition, groups: updatedGroups };
        return {
          competition: updated,
          viewRound: Math.max(0, updatedGroups[updated.currentGroupIndex].currentRound),
        };
      });
    },

    randomGenerateCurrentRoundAllGroups: async () => {
      const { competition, isRandomGenerating } = get();
      if (isRandomGenerating) return;
      const workGroups = competition.groups
        .map((group, index) => ({ group, index }))
        .filter(({ group }) => group.status === 'in_progress' && (group.graph || group.currentRound > 0));
      if (workGroups.length === 0) return;

      await runGeneration(competition, workGroups.length, '随机生成当前轮赛果', async reportProgress => {
        const updatedGroups = [...competition.groups];
        for (const [step, { group, index }] of workGroups.entries()) {
          if (group.graph) {
            updatedGroups[index] = randomizeGraph({ ...competition, groups: updatedGroups }, index).groups[index];
          } else {
            const updatedGroup = randomizeRound(copyGroupForGeneration(group), group.currentRound);
            updatedGroups[index] = recalculateRanking(updatedGroup);
          }
          reportProgress(step + 1);
          await yieldToMain();
        }

        return { competition: { ...competition, groups: updatedGroups } };
      });
    },
  };
}
