import { useLoadingStore, type LoadingKey } from '../../store/useLoadingStore';
import { useTournamentStore } from '../../store/useTournamentStore';
import { useLanguagePreference } from '../../i18n/context';

const LABELS = {
  randomizing: { zh: '正在随机生成赛果…', en: 'Generating random results…' },
  importing: { zh: '正在导入…', en: 'Importing…' },
  generatingPairings: { zh: '正在生成配对…', en: 'Generating pairings…' },
  exporting: { zh: '正在导出…', en: 'Exporting…' },
  saving: { zh: '正在保存…', en: 'Saving…' },
};
const loadingKeys: LoadingKey[] = ['importing', 'generatingPairings', 'exporting', 'saving'];

export function LoadingOverlay() {
  const loading = useLoadingStore(state => state.loading);
  const progress = useLoadingStore(state => state.progress);
  const isRandomGenerating = useTournamentStore(state => state.isRandomGenerating);
  const randomProgress = useTournamentStore(state => state.randomGenerateProgress);
  const { language } = useLanguagePreference();
  const activeKey = isRandomGenerating ? 'randomizing' : loadingKeys.find(key => loading[key]);
  if (!activeKey) return null;

  const fraction = activeKey === 'randomizing' && randomProgress.total > 0
    ? randomProgress.current / randomProgress.total
    : activeKey === 'importing' ? progress : null;
  const percent = fraction !== null && Number.isFinite(fraction)
    ? Math.round(Math.max(0, Math.min(1, fraction)) * 100)
    : null;
  const label = LABELS[activeKey][language];

  return (
    <div className="pointer-events-none fixed inset-x-4 app-notice-bottom z-[90] flex justify-center">
      <div className="flex w-72 max-w-full flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 shadow-xl">
        <div className="flex items-center gap-2">
          <div aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-600 border-t-gold-400 motion-reduce:animate-none" />
          <span role="status" className="flex-1 text-sm text-slate-200">{label}</span>
          {percent !== null && (
            <span aria-hidden="true" className="text-xs font-medium text-amber-300">{percent}%</span>
          )}
        </div>
        {percent !== null && (
          <div
            role="progressbar"
            aria-label={label}
            aria-valuenow={percent}
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700/60"
          >
            <div
              className="h-full bg-gold-400 motion-safe:transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
