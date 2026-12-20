import { create } from 'zustand';
import type {
  StageAdvancementPreview,
  TournamentCompetition,
  TournamentGroup,

  MatchResult,
  GameType,
  PairingType,
  TiebreakRule,
  TiebreakTemplate,
  PlayerSchemaId,
  EvidenceVerificationStatus,
} from '../types';
import type { EliminationBracketView } from '../utils/elimination';
import type { ThreePlayerFormats } from '../utils/playoffs';
import type { StageLockMessage } from '../utils/advancement';
import type { AppLanguage } from '../i18n/data';

import { createNewCompetition } from './tournamentFactory';
import { createCompetitionActions } from './actions/competitionActions';
import { createSnapshotActions } from './actions/snapshotActions';
import { createGroupActions } from './actions/groupActions';
import { createPlayerActions } from './actions/playerActions';
import { createImportActions } from './actions/importActions';
import { createAdvancementActions } from './actions/advancementActions';
import { canWriteCompetition } from '../utils/storage/storageSync';
import { saveCompetition } from '../utils/storage/storage';
import type { RosterValidationSummary } from '../utils/playerProfiles';
import { createHistoryActions } from './actions/historyActions';
import { createEliminationActions } from './actions/eliminationActions';
import { createRoundActions } from './actions/roundActions';
import { createMatchActions } from './actions/matchActions';
import { createPlayoffActions } from './actions/playoffActions';
import { createRandomGenerationActions } from './actions/randomGenerationActions';
import { createTournamentActions } from './actions/tournamentActions';

import { createStoreSet } from './competitionHistory';
import type { CompetitionHistoryEntry } from './historyTypes';

export interface CompetitionState {
  competition: TournamentCompetition;
  viewRound: number;
  isRandomGenerating: boolean;
  randomGenerateProgress: { total: number; current: number };
  historyPast: CompetitionHistoryEntry[];
  historyFuture: CompetitionHistoryEntry[];
  isReadOnly: boolean;
  dirtySinceLastPersist: boolean;
  discardUnsavedChanges: () => void;
  saveCurrentCompetition: () => boolean;
  actionError: StageLockMessage | null;
  clearActionError: () => void;

  initCompetition: (name: string, groupCount?: number, playerCountPerGroup?: number, roundsPerGroup?: number, gameType?: GameType, pairingType?: PairingType) => void;
  initMultiStageCompetition: (competition: TournamentCompetition) => void;
  previewStageAdvancement: (stageId?: string, language?: AppLanguage) => StageAdvancementPreview;
  confirmStageAdvancement: (preview: StageAdvancementPreview, language?: AppLanguage) => boolean;
  revertStageAdvancement: (stageId?: string) => boolean;
  loadSavedCompetition: () => Promise<boolean>;
  importCompetition: (competition: TournamentCompetition) => void;
  updateCompetitionName: (name: string) => void;
  setCurrentGroup: (index: number) => void;
  addGroup: () => void;
  removeGroup: (index: number) => void;
  setGroupCount: (count: number) => void;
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
    target?: 'current' | 'all'
  ) => void;
  updateGroupName: (index: number, name: string) => void;

  addPlayer: (name: string) => void;
  addPlayers: (names: string[]) => void;
  replacePlayers: (names: string[]) => void;
  removePlayer: (playerId: string) => void;
  updatePlayerName: (playerId: string, name: string) => void;
  updatePlayerProfile: (
    playerId: string,
    changes: Record<string, string>,
    groupIndex?: number
  ) => boolean;
  importPlayerProfiles: (players: Array<{
    id?: string;
    name: string;
    groupName?: string;
    participantCode?: string;
    profile?: Record<string, string>;
  }>, distributeAcrossGroups?: boolean) => RosterValidationSummary;
  setPlayerSchema: (schemaId: PlayerSchemaId) => void;
  lockRoster: () => RosterValidationSummary;
  generateMissingParticipantCodes: () => { assigned: number; unresolved: number };
  togglePlayerDropped: (playerId: string, confirmedGroup?: TournamentGroup) => void;
  setPlayerCount: (count: number) => void;
  setTotalRounds: (rounds: number) => void;
  setGameType: (gameType: GameType) => void;
  setPairingType: (pairingType: PairingType) => void;
  setRoundGameType: (round: number, gameType: GameType) => void;
  setTiebreakTemplate: (template: TiebreakTemplate, rules?: TiebreakRule[]) => void;

  startTournament: (totalRounds: number) => void;
  startAllGroups: () => void;
  prepareStartBracket: (groupIdx?: number) => void;
  resetStartBracketOrder: (groupIdx?: number) => void;
  randomizeStartBracket: (groupIdx?: number) => void;
  swapStartBracketSlots: (firstIndex: number, secondIndex: number, groupIdx?: number) => void;
  assignStartBracketSlot: (slotIndex: number, playerId: string | null, groupIdx?: number) => void;
  confirmStartBracket: (groupIdx?: number) => void;
  confirmStartBracketsAndStartAll: (groupIndices: number[]) => void;
  getEliminationBracketView: (groupIdx?: number) => EliminationBracketView;
  canChangeEliminationBracketResult: (groupIdx: number, round: number) => boolean;
  generateNextRound: () => void;
  generateNextRoundForGroup: (groupIdx: number) => void;
  generateNextRoundAllGroups: () => void;
  undoLastRound: () => void;
  returnToPreviousRound: () => void;
  returnToSetup: () => void;
  confirmGroupFinish: (groupIdx?: number) => void;
  undoGroupFinish: (groupIdx?: number) => void;
  scoreGraph: (nodeId: string, left?: number, right?: number, confirmedImpact?: string[], preDrop?: boolean) => void;
  updateMatchResult: (matchId: string, result: MatchResult, player1Games?: number, player2Games?: number, preDrop?: boolean) => void;
  randomGenerateAllGroups: () => Promise<void>;
  randomGenerateCurrentRoundAllGroups: () => Promise<void>;
  updateMatchResultForGroup: (groupIdx: number, matchId: string, result: MatchResult, player1Games?: number, player2Games?: number, preDrop?: boolean) => void;
  updateMatchPlayers: (matchId: string, player1Id: string, player2Id: string) => void;
  batchUpdateRoundMatches: (round: number, updates: { matchId: string; player1Id: string; player2Id: string; isBye?: boolean }[]) => void;
  reorderMatches: (round: number, fromMatchId: string, toMatchId: string) => void;
  applyImportedMatchResults: (candidates: Array<{
    matchId: string;
    groupIndex: number;
    result: Exclude<MatchResult, 'pending'>;
    identityVerified?: boolean;
    player1Games?: number;
    player2Games?: number;
    evidenceRefs?: string[];
    evidenceHash?: string;
    evidenceVerificationStatus?: EvidenceVerificationStatus;
    sourceSubmissionId?: string;
    sourceSubmittedAt?: string;
  }>, label?: string) => void;
  verifyMatchEvidence: (
    matchId: string,
    status: EvidenceVerificationStatus,
    note?: string
  ) => boolean;
  overrideMatchResult: (
    matchId: string,
    result: Exclude<MatchResult, 'pending'>,
    player1Games: number | undefined,
    player2Games: number | undefined,
    reason: string,
    evidenceRefs?: string[]
  ) => boolean;
  restoreFromSnapshot: (snapshotId: string) => Promise<boolean>;
  createSnapshot: (label?: string) => Promise<boolean>;

  generatePlayoff: (formats?: ThreePlayerFormats) => void;
  drawSeedLots: () => void;
  resetPlayoffs: () => void;

  setViewRound: (round: number) => void;
  undo: () => boolean;
  redo: () => boolean;
  jumpToHistory: (index: number) => boolean;
  clearHistory: () => void;
  setReadOnly: (readOnly: boolean) => void;
  resetCompetition: () => void;
}

