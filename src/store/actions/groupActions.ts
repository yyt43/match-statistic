import type { CompetitionState } from '../useTournamentStore';
import type {
  GameType,
  PairingType,
  Player,
  TiebreakRule,
  TiebreakTemplate,
  TournamentGroup,
} from '../../types';
import {
  applyGraphRoundGameTypes,
  createStandardDoubleGraph,
  getGraphRoundCount,
  getGraphRoundGameTypes,
  graphSizeForPlayers,
} from '../../utils/matchGraph';
import type { StoreGet, StoreSet } from './actionTypes';
import { createNewGroup, generateId } from '../tournamentFactory';
import { getSingleEliminationRounds } from '../../utils/swissPairing';
import {
  assignMissingParticipantCodes,
  collectParticipantNumbers,
  getParticipantCodePrefix,
} from '../../utils/playerProfiles';
import {
  getDefaultTiebreakRules,
  getDefaultTiebreakTemplate,
  normalizeTiebreakRules,
} from '../../utils/tiebreak';

type GroupActionKey =
  | 'setCurrentGroup'
  | 'addGroup'
  | 'removeGroup'
  | 'setGroupCount'
  | 'applyGroupConfiguration'
  | 'updateGroupName'
  | 'setTotalRounds'
  | 'setGameType'
  | 'setPairingType'
  | 'setRoundGameType'
  | 'setTiebreakTemplate';

function resizePlayers(players: Player[], count: number): Player[] {
  if (count === players.length) return players;
  if (count < players.length) return players.slice(0, count);

  const added = Array.from({ length: count - players.length }, (_, index) => ({
    id: generateId(),
    name: `选手${String(players.length + index + 1).padStart(3, '0')}`,
    points: 0,
    wins: 0,
    losses: 0,
    totalGames: 0,
    wonGames: 0,
    winRate: 0,
    opponentWinRate: 0,
    opponentOpponentWinRate: 0,
    gameWinRate: 0,
    opponentGameWinRate: 0,
    playedAgainst: [],
    dropped: false,
  }));
  return [...players, ...added];
}

