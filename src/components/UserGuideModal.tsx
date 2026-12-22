import {
  BookOpen,
  Check,
  Clapperboard,
  Code2,
  Copy,
  KeyRound,
  Keyboard,
  Lightbulb,
  Monitor,
  Play,
  Rocket,
  Search,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  GUIDE_SECTIONS,
  GUIDE_UI_STRINGS,
  GuideSection,
  GuideStepItem,
  GuideTabId,
  t,
} from '../data/guideContent';
import { useGuideLanguage } from '../hooks/useGuideLanguage';

export const OPEN_USER_GUIDE_EVENT = 'omniflow:open-user-guide';

export function openUserGuideAtTab(tab?: GuideTabId): void {
  try {
    window.dispatchEvent(
      new CustomEvent<{ tab?: GuideTabId }>(OPEN_USER_GUIDE_EVENT, {
        detail: { tab },
      }),
    );
  } catch {
    // ignore event dispatch errors
  }
}

const TAB_ICONS: Record<GuideTabId, typeof Rocket> = {
  getting_started: Rocket,
  api_keys: KeyRound,
  coding_preview: Code2,
  pc_vnc: Monitor,
  keyboard_mouse: Keyboard,
  media_reel: Clapperboard,
  troubleshooting: Wrench,
};

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

interface UserGuideModalProps {
  open: boolean;
  initialTab?: GuideTabId;
  onClose: () => void;
  onReplayTour: () => void;
}

