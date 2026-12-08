import { vi, describe, it, expect, beforeEach } from 'vitest';
import { buildCompetitionBackup } from '../import/competitionBackup';

// Mock download module to avoid DOM issues
vi.mock('./download', () => ({
  downloadBlob: vi.fn(),
}));

import { downloadBlob } from './download';
import { exportCompetitionToFile, importCompetitionFromFile } from './fileStorage';
import { createNewCompetition } from '../../store/tournamentFactory';

describe('fileStorage', () => {
  beforeEach(() => vi.mocked(downloadBlob).mockClear());
  describe('exportCompetitionToFile', () => {
    it('calls downloadBlob with JSON content', () => {
      const competition = createNewCompetition('Export Test');
      exportCompetitionToFile(competition);

      expect(downloadBlob).toHaveBeenCalled();
      const [blob, fileName] = vi.mocked(downloadBlob).mock.calls[0];
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('application/json');
      expect(fileName).toContain('Export Test');
    });

    it('includes competition data in the exported blob', async () => {
      const competition = createNewCompetition('Data Test');
      exportCompetitionToFile(competition);

      const [blob] = vi.mocked(downloadBlob).mock.calls[0];
      const text = await blob.text();

      const parsed = JSON.parse(text);
      expect(parsed.data.name).toBe('Data Test');
      expect(parsed.data.groups).toHaveLength(1);
    });
  });

  describe('importCompetitionFromFile', () => {
    it('imports competition from valid JSON file', async () => {
      const originalCompetition = createNewCompetition('Import Test');
      const backup = buildCompetitionBackup(originalCompetition);
      const json = JSON.stringify(backup);
      const blob = new Blob([json], { type: 'application/json' });
      const file = new File([blob], 'test-competition.json', { type: 'application/json' });

      const imported = await importCompetitionFromFile(file);

      expect(imported.name).toBe('Import Test');
      expect(imported.groups).toHaveLength(1);
    });
  });
});
