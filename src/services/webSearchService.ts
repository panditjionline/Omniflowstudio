import { WebSourceCitation } from '../types/studio';

export interface LiveWebSearchResult {
  contextBlock: string;
  sources: WebSourceCitation[];
  engine: string;
}

const SEARCH_TIMEOUT_MS = 9_500;
const URL_READ_TIMEOUT_MS = 11_000;

const GOOGLE_NEWS_RSS_HI_IN =
  'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fnews.google.com%2Frss%3Fhl%3Dhi%26gl%3DIN%26ceid%3DIN%3Ahi';
const GOOGLE_NEWS_RSS_EN_IN =
  'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fnews.google.com%2Frss%3Fhl%3Den-IN%26gl%3DIN%26ceid%3DIN%3Aen';

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeQuery(rawPrompt: string): string {
  return rawPrompt
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/[^\s<>)"'`]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * Strips conversational filler words so Wikipedia OpenSearch, DuckDuckGo & News search return high-signal hits
 * even for natural-language questions (English & Hinglish).
 */
function buildCompactKeywordQuery(query: string): string {
  const cleaned = query
    .replace(/[?!.,:;"'()[\]{}]/g, ' ')
    .replace(
      /\b(what|who|where|when|why|how|is|are|was|were|the|a|an|of|for|about|tell|me|explain|give|latest|current|today|please|kya|hai|kaun|kab|kahan|batao|bataiye|ke|bare|mein|me|ka|ki|aaj|news|samachar|khabar|taaza|taza|headlines?|breaking|updates?)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length >= 2 ? cleaned.slice(0, 140) : '';
}

/**
 * Detects India/Global daily news & breaking-headline queries in English, Hinglish, and Hindi.
 */
export function isDailyNewsQuery(rawPrompt: string): boolean {
  const q = rawPrompt.trim();
  if (!q) return false;
  return (
    /\b(news|headlines?|breaking|samachar|khabar|khabrein|taaza|taza|aaj\s+ki|current\s+affairs|daily\s+brief|top\s+stories|latest\s+(update|updates|happenings|events))\b/i.test(
      q,
    ) || /(समाचार|ताजा|ताज़ा|खबर|खबरें|आज\s+की\s+(खबर|न्यूज|न्यूज़)|ब्रेकिंग|हेडलाइंस)/i.test(q)
  );
}

function prefersHindiNews(rawPrompt: string): boolean {
  return (
    /[\u0900-\u097F]/.test(rawPrompt) ||
    /\b(hindi|aaj|samachar|khabar|taaza|taza|batao|bataiye|bharat|hindustan|desh)\b/i.test(
      rawPrompt,
    )
  );
}

/**
 * Extracts unique valid http/https URLs from the user's message (up to 3).
 */
export function extractUrlsFromPrompt(rawPrompt: string): string[] {
  const matches = rawPrompt.match(/https?:\/\/[^\s<>)"'`]+/gi) || [];
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const url = raw.replace(/[.,;:!?)\]}]+$/, '').trim();
    if (!url || seen.has(url)) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        seen.add(url);
        cleaned.push(parsed.toString());
        if (cleaned.length >= 3) break;
      }
    } catch {
      // ignore malformed URL
    }
  }
  return cleaned;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
  timeoutMs = SEARCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onParentAbort);
  }
}

interface FetchedUrlContent {
  url: string;
  title: string;
  markdown: string;
  snippet: string;
}

/**
 * Fetches CORS-friendly readable markdown content for any URL via Jina Reader (`https://r.jina.ai/${url}`).
 */
async function readUrlViaJinaReader(
  targetUrl: string,
  signal?: AbortSignal,
): Promise<FetchedUrlContent | null> {
  try {
    const readerUrl = `https://r.jina.ai/${targetUrl}`;
    const resp = await fetchWithTimeout(
      readerUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'text/plain',
        },
      },
      signal,
      URL_READ_TIMEOUT_MS,
    );
    if (!resp.ok) return null;
    const rawText = (await resp.text()).trim();
    if (!rawText || rawText.length < 40) return null;

    const titleMatch = rawText.match(/^Title:\s*(.+)$/m);
    let hostnameLabel = targetUrl;
    try {
      const parsed = new URL(targetUrl);
      hostnameLabel = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    } catch {
      // keep raw URL
    }

    const title = (titleMatch?.[1] || hostnameLabel).trim().slice(0, 140);
    const bodyMatch = rawText.split(/Markdown Content:\s*/i);
    const body = (bodyMatch.length > 1 ? bodyMatch.slice(1).join('\n') : rawText).trim();
    const compactBody = body.replace(/\n{3,}/g, '\n\n').slice(0, 4800);
    const snippet = stripHtml(compactBody).slice(0, 320);

    return {
      url: targetUrl,
      title,
      markdown: compactBody,
      snippet,
    };
  } catch {
    return null;
  }
}