export function createGroupActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, GroupActionKey> {
  const persist = (competition: CompetitionState['competition'], label: string) => {
    set({ competition }, { label });
  };

  return {
    setCurrentGroup: (index: number) => {
      const { competition } = get();
      if (index < 0 || index >= competition.groups.length) return;
      const group = competition.groups[index];
      set({
        competition: { ...competition, currentGroupIndex: index },
        viewRound: group.currentRound > 0 ? group.currentRound : 0,
      });
    },

    addGroup: () => {
      const { competition } = get();
      if (competition.groups.some(group => group.status !== 'setup')) return;
      let maxPlayerIndex = 0;
      for (const group of competition.groups) {
        for (const player of group.players) {
          const index = parseInt(player.name.replace(/\D/g, ''));
          if (!Number.isNaN(index) && index > maxPlayerIndex) maxPlayerIndex = index;
        }
      }
      const groupName = `小组${String(competition.groups.length + 1).padStart(2, '0')}`;
      const created = createNewGroup(groupName, 32, 5, 'bo1', 'swiss', maxPlayerIndex + 1);
      const prefix = getParticipantCodePrefix(groupName, competition.groups.length);
      const usedNumbers = collectParticipantNumbers(competition.groups, prefix);
      const newGroup: TournamentGroup = {
        ...created,
        players: assignMissingParticipantCodes(created.players, prefix, usedNumbers).players,
      };
      persist({ ...competition, groups: [...competition.groups, newGroup] }, '添加小组');
    },

    removeGroup: (index: number) => {
      const { competition } = get();
      if (competition.groups.length <= 1 || competition.groups[index]?.status !== 'setup') return;
      const groups = competition.groups.filter((_, groupIndex) => groupIndex !== index);
      persist({
        ...competition,
        groups,
        currentGroupIndex: Math.min(competition.currentGroupIndex, groups.length - 1),
      }, '删除小组');
    },

    setGroupCount: (count: number) => {
      const { competition } = get();
      if (competition.groups.some(group => group.status !== 'setup')) return;
      const targetCount = Math.max(1, Math.min(20, Math.floor(count)));
      const currentCount = competition.groups.length;
      if (targetCount === currentCount) return;

      let maxPlayerIndex = 0;
      for (const group of competition.groups) {
        for (const player of group.players) {
          const index = parseInt(player.name.replace(/\D/g, ''));
          if (!Number.isNaN(index) && index > maxPlayerIndex) maxPlayerIndex = index;
        }
      }

      const reference = competition.groups[0];
      const referencePlayerCount = reference?.status === 'setup' ? reference.players.length : 32;
      const referenceRounds = reference?.status === 'setup' ? reference.totalRounds : 5;
      const referenceGameType = reference?.gameType ?? 'bo1';
      const referencePairingType = reference?.pairingType ?? 'swiss';
      let groups: TournamentGroup[];

      if (targetCount > currentCount) {
        const added: TournamentGroup[] = [];
        for (let index = currentCount; index < targetCount; index++) {
          const startIndex = maxPlayerIndex + 1 + (index - currentCount) * referencePlayerCount;
          const groupName = `小组${String(index + 1).padStart(2, '0')}`;
          const created = createNewGroup(
            groupName,
            referencePlayerCount,
            referenceRounds,
            referenceGameType,
            referencePairingType,
            startIndex
          );
          const prefix = getParticipantCodePrefix(groupName, index);
          const usedNumbers = collectParticipantNumbers([...competition.groups, ...added], prefix);
          added.push({
            ...created,
            players: assignMissingParticipantCodes(created.players, prefix, usedNumbers).players,
          });
        }
        groups = [...competition.groups, ...added];
      } else {
        groups = [...competition.groups];
        while (groups.length > targetCount) {
          const last = groups[groups.length - 1];
          if (last.status === 'setup') {
            groups.pop();
          } else {
            const setupIndex = groups.slice(0, -1).findIndex(group => group.status === 'setup');
            if (setupIndex === -1) break;
            groups.splice(setupIndex, 1);
          }
        }
      }

      if (groups.length === currentCount) return;
      persist({
        ...competition,
        groups,
        currentGroupIndex: Math.min(competition.currentGroupIndex, groups.length - 1),
      }, '调整小组数量');
    },

    applyGroupConfiguration: (
      config: {
        playerCount: number;
        rounds: number;
        gameType: GameType;
        pairingType: PairingType;
        roundGameTypes?: GameType[];
        tiebreakTemplate?: TiebreakTemplate;
        tiebreakRules?: TiebreakRule[];
        graph?: TournamentGroup['graph'];
      },
      target: 'current' | 'all' = 'all'
    ) => {
      const { competition } = get();
      const groups = competition.groups.map((group, index) => {
        if (target === 'current' && index !== competition.currentGroupIndex) return group;
        if (group.status !== 'setup') {
          return group;
        }
        const count = Math.max(2, Math.min(200, config.playerCount));
        const players = resizePlayers(group.players, count);
        const isGraph = config.pairingType === 'double_elimination' || config.pairingType === 'custom';
        let graph = isGraph
          ? (config.graph ?? (config.pairingType === 'double_elimination'
            ? createStandardDoubleGraph(count, config.gameType, group.graph)
            : { size: count, nodes: [], finalMode: 'single' as const }))
          : undefined;
        if (
          graph
          && config.pairingType === 'double_elimination'
          && graph.size !== graphSizeForPlayers(count)
        ) {
          graph = createStandardDoubleGraph(count, config.gameType, graph);
        }
        if (
          graph
          && config.pairingType === 'double_elimination'
          && config.roundGameTypes
          && !config.graph
        ) {
          graph = applyGraphRoundGameTypes(graph, config.roundGameTypes, config.gameType);
        }
        const totalRounds = config.pairingType === 'single_elimination'
          ? getSingleEliminationRounds(count)
          : config.pairingType === 'double_elimination' && graph
            ? getGraphRoundCount(graph)
            : Math.max(1, Math.min(20, config.rounds));
        const finalRoundGameTypes = graph
          ? getGraphRoundGameTypes(graph, config.gameType)
          : config.roundGameTypes && config.roundGameTypes.length === totalRounds
            ? [...config.roundGameTypes]
            : new Array(totalRounds).fill(config.gameType);
        const template = config.tiebreakTemplate
          ?? (group.tiebreakTemplate === 'custom'
            ? 'custom'
            : getDefaultTiebreakTemplate(config.gameType));
        const rules = template === 'custom'
          ? normalizeTiebreakRules(config.tiebreakRules ?? group.tiebreakRules, config.gameType)
          : getDefaultTiebreakRules(template === 'standard_bo1' ? 'bo1' : config.gameType);
        return {
          ...group,
          players,
          totalRounds,
          gameType: config.gameType,
          pairingType: config.pairingType,
          eliminationBracket: undefined,
          graph,
          graphSlots: undefined,
          graphSlotsLockedAt: undefined,
          graphHistory: undefined,
          matches: [],
          currentRound: 0,
          status: 'setup' as const,
          tiebreakTemplate: template,
          tiebreakRules: rules,
          roundGameTypes: finalRoundGameTypes,
        };
      });
      persist(
        { ...competition, groups },
        target === 'current' ? '应用本组赛制' : '应用全部小组赛制'
      );
    },

    updateGroupName: (index: number, name: string) => {
      const { competition } = get();
      const groups = [...competition.groups];
      groups[index] = { ...groups[index], name: name.trim() };
      persist({ ...competition, groups }, '修改小组名称');
    },

    setTotalRounds: (rounds: number) => {
      const { competition } = get();
      const index = competition.currentGroupIndex;
      const group = competition.groups[index];
      if (group.status !== 'setup') return;
      const newRounds = Math.max(1, Math.min(20, rounds));
      const oldRounds = group.totalRounds;
      let roundGameTypes = group.roundGameTypes
        ? [...group.roundGameTypes]
        : new Array(oldRounds).fill(group.gameType);
      if (newRounds > oldRounds) {
        roundGameTypes = roundGameTypes.concat(new Array(newRounds - oldRounds).fill(group.gameType));
      } else if (newRounds < oldRounds) {
        roundGameTypes = roundGameTypes.slice(0, newRounds);
      }
      const groups = [...competition.groups];
      groups[index] = { ...group, totalRounds: newRounds, roundGameTypes };
      persist({ ...competition, groups }, '修改轮次');
    },

    setGameType: (gameType: GameType) => {
      const { competition } = get();
      const index = competition.currentGroupIndex;
      const group = competition.groups[index];
      if (group.status !== 'setup') return;
      const groups = [...competition.groups];
      groups[index] = {
        ...group,
        gameType,
        tiebreakTemplate: group.tiebreakTemplate === 'custom'
          ? 'custom'
          : getDefaultTiebreakTemplate(gameType),
        tiebreakRules: group.tiebreakTemplate === 'custom'
          ? normalizeTiebreakRules(group.tiebreakRules, gameType)
          : getDefaultTiebreakRules(gameType),
        roundGameTypes: new Array(group.totalRounds).fill(gameType),
      };
      persist({ ...competition, groups }, '修改赛制');
    },

    setPairingType: (pairingType: PairingType) => {
      const { competition } = get();
      const index = competition.currentGroupIndex;
      const group = competition.groups[index];
      if (group.status !== 'setup') return;
      const totalRounds = pairingType === 'single_elimination'
        ? getSingleEliminationRounds(group.players.length)
        : group.totalRounds;
      let roundGameTypes = group.roundGameTypes
        ? [...group.roundGameTypes]
        : new Array(group.totalRounds).fill(group.gameType);
      if (totalRounds > roundGameTypes.length) {
        roundGameTypes = roundGameTypes.concat(new Array(totalRounds - roundGameTypes.length).fill(group.gameType));
      } else if (totalRounds < roundGameTypes.length) {
        roundGameTypes = roundGameTypes.slice(0, totalRounds);
      }
      const groups = [...competition.groups];
      groups[index] = {
        ...group,
        pairingType,
        totalRounds,
        roundGameTypes,
        eliminationBracket: undefined,
        graph: undefined,
        graphSlots: undefined,
        graphSlotsLockedAt: undefined,
        graphHistory: undefined,
        matches: [],
        currentRound: 0,
        status: 'setup' as const,
      };
      persist({ ...competition, groups }, '修改配对方式');
    },

    setRoundGameType: (round: number, gameType: GameType) => {
      const { competition } = get();
      const index = competition.currentGroupIndex;
      const group = competition.groups[index];
      if (group.status !== 'setup') return;
      const roundGameTypes = group.roundGameTypes
        ? [...group.roundGameTypes]
        : new Array(group.totalRounds).fill(group.gameType);
      if (round >= 1 && round <= roundGameTypes.length) {
        roundGameTypes[round - 1] = gameType;
      }
      const groups = [...competition.groups];
      groups[index] = { ...group, roundGameTypes };
      persist({ ...competition, groups }, '修改单轮赛制');
    },

    setTiebreakTemplate: (
      template: TiebreakTemplate,
      rules?: TiebreakRule[]
    ) => {
      const { competition } = get();
      const index = competition.currentGroupIndex;
      const group = competition.groups[index];
      if (group.status !== 'setup') return;

      const defaultGameType = template === 'standard_bo1' ? 'bo1' : group.gameType;
      const tiebreakRules = template === 'custom'
        ? normalizeTiebreakRules(rules ?? group.tiebreakRules, group.gameType)
        : getDefaultTiebreakRules(defaultGameType);
      const groups = [...competition.groups];
      groups[index] = {
        ...group,
        tiebreakTemplate: template,
        tiebreakRules,
      };
      persist({ ...competition, groups }, '修改破分链');
    },
  };
}
