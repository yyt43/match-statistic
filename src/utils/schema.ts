import type { MatchGraph, TournamentCompetition } from '../types';
import { validateGraph } from './matchGraph';

const GAME_TYPES = new Set(['bo1', 'bo3', 'bo5', 'bo7']);
const PAIRING_TYPES = new Set(['swiss', 'single_elimination', 'double_elimination', 'custom']);
const STATUSES = new Set(['setup', 'in_progress', 'completed']);
const RESULTS = new Set(['player1', 'player2', 'draw', 'pending']);
const PLAYOFF_FORMATS = new Set(['two', 'three_one', 'three_two', 'four', 'knockout']);
const PLAYOFF_ROLES = new Set(['opening', 'final', 'placement']);
const TIEBREAK_TEMPLATES = new Set(['standard_bo1', 'standard_multi', 'custom']);
const TIEBREAK_RULES = new Set([
  'opponentWinRate',
  'opponentOpponentWinRate',
  'gameWinRate',
  'opponentGameWinRate',
  'points',
  'playoffWins',
]);
const PLAYER_SCHEMA_IDS = new Set(['generic', 'poetryCupS2']);
const PLAYER_FIELD_TYPES = new Set(['text', 'gameUid', 'qq', 'select']);
const PLAYER_FIELD_VISIBILITIES = new Set(['public', 'admin']);
const EVIDENCE_VERIFICATION_STATUSES = new Set([
  'not_required',
  'pending',
  'verified',
  'mismatch',
  'unreadable',
  'missing',
]);
const PUBLIC_RESULT_STATUSES = new Set([
  'not_announced',
  'announced',
  'default_confirmed',
  'disputed',
]);
const RESULT_SOURCES = new Set(['manual', 'import', 'referee_override']);

export type CompetitionSchemaResult =
  | { success: true; data: TournamentCompetition }
  | { success: false; message: string };

export function validateCompetitionData(value: unknown): CompetitionSchemaResult {
  const errors: string[] = [];
  const competition = asRecord(value);
  if (!competition) return failure('root: expected object');

  requireString(competition, 'id', 'root.id', errors);
  requireString(competition, 'name', 'root.name', errors);
  requireString(competition, 'createdAt', 'root.createdAt', errors);
  if (competition.playerSchemaId !== undefined) {
    requireEnum(competition, 'playerSchemaId', PLAYER_SCHEMA_IDS, 'root.playerSchemaId', errors);
  }
  if (competition.playerFields !== undefined) {
    validatePlayerFields(competition.playerFields, 'root.playerFields', errors);
  }
  optionalString(competition, 'rosterLockedAt', 'root.rosterLockedAt', errors);

  if (!Array.isArray(competition.groups) || competition.groups.length === 0) {
    errors.push('root.groups: expected a non-empty array');
  } else {
    competition.groups.forEach((group, index) => validateGroup(group, `groups.${index}`, errors));
    requireIntegerRange(
      competition,
      'currentGroupIndex',
      'root.currentGroupIndex',
      0,
      competition.groups.length - 1,
      errors
    );
    validateUniqueIds(competition.groups, 'root.groups', errors);
    validateCompetitionPlayerIdentifiers(competition, errors);
  }
  if (competition.stages !== undefined) {
    if (!Array.isArray(competition.stages)) {
      errors.push('root.stages: expected array');
    } else {
      competition.stages.forEach((stage, index) => {
        const record = asRecord(stage);
        if (!record) { errors.push(`stages.${index}: expected object`); return; }
        const path = `stages.${index}`;
        requireString(record, 'id', `${path}.id`, errors);
        requireEnum(record, 'kind', PAIRING_TYPES, `${path}.kind`, errors);
        const graphType = isGraphType(record.kind);
        const stageGraph = record.graph === undefined
          ? undefined
          : checkedGraph(record.graph, `${path}.graph`, errors);
        if (record.graph !== undefined && !graphType) {
          errors.push(`${path}.graph: invalid pairing type`);
        }
        if (graphType && record.graph === undefined) {
          errors.push(`${path}.graph: required for graph pairing type`);
        }
        if (Array.isArray(record.groupIds) && Array.isArray(competition.groups)) {
          for (const groupId of record.groupIds) {
            const group = competition.groups.map(asRecord).find(candidate => candidate?.id === groupId);
            if (!group) continue;
            if (group.pairingType !== record.kind) {
              errors.push(`${path}.kind: inconsistent group pairing type`);
            }
            if (stageGraph) {
              const groupGraph = asRecord(group.graph);
              if (!groupGraph || !sameGraph(groupGraph, stageGraph)) {
                errors.push(`${path}.graph: inconsistent group graph`);
              }
              const playerCount = typeof group.plannedPlayerCount === 'number'
                ? group.plannedPlayerCount
                : Array.isArray(group.players) ? group.players.length : undefined;
              if (playerCount !== undefined && playerCount !== stageGraph.size) {
                errors.push(`${path}.graph.size: inconsistent group player count`);
              }
            }
          }
        }
      });
    }
  }

  return errors.length > 0 ? failure(errors.slice(0, 8).join('; ')) : {
    success: true,
    data: competition as unknown as TournamentCompetition,
  };
}

