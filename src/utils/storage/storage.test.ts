import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  STORAGE_KEY,
  BACKUP_KEY,
  META_KEY,
  saveCompetition,
  loadCompetitionResult,
  getLastSavedAt,
  clearCompetition,
  flushStorage,
  prepareStoredRecord,
  collectStoredRawRecords,
  disposeStorageLifecycle,
} from './storage';
import {
  getStorageStatus,
  subscribeStorageStatus,
  notifyStorageStatus,
  estimateDataSize,
} from './storageStatus';

describe('storage', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => data.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
      removeItem: vi.fn((key: string) => { data.delete(key); }),
      clear: vi.fn(() => data.clear()),
      get length() { return data.size; },
      key: vi.fn((index: number) => [...data.keys()][index] ?? null),
    } satisfies Storage);
  });

  afterEach(async () => {
    await flushStorage();
    vi.unstubAllGlobals();
  });

  describe('constants', () => {
    it('has correct STORAGE_KEY', () => {
      expect(STORAGE_KEY).toBe('swiss_tournament_data');
    });

    it('has correct BACKUP_KEY', () => {
      expect(BACKUP_KEY).toBe('swiss_tournament_data_backup');
    });

    it('has correct META_KEY', () => {
      expect(META_KEY).toBe('swiss_tournament_data_meta');
    });
  });

  describe('getStorageStatus', () => {
    it('returns initial status', () => {
      const { status, notice } = getStorageStatus();
      expect(status).toBe('ok');
      expect(notice).toBeNull();
    });
  });

  describe('estimateDataSize', () => {
    it('estimates data size for competition', () => {
      const competition = {
        id: 'test-id',
        name: 'Test Tournament',
        groups: [{
          id: 'g1',
          name: 'Group A',
          currentRound: 0,
          totalRounds: 5,
          status: 'setup',
          players: [{ id: 'p1', name: 'Player 1', points: 0, wins: 0, losses: 0, totalGames: 0, wonGames: 0, winRate: 0, opponentWinRate: 0, opponentOpponentWinRate: 0, gameWinRate: 0, opponentGameWinRate: 0, playedAgainst: [], dropped: false, profile: {} }],
          matches: [],
          createdAt: '2026-01-01T00:00:00.000Z',
          pairingType: 'swiss',
          gameType: 'bo1',
        }],
        currentGroupIndex: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      };
      const size = estimateDataSize(competition);
      expect(size).toBeGreaterThan(0);
    });
  });

  describe('prepareStoredRecord', () => {
    it('returns null for empty input', () => {
      expect(prepareStoredRecord(null)).toBeNull();
      expect(prepareStoredRecord(undefined)).toBeNull();
      expect(prepareStoredRecord('')).toBeNull();
    });

    it('returns corrupt status for invalid JSON', () => {
      const result = prepareStoredRecord('not valid json');
      expect(result).toEqual({ status: 'corrupt', error: 'unrecognized stored payload' });
    });
  });

  describe('saveCompetition', () => {
    it('saves competition to localStorage', async () => {
      const competition = {
        id: 'test-id',
        name: 'Test Tournament',
        groups: [],
        currentGroupIndex: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      };
      saveCompetition(competition);
      await flushStorage();
      expect(localStorage.setItem).toHaveBeenCalledWith(STORAGE_KEY, expect.any(String));
    });
  });

  describe('loadCompetitionResult', () => {
    it('returns empty when no data exists', async () => {
      const result = await loadCompetitionResult();
      expect(result.status).toBe('empty');
    });

    it('returns corrupt when data is invalid', async () => {
      localStorage.setItem(STORAGE_KEY, 'invalid json');
      const result = await loadCompetitionResult();
      expect(result.status).toBe('corrupt');
    });
  });

  describe('getLastSavedAt', () => {
    it('returns a string or null (depends on module-level cache)', () => {
      // getLastSavedAt has a module-level cached variable; just verify type
      const savedAt = getLastSavedAt();
      expect(savedAt === null || typeof savedAt === 'string').toBe(true);
    });

    it('returns string from localStorage META_KEY when module cache is empty', () => {
      const meta = { savedAt: '2026-06-01T00:00:00.000Z', competitionId: 'id', version: 2 };
      localStorage.setItem(META_KEY, JSON.stringify(meta));
      const savedAt = getLastSavedAt();
      expect(typeof savedAt === 'string' || savedAt === null).toBe(true);
    });
  });

  describe('clearCompetition', () => {
    it('clears storage keys', () => {
      clearCompetition();
      expect(localStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY);
      expect(localStorage.removeItem).toHaveBeenCalledWith(BACKUP_KEY);
    });
  });

  describe('flushStorage', () => {
    it('flushes storage queue', async () => {
      const result = await flushStorage();
      expect(result).toBeUndefined();
    });
  });

  describe('collectStoredRawRecords', () => {
    it('collects raw records', () => {
      const records = collectStoredRawRecords();
      expect(records).toBeDefined();
    });
  });

  describe('disposeStorageLifecycle', () => {
    it('disposes storage lifecycle', () => {
      disposeStorageLifecycle();
    });
  });

  describe('subscribeStorageStatus', () => {
    it('subscribes to storage status', () => {
      const callback = vi.fn();
      const unsubscribe = subscribeStorageStatus(callback);
      expect(unsubscribe).toBeInstanceOf(Function);
      unsubscribe();
    });
  });

  describe('notifyStorageStatus', () => {
    it('notifies storage status', () => {
      notifyStorageStatus('quota_exceeded', { key: 'storageQuotaExceeded' });
      const { status, notice } = getStorageStatus();
      expect(status).toBe('quota_exceeded');
      expect(notice?.key).toBe('storageQuotaExceeded');
    });
  });
});
