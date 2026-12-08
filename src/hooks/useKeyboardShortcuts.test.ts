import { describe, expect, it } from 'vitest';
import { classifyGlobalShortcut } from './useKeyboardShortcuts';

const control = { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, isComposing: false };

describe('workspace shortcuts', () => {
  it.each(['r', 'R', 'g', 'G'])('leaves %s to the browser', key => {
    expect(classifyGlobalShortcut({ ...control, key })).toBeNull();
    expect(classifyGlobalShortcut({ ...control, ctrlKey: false, metaKey: true, key })).toBeNull();
    expect(classifyGlobalShortcut({ ...control, shiftKey: true, key })).toBeNull();
  });

  it('still accepts save and export combinations', () => {
    expect(classifyGlobalShortcut({ ...control, key: 's' })).toBe('save');
    expect(classifyGlobalShortcut({ ...control, key: 'e' })).toBe('openExcelExport');
    expect(classifyGlobalShortcut({ ...control, key: 'S', shiftKey: true })).toBe('exportJson');
    expect(classifyGlobalShortcut({ ...control, key: 's', altKey: true })).toBeNull();
    expect(classifyGlobalShortcut({ ...control, key: 's', isComposing: true })).toBeNull();
  });
});