export function UserGuideModal({
  open,
  initialTab = 'getting_started',
  onClose,
  onReplayTour,
}: UserGuideModalProps) {
  const [lang, setLang] = useGuideLanguage();
  const [activeTab, setActiveTab] = useState<GuideTabId>(initialTab);
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setQuery('');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  const normalizedQuery = query.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!normalizedQuery) return null;
    const results: Array<{ section: GuideSection; step: GuideStepItem }> = [];
    for (const section of GUIDE_SECTIONS) {
      const sectionMatch =
        section.title.en.toLowerCase().includes(normalizedQuery) ||
        section.title.hi.toLowerCase().includes(normalizedQuery) ||
        section.shortLabel.en.toLowerCase().includes(normalizedQuery) ||
        section.shortLabel.hi.toLowerCase().includes(normalizedQuery) ||
        section.keywords.some((kw) => kw.toLowerCase().includes(normalizedQuery));

      for (const step of section.steps) {
        const stepMatch =
          sectionMatch ||
          step.title.en.toLowerCase().includes(normalizedQuery) ||
          step.title.hi.toLowerCase().includes(normalizedQuery) ||
          step.body.en.toLowerCase().includes(normalizedQuery) ||
          step.body.hi.toLowerCase().includes(normalizedQuery) ||
          (step.tip &&
            (step.tip.en.toLowerCase().includes(normalizedQuery) ||
              step.tip.hi.toLowerCase().includes(normalizedQuery))) ||
          (step.commands &&
            step.commands.some(
              (c) =>
                c.command.toLowerCase().includes(normalizedQuery) ||
                c.label.en.toLowerCase().includes(normalizedQuery) ||
                c.label.hi.toLowerCase().includes(normalizedQuery),
            ));

        if (stepMatch) {
          results.push({ section, step });
        }
      }
    }
    return results;
  }, [normalizedQuery]);

  if (!open) return null;

  const activeSection =
    GUIDE_SECTIONS.find((sec) => sec.id === activeTab) || GUIDE_SECTIONS[0];

  const handleCopyCommand = async (id: string, command: string) => {
    const ok = await copyTextReliable(command);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    }
  };

  const renderStepCard = (step: GuideStepItem, index: number, sectionLabel?: string) => (
    <article
      key={step.id}
      className="space-y-3 rounded-xl border border-zinc-800/90 bg-zinc-900/55 p-4"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span className="font-mono font-semibold tabular-nums text-emerald-400">
            {String(index + 1).padStart(2, '0')}
          </span>
          {step.badge && (
            <>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="font-medium text-zinc-300">{t(step.badge, lang)}</span>
            </>
          )}
          {sectionLabel && (
            <>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="text-sky-300">{sectionLabel}</span>
            </>
          )}
        </div>
        <h3 className="text-[15px] font-semibold leading-snug text-zinc-100">
          {t(step.title, lang)}
        </h3>
      </div>

      <p className="text-sm leading-relaxed text-zinc-300">{t(step.body, lang)}</p>

      {step.commands && step.commands.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {step.commands.map((cmd) => {
            const isCopied = copiedId === cmd.id;
            return (
              <div
                key={cmd.id}
                className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/70 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span className="truncate">{t(cmd.label, lang)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand(cmd.id, cmd.command)}
                    className={`inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap touch-manipulation ${
                      isCopied
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-emerald-500/50 hover:text-emerald-300'
                    }`}
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{t(GUIDE_UI_STRINGS.copied, lang)}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{t(GUIDE_UI_STRINGS.copy, lang)}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-emerald-300 select-all">
                  <code>{cmd.command}</code>
                </pre>
                {cmd.caption && (
                  <p className="border-t border-zinc-900 bg-zinc-950/90 px-3 py-1.5 text-[11.5px] leading-relaxed text-zinc-400">
                    {t(cmd.caption, lang)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {step.tip && (
        <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/25 bg-sky-500/[0.06] px-3 py-2.5 text-xs leading-relaxed text-sky-200">
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
          <div>
            <span className="font-semibold text-sky-300">{t(GUIDE_UI_STRINGS.proTip, lang)}: </span>
            <span>{t(step.tip, lang)}</span>
          </div>
        </div>
      )}
    </article>
  );

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(GUIDE_UI_STRINGS.modalTitle, lang)}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Responsive Mobile-First Sheet / Desktop Modal */}
      <div className="relative z-10 flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-zinc-950 shadow-2xl sm:h-[86dvh] sm:rounded-2xl">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold tracking-tight text-zinc-100 sm:text-base">
                {t(GUIDE_UI_STRINGS.modalTitle, lang)}
              </h2>
              <p className="truncate text-xs text-zinc-400">
                {t(GUIDE_UI_STRINGS.modalSubtitle, lang)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Bilingual Language Toggle */}
            <div
              className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5"
              role="group"
              aria-label="Guide Language"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
                className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
              onClick={onClose}
              aria-label={t(GUIDE_UI_STRINGS.close, lang)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Bar + Replay Tour Row */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-zinc-800/80 bg-zinc-950 px-4 py-2.5">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(GUIDE_UI_STRINGS.searchPlaceholder, lang)}
              className="min-h-[40px] w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2 pr-8 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t(GUIDE_UI_STRINGS.clearSearch, lang)}
                className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onReplayTour();
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/45 hover:text-emerald-300 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t(GUIDE_UI_STRINGS.replayTour, lang)}</span>
          </button>
        </div>

        {/* Mobile Horizontal Scrollable Module Tabs */}
        {!normalizedQuery && (
          <div
            className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950 px-4 py-2 lg:hidden"
            role="tablist"
            aria-label="User Guide Modules"
          >
            {GUIDE_SECTIONS.map((sec) => {
              const Icon = TAB_ICONS[sec.id];
              const active = activeTab === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(sec.id)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{t(sec.shortLabel, lang)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Body Layout: Desktop Sidebar + Scrollable Content */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {!normalizedQuery && (
            <aside
              className="hidden w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-zinc-800/80 bg-zinc-950 p-3 lg:flex"
              role="tablist"
              aria-label="User Guide Modules"
            >
              {GUIDE_SECTIONS.map((sec) => {
                const Icon = TAB_ICONS[sec.id];
                const active = activeTab === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(sec.id)}
                    className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-zinc-900 text-emerald-300'
                        : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t(sec.shortLabel, lang)}</span>
                  </button>
                );
              })}
            </aside>
          )}

          <div
            ref={contentScrollRef}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
          >
            {searchMatches ? (
              searchMatches.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-10 text-center">
                  <Search className="mb-2 h-6 w-6 text-zinc-500" />
                  <h3 className="text-sm font-semibold text-zinc-200">
                    {t(GUIDE_UI_STRINGS.noResultsTitle, lang)}
                  </h3>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                    {t(GUIDE_UI_STRINGS.noResultsBody, lang)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="mt-4 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    {t(GUIDE_UI_STRINGS.clearSearch, lang)}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs text-zinc-400">
                    <span className="font-mono tabular-nums text-emerald-400">
                      {searchMatches.length}
                    </span>{' '}
                    {lang === 'hi' ? 'परिणाम मिले' : searchMatches.length === 1 ? 'result found' : 'results found'}
                  </div>
                  <div className="space-y-3.5">
                    {searchMatches.map(({ section, step }, idx) =>
                      renderStepCard(step, idx, t(section.shortLabel, lang)),
                    )}
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-4 pb-4">
                <div className="space-y-1 border-b border-zinc-800/80 pb-3.5">
                  <h3 className="text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
                    {t(activeSection.title, lang)}
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    {t(activeSection.subtitle, lang)}
                  </p>
                </div>

                <div className="space-y-3.5">
                  {activeSection.steps.map((step, idx) => renderStepCard(step, idx))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