function validateCompetitionPlayerIdentifiers(
  competition: Record<string, unknown>,
  errors: string[]
): void {
  if (!Array.isArray(competition.groups)) return;
  const codes = new Set<string>();
  const uids = new Set<string>();
  for (let groupIndex = 0; groupIndex < competition.groups.length; groupIndex += 1) {
    const group = asRecord(competition.groups[groupIndex]);
    if (!group || !Array.isArray(group.players)) continue;
    // 多阶段赛事中同一名选手会在多个赛段出现，编号/UID 只在本赛段内要求唯一。
    const scope = typeof group.stageId === 'string' ? group.stageId : '';
    for (let playerIndex = 0; playerIndex < group.players.length; playerIndex += 1) {
      const player = asRecord(group.players[playerIndex]);
      if (!player) continue;
      const code = typeof player.participantCode === 'string' ? player.participantCode.trim() : '';
      if (code) {
        const scopedCode = `${scope}::${code}`;
        if (codes.has(scopedCode)) {
          errors.push(`groups.${groupIndex}.players.${playerIndex}.participantCode: duplicate "${code}"`);
        } else {
          codes.add(scopedCode);
        }
      }
      const profile = asRecord(player.profile);
      const uid = typeof profile?.uid === 'string' ? profile.uid.trim() : '';
      if (uid) {
        const scopedUid = `${scope}::${uid}`;
        if (uids.has(scopedUid)) {
          errors.push(`groups.${groupIndex}.players.${playerIndex}.profile.uid: duplicate "${uid}"`);
        } else {
          uids.add(scopedUid);
        }
      }
    }
  }
}

function validatePlayerFields(value: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`${path}: expected array`);
    return;
  }
  const keys = new Set<string>();
  value.forEach((entry, index) => {
    const field = asRecord(entry);
    if (!field) {
      errors.push(`${path}.${index}: expected object`);
      return;
    }
    requireString(field, 'key', `${path}.${index}.key`, errors);
    requireString(field, 'label', `${path}.${index}.label`, errors);
    requireEnum(field, 'type', PLAYER_FIELD_TYPES, `${path}.${index}.type`, errors);
    requireBoolean(field, 'required', `${path}.${index}.required`, errors);
    requireBoolean(field, 'unique', `${path}.${index}.unique`, errors);
    requireEnum(
      field,
      'visibility',
      PLAYER_FIELD_VISIBILITIES,
      `${path}.${index}.visibility`,
      errors
    );
    requireBoolean(field, 'searchable', `${path}.${index}.searchable`, errors);
    requireBoolean(field, 'showInPairings', `${path}.${index}.showInPairings`, errors);
    optionalString(field, 'pattern', `${path}.${index}.pattern`, errors);
    if (field.immutableAfter !== undefined
      && field.immutableAfter !== 'never'
      && field.immutableAfter !== 'rosterLock') {
      errors.push(`${path}.${index}.immutableAfter: invalid value`);
    }
    if (Array.isArray(field.importAliases)
      && !field.importAliases.every(alias => typeof alias === 'string')) {
      errors.push(`${path}.${index}.importAliases: expected string array`);
    }
    const key = typeof field.key === 'string' ? field.key : '';
    if (key && keys.has(key)) errors.push(`${path}.${index}.key: duplicate "${key}"`);
    if (key) keys.add(key);
  });
}

