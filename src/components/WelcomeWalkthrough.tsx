import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  KeyRound,
  LayoutGrid,
  Monitor,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { GUIDE_UI_STRINGS, t, WALKTHROUGH_STEPS } from '../data/guideContent';
import { useGuideLanguage } from '../hooks/useGuideLanguage';
import { StudioTab } from '../types/studio';

const WALKTHROUGH_DONE_KEY = 'omniflow_walkthrough_done_v1';

export function hasCompletedWalkthrough(): boolean {
  try {
    return localStorage.getItem(WALKTHROUGH_DONE_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markWalkthroughCompleted(): void {
  try {
    localStorage.setItem(WALKTHROUGH_DONE_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

const STEP_ICONS = [Sparkles, LayoutGrid, KeyRound, Monitor];

interface WelcomeWalkthroughProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab?: (tab: StudioTab) => void;
  onOpenFullGuide: () => void;
}

export function WelcomeWalkthrough({
  open,
  onClose,
  onNavigateTab,
  onOpenFullGuide,
}: WelcomeWalkthroughProps) {
  const [lang, setLang] = useGuideLanguage();
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        markWalkthroughCompleted();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const current = WALKTHROUGH_STEPS[stepIdx] || WALKTHROUGH_STEPS[0];
  const Icon = STEP_ICONS[stepIdx] || Sparkles;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === WALKTHROUGH_STEPS.length - 1;

  const handleDismiss = () => {
    markWalkthroughCompleted();
    onClose();
  };

  const handleNext = () => {
    if (isLast) {
      handleDismiss();
      return;
    }
    const nextIdx = stepIdx + 1;
    setStepIdx(nextIdx);
    const nextTarget = WALKTHROUGH_STEPS[nextIdx]?.targetTab;
    if (nextTarget && onNavigateTab) {
      onNavigateTab(nextTarget);
    }
  };

  const handlePrev = () => {
    if (isFirst) return;
    const prevIdx = stepIdx - 1;
    setStepIdx(prevIdx);
    const prevTarget = WALKTHROUGH_STEPS[prevIdx]?.targetTab;
    if (prevTarget && onNavigateTab) {
      onNavigateTab(prevTarget);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[135] flex items-end justify-center p-3 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(current.title, lang)}
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={handleDismiss}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:p-5">
        {/* Top Row: Step Counter + Bilingual Toggle + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="font-mono font-semibold tabular-nums text-emerald-400">
              {stepIdx + 1} / {WALKTHROUGH_STEPS.length}
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span>{lang === 'hi' ? 'क्विक टूर' : 'Quick Tour'}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  lang === 'hi'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                हिंदी
              </button>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label={t(GUIDE_UI_STRINGS.skipTour, lang)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {WALKTHROUGH_STEPS.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              aria-label={`Step ${idx + 1}`}
              onClick={() => {
                setStepIdx(idx);
                if (st.targetTab && onNavigateTab) {
                  onNavigateTab(st.targetTab);
                }
              }}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= stepIdx ? 'bg-emerald-400' : 'bg-zinc-800'
              }`}
            />
          ))}
        </div>

        {/* Main Step Body */}
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-snug text-zinc-100">
                {t(current.title, lang)}
              </h3>
              <p className="text-xs font-medium text-emerald-400/90">
                {t(current.highlight, lang)}
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-zinc-300">{t(current.body, lang)}</p>
        </div>

        {/* Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-[38px] rounded-lg px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-200 whitespace-nowrap"
            >
              {t(GUIDE_UI_STRINGS.skipTour, lang)}
            </button>
            {isLast && (
              <button
                type="button"
                onClick={() => {
                  markWalkthroughCompleted();
                  onClose();
                  onOpenFullGuide();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t(GUIDE_UI_STRINGS.openFullGuide, lang)}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t(GUIDE_UI_STRINGS.prevStep, lang)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
            >
              <span>
                {isLast ? t(GUIDE_UI_STRINGS.finishTour, lang) : t(GUIDE_UI_STRINGS.nextStep, lang)}
              </span>
              {isLast ? <Check className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
