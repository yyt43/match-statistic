import type { HelpCopy } from '../help/helpContent';

export function KeyboardShortcutsHelp({ copy }: { copy: HelpCopy }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4">
        {copy.shortcutGroups.map(group => (
          <div
            key={group.title}
            className="overflow-hidden rounded-xl border border-slate-700/50 bg-slate-800/50"
          >
            <div className="border-b border-slate-700/50 px-5 py-3 text-sm font-semibold text-white">
              {group.title}
            </div>
            <div className="divide-y divide-slate-700/40">
              {group.items.map(item => (
                <div
                  key={`${group.title}-${item.keys}`}
                  className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center"
                >
                  <kbd className="inline-flex min-w-[150px] self-start rounded-md border border-slate-600/70 bg-slate-900/80 px-2.5 py-1.5 font-mono text-xs text-gold-300 shadow-sm">
                    {item.keys}
                  </kbd>
                  <span className="text-sm text-slate-300">{item.description}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs leading-relaxed text-amber-200/80">
        {copy.shortcutNote}
      </p>
    </>
  );
}
