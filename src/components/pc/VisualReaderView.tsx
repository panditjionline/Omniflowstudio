import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Monitor,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Fragment, ReactNode, useEffect, useMemo, useState } from 'react';

interface VisualReaderViewProps {
  url: string;
  reloadNonce: number;
  zoomPercent: number;
  findQuery?: string;
  onNavigateInApp: (nextUrl: string, title?: string) => void;
  onSearchInApp: (query: string) => void;
  onSwitchToFrame: () => void;
  onOpenExternal: () => void;
  onTitleResolved?: (title: string) => void;
  onPlainTextLoaded?: (text: string) => void;
}

interface ParsedReaderPage {
  title: string;
  sourceUrl: string;
  publishedTime?: string;
  heroImage?: string;
  markdownBody: string;
  quickLinks: Array<{ label: string; url: string }>;
}

function safeResolveHttpUrl(rawHref: string, baseUrl: string): string | null {
  const cleaned = rawHref.trim().replace(/^<|>$/g, '');
  if (!cleaned || cleaned.startsWith('#') || /^(?:javascript|data|vbscript|mailto|tel):/i.test(cleaned)) {
    return null;
  }
  try {
    const resolved = new URL(cleaned, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

function parseJinaResponse(rawText: string, fallbackUrl: string): ParsedReaderPage {
  const titleMatch = rawText.match(/^Title:\s*(.+)$/m);
  const urlMatch = rawText.match(/^URL Source:\s*(.+)$/m);
  const pubMatch = rawText.match(/^Published Time:\s*(.+)$/m);

  const parts = rawText.split(/Markdown Content:\s*/i);
  const body = (parts.length > 1 ? parts.slice(1).join('\n') : rawText)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Extract first safe image as optional hero preview
  let heroImage: string | undefined;
  const imgRegex = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(body)) !== null) {
    const candidate = imgMatch[1];
    if (!/\.(?:svg|ico)(?:\?|$)/i.test(candidate) && !/avatar|icon|logo|badge|pixel/i.test(candidate)) {
      heroImage = candidate;
      break;
    }
  }

  // Extract top unique navigation/content links for quick in-app hopping
  const quickLinks: Array<{ label: string; url: string }> = [];
  const seen = new Set<string>();
  const linkRegex = /(?<!!)\[([^\]\n]{2,64})\]\(([^)\s]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(body)) !== null && quickLinks.length < 10) {
    const label = m[1].replace(/[*_`~]/g, '').trim();
    const resolved = safeResolveHttpUrl(m[2], fallbackUrl);
    if (!label || !resolved || seen.has(resolved) || resolved === fallbackUrl) continue;
    if (/^(?:skip to|sign in|log in|cookie|privacy)/i.test(label)) continue;
    seen.add(resolved);
    quickLinks.push({ label, url: resolved });
  }

  const host = extractDomain(fallbackUrl);
  const cleanTitle = (titleMatch?.[1] || host).trim().slice(0, 140);

  return {
    title: cleanTitle,
    sourceUrl: (urlMatch?.[1] || fallbackUrl).trim(),
    publishedTime: pubMatch?.[1]?.trim(),
    heroImage,
    markdownBody: body,
    quickLinks,
  };
}

function highlightPlainText(text: string, findQuery: string, keyPrefix: string): ReactNode {
  const q = findQuery.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQ, cursor);
  let hit = 0;
  while (idx !== -1 && hit < 50) {
    if (idx > cursor) {
      nodes.push(text.slice(cursor, idx));
    }
    nodes.push(
      <mark
        key={`${keyPrefix}_m_${hit}`}
        className="rounded bg-amber-400/35 px-0.5 text-amber-100"
      >
        {text.slice(idx, idx + q.length)}
      </mark>,
    );
    cursor = idx + q.length;
    idx = lowerText.indexOf(lowerQ, cursor);
    hit += 1;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes.length > 0 ? nodes : text;
}

function renderInlineMarkdown(
  line: string,
  baseUrl: string,
  findQuery: string,
  onNavigateInApp: (url: string, title?: string) => void,
  keyPrefix: string,
): ReactNode[] {
  // Matches: images ![alt](url), links [text](url), inline code `code`, bold **text**, italic *text*, or bare https:// URLs
  const tokenRegex =
    /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*|(https?:\/\/[^\s<>)\]]+)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}_t_${tokenIdx++}`}>
          {highlightPlainText(line.slice(lastIndex, match.index), findQuery, `${keyPrefix}_${tokenIdx}`)}
        </Fragment>,
      );
    }

    if (match[1] !== undefined && match[2]) {
      // Inline image
      const imgUrl = safeResolveHttpUrl(match[2], baseUrl);
      if (imgUrl) {
        nodes.push(
          <img
            key={`${keyPrefix}_img_${tokenIdx++}`}
            src={imgUrl}
            alt={match[1] || 'Page image'}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            className="my-2 inline-block max-h-64 rounded-lg border border-white/10 object-contain"
          />,
        );
      }
    } else if (match[3] && match[4]) {
      // Markdown hyperlink
      const label = match[3].replace(/[*_`]/g, '').trim();
      const target = safeResolveHttpUrl(match[4], baseUrl);
      if (target) {
        nodes.push(
          <button
            key={`${keyPrefix}_lnk_${tokenIdx++}`}
            type="button"
            onClick={() => onNavigateInApp(target, label)}
            title={`Open ${target} inside OmniFlow Chrome`}
            className="inline cursor-pointer text-left font-medium text-sky-300 underline decoration-sky-400/50 underline-offset-2 transition-colors hover:text-sky-200 hover:decoration-sky-300"
          >
            {highlightPlainText(label, findQuery, `${keyPrefix}_l_${tokenIdx}`)}
          </button>,
        );
      } else {
        nodes.push(
          <span key={`${keyPrefix}_txt_${tokenIdx++}`} className="text-zinc-200">
            {label}
          </span>,
        );
      }
    } else if (match[5]) {
      nodes.push(
        <code
          key={`${keyPrefix}_cd_${tokenIdx++}`}
          className="rounded border border-white/10 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11.5px] text-emerald-300"
        >
          {match[5]}
        </code>,
      );
    } else if (match[6]) {
      nodes.push(
        <strong key={`${keyPrefix}_b_${tokenIdx++}`} className="font-semibold text-white">
          {highlightPlainText(match[6], findQuery, `${keyPrefix}_b_${tokenIdx}`)}
        </strong>,
      );
    } else if (match[7]) {
      nodes.push(
        <em key={`${keyPrefix}_i_${tokenIdx++}`} className="italic text-zinc-200">
          {highlightPlainText(match[7], findQuery, `${keyPrefix}_i_${tokenIdx}`)}
        </em>,
      );
    } else if (match[8]) {
      const bareUrl = match[8].replace(/[.,;:!?]+$/, '');
      const target = safeResolveHttpUrl(bareUrl, baseUrl);
      if (target) {
        nodes.push(
          <button
            key={`${keyPrefix}_bare_${tokenIdx++}`}
            type="button"
            onClick={() => onNavigateInApp(target, extractDomain(target))}
            className="inline cursor-pointer break-all text-left text-sky-400 underline decoration-sky-500/40 underline-offset-2 hover:text-sky-300"
          >
            {bareUrl}
          </button>,
        );
      } else {
        nodes.push(bareUrl);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}_end`}>
        {highlightPlainText(line.slice(lastIndex), findQuery, `${keyPrefix}_e`)}
      </Fragment>,
    );
  }

  return nodes;
}

type BlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; lang: string; content: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'image'; alt: string; src: string }
  | { type: 'hr' };

function parseMarkdownBlocks(markdown: string, baseUrl: string): BlockNode[] {
  const lines = markdown.split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length && blocks.length < 180) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Setext heading (Title followed by === or ---)
    if (
      i + 1 < lines.length &&
      /^(?:={3,}|-{3,})$/.test(lines[i + 1].trim()) &&
      trimmed.length < 160
    ) {
      const level = lines[i + 1].trim().startsWith('=') ? 1 : 2;
      blocks.push({ type: 'heading', level, text: trimmed });
      i += 2;
      continue;
    }

    // ATX heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Standalone image block
    const soloImgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (soloImgMatch) {
      const src = safeResolveHttpUrl(soloImgMatch[2], baseUrl);
      if (src) {
        blocks.push({ type: 'image', alt: soloImgMatch[1] || 'Image', src });
      }
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      const splitCells = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitCells(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|') && rows.length < 30) {
        rows.push(splitCells(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Unordered or ordered list
    if (/^(?:[-*+]\s+|\d+\.\s+)/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (
        i < lines.length &&
        (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*+]\s+/.test(lines[i].trim())) &&
        items.length < 40
      ) {
        items.push(lines[i].trim().replace(ordered ? /^\d+\.\s+/ : /^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (combine consecutive plain text lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(?:#{1,4}\s+|```|>|[-*+]\s+|\d+\.\s+|---+|\*\*\*+)/.test(lines[i].trim()) &&
      !(i + 1 < lines.length && /^(?:={3,}|-{3,})$/.test(lines[i + 1].trim()))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

export function VisualReaderView({
  url,
  reloadNonce,
  zoomPercent,
  findQuery = '',
  onNavigateInApp,
  onSearchInApp,
  onSwitchToFrame,
  onOpenExternal,
  onTitleResolved,
  onPlainTextLoaded,
}: VisualReaderViewProps) {
  const [page, setPage] = useState<ParsedReaderPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localRetry, setLocalRetry] = useState(0);

  const host = useMemo(() => extractDomain(url), [url]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 13_000);

    setLoading(true);
    setErrorMsg(null);

    const fetchReadablePage = async () => {
      try {
        const resp = await fetch(`https://r.jina.ai/${url}`, {
          method: 'GET',
          headers: { Accept: 'text/plain' },
          signal: controller.signal,
        });
        if (!resp.ok) {
          throw new Error(`Reader gateway returned HTTP ${resp.status}`);
        }
        const rawText = (await resp.text()).trim();
        if (!rawText || rawText.length < 40) {
          throw new Error('This website returned an empty or login-protected page.');
        }
        if (cancelled) return;
        const parsed = parseJinaResponse(rawText, url);
        setPage(parsed);
        onTitleResolved?.(parsed.title);
        onPlainTextLoaded?.(`${parsed.title}\n${parsed.markdownBody}`);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? 'Loading timed out while fetching the visual webpage.'
            : err instanceof Error
              ? err.message
              : 'Unable to load visual webpage snapshot.';
        setErrorMsg(msg);
        setPage(null);
      } finally {
        window.clearTimeout(timer);
        if (!cancelled) setLoading(false);
      }
    };

    void fetchReadablePage();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [url, reloadNonce, localRetry, onTitleResolved, onPlainTextLoaded]);

  const blocks = useMemo(() => {
    if (!page?.markdownBody) return [];
    return parseMarkdownBlocks(page.markdownBody, page.sourceUrl || url);
  }, [page, url]);

  const scaleStyle = useMemo(
    () => ({
      fontSize: `${Math.max(75, Math.min(150, zoomPercent))}%`,
    }),
    [zoomPercent],
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0a0f1c] text-zinc-100">
      {/* Styled Visual Reader Mode Header Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#101829]/95 px-3 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate font-semibold text-sky-200">Styled Visual Reader</span>
          <span className="hidden truncate font-mono text-[10px] text-zinc-400 sm:inline">
            · {host} (In-App Links Active)
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onSwitchToFrame}
            className="inline-flex min-h-[26px] touch-manipulation items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 text-[10.5px] font-medium text-emerald-200 hover:bg-emerald-500/25"
          >
            <Monitor className="h-3 w-3" />
            <span>Direct Frame</span>
          </button>
          <button
            type="button"
            onClick={onOpenExternal}
            className="inline-flex min-h-[26px] touch-manipulation items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-[10.5px] text-zinc-200 hover:border-sky-400/50 hover:text-white"
          >
            <span>External Chrome</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Main Visual Webpage Viewport */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-5" style={scaleStyle}>
        {loading ? (
          <div className="mx-auto flex max-w-2xl flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#11192b]/90 px-6 py-14 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
            <div className="mt-3 text-sm font-semibold text-white">
              Rendering Visual Webpage for {host}...
            </div>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              Converting live site content into a clean, clickable desktop webpage inside OmniFlow Chrome.
            </p>
          </div>
        ) : errorMsg || !page ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-amber-500/30 bg-[#11192b] p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/15 text-amber-300">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-white">
                  {host} requires direct access or sign-in
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                  {errorMsg || 'This site restricted live reader extraction.'} You stay right inside
                  OmniFlow — choose how you want to continue:
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setLocalRetry((n) => n + 1)}
                    className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
                    <span>Retry Reader</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToFrame}
                    className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Try Direct 1366×768 Frame</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSearchInApp(`site:${host}`)}
                    className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Search {host} In-App</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExternal}
                    className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-xs font-semibold text-white hover:bg-[#1988dd]"
                  >
                    <span>Open in External Chrome</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <article className="mx-auto max-w-4xl space-y-5">
            {/* Webpage Masthead Card */}
            <header className="overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br from-[#131d33] via-[#101829] to-[#0d1322] p-5 shadow-xl">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-sky-300">
                <img
                  src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}`}
                  alt=""
                  className="h-4 w-4 rounded-sm bg-white/10"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
                <span className="font-mono font-medium">{host}</span>
                {page.publishedTime && (
                  <span className="text-zinc-400">· {page.publishedTime}</span>
                )}
              </div>

              <h1 className="mt-2 text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl">
                {highlightPlainText(page.title, findQuery, 'page_title')}
              </h1>

              <div className="mt-2 flex items-center gap-1.5 truncate font-mono text-[10.5px] text-zinc-400">
                <Globe className="h-3 w-3 shrink-0 text-zinc-500" />
                <span className="truncate">{page.sourceUrl}</span>
              </div>

              {page.heroImage && (
                <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-black/30">
                  <img
                    src={page.heroImage}
                    alt={page.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
                    }}
                    className="max-h-72 w-full object-cover"
                  />
                </div>
              )}

              {/* Quick Clickable In-App Page Navigation Chips */}
              {page.quickLinks.length > 0 && (
                <div className="mt-4 border-t border-white/10 pt-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    <Link2 className="h-3 w-3 text-sky-400" />
                    <span>Quick Links on Page (Opens In-App)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {page.quickLinks.map((lnk, idx) => (
                      <button
                        key={`${lnk.url}_${idx}`}
                        type="button"
                        onClick={() => onNavigateInApp(lnk.url, lnk.label)}
                        className="inline-flex max-w-[210px] touch-manipulation items-center gap-1 truncate rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:border-sky-400/50 hover:bg-sky-500/15"
                      >
                        <span className="truncate">{lnk.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </header>

            {/* Styled Article & Webpage Body */}
            <div className="space-y-3.5 rounded-2xl border border-white/10 bg-[#101726]/90 p-5 leading-relaxed shadow-lg sm:p-6">
              {blocks.map((block, bIdx) => {
                const key = `blk_${bIdx}`;
                switch (block.type) {
                  case 'heading':
                    if (block.level === 1) {
                      return (
                        <h2
                          key={key}
                          className="border-b border-white/10 pt-2 pb-1.5 text-lg font-bold text-white sm:text-xl"
                        >
                          {renderInlineMarkdown(block.text, url, findQuery, onNavigateInApp, key)}
                        </h2>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h3 key={key} className="pt-2 text-base font-bold text-sky-100 sm:text-lg">
                          {renderInlineMarkdown(block.text, url, findQuery, onNavigateInApp, key)}
                        </h3>
                      );
                    }
                    return (
                      <h4 key={key} className="pt-1 text-sm font-semibold text-sky-200">
                        {renderInlineMarkdown(block.text, url, findQuery, onNavigateInApp, key)}
                      </h4>
                    );

                  case 'paragraph':
                    return (
                      <p key={key} className="text-[13.5px] leading-relaxed text-zinc-200">
                        {renderInlineMarkdown(block.text, url, findQuery, onNavigateInApp, key)}
                      </p>
                    );

                  case 'list': {
                    const ListTag = block.ordered ? 'ol' : 'ul';
                    return (
                      <ListTag
                        key={key}
                        className={`space-y-1.5 pl-5 text-[13px] text-zinc-200 ${
                          block.ordered ? 'list-decimal' : 'list-disc'
                        }`}
                      >
                        {block.items.map((item, idx) => (
                          <li key={`${key}_li_${idx}`} className="leading-relaxed">
                            {renderInlineMarkdown(
                              item,
                              url,
                              findQuery,
                              onNavigateInApp,
                              `${key}_${idx}`,
                            )}
                          </li>
                        ))}
                      </ListTag>
                    );
                  }

                  case 'blockquote':
                    return (
                      <blockquote
                        key={key}
                        className="rounded-r-xl border-l-4 border-sky-400/70 bg-sky-950/25 px-4 py-2.5 text-[13px] italic text-zinc-200"
                      >
                        {renderInlineMarkdown(block.text, url, findQuery, onNavigateInApp, key)}
                      </blockquote>
                    );

                  case 'code':
                    return (
                      <pre
                        key={key}
                        className="overflow-x-auto rounded-xl border border-white/10 bg-[#080d18] p-3.5 font-mono text-[11.5px] leading-relaxed text-emerald-200"
                      >
                        <code>{block.content}</code>
                      </pre>
                    );

                  case 'image':
                    return (
                      <figure key={key} className="my-2 overflow-hidden rounded-xl border border-white/10 bg-black/25 p-2">
                        <img
                          src={block.src}
                          alt={block.alt}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
                          }}
                          className="mx-auto max-h-80 rounded-lg object-contain"
                        />
                        {block.alt && block.alt !== 'Image' && (
                          <figcaption className="mt-1.5 text-center text-[11px] text-zinc-400">
                            {block.alt}
                          </figcaption>
                        )}
                      </figure>
                    );

                  case 'table':
                    return (
                      <div key={key} className="overflow-x-auto rounded-xl border border-white/10">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="bg-white/[0.05] text-sky-200">
                            <tr>
                              {block.headers.map((h, hIdx) => (
                                <th key={`${key}_th_${hIdx}`} className="border-b border-white/10 px-3 py-2 font-semibold">
                                  {renderInlineMarkdown(h, url, findQuery, onNavigateInApp, `${key}_h_${hIdx}`)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/8">
                            {block.rows.map((row, rIdx) => (
                              <tr key={`${key}_tr_${rIdx}`} className="hover:bg-white/[0.03]">
                                {row.map((cell, cIdx) => (
                                  <td key={`${key}_td_${rIdx}_${cIdx}`} className="px-3 py-2 text-zinc-200">
                                    {renderInlineMarkdown(
                                      cell,
                                      url,
                                      findQuery,
                                      onNavigateInApp,
                                      `${key}_c_${rIdx}_${cIdx}`,
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );

                  case 'hr':
                    return <hr key={key} className="my-3 border-white/10" />;

                  default:
                    return null;
                }
              })}
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
