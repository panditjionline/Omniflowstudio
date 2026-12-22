import { BookOpen, ExternalLink, Loader2, Monitor, Play, Smartphone } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{6,20}$/.test(v) ? v : null;
      }
      const embedMatch = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{6,20})/);
      if (embedMatch?.[1]) return embedMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

interface DesktopViewportFrameProps {
  url: string;
  desktopMode: boolean;
  zoomPercent: number;
  reloadNonce: number;
  onSwitchToReader: () => void;
  onOpenExternal: () => void;
}

const VIRTUAL_DESKTOP_WIDTH = 1366;
const VIRTUAL_DESKTOP_MIN_HEIGHT = 768;

export function DesktopViewportFrame({
  url,
  desktopMode,
  zoomPercent,
  reloadNonce,
  onSwitchToReader,
  onOpenExternal,
}: DesktopViewportFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ width: 420, height: 520 });
  const [loading, setLoading] = useState(true);

  const ytVideoId = useMemo(() => extractYouTubeVideoId(url), [url]);
  const iframeSrc = useMemo(() => {
    if (ytVideoId) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytVideoId)}?rel=0&modestbranding=1`;
    }
    return url;
  }, [url, ytVideoId]);

  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 6500);
    return () => window.clearTimeout(timer);
  }, [iframeSrc, reloadNonce]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const zoomFactor = Math.max(0.5, Math.min(1.75, zoomPercent / 100));

  // For YouTube embeds, render responsive 16:9 / full container directly with strict-origin-when-cross-origin (fixes Error 153)
  if (ytVideoId) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-zinc-950">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-900/85 px-3 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 text-rose-300">
            <Play className="h-3.5 w-3.5 fill-current" />
            <span className="font-semibold">YouTube In-App Player</span>
            <span className="hidden text-zinc-400 sm:inline">· youtube-nocookie.com</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSwitchToReader}
              className="inline-flex min-h-[26px] touch-manipulation items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[10.5px] text-zinc-200 hover:border-sky-400/50 hover:text-white"
            >
              <BookOpen className="h-3 w-3 text-sky-400" />
              <span>Visual Reader</span>
            </button>
            <button
              type="button"
              onClick={onOpenExternal}
              className="inline-flex min-h-[26px] touch-manipulation items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 text-[10.5px] font-medium text-sky-200 hover:bg-sky-500/25"
            >
              <span>External Chrome</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black p-2 sm:p-4">
          {loading && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/50">
              <Loader2 className="h-6 w-6 animate-spin text-rose-400" />
            </div>
          )}
          <div className="aspect-video max-h-full w-full max-w-5xl overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
            <iframe
              key={`${iframeSrc}_${reloadNonce}`}
              src={iframeSrc}
              title={`YouTube Video ${ytVideoId}`}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              onLoad={() => setLoading(false)}
              className="h-full w-full border-0"
            />
          </div>
        </div>
      </div>
    );
  }

  const baseDesktopScale = Math.min(1, boxSize.width / VIRTUAL_DESKTOP_WIDTH);
  const activeScale = desktopMode ? baseDesktopScale * zoomFactor : zoomFactor;
  const virtualW = desktopMode ? VIRTUAL_DESKTOP_WIDTH : Math.max(320, Math.round(boxSize.width / zoomFactor));
  const virtualH = desktopMode
    ? Math.max(VIRTUAL_DESKTOP_MIN_HEIGHT, Math.ceil(boxSize.height / Math.max(0.18, activeScale)))
    : Math.max(400, Math.ceil(boxSize.height / Math.max(0.25, zoomFactor)));
  const scaledOuterW = Math.ceil(virtualW * activeScale);
  const scaledOuterH = Math.ceil(virtualH * activeScale);

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950">
      {/* Slim Smart Frame Helper Bar (Never redirects automatically) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-900/80 px-2.5 py-1 text-[10.5px]">
        <div className="flex min-w-0 items-center gap-1.5 text-zinc-300">
          {desktopMode ? (
            <Monitor className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          )}
          <span className="truncate font-medium">
            {desktopMode ? 'Desktop 1366×768 Direct Frame' : 'Responsive Direct Frame'}
          </span>
          {loading && (
            <span className="inline-flex items-center gap-1 text-sky-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Loading...</span>
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden text-zinc-500 md:inline">Site blank or blocked?</span>
          <button
            type="button"
            onClick={onSwitchToReader}
            className="inline-flex min-h-[24px] touch-manipulation items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/15 px-2 text-[10.5px] font-medium text-sky-200 hover:bg-sky-500/25"
          >
            <BookOpen className="h-3 w-3" />
            <span>Visual Reader</span>
          </button>
          <button
            type="button"
            onClick={onOpenExternal}
            className="inline-flex min-h-[24px] touch-manipulation items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[10.5px] text-zinc-200 hover:border-sky-400/50 hover:text-white"
          >
            <span>External Chrome</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Scaled 1366×768 Desktop Viewport Container */}
      <div
        ref={containerRef}
        className="relative min-h-0 flex-1 overflow-auto bg-white"
      >
        {loading && (
          <div className="pointer-events-none absolute top-0 right-0 left-0 z-10 h-0.5 overflow-hidden bg-sky-500/20">
            <div className="h-full w-1/2 animate-pulse bg-sky-500" />
          </div>
        )}
        <div
          style={{
            width: `${scaledOuterW}px`,
            height: `${scaledOuterH}px`,
          }}
          className="relative overflow-hidden bg-white"
        >
          <iframe
            key={`${iframeSrc}_${reloadNonce}_${desktopMode ? 'desk' : 'mob'}`}
            src={iframeSrc}
            title={`Desktop Frame — ${url}`}
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
            allow="autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            onLoad={() => setLoading(false)}
            style={{
              width: `${virtualW}px`,
              height: `${virtualH}px`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
            className="block border-0 bg-white"
          />
        </div>
      </div>
    </div>
  );
}
