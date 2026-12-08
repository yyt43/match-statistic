import { Link, useLocation } from 'react-router-dom';
import { useLanguagePreference } from '@/i18n/context';
import { KeyboardShortcutsHelp } from '@/components/keyboard/KeyboardShortcutsHelp';
import { helpContent } from '@/components/help/helpContent';

export function ShortcutsPage() {
  const { language } = useLanguagePreference();
  const { state } = useLocation();
  const isEnglish = language === 'en';
  const returnPath = state?.returnPath === '/workspace' || state?.returnPath === '/multi-stage'
    ? state.returnPath
    : '/';
  const copy = helpContent[language];

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <Link className="inline-flex min-h-11 items-center text-sm text-gold-300 underline" to={returnPath}>
        {isEnglish ? 'Back' : '返回'}
      </Link>
      <h1 className="text-3xl font-bold text-slate-200">{copy.shortcuts}</h1>
      <KeyboardShortcutsHelp copy={copy} />
    </main>
  );
}