export function useCurrentGroup(): TournamentGroup {
  return useTournamentStore(state => state.competition.groups[state.competition.currentGroupIndex]);
}

export function useIsCurrentRoundComplete(): boolean {
  const group = useCurrentGroup();
  if (group.currentRound === 0) return false;
  const currentMatches = group.matches.filter(m => m.round === group.currentRound);
  return currentMatches.length > 0 && currentMatches.every(m => m.result !== 'pending');
}

const initialCompetition = createNewCompetition('新建赛事');

export function hasOpenedCompetition(state: CompetitionState): boolean {
  return state.competition.id !== initialCompetition.id;
}

export const useTournamentStore = create<CompetitionState>((rawSet, get) => {
  // 只有最近一次写入成功，才能清除当前赛事的未保存标记。
  let writeRevision = 0;
  const persistCompetition = (competition: TournamentCompetition) => {
    const revision = ++writeRevision;
    if (!get().dirtySinceLastPersist) rawSet({ dirtySinceLastPersist: true });
    saveCompetition(competition, () => {
      if (revision === writeRevision) rawSet({ dirtySinceLastPersist: false });
    });
  };
  const set = createStoreSet(rawSet, get, persistCompetition);

  return {
  competition: initialCompetition,
  viewRound: 0,
  isRandomGenerating: false,
  randomGenerateProgress: { total: 0, current: 0 },
  historyPast: [],
  historyFuture: [],
  isReadOnly: false,
  dirtySinceLastPersist: false,
  actionError: null,
  clearActionError: () => set({ actionError: null }),
  ...createCompetitionActions(set, get),
  ...createSnapshotActions(set, get),
  ...createGroupActions(set, get),
  ...createPlayerActions(set, get),
  ...createImportActions(set, get),
  ...createAdvancementActions(set, get),
  ...createHistoryActions(set, get),
  ...createEliminationActions(set, get),
  ...createRoundActions(set, get),
  ...createMatchActions(set, get),
  ...createPlayoffActions(set, get),
  ...createRandomGenerationActions(set, get),
  ...createTournamentActions(set, get),

  setReadOnly: (readOnly: boolean) => {
    set({ isReadOnly: readOnly });
  },

  discardUnsavedChanges: () => {
    writeRevision += 1;
    if (get().dirtySinceLastPersist) rawSet({ dirtySinceLastPersist: false });
  },

  saveCurrentCompetition: () => {
    const { competition, isReadOnly } = get();
    if (!hasOpenedCompetition(get()) || isReadOnly || !canWriteCompetition()) return false;
    persistCompetition(competition);
    return true;
  },

  };
});
