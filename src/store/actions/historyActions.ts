import type { StoreGet, StoreSet } from './actionTypes';
import { cloneCompetition, createHistoryEntry, HISTORY_LIMIT } from '../competitionHistory';
import { logAudit } from '../../utils/auditLog';
import type { CompetitionState } from '../useTournamentStore';

type HistoryActionKey = 'undo' | 'redo' | 'jumpToHistory' | 'clearHistory';

export function createHistoryActions(
  set: StoreSet,
  get: StoreGet
): Pick<CompetitionState, HistoryActionKey> {
  return {
    undo: () => {
      const state = get();
      const previous = state.historyPast[state.historyPast.length - 1];
      if (!previous || state.isReadOnly) return false;

      const current = createHistoryEntry(state, previous.label);
      const nextCompetition = cloneCompetition(previous.competition);
      set({
        competition: nextCompetition,
        viewRound: previous.viewRound,
        historyPast: state.historyPast.slice(0, -1),
        historyFuture: [current, ...state.historyFuture].slice(0, HISTORY_LIMIT),
      }, { history: 'skip' });
      void logAudit('history-undo', `Undo ${previous.label}`, { label: previous.label });
      return true;
    },

    redo: () => {
      const state = get();
      const next = state.historyFuture[0];
      if (!next || state.isReadOnly) return false;

      const current = createHistoryEntry(state, next.label);
      const nextCompetition = cloneCompetition(next.competition);
      set({
        competition: nextCompetition,
        viewRound: next.viewRound,
        historyPast: [...state.historyPast, current].slice(-HISTORY_LIMIT),
        historyFuture: state.historyFuture.slice(1),
      }, { history: 'skip' });
      void logAudit('history-redo', `Redo ${next.label}`, { label: next.label });
      return true;
    },

    jumpToHistory: (index: number) => {
      const state = get();
      const target = state.historyPast[index];
      if (!target || state.isReadOnly) return false;

      const currentLabel = state.historyPast[state.historyPast.length - 1]?.label;
      const future = [
        ...state.historyPast.slice(index + 1).map((entry, offset) => ({
          ...entry,
          label: state.historyPast[index + offset]?.label ?? entry.label,
        })),
        createHistoryEntry(state, currentLabel || '当前状态'),
      ].slice(-HISTORY_LIMIT);

      const nextCompetition = cloneCompetition(target.competition);
      set({
        competition: nextCompetition,
        viewRound: target.viewRound,
        historyPast: state.historyPast.slice(0, index),
        historyFuture: future,
      }, { history: 'skip' });
      void logAudit('history-jump', `Jumped to ${target.label}`, { label: target.label });
      return true;
    },

    clearHistory: () => {
      set({ historyPast: [], historyFuture: [] }, { history: 'replace' });
    },
  };
}