function isGraphType(value: unknown): boolean {
  return value === 'double_elimination' || value === 'custom';
}

function checkedGraph(value: unknown, path: string, errors: string[]): MatchGraph | undefined {
  // The engine owns structural checks (including malformed sources, cycles and duplicate feeds).
  const issues = validateGraph(value as MatchGraph);
  if (!issues.length) return value as MatchGraph;
  issues.slice(0, 8).forEach(issue => errors.push(`${path}: ${issue}`));
}

function sameGraph(left: Record<string, unknown>, right: MatchGraph): boolean {
  if (left.size !== right.size || !Array.isArray(left.nodes) || left.nodes.length !== right.nodes.length) return false;
  return left.finalMode === right.finalMode && left.advantage === right.advantage
    && JSON.stringify(left.nodes) === JSON.stringify(right.nodes);
}

function validateGraphGroup(
  group: Record<string, unknown>, path: string, playerIds: Set<string>, errors: string[]
): void {
  const graph = checkedGraph(group.graph, `${path}.graph`, errors);
  if (!graph) return;
  if (group.eliminationBracket !== undefined) errors.push(`${path}: conflicting brackets`);
  optionalString(group, 'graphSlotsLockedAt', `${path}.graphSlotsLockedAt`, errors);
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const slots = group.graphSlots;
  if (slots !== undefined || group.status !== 'setup') {
    if (!Array.isArray(slots) || slots.length !== graph.size) {
      errors.push(`${path}.graphSlots: expected ${graph.size} slots`);
    } else {
      const assigned = new Set<string>();
      slots.forEach((id, index) => {
        if (id === null) return;
        if (typeof id !== 'string' || !playerIds.has(id) || assigned.has(id)) {
          errors.push(`${path}.graphSlots.${index}: unknown or duplicate player reference`);
        } else assigned.add(id);
      });
    }
  }
  if (group.graphHistory !== undefined) {
    validateArray(group, 'graphHistory', `${path}.graphHistory`, errors, (entry, key) => {
      const record = asRecord(entry);
      if (!record) { errors.push(`${key}: expected object`); return; }
      for (const field of ['at', 'node', 'before', 'after']) requireString(record, field, `${key}.${field}`, errors);
      if (!Array.isArray(record.cleared) || !record.cleared.every(id => typeof id === 'string')) {
        errors.push(`${key}.cleared: expected string array`);
      }
    });
  }
  const seen = new Set<string>();
  for (const match of asObjectArray(group.matches)) {
    if (match.isPlayoff && match.bracketNodeId === undefined) continue;
    const id = match.bracketNodeId;
    const node = typeof id === 'string' && nodes.get(id);
    const key = `${path}.matches.${String(match.id)}`;
    if (!node || seen.has(node.id)) {
      errors.push(`${key}.bracketNodeId: unknown or duplicate graph node`);
      continue;
    }
    seen.add(node.id);
    if (node.round !== match.round) errors.push(`${key}.round: inconsistent graph round`);
    if (match.result === 'draw' && (match.player1Games !== 0 || match.player2Games !== 0)) {
      errors.push(`${key}.result: double loss requires 0-0`);
    }
  }
}