interface Rss2JsonItem {
  title?: string;
  link?: string;
  pubDate?: string;
  author?: string;
  description?: string;
}

/**
 * Fetches live headlines from Google News RSS via CORS-friendly `api.rss2json.com` bridge.
 */
async function fetchGoogleNewsFeed(
  bridgeUrl: string,
  labelPrefix: string,
  limit: number,
  signal?: AbortSignal,
): Promise<WebSourceCitation[]> {
  try {
    const resp = await fetchWithTimeout(bridgeUrl, { method: 'GET' }, signal, 8_000);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      status?: string;
      items?: Rss2JsonItem[];
    };
    if (!Array.isArray(data.items) || data.items.length === 0) return [];

    const hits: WebSourceCitation[] = [];
    for (const item of data.items) {
      if (hits.length >= limit) break;
      const title = stripHtml(item.title || '').trim();
      const link = (item.link || '').trim();
      if (!title || !link) continue;
      const pubDate = (item.pubDate || '').trim();
      const desc = stripHtml(item.description || '').slice(0, 260);
      const snippetParts: string[] = [];
      if (pubDate) snippetParts.push(`Published: ${pubDate}`);
      if (desc && desc.toLowerCase() !== title.toLowerCase()) snippetParts.push(desc);

      hits.push({
        title: labelPrefix ? `[${labelPrefix}] ${title}` : title,
        url: link,
        snippet: snippetParts.join(' · ') || undefined,
      });
    }
    return hits;
  } catch {
    return [];
  }
}

/**
 * Fetches live India (Hindi + English) and topic-filtered headlines from Google News RSS.
 */
async function searchViaGoogleNewsRss(
  rawPrompt: string,
  topicKeywords: string,
  signal?: AbortSignal,
): Promise<WebSourceCitation[]> {
  const wantHindi = prefersHindiNews(rawPrompt);
  const requests: Array<Promise<WebSourceCitation[]>> = [];

  if (topicKeywords && topicKeywords.length >= 2) {
    const topicRssEn = `https://news.google.com/rss/search?q=${encodeURIComponent(topicKeywords)}&hl=en-IN&gl=IN&ceid=IN:en`;
    const topicBridgeEn = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(topicRssEn)}`;
    requests.push(fetchGoogleNewsFeed(topicBridgeEn, 'Google News', 5, signal));

    if (wantHindi) {
      const topicRssHi = `https://news.google.com/rss/search?q=${encodeURIComponent(topicKeywords)}&hl=hi&gl=IN&ceid=IN:hi`;
      const topicBridgeHi = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(topicRssHi)}`;
      requests.push(fetchGoogleNewsFeed(topicBridgeHi, 'Google News HI', 5, signal));
    }
  }

  // Always include live India top headlines (Hindi first if user asked in Hindi/Hinglish, else English first)
  if (wantHindi) {
    requests.push(fetchGoogleNewsFeed(GOOGLE_NEWS_RSS_HI_IN, 'India News (Hindi)', 6, signal));
    requests.push(fetchGoogleNewsFeed(GOOGLE_NEWS_RSS_EN_IN, 'India News (EN)', 4, signal));
  } else {
    requests.push(fetchGoogleNewsFeed(GOOGLE_NEWS_RSS_EN_IN, 'India & Global News', 6, signal));
    requests.push(fetchGoogleNewsFeed(GOOGLE_NEWS_RSS_HI_IN, 'India News (Hindi)', 3, signal));
  }

  const settled = await Promise.all(requests);
  const merged: WebSourceCitation[] = [];
  const seen = new Set<string>();
  for (const list of settled) {
    for (const item of list) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
      if (merged.length >= 8) return merged;
    }
  }
  return merged;
}

/**
 * Fetches live web search snippets via Jina Search (`https://s.jina.ai/${query}`).
 * Handles both JSON responses and Markdown search output gracefully.
 */
