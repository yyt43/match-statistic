import { create } from 'zustand';
import { ToastMessage, ToastType } from './types';

interface ToastState {
  toasts: ToastMessage[];
  addToast: (type: ToastType, title: string, message?: string, duration?: number) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATION = 3000;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  addToast: (type, title, message, duration = DEFAULT_DURATION) => {
    const id = Math.random().toString(36).substr(2, 9);
    set(state => ({
      toasts: [...state.toasts, { id, type, title, message, duration }],
    }));
    setTimeout(() => {
      get().removeToast(id);
    }, duration);
    return id;
  },
  removeToast: (id) => set(state => ({ toasts: state.toasts.filter(t => t.id !== id) })),
  clearToasts: () => set({ toasts: [] }),
}));

export function useToast() {
  const { addToast, removeToast, clearToasts, toasts } = useToastStore();
  return { addToast, removeToast, clearToasts, toasts };
}