function validateGroup(value: unknown, path: string, errors: string[]): void {
  const group = asRecord(value);
  if (!group) {
    errors.push(`${path}: expected object`);
    return;
  }

  requireString(group, 'id', `${path}.id`, errors);
  requireString(group, 'name', `${path}.name`, errors);
  const graphType = isGraphType(group.pairingType);
  requireIntegerRange(group, 'totalRounds', `${path}.totalRounds`, 1, graphType ? 131072 : 20, errors);
  const totalRounds = typeof group.totalRounds === 'number' && Number.isInteger(group.totalRounds)
    ? group.totalRounds
    : 0;
  requireIntegerRange(group, 'currentRound', `${path}.currentRound`, 0, totalRounds, errors);
  requireString(group, 'createdAt', `${path}.createdAt`, errors);
  requireEnum(group, 'status', STATUSES, `${path}.status`, errors);
  requireEnum(group, 'pairingType', PAIRING_TYPES, `${path}.pairingType`, errors);
  requireEnum(group, 'gameType', GAME_TYPES, `${path}.gameType`, errors);

  validateArray(group, 'players', `${path}.players`, errors, validatePlayer);
  validateArray(group, 'matches', `${path}.matches`, errors, validateMatch);

  if (group.roundGameTypes !== undefined) {
    if (!Array.isArray(group.roundGameTypes)
      || !group.roundGameTypes.every(value => typeof value === 'string' && GAME_TYPES.has(value))
      || (totalRounds > 0 && group.roundGameTypes.length !== totalRounds)) {
      errors.push(`${path}.roundGameTypes: expected ${totalRounds} valid game types`);
    }
  }

  if (group.tiebreakTemplate !== undefined) {
    requireEnum(group, 'tiebreakTemplate', TIEBREAK_TEMPLATES, `${path}.tiebreakTemplate`, errors);
  }
  if (group.tiebreakRules !== undefined) {
    if (
      !Array.isArray(group.tiebreakRules)
      || group.tiebreakRules.length === 0
      || !group.tiebreakRules.every(value => typeof value === 'string' && TIEBREAK_RULES.has(value))
      || new Set(group.tiebreakRules).size !== group.tiebreakRules.length
    ) {
      errors.push(`${path}.tiebreakRules: expected a non-empty array of unique tiebreak rules`);
    }
  }

  if (group.playoffBrackets !== undefined) {
    validateArray(group, 'playoffBrackets', `${path}.playoffBrackets`, errors, validatePlayoffBracket);
  }
  if (group.eliminationBracket !== undefined) {
    validateEliminationBracket(group.eliminationBracket, `${path}.eliminationBracket`, errors);
  }

  const playerRecords = asObjectArray(group.players);
  const playerIds = validateUniqueIds(playerRecords, `${path}.players`, errors);
  if (graphType) validateGraphGroup(group, path, playerIds, errors);
  else if (group.graph !== undefined || group.graphSlots !== undefined || group.graphSlotsLockedAt !== undefined) {
    errors.push(`${path}.graph: invalid pairing type`);
  }
  const matchRecords = asObjectArray(group.matches);
  validateUniqueIds(matchRecords, `${path}.matches`, errors);
  const bracketRecords = asObjectArray(group.playoffBrackets);
  const bracketIds = validateUniqueIds(bracketRecords, `${path}.playoffBrackets`, errors);
  const eliminationBracket = asRecord(group.eliminationBracket);
  const eliminationSlots = eliminationBracket && Array.isArray(eliminationBracket.slots)
    ? eliminationBracket.slots
    : [];

  for (const player of playerRecords) {
    validatePlayerStats(player, path, errors);
    if (typeof player.playoffBracketId === 'string' && !bracketIds.has(player.playoffBracketId)) {
      errors.push(`${path}.players.${String(player.id)}.playoffBracketId: unknown bracket reference`);
    }
    const playedAgainst = player.playedAgainst;
    if (Array.isArray(playedAgainst)) {
      for (let index = 0; index < playedAgainst.length; index++) {
        const opponentId = playedAgainst[index];
        if (typeof opponentId !== 'string' || (opponentId !== 'bye' && !playerIds.has(opponentId))) {
          errors.push(`${path}.players.${String(player.id)}.playedAgainst.${index}: unknown player reference`);
        }
      }
    }
  }

  if (eliminationSlots.length > 0) {
    const seenEliminationPlayers = new Set<string>();
    let filledSlots = 0;
    eliminationSlots.forEach((playerId, index) => {
      if (playerId === null) return;
      if (typeof playerId !== 'string' || !playerIds.has(playerId)) {
        errors.push(`${path}.eliminationBracket.slots.${index}: unknown player reference`);
        return;
      }
      if (seenEliminationPlayers.has(playerId)) {
        errors.push(`${path}.eliminationBracket.slots.${index}: duplicate player reference`);
      }
      seenEliminationPlayers.add(playerId);
      filledSlots += 1;
    });
    if (filledSlots !== playerRecords.length) {
      errors.push(`${path}.eliminationBracket.slots: must contain every player exactly once`);
    }
    for (let index = 0; index < eliminationSlots.length; index += 2) {
      if (eliminationSlots[index] === null && eliminationSlots[index + 1] === null) {
        errors.push(`${path}.eliminationBracket.slots.${index}: bye cannot face bye`);
      }
    }
  }

  for (const bracket of bracketRecords) {
    if (!Array.isArray(bracket.playerIds)) continue;
    for (const playerId of bracket.playerIds) {
      if (typeof playerId !== 'string' || !playerIds.has(playerId)) {
        errors.push(`${path}.playoffBrackets.${String(bracket.id)}.playerIds: unknown player reference`);
      }
    }
    if (typeof bracket.waitingPlayerId === 'string' && !bracket.playerIds.includes(bracket.waitingPlayerId)) {
      errors.push(`${path}.playoffBrackets.${String(bracket.id)}.waitingPlayerId: unknown player reference`);
    }
  }

  for (const match of matchRecords) {
    const matchPath = `${path}.matches.${String(match.id)}`;
    const round = match.round;
    if (typeof round === 'number' && Number.isInteger(round) && (round < 0 || round > totalRounds)) {
      errors.push(`${matchPath}.round: expected an integer from 0 to ${totalRounds}`);
    }

    const player1Id = match.player1Id;
    const player2Id = match.player2Id;
    const isBye = match.isBye === true;
    if (typeof player1Id === 'string' && player1Id !== 'bye' && !playerIds.has(player1Id)) {
      errors.push(`${matchPath}.player1Id: unknown player reference`);
    }
    if (typeof player2Id === 'string' && player2Id !== 'bye' && !playerIds.has(player2Id)) {
      errors.push(`${matchPath}.player2Id: unknown player reference`);
    }
    if (typeof player1Id === 'string' && typeof player2Id === 'string' && player1Id === player2Id && !isBye) {
      errors.push(`${matchPath}: both sides reference the same player`);
    }
    if (isBye && (player1Id === 'bye' || player2Id !== 'bye' || match.result !== 'player1')) {
      errors.push(`${matchPath}: invalid bye match`);
    }
    if (!isBye && (player1Id === 'bye' || player2Id === 'bye')) {
      errors.push(`${matchPath}: bye player requires isBye`);
    }
    if (match.preDrop === true && match.result !== 'player1' && match.result !== 'player2') {
      errors.push(`${matchPath}.preDrop: requires a winning player result`);
    }
    if (match.playoffBracketId !== undefined
      && (typeof match.playoffBracketId !== 'string' || !bracketIds.has(match.playoffBracketId))) {
      errors.push(`${matchPath}.playoffBracketId: unknown bracket reference`);
    }
    if (!graphType && match.bracketNodeId !== undefined && eliminationSlots.length === 0) {
      errors.push(`${matchPath}.bracketNodeId: elimination bracket is missing`);
    }
  }
}

