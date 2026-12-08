import { useEffect, useRef } from 'react';
import { hasOpenOverlay, isEditableShortcutTarget } from './shortcutGuards';

export type KeyboardShortcut =
  | 'save'
  | 'openExcelExport'
  | 'exportJson';

export interface KeyboardShortcutHandlers {
  save?: () => void;
  openExcelExport?: () => void;
  exportJson?: () => void;
}

/** Classify a keyboard event into a named shortcut, or null if not recognised. */
export function classifyGlobalShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'isComposing'>): KeyboardShortcut | null {
  const key = event.key.toLowerCase();
  const withCtrl = event.ctrlKey || event.metaKey;
  if (!withCtrl || event.altKey || event.isComposing) return null;
  // Check Shift variants first to avoid shadowing plain-Ctrl variants.
  if (event.shiftKey && key === 's') return 'exportJson';
  if (event.shiftKey) return null;
  if (key === 's') return 'save';
  if (key === 'e') return 'openExcelExport';
  return null;
}

/**
 * Register global keyboard shortcuts for the tournament workspace.
 * Guards are applied: shortcuts are silenced while any modal is open or the
 * keyboard focus is inside an editable element.
 */
export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers = {}) {
  const handlersRef = useRef<KeyboardShortcutHandlers>(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = classifyGlobalShortcut(event);
      if (!shortcut) return;
      if (hasOpenOverlay(document)) return;
      if (isEditableShortcutTarget(event.target as HTMLElement | null)) return;

      const handler = handlersRef.current[shortcut];
      if (!handler || event.defaultPrevented) return;
      event.preventDefault();
      if (!event.repeat) handler();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);
}
