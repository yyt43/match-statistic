import { ArrowLeft, HelpCircle, Languages, type LucideIcon } from 'lucide-react';
import { useLanguagePreference } from '../../i18n/context';

interface SetupPageHeaderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  onShowHelp: () => void;
  onBack?: () => void;
  backLabel?: string;
}

const toolButton = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400';

/** Shared header for the screens before entering the tournament workspace. */
export function SetupPageHeader({ title, description, icon: Icon, onShowHelp, onBack, backLabel }: SetupPageHeaderProps) {
  const { language, setLanguage, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const languageLabel = isEnglish ? 'Switch to Chinese' : 'Switch to English';
  const helpLabel = isEnglish ? 'Open help' : '打开帮助';

  return (
    <header className="border-b border-slate-800/80 bg-[#101927]">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {onBack && (
            <button type="button" onClick={onBack} className={toolButton + ' shrink-0 border border-slate-700/60'} title={backLabel} aria-label={backLabel}>
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
          )}
          <div className={(onBack ? 'hidden sm:flex ' : 'flex ') + 'size-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300 sm:size-12'}>
            <Icon className="size-5 sm:size-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-lg font-semibold leading-tight text-slate-50 sm:text-2xl">{title}</h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-1">
          <button type="button" onClick={() => setLanguage(isEnglish ? 'zh' : 'en')} className={toolButton} title={languageLabel} aria-label={languageLabel}>
            <Languages className="size-4" aria-hidden="true" />
            {t.swapLanguage}
          </button>
          <button type="button" onClick={onShowHelp} className={toolButton} title={helpLabel} aria-label={helpLabel}>
            <HelpCircle className="size-4" aria-hidden="true" />
            {isEnglish ? 'Help' : '帮助'}
          </button>
        </div>
      </div>
    </header>
  );
}
