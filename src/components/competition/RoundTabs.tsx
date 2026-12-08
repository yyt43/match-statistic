import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTournamentStore, useCurrentGroup } from '../../store/useTournamentStore';
import { useShallow } from 'zustand/react/shallow';
import { useLanguagePreference } from '../../i18n/context';
import { formatText } from '../../i18n/data';

const roundButton = 'min-h-9 shrink-0 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400';
const selectedRound = 'border-slate-500/70 bg-slate-700/70 text-slate-50';
const inactiveRound = 'border-transparent bg-slate-900/50 text-slate-300 hover:bg-slate-800 hover:text-white';
const arrowButton = 'flex size-9 shrink-0 items-center justify-center rounded-md border border-slate-700/70 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-40';

export function RoundTabs() {
  const currentGroup = useCurrentGroup();
  const { viewRound, setViewRound } = useTournamentStore(useShallow(state => ({
    viewRound: state.viewRound,
    setViewRound: state.setViewRound,
  })));
  const { language, t } = useLanguagePreference();
  const isEnglish = language === 'en';
  const stripRef = useRef<HTMLDivElement>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);

  const bracketRoundCount = currentGroup.eliminationBracket
    ? Math.log2(currentGroup.eliminationBracket.size)
    : 0;
  const visibleRoundCount = Math.max(currentGroup.currentRound, bracketRoundCount);
  const rounds = Array.from({ length: visibleRoundCount }, (_, index) => index + 1);
  // round=0 表示查看加赛。
  const hasPlayoff = currentGroup.matches.some(m => m.isPlayoff);
  const isViewingPlayoff = viewRound === 0 && hasPlayoff;
  const canGoLeft = !isViewingPlayoff && viewRound > 1;
  const canGoRight = !isViewingPlayoff && viewRound < currentGroup.currentRound;

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;

    // 轮次推进或从其它工作区面板切回来时，只滚动轮次条。
    const revealActive = () => {
      const button = activeButtonRef.current;
      if (!button || strip.clientWidth === 0) return;
      const stripLeft = strip.getBoundingClientRect().left;
      const stripRight = stripLeft + strip.clientWidth;
      const buttonRect = button.getBoundingClientRect();
      if (buttonRect.left < stripLeft) {
        strip.scrollLeft += buttonRect.left - stripLeft;
      } else if (buttonRect.right > stripRight) {
        strip.scrollLeft += buttonRect.right - stripRight;
      }
    };

    revealActive();
    const observer = new ResizeObserver(revealActive);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [viewRound, visibleRoundCount, currentGroup.currentRound, hasPlayoff, language]);

  if (rounds.length === 0 && !hasPlayoff) return null;

  return (
    <nav aria-label={isEnglish ? 'Rounds' : '轮次选择'} className="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        aria-label={isEnglish ? 'Previous round' : '上一轮'}
        onClick={() => setViewRound(viewRound - 1)}
        disabled={!canGoLeft}
        className={arrowButton}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </button>

      <div ref={stripRef} className="flex min-w-0 gap-1 overflow-x-auto py-0.5">
        {rounds.map(round => {
          const isActive = round === viewRound;
          const isCurrent = round === currentGroup.currentRound;
          const isFuture = round > currentGroup.currentRound;
          const roundMatches = currentGroup.matches.filter(m => m.round === round);
          const isComplete = !isFuture && roundMatches.length > 0 && roundMatches.every(m => m.result !== 'pending');

          let color = isActive ? selectedRound : inactiveRound;
          if (isFuture) color = 'cursor-not-allowed border-transparent bg-slate-950/40 text-slate-400';
          if (isCurrent) {
            color = isActive
              ? 'border-gold-400/40 bg-gold-400/10 text-gold-200'
              : 'border-transparent bg-slate-900/50 text-gold-300 hover:bg-slate-800';
          }

          return (
            <button
              key={round}
              ref={isActive ? activeButtonRef : undefined}
              type="button"
              aria-current={isActive ? 'true' : undefined}
              onClick={() => setViewRound(round)}
              disabled={isFuture}
              className={`${roundButton} ${color}`}
            >
              {formatText(t.roundN, { round })}
              {isCurrent && <span className="ml-1">{t.roundCurrentMark}</span>}
              {isComplete && !isCurrent && (
                <>
                  <span aria-hidden="true" className="ml-1 text-slate-300">✓</span>
                  <span className="sr-only">{isEnglish ? ' · Completed' : ' · 已完成'}</span>
                </>
              )}
            </button>
          );
        })}

        {hasPlayoff && (
          <button
            ref={isViewingPlayoff ? activeButtonRef : undefined}
            type="button"
            aria-current={isViewingPlayoff ? 'true' : undefined}
            onClick={() => setViewRound(0)}
            className={`${roundButton} ${isViewingPlayoff ? selectedRound : inactiveRound}`}
          >
            {t.playoff}
          </button>
        )}
      </div>

      <button
        type="button"
        aria-label={isEnglish ? 'Next round' : '下一轮'}
        onClick={() => setViewRound(viewRound + 1)}
        disabled={!canGoRight}
        className={arrowButton}
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </button>
    </nav>
  );
}