function validatePlayer(value: unknown, path: string, errors: string[]): void {
  const player = asRecord(value);
  if (!player) {
    errors.push(`${path}: expected object`);
    return;
  }

  requireString(player, 'id', `${path}.id`, errors);
  requireString(player, 'name', `${path}.name`, errors);
  optionalString(player, 'participantCode', `${path}.participantCode`, errors);
  if (player.profile !== undefined) {
    const profile = asRecord(player.profile);
    if (!profile) {
      errors.push(`${path}.profile: expected object`);
    } else {
      for (const [key, value] of Object.entries(profile)) {
        if (typeof value !== 'string') {
          errors.push(`${path}.profile.${key}: expected string`);
        }
      }
    }
  }
  for (const field of [
    'points', 'wins', 'losses', 'totalGames', 'wonGames', 'winRate',
    'opponentWinRate', 'opponentOpponentWinRate', 'gameWinRate', 'opponentGameWinRate',
  ]) {
    requireNumber(player, field, `${path}.${field}`, errors);
  }
  if (!Array.isArray(player.playedAgainst)) {
    errors.push(`${path}.playedAgainst: expected array`);
  } else if (player.playedAgainst.length > 1000) {
    errors.push(`${path}.playedAgainst: too many entries`);
  }

  optionalIntegerRange(player, 'previousRank', `${path}.previousRank`, 1, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(player, 'downMatchCount', `${path}.downMatchCount`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(player, 'upMatchCount', `${path}.upMatchCount`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(player, 'playoffWins', `${path}.playoffWins`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(player, 'seedLot', `${path}.seedLot`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(player, 'playoffRank', `${path}.playoffRank`, 1, Number.MAX_SAFE_INTEGER, errors);
  for (const field of ['dropped', 'eliminated', 'hasDownPriority', 'hasUpPriority']) {
    optionalBoolean(player, field, `${path}.${field}`, errors);
  }
  for (const field of ['playoffBracketId', 'withdrawnAfterNode']) {
    optionalString(player, field, `${path}.${field}`, errors);
  }
}

function validateMatch(value: unknown, path: string, errors: string[]): void {
  const match = asRecord(value);
  if (!match) {
    errors.push(`${path}: expected object`);
    return;
  }

  requireString(match, 'id', `${path}.id`, errors);
  requireIntegerRange(match, 'round', `${path}.round`, 0, Number.MAX_SAFE_INTEGER, errors);
  requireString(match, 'player1Id', `${path}.player1Id`, errors);
  requireString(match, 'player2Id', `${path}.player2Id`, errors);
  requireEnum(match, 'result', RESULTS, `${path}.result`, errors);
  optionalIntegerRange(match, 'player1Games', `${path}.player1Games`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalIntegerRange(match, 'player2Games', `${path}.player2Games`, 0, Number.MAX_SAFE_INTEGER, errors);
  optionalBoolean(match, 'isBye', `${path}.isBye`, errors);
  optionalBoolean(match, 'preDrop', `${path}.preDrop`, errors);
  optionalBoolean(match, 'isPlayoff', `${path}.isPlayoff`, errors);
  optionalString(match, 'playoffBracketId', `${path}.playoffBracketId`, errors);
  if (match.resultSource !== undefined) {
    requireEnum(match, 'resultSource', RESULT_SOURCES, `${path}.resultSource`, errors);
  }
  optionalString(match, 'sourceSubmissionId', `${path}.sourceSubmissionId`, errors);
  optionalString(match, 'sourceSubmittedAt', `${path}.sourceSubmittedAt`, errors);
  optionalString(match, 'evidenceHash', `${path}.evidenceHash`, errors);
  optionalString(match, 'evidenceVerifiedBy', `${path}.evidenceVerifiedBy`, errors);
  optionalString(match, 'evidenceVerifiedAt', `${path}.evidenceVerifiedAt`, errors);
  optionalString(match, 'announcedAt', `${path}.announcedAt`, errors);
  optionalString(match, 'confirmationDeadlineAt', `${path}.confirmationDeadlineAt`, errors);
  optionalString(match, 'disputedAt', `${path}.disputedAt`, errors);
  if (match.evidenceRefs !== undefined
    && (!Array.isArray(match.evidenceRefs) || !match.evidenceRefs.every(value => typeof value === 'string'))) {
    errors.push(`${path}.evidenceRefs: expected string array`);
  }
  if (match.evidenceVerificationStatus !== undefined) {
    requireEnum(
      match,
      'evidenceVerificationStatus',
      EVIDENCE_VERIFICATION_STATUSES,
      `${path}.evidenceVerificationStatus`,
      errors
    );
  }
  if (match.publicResultStatus !== undefined) {
    requireEnum(
      match,
      'publicResultStatus',
      PUBLIC_RESULT_STATUSES,
      `${path}.publicResultStatus`,
      errors
    );
  }
  optionalIntegerRange(match, 'playoffStage', `${path}.playoffStage`, 1, 256, errors);
  if (match.playoffRole !== undefined
    && (typeof match.playoffRole !== 'string' || !PLAYOFF_ROLES.has(match.playoffRole))) {
    errors.push(`${path}.playoffRole: invalid value`);
  }
  optionalString(match, 'bracketNodeId', `${path}.bracketNodeId`, errors);
}

function validateEliminationBracket(
  value: unknown,
  path: string,
  errors: string[]
): void {
  const bracket = asRecord(value);
  if (!bracket) {
    errors.push(`${path}: expected object`);
    return;
  }
  requireString(bracket, 'id', `${path}.id`, errors);
  if (
    typeof bracket.size !== 'number'
    || !Number.isInteger(bracket.size)
    || bracket.size < 2
    || (bracket.size & (bracket.size - 1)) !== 0
  ) {
    errors.push(`${path}.size: expected a power of two greater than or equal to 2`);
  }
  if (
    typeof bracket.source !== 'string'
    || !['roster_order', 'random', 'custom'].includes(bracket.source)
  ) {
    errors.push(`${path}.source: invalid value`);
  }
  if (
    !Array.isArray(bracket.slots)
    || (typeof bracket.size === 'number' && bracket.slots.length !== bracket.size)
    || !bracket.slots.every(slot => slot === null || typeof slot === 'string')
  ) {
    errors.push(`${path}.slots: expected an array of strings or null matching size`);
  }
  optionalString(bracket, 'lockedAt', `${path}.lockedAt`, errors);
}

function validatePlayoffBracket(value: unknown, path: string, errors: string[]): void {
  const bracket = asRecord(value);
  if (!bracket) {
    errors.push(`${path}: expected object`);
    return;
  }
  requireString(bracket, 'id', `${path}.id`, errors);
  requireIntegerRange(bracket, 'startRank', `${path}.startRank`, 1, Number.MAX_SAFE_INTEGER, errors);
  requireEnum(bracket, 'format', PLAYOFF_FORMATS, `${path}.format`, errors);
  if (bracket.cut !== undefined) requireEnum(bracket, 'cut', new Set(['direct', 'breakout']), `${path}.cut`, errors);
  optionalIntegerRange(bracket, 'places', `${path}.places`, 1, 256, errors);
  if (bracket.format === 'knockout' && (typeof bracket.places !== 'number' || !Array.isArray(bracket.playerIds)
    || bracket.places >= bracket.playerIds.length)) errors.push(`${path}.places: invalid knockout target`);
  if (!Array.isArray(bracket.playerIds) || !bracket.playerIds.every(id => typeof id === 'string')) {
    errors.push(`${path}.playerIds: expected string array`);
  }
  optionalString(bracket, 'waitingPlayerId', `${path}.waitingPlayerId`, errors);
}

function validateArray(
  object: Record<string, unknown>,
  key: string,
  path: string,
  errors: string[],
  validator: (value: unknown, path: string, errors: string[]) => void
): void {
  const value = object[key];
  if (!Array.isArray(value)) {
    errors.push(`${path}: expected array`);
    return;
  }
  value.forEach((entry, index) => validator(entry, `${path}.${index}`, errors));
}

function requireString(object: Record<string, unknown>, key: string, path: string, errors: string[]): void {
  if (typeof object[key] !== 'string') errors.push(`${path}: expected string`);
}

function requireBoolean(object: Record<string, unknown>, key: string, path: string, errors: string[]): void {
  if (typeof object[key] !== 'boolean') errors.push(`${path}: expected boolean`);
}

function optionalString(object: Record<string, unknown>, key: string, path: string, errors: string[]): void {
  if (object[key] !== undefined && typeof object[key] !== 'string') errors.push(`${path}: expected string`);
}

function requireNumber(object: Record<string, unknown>, key: string, path: string, errors: string[]): void {
  if (typeof object[key] !== 'number' || !Number.isFinite(object[key])) errors.push(`${path}: expected number`);
}

function requireIntegerRange(
  object: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max: number,
  errors: string[]
): void {
  const value = object[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    errors.push(`${path}: expected an integer from ${min} to ${max}`);
  }
}

function optionalIntegerRange(
  object: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max: number,
  errors: string[]
): void {
  if (
    object[key] !== undefined
    && (typeof object[key] !== 'number'
      || !Number.isInteger(object[key])
      || object[key] < min
      || object[key] > max)
  ) {
    errors.push(`${path}: expected an integer from ${min} to ${max}`);
  }
}

function optionalBoolean(object: Record<string, unknown>, key: string, path: string, errors: string[]): void {
  if (object[key] !== undefined && typeof object[key] !== 'boolean') errors.push(`${path}: expected boolean`);
}

function requireEnum(
  object: Record<string, unknown>,
  key: string,
  allowed: Set<string>,
  path: string,
  errors: string[]
): void {
  if (typeof object[key] !== 'string' || !allowed.has(object[key])) {
    errors.push(`${path}: invalid value`);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asObjectArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.map(asRecord).filter((item): item is Record<string, unknown> => item !== null)
    : [];
}

function validateUniqueIds(values: unknown[], path: string, errors: string[]): Set<string> {
  const ids = new Set<string>();
  for (const value of values) {
    const record = asRecord(value);
    const id = record?.id;
    if (typeof id !== 'string') continue;
    if (ids.has(id)) {
      errors.push(`${path}: duplicate id "${id}"`);
    } else {
      ids.add(id);
    }
  }
  return ids;
}

function validatePlayerStats(player: Record<string, unknown>, path: string, errors: string[]): void {
  const integerFields = ['points', 'wins', 'losses', 'totalGames', 'wonGames'];
  for (const field of integerFields) {
    const value = player[field];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
      errors.push(`${path}.${String(player.id)}.${field}: expected a non-negative integer`);
    }
  }

  const rateFields = [
    'winRate',
    'opponentWinRate',
    'opponentOpponentWinRate',
    'gameWinRate',
    'opponentGameWinRate',
  ];
  for (const field of rateFields) {
    const value = player[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      errors.push(`${path}.${String(player.id)}.${field}: expected a rate from 0 to 1`);
    }
  }

  const wonGames = player.wonGames;
  const totalGames = player.totalGames;
  if (
    typeof wonGames === 'number'
    && typeof totalGames === 'number'
    && Number.isFinite(wonGames)
    && Number.isFinite(totalGames)
    && wonGames > totalGames
  ) {
    errors.push(`${path}.${String(player.id)}.wonGames: cannot exceed totalGames`);
  }
}

function failure(message: string): CompetitionSchemaResult {
  return { success: false, message };
}
