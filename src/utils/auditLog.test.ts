import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listAuditEntries, logAudit, clearAuditEntries } from './auditLog';

// Mock storage
let localStorageData: Record<string, string> = {};
let idbData: Record<string, unknown> = {};

vi.mock('./storage/indexedDb', () => ({
  isIndexedDbAvailable: () => false,
  idbGet: vi.fn().mockImplementation(async (key: string) => idbData[key]),
  idbSet: vi.fn().mockImplementation(async (key: string, value: unknown) => { idbData[key] = value; }),
  idbDelete: vi.fn().mockImplementation(async (key: string) => { delete idbData[key]; }),
}));

// Mock storageSync
vi.mock('./storage/storageSync', () => ({
  TAB_ID: 'test-tab-123',
}));

describe('auditLog', () => {
  beforeEach(() => {
    localStorageData = {};
    idbData = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => localStorageData[key] ?? null,
      setItem: (key: string, value: string) => { localStorageData[key] = value; },
      removeItem: (key: string) => { delete localStorageData[key]; },
      clear: () => { localStorageData = {}; },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  describe('logAudit', () => {
    it('creates a new audit entry', async () => {
      await logAudit('match-result', 'Match result updated');

      const entries = await listAuditEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0].action).toBe('match-result');
      expect(entries[0].summary).toBe('Match result updated');
      expect(entries[0].sourceId).toBe('test-tab-123');
      expect(Date.now() - new Date(entries[0].timestamp).getTime()).toBeLessThan(1000);
      expect(entries[0].details).toBeUndefined();
    });

    it('includes optional details', async () => {
      await logAudit('round-undo', 'Round 2 undone', { round: 2, group: 'A组' });

      const entries = await listAuditEntries();
      expect(entries[0].details).toEqual({ round: 2, group: 'A组' });
    });

    it('generates unique IDs for entries', async () => {
      await logAudit('match-result', 'First');
      await logAudit('match-result', 'Second');

      const entries = await listAuditEntries();
      expect(entries[0].id).not.toBe(entries[1].id);
    });

    it('writes to localStorage as fallback', async () => {
      await logAudit('match-result', 'Test');

      const stored = localStorage.getItem('match-statistic-audit-log');
      expect(stored).toBeDefined();
      const parsed = JSON.parse(stored!);
      expect(Array.isArray(parsed)).toBe(true);
    });
  });

  describe('listAuditEntries', () => {
    it('returns empty array when no entries', async () => {
      const entries = await listAuditEntries();
      expect(entries).toEqual([]);
    });

    it('returns entries from localStorage', async () => {
      localStorage.setItem('match-statistic-audit-log', JSON.stringify([
        { id: 'e1', timestamp: '2026-01-01T00:00:00.000Z', action: 'match-result', summary: 'Test', sourceId: 't1' },
      ]));

      const entries = await listAuditEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0].action).toBe('match-result');
    });

    it('handles corrupted localStorage data', async () => {
      localStorage.setItem('match-statistic-audit-log', '{invalid json');
      const entries = await listAuditEntries();
      expect(entries).toEqual([]);
    });

    it('handles non-array localStorage data', async () => {
      localStorage.setItem('match-statistic-audit-log', '"not an array"');
      const entries = await listAuditEntries();
      expect(entries).toEqual([]);
    });

    it('caps entries at MAX_ENTRIES (200)', async () => {
      for (let i = 0; i < 201; i++) {
        await logAudit('match-result', `Entry ${i}`);
      }

      const entries = await listAuditEntries();
      expect(entries).toHaveLength(200);
    });

    it('keeps most recent entries first', async () => {
      await logAudit('match-result', 'First');
      await logAudit('match-result', 'Second');
      await logAudit('match-result', 'Third');

      const entries = await listAuditEntries();
      expect(entries[0].summary).toBe('Third');
      expect(entries[1].summary).toBe('Second');
      expect(entries[2].summary).toBe('First');
    });
  });

  describe('clearAuditEntries', () => {
    it('removes entries from localStorage', async () => {
      await logAudit('match-result', 'Test');
      await clearAuditEntries();

      const entries = await listAuditEntries();
      expect(entries).toEqual([]);
    });
  });
});
