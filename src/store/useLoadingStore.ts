import { create } from 'zustand';

export type LoadingKey = 'importing' | 'generatingPairings' | 'exporting' | 'saving';

interface LoadingState {
  loading: Record<LoadingKey, boolean>;
  setLoading: (key: LoadingKey, value: boolean) => void;
  isAnyLoading: () => boolean;
  progress: number | null;
  setLoadingProgress: (progress: number | null) => void;
}

export const useLoadingStore = create<LoadingState>((set, get) => ({
  loading: {
    importing: false,
    generatingPairings: false,
    exporting: false,
    saving: false,
  },
  setLoading: (key, value) => set(state => ({
    loading: { ...state.loading, [key]: value },
  })),
  isAnyLoading: () => Object.values(get().loading).some(Boolean),
  progress: null,
  setLoadingProgress: (progress) => set({ progress }),
}));
