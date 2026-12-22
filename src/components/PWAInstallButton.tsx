import { Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { getOmniFlowEmblemPreview } from '../services/pwaService';

interface PWAInstallButtonProps {
  variant?: 'mobile-header' | 'desktop-sidebar';
}

export function PWAInstallButton({ variant = 'mobile-header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const emblemSrc = useMemo(() => getOmniFlowEmblemPreview() || './pwa-192x192.png', []);

  // Dismiss tooltip popover when tapping outside or pressing Escape
  useEffect(() => {
    if (!showGuide) return;
    const handlePointerDown = (ev: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setShowGuide(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowGuide(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showGuide]);

  // Suppress button cleanly when already running in standalone installed PWA mode
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        const result = await install();
        if (result === 'unavailable') {
          setShowGuide((prev) => !prev);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowGuide((prev) => !prev);
  };

  return (
    <div ref={containerRef} className="relative">
      {variant === 'mobile-header' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={installing}
          aria-label="Install OmniFlow Studio App"
          aria-expanded={showGuide}
          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all whitespace-nowrap touch-manipulation ${
            isInstallable
              ? 'border-emerald-400/50 bg-gradient-to-r from-emerald-500/20 to-sky-500/20 text-emerald-200 shadow-sm shadow-emerald-950/50 hover:from-emerald-500/30 hover:to-sky-500/30'
              : 'border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
          }`}
        >
          <span aria-hidden="true" className="text-[13px] leading-none">
            📲
          </span>
          <span>{installing ? 'Installing...' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={installing}
          aria-label="Install OmniFlow Studio App"
          aria-expanded={showGuide}
          className={`mt-1 flex min-h-[42px] w-full items-center gap-3 rounded-xl border px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
            isInstallable
              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
              : 'border-zinc-800/80 bg-zinc-900/60 text-zinc-200 hover:bg-zinc-900 hover:text-white'
          }`}
        >
          <Download className="h-4.5 w-4.5 shrink-0 text-emerald-400" />
          <span>{installing ? 'Installing...' : '📲 Install App'}</span>
        </button>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-label="Install OmniFlow Studio"
          className={`z-[110] w-72 rounded-2xl border border-zinc-700/90 bg-[#090d16]/98 p-3.5 text-left text-xs text-zinc-200 shadow-2xl backdrop-blur-xl ${
            variant === 'mobile-header'
              ? 'fixed right-3 top-14'
              : 'absolute bottom-full left-0 mb-2'
          }`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src={emblemSrc}
                alt="OmniFlow Studio icon"
                className="h-9 w-9 shrink-0 rounded-xl border border-emerald-400/30 shadow-md"
              />
              <div>
                <div className="text-[13px] font-bold text-white">Install OmniFlow Studio</div>
                <div className="text-[11px] text-emerald-300/90">
                  Fullscreen standalone app mode
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Close install tip"
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {isIOS ? (
            <ol className="mt-3 space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5 text-[11.5px] leading-relaxed text-zinc-200">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[10px] font-bold text-sky-300">
                  1
                </span>
                <span>
                  Tap the{' '}
                  <span className="inline-flex items-center gap-0.5 font-semibold text-white">
                    <Share className="inline h-3 w-3 text-sky-400" /> Share
                  </span>{' '}
                  button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </span>
              </li>
            </ol>
          ) : (
            <ol className="mt-3 space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5 text-[11.5px] leading-relaxed text-zinc-200">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[10px] font-bold text-sky-300">
                  1
                </span>
                <span>
                  Tap Chrome{' '}
                  <span className="inline-flex items-center rounded bg-zinc-800 px-1 py-0.5 font-semibold text-white">
                    <MoreVertical className="inline h-3 w-3 text-sky-400" /> Menu
                  </span>{' '}
                  at top-right.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                  2
                </span>
                <span>
                  Tap <strong className="text-white">Install app</strong> (or{' '}
                  <strong className="text-white">Add to Home screen</strong>).
                </span>
              </li>
            </ol>
          )}

          {isInIframe && (
            <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] leading-snug text-amber-200">
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>
                Open this app URL directly in Chrome (outside the preview frame) for 1-tap native
                install.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-16 left-1/2 z-[115] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/95 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 shadow-xl backdrop-blur-md lg:bottom-4 lg:left-4 lg:translate-x-0"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Cached app shell active</span>
    </div>
  );
}
