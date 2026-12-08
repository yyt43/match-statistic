import { useToastStore } from './useToast';
import type { ToastMessage } from './types';
import { useLanguagePreference } from '../../../i18n/context';

function ToastItem({ toast }: { toast: ToastMessage }) {
  const removeToast = useToastStore(state => state.removeToast);
  const { t } = useLanguagePreference();

  const styles: Record<string, string> = {
    success: 'border-emerald-500/30 bg-emerald-900/30 text-emerald-300',
    error: 'border-rose-500/30 bg-rose-900/30 text-rose-300',
    warning: 'border-amber-500/30 bg-amber-900/30 text-amber-300',
    info: 'border-blue-500/30 bg-blue-900/30 text-blue-300',
  };

  const icons: Record<string, string> = {
    success: '✓',
    error: '✕',
    warning: '⚠',
    info: 'ℹ',
  };

  return (
    <div
      className={"flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg backdrop-blur-sm animate-in slide-in-from-right-4 " + styles[toast.type]}
      role="alert"
    >
      <span className="mt-0.5 text-base font-bold leading-none">{icons[toast.type]}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-tight">{toast.title}</p>
        {toast.message && (
          <p className="mt-0.5 text-xs opacity-75">{toast.message}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => removeToast(toast.id)}
        className="shrink-0 rounded px-1 text-sm opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        aria-label={t.close}
      >
        ✕
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore(state => state.toasts);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed app-notice-bottom right-[max(1rem,env(safe-area-inset-right))] z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
