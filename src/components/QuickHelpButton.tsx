import { ArrowRight, HelpCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GUIDE_UI_STRINGS, QUICK_HELP_MAP, QuickHelpTopicId, t } from '../data/guideContent';
import { useGuideLanguage } from '../hooks/useGuideLanguage';
import { openUserGuideAtTab } from './UserGuideModal';

interface QuickHelpButtonProps {
  topic: QuickHelpTopicId;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function QuickHelpButton({ topic, size = 'sm', className = '' }: QuickHelpButtonProps) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useGuideLanguage();
  const content = QUICK_HELP_MAP[topic];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const sizeClass =
    size === 'xs'
      ? 'h-7 w-7 rounded-md'
      : size === 'md'
        ? 'h-10 w-10 rounded-xl'
        : 'h-8 w-8 rounded-lg';

  const iconClass = size === 'xs' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label={`${t(GUIDE_UI_STRINGS.quickHelpLabel, lang)}: ${t(content.title, lang)}`}
        title={`${t(GUIDE_UI_STRINGS.quickHelpLabel, lang)}: ${t(content.title, lang)}`}
        className={`inline-flex shrink-0 items-center justify-center border border-zinc-700/80 bg-zinc-900/90 text-zinc-300 transition-colors hover:border-emerald-500/60 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 touch-manipulation ${sizeClass} ${className}`}
      >
        <HelpCircle className={iconClass} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[140] flex items-end justify-center p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={t(content.title, lang)}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-left shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-emerald-400">
                  {t(GUIDE_UI_STRINGS.quickHelpLabel, lang)}
                </div>
                <h3 className="mt-0.5 text-sm font-bold text-zinc-100">
                  {t(content.title, lang)}
                </h3>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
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
                    className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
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
                  onClick={() => setOpen(false)}
                  aria-label={t(GUIDE_UI_STRINGS.close, lang)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-zinc-300">
              {t(content.summary, lang)}
            </p>

            <ol className="mt-3 space-y-2">
              {content.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/60 px-3 py-2 text-xs leading-relaxed text-zinc-200"
                >
                  <span className="mt-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 font-mono text-[10.5px] font-bold tabular-nums text-emerald-300">
                    {idx + 1}
                  </span>
                  <span>{t(step, lang)}</span>
                </li>
              ))}
            </ol>

            <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-zinc-800/80 pt-3">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  openUserGuideAtTab(content.guideTab);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
              >
                <span>{t(GUIDE_UI_STRINGS.openFullGuide, lang)}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