async function searchViaJinaSearch(
  query: string,
  signal?: AbortSignal,
): Promise<WebSourceCitation[]> {
  const cleaned = query.trim().slice(0, 160);
  if (!cleaned) return [];

  try {
    const searchUrl = `https://s.jina.ai/${encodeURIComponent(cleaned)}`;
    const resp = await fetchWithTimeout(
      searchUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      },
      signal,
      8_500,
    );
    if (!resp.ok) return [];
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();

    if (contentType.includes('application/json')) {
      const payload = (await resp.json()) as {
        data?: Array<{
          title?: string;
          url?: string;
          description?: string;
          content?: string;
        }>;
      };
      const items = Array.isArray(payload.data) ? payload.data : [];
      return items
        .filter((i) => i && i.url && (i.title || i.description || i.content))
        .slice(0, 5)
        .map((i) => ({
          title: stripHtml(i.title || i.url || 'Web Result').slice(0, 130),
          url: i.url!.trim(),
          snippet: stripHtml(i.description || i.content || '').slice(0, 380) || undefined,
        }));
    }

    // Parse Jina Search markdown blocks: `[1] Title: ...` / `[1] URL Source: ...` / `[1] Description: ...`
    const raw = (await resp.text()).trim();
    if (!raw || raw.length < 40) return [];
    const blocks = raw.split(/\n(?=\[\d+\]\s*Title:)/);
    const results: WebSourceCitation[] = [];
    for (const block of blocks) {
      if (results.length >= 5) break;
      const titleM = block.match(/^\[\d+\]\s*Title:\s*(.+)$/m);
      const urlM = block.match(/URL Source:\s*(https?:\/\/\S+)/i);
      const descM = block.match(/Description:\s*(.+)$/m);
      if (urlM?.[1]) {
        results.push({
          title: stripHtml(titleM?.[1] || urlM[1]).slice(0, 130),
          url: urlM[1].trim(),
          snippet: descM?.[1] ? stripHtml(descM[1]).slice(0, 360) : undefined,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function searchViaDuckDuckGo(
  query: string,
  signal?: AbortSignal,
): Promise<WebSourceCitation[]> {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const resp = await fetchWithTimeout(url, { method: 'GET' }, signal, 6_500);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      Answer?: string;
      Definition?: string;
      DefinitionURL?: string;
      RelatedTopics?: Array<{
        Text?: string;
        FirstURL?: string;
        Topics?: Array<{ Text?: string; FirstURL?: string }>;
      }>;
    };

    const results: WebSourceCitation[] = [];
    if (data.AbstractText) {
      results.push({
        title: data.Heading || 'DuckDuckGo Instant Summary',
        url: data.AbstractURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
        snippet: stripHtml(data.AbstractText).slice(0, 500),
      });
    }
    if (data.Answer) {
      results.push({
        title: 'DuckDuckGo Instant Answer',
        url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
        snippet: stripHtml(data.Answer).slice(0, 420),
      });
    }
    if (data.Definition) {
      results.push({
        title: `${data.Heading || query} — Definition`,
        url: data.DefinitionURL || `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
        snippet: stripHtml(data.Definition).slice(0, 420),
      });
    }

    const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
    for (const t of topics) {
      if (results.length >= 5) break;
      if (t.FirstURL && t.Text) {
        results.push({
          title: t.Text.split(' - ')[0].slice(0, 90),
          url: t.FirstURL,
          snippet: stripHtml(t.Text).slice(0, 360),
        });
      } else if (Array.isArray(t.Topics)) {
        for (const sub of t.Topics) {
          if (results.length >= 5) break;
          if (sub.FirstURL && sub.Text) {
            results.push({
              title: sub.Text.split(' - ')[0].slice(0, 90),
              url: sub.FirstURL,
              snippet: stripHtml(sub.Text).slice(0, 360),
            });
          }
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchWikipediaSummary(
  pageTitle: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  try {
    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle.replace(/\s+/g, '_'))}`;
    const resp = await fetchWithTimeout(summaryUrl, { method: 'GET' }, signal, 5_000);
    if (!resp.ok) return undefined;
    const data = (await resp.json()) as { extract?: string };
    return data.extract ? stripHtml(data.extract).slice(0, 600) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Queries Wikipedia OpenSearch API (`action=opensearch&format=json&origin=*`) plus
 * full-text search fallback and top-article REST summary for rich factual context.
 */
async function searchViaWikipediaOpenSearch(
  query: string,
  signal?: AbortSignal,
): Promise<WebSourceCitation[]> {
  try {
    const openSearchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&format=json&origin=*&limit=5&search=${encodeURIComponent(query)}`;
    const resp = await fetchWithTimeout(openSearchUrl, { method: 'GET' }, signal, 6_500);
    if (!resp.ok) return [];

    const payload = (await resp.json()) as [string, string[], string[], string[]];
    const titles = Array.isArray(payload?.[1]) ? payload[1] : [];
    const descriptions = Array.isArray(payload?.[2]) ? payload[2] : [];
    const urls = Array.isArray(payload?.[3]) ? payload[3] : [];

    if (titles.length > 0) {
      const topSummary = await fetchWikipediaSummary(titles[0], signal);
      return titles.slice(0, 4).map((title, idx) => ({
        title: `${title} — Wikipedia`,
        url:
          urls[idx] ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
        snippet:
          idx === 0 && topSummary
            ? topSummary
            : stripHtml(descriptions[idx] || '').slice(0, 360) || undefined,
      }));
    }

    const fullTextUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=4&utf8=1&format=json&origin=*&srsearch=${encodeURIComponent(query)}`;
    const ftResp = await fetchWithTimeout(fullTextUrl, { method: 'GET' }, signal, 6_500);
    if (!ftResp.ok) return [];
    const ftData = (await ftResp.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const items = (ftData.query?.search || []).filter((i) => i.title).slice(0, 4);
    if (items.length === 0) return [];

    const topSummary = items[0]?.title
      ? await fetchWikipediaSummary(items[0].title, signal)
      : undefined;

    return items.map((item, idx) => {
      const t = item.title || 'Wikipedia';
      return {
        title: `${t} — Wikipedia`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}`,
        snippet:
          idx === 0 && topSummary
            ? topSummary
            : stripHtml(item.snippet || '').slice(0, 360),
      };
    });
  } catch {
    return [];
  }
}

/**
 * Fetches live browser-accessible web content, daily India/Global news headlines (Google News RSS via rss2json + s.jina.ai),
 * and search facts (DuckDuckGo + Wikipedia) for OpenAI-compatible providers (OpenRouter, Groq, NVIDIA NIM, Pollinations, Custom)
 * — and reads pasted URLs via Jina Reader (`r.jina.ai`).
 */
export async function fetchLiveWebSearchContext(
  rawPrompt: string,
  signal?: AbortSignal,
): Promise<LiveWebSearchResult> {
  const today = new Date().toISOString().slice(0, 10);
  const extractedUrls = extractUrlsFromPrompt(rawPrompt);
  const cleanedQuery = normalizeQuery(rawPrompt);
  const compactKeywords = buildCompactKeywordQuery(cleanedQuery);
  const newsQuery = isDailyNewsQuery(rawPrompt);

  const sources: WebSourceCitation[] = [];
  const seenUrls = new Set<string>();
  const urlSections: string[] = [];
  const enginesUsed: string[] = [];

  const pushUniqueSource = (item: WebSourceCitation) => {
    const cleanUrl = item.url.trim();
    if (!cleanUrl || seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);
    sources.push(item);
  };

  // 1. If the user's message contains any URL(s), read their live markdown content via CORS-safe r.jina.ai
  if (extractedUrls.length > 0) {
    const readResults = await Promise.all(
      extractedUrls.map((u) => readUrlViaJinaReader(u, signal)),
    );
    const validPages = readResults.filter((r): r is FetchedUrlContent => r !== null);
    if (validPages.length > 0) {
      enginesUsed.push('Jina URL Reader (r.jina.ai)');
      for (const page of validPages) {
        pushUniqueSource({
          title: page.title,
          url: page.url,
          snippet: page.snippet,
        });
        urlSections.push(
          `### Live Page Content: ${page.title}\nSource URL: ${page.url}\n\`\`\`markdown\n${page.markdown}\n\`\`\``,
        );
      }
    }
  }

  const searchQueryPrimary =
    cleanedQuery ||
    (extractedUrls[0]
      ? extractedUrls[0].replace(/^https?:\/\/(www\.)?/i, '').replace(/[/\-_]+/g, ' ')
      : '');

  // 2. Daily News Queries (India Hindi + English + Global): Google News RSS via api.rss2json.com + s.jina.ai in parallel!
  if (newsQuery && urlSections.length === 0) {
    const jinaNewsQuery = compactKeywords
      ? `${compactKeywords} news India today`
      : 'India latest news headlines today';
    const [rssHits, jinaHits] = await Promise.all([
      searchViaGoogleNewsRss(rawPrompt, compactKeywords, signal),
      searchViaJinaSearch(jinaNewsQuery, signal),
    ]);

    if (rssHits.length > 0) enginesUsed.push('Google News RSS (India HI/EN)');
    if (jinaHits.length > 0) enginesUsed.push('Jina Search (s.jina.ai)');

    for (const item of [...rssHits, ...jinaHits]) {
      pushUniqueSource(item);
      if (sources.length >= 9) break;
    }
  }

  // 3. General Web Search Queries (or backup if News returned 0): DuckDuckGo + Wikipedia + Jina Search in parallel
  if (searchQueryPrimary && urlSections.length === 0 && sources.length < 3) {
    let [ddgHits, wikiHits, jinaHits] = await Promise.all([
      searchViaDuckDuckGo(searchQueryPrimary, signal),
      searchViaWikipediaOpenSearch(searchQueryPrimary, signal),
      newsQuery ? Promise.resolve([] as WebSourceCitation[]) : searchViaJinaSearch(searchQueryPrimary, signal),
    ]);

    if (
      ddgHits.length === 0 &&
      wikiHits.length === 0 &&
      jinaHits.length === 0 &&
      compactKeywords &&
      compactKeywords.toLowerCase() !== searchQueryPrimary.toLowerCase()
    ) {
      [ddgHits, wikiHits, jinaHits] = await Promise.all([
        searchViaDuckDuckGo(compactKeywords, signal),
        searchViaWikipediaOpenSearch(compactKeywords, signal),
        searchViaJinaSearch(compactKeywords, signal),
      ]);
    }

    if (jinaHits.length > 0 && !enginesUsed.includes('Jina Search (s.jina.ai)')) {
      enginesUsed.push('Jina Search (s.jina.ai)');
    }
    if (ddgHits.length > 0) enginesUsed.push('DuckDuckGo Instant Answer');
    if (wikiHits.length > 0) enginesUsed.push('Wikipedia OpenSearch');

    for (const item of [...jinaHits, ...ddgHits, ...wikiHits]) {
      pushUniqueSource(item);
      if (sources.length >= 8) break;
    }
  }

  const engineLabel = enginesUsed.length > 0 ? enginesUsed.join(' + ') : 'No Live Sources';

  if (urlSections.length === 0 && sources.length === 0) {
    return {
      sources: [],
      engine: engineLabel,
      contextBlock: `\n\n[LIVE WEB SEARCH — ${today}]\nNo live web snippets were returned from Google News RSS, Jina Search, DuckDuckGo, or Wikipedia for "${searchQueryPrimary || rawPrompt.slice(0, 80)}". Do NOT fabricate live prices, scores, or breaking news. State "Not found in retrieved sources" for unverified live details.`,
    };
  }

  const parts: string[] = [];

  if (urlSections.length > 0) {
    parts.push(
      `[LIVE FETCHED WEBPAGE CONTENT — Retrieved ${today} via Jina Reader (r.jina.ai)]\n${urlSections.join('\n\n')}`,
    );
  }

  const searchOnlySources = sources.filter(
    (s) => !urlSections.some((sec) => sec.includes(`Source URL: ${s.url}`)),
  );
  if (searchOnlySources.length > 0) {
    const formattedSnippets = searchOnlySources
      .map(
        (s, i) =>
          `[${i + 1}] ${s.title}\nURL: ${s.url}${s.snippet ? `\nSummary: ${s.snippet}` : ''}`,
      )
      .join('\n\n');
    const heading = newsQuery
      ? `[LIVE DAILY NEWS HEADLINES — Retrieved ${today} via ${engineLabel}]`
      : `[LIVE WEB SEARCH RESULTS — Retrieved ${today} via ${engineLabel}]`;
    parts.push(`${heading}\n${formattedSnippets}`);
  }

  const contextBlock = `\n\n${parts.join('\n\n')}

STRICT GROUNDING RULES:
- Base your answer directly on the retrieved live headlines, webpage content, and search results above.
- Summarize the top retrieved news items clearly (with bullet points for daily news) and cite sources inline using [1], [2] or the source title/URL.
- Clearly distinguish verified retrieved facts from general estimates.
- If a specific requested detail is missing from the retrieved content above, explicitly state "Not found in retrieved sources" instead of guessing.`;

  return {
    contextBlock,
    sources,
    engine: engineLabel,
  };
}
