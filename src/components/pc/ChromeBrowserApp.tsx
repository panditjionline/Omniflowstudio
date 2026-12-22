import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookOpen,
  Clock,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Home,
  Loader2,
  Minus,
  Monitor,
  MoreVertical,
  Play,
  Plus,
  RotateCw,
  Search,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  FormEvent,
  forwardRef,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { triggerFileDownload } from '../../services/storage';
import { fetchLiveWebSearchContext } from '../../services/webSearchService';
import { migrateLegacyBookmarks, WindowsProfileData } from '../../services/windowsProfileStore';
import { WebSourceCitation } from '../../types/studio';
import { DesktopViewportFrame, extractYouTubeVideoId } from './DesktopViewportFrame';
import { VisualReaderView } from './VisualReaderView';

const CHROME_START_URL = 'omniflow://home';
const CHROME_SEARCH_PREFIX = 'omniflow://search?q=';
const CHROME_HISTORY_URL = 'omniflow://history';
const CHROME_DOWNLOADS_URL = 'omniflow://downloads';
const CHROME_BOOKMARKS_URL = 'omniflow://bookmarks';

// Known frame-blocked hosts (X-Frame-Options / CSP frame-ancestors) that automatically open in Styled Visual Reader
const FRAME_BLOCKED_HOSTS = [
  'github.com',
  'gist.github.com',
  'aistudio.google.com',
  'google.com',
  'accounts.google.com',
  'mail.google.com',
  'docs.google.com',
  'drive.google.com',
  'gemini.google.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'reddit.com',
  'openai.com',
  'chatgpt.com',
  'claude.ai',
  'anthropic.com',
  'stackoverflow.com',
  'medium.com',
  'notion.so',
  'amazon.com',
  'amazon.in',
  'flipkart.com',
  'npmjs.com',
  'news.ycombinator.com',
  'quora.com',
  'vercel.com',
];

// Sites confirmed to render cleanly in the 1366×768 Direct Desktop Frame
const DIRECT_FRAME_PRIORITY_HOSTS = [
  'panditjionline.online',
  'wikipedia.org',
  'pollinations.ai',
  'archive.org',
  'openstreetmap.org',
  'excalidraw.com',
  'photopea.com',
];

const START_PORTAL_QUICK_BOOKMARKS = [
  {
    id: 'qb_panditji',
    title: 'PanditJiOnline',
    subtitle: 'www.panditjionline.online',
    url: 'https://www.panditjionline.online',
    modeLabel: '1366×768 Frame',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  },
  {
    id: 'qb_wikipedia',
    title: 'Wikipedia',
    subtitle: 'en.wikipedia.org',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    modeLabel: '1366×768 Frame',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'qb_pollinations',
    title: 'Pollinations',
    subtitle: 'pollinations.ai',
    url: 'https://pollinations.ai',
    modeLabel: '1366×768 Frame',
    badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
  },
  {
    id: 'qb_youtube',
    title: 'YouTube',
    subtitle: 'In-App Player',
    url: 'https://www.youtube.com',
    modeLabel: 'Embed Player',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  },
  {
    id: 'qb_github',
    title: 'GitHub',
    subtitle: 'github.com',
    url: 'https://github.com',
    modeLabel: 'Visual Reader',
    badgeColor: 'bg-zinc-500/20 text-zinc-200 border-zinc-500/30',
  },
  {
    id: 'qb_aistudio',
    title: 'AI Studio',
    subtitle: 'aistudio.google.com',
    url: 'https://aistudio.google.com',
    modeLabel: 'Visual Reader',
    badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  },
];

interface LiveHeadline {
  id: string;
  title: string;
  url: string;
  points?: number;
}

type TabRenderMode = 'auto' | 'frame' | 'reader';

interface ChromeTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  incognito?: boolean;
  renderMode: TabRenderMode;
}

function IncognitoBadgeSvg({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 3.5c-2.2 0-4.1.6-4.7 1.7L6 9.5h12l-1.3-4.3c-.6-1.1-2.5-1.7-4.7-1.7z" />
      <rect x="2.5" y="10.2" width="19" height="2" rx="1" />
      <circle cx="8" cy="16.2" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="16" cy="16.2" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M10.8 16.2h2.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function isSearchUrl(url: string): boolean {
  return url.toLowerCase().startsWith(CHROME_SEARCH_PREFIX);
}

function getSearchQueryFromUrl(url: string): string {
  if (!isSearchUrl(url)) return '';
  try {
    return decodeURIComponent(url.slice(CHROME_SEARCH_PREFIX.length)).trim();
  } catch {
    return url.slice(CHROME_SEARCH_PREFIX.length).trim();
  }
}

function isInternalChromeUrl(url: string): boolean {
  return (
    url === CHROME_START_URL ||
    url === CHROME_HISTORY_URL ||
    url === CHROME_DOWNLOADS_URL ||
    url === CHROME_BOOKMARKS_URL ||
    isSearchUrl(url)
  );
}

function extractDomainHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function isYouTubeNonVideoPage(rawUrl: string): boolean {
  const host = extractDomainHost(rawUrl);
  if (host !== 'youtube.com' && host !== 'm.youtube.com') return false;
  return extractYouTubeVideoId(rawUrl) === null;
}

function shouldDefaultToVisualReader(rawUrl: string): boolean {
  if (!/^https?:\/\//i.test(rawUrl)) return false;
  if (extractYouTubeVideoId(rawUrl)) return false;
  const host = extractDomainHost(rawUrl);
  if (!host) return false;
  if (DIRECT_FRAME_PRIORITY_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
    return false;
  }
  return FRAME_BLOCKED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

function resolveBrowserInput(raw: string): { url: string; title: string } {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
    lower === CHROME_START_URL ||
    lower === 'omniflow://newtab' ||
    lower === 'home' ||
    lower === 'newtab'
  ) {
    return { url: CHROME_START_URL, title: 'OmniFlow Home' };
  }
  if (lower === CHROME_HISTORY_URL || lower === 'chrome://history') {
    return { url: CHROME_HISTORY_URL, title: 'History' };
  }
  if (lower === CHROME_DOWNLOADS_URL || lower === 'chrome://downloads') {
    return { url: CHROME_DOWNLOADS_URL, title: 'Downloads' };
  }
  if (lower === CHROME_BOOKMARKS_URL || lower === 'chrome://bookmarks') {
    return { url: CHROME_BOOKMARKS_URL, title: 'Bookmarks' };
  }
  if (lower.startsWith(CHROME_SEARCH_PREFIX)) {
    const q = getSearchQueryFromUrl(trimmed);
    return {
      url: `${CHROME_SEARCH_PREFIX}${encodeURIComponent(q)}`,
      title: q ? `Search: ${q}` : 'In-App Search',
    };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    // Auto-fix legacy panditjionline.com to panditjionline.online
    const normalized = trimmed.replace(
      /^(https?:\/\/(?:www\.)?)panditjionline\.com(\/.*)?$/i,
      '$1panditjionline.online$2',
    );
    const host = extractDomainHost(normalized) || normalized;
    return { url: normalized, title: host };
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    const fixed = trimmed.replace(
      /^(?:www\.)?panditjionline\.com(\/.*)?$/i,
      'www.panditjionline.online$1',
    );
    const fullUrl = `https://${fixed}`;
    return { url: fullUrl, title: extractDomainHost(fullUrl) || fixed.split('/')[0] };
  }
  // All non-URL queries run inside OmniFlow's In-App Search (omniflow://search?q=...)
  return {
    url: `${CHROME_SEARCH_PREFIX}${encodeURIComponent(trimmed)}`,
    title: `Search: ${trimmed}`,
  };
}

export interface ChromeBrowserHandle {
  canGoBack: () => boolean;
  goBack: () => boolean;
}

export const ChromeBrowserApp = forwardRef<
  ChromeBrowserHandle,
  {
    profile: WindowsProfileData;
    onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
    injectedText?: string;
    onClearInjectedText?: () => void;
    onPushNavHistory?: () => void;
    onOpenThisPcDownloads?: () => void;
  }
>(function ChromeBrowserApp(
  {
    profile,
    onUpdateProfile,
    injectedText,
    onClearInjectedText,
    onPushNavHistory,
    onOpenThisPcDownloads,
  },
  ref,
) {
  const [tabs, setTabs] = useState<ChromeTab[]>([
    {
      id: 'tab_1',
      title: 'OmniFlow Home',
      url: CHROME_START_URL,
      history: [CHROME_START_URL],
      historyIndex: 0,
      incognito: false,
      renderMode: 'auto',
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab_1');
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const [addressInput, setAddressInput] = useState('');
  const [portalQuery, setPortalQuery] = useState('');
  const [desktopView, setDesktopView] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [reloadNonce, setReloadNonce] = useState(0);

  // YouTube In-App Hub state (for youtube.com homepage)
  const [ytInput, setYtInput] = useState('');

  // In-App Search state (omniflow://search?q=...)
  const [searchResults, setSearchResults] = useState<WebSourceCitation[]>([]);
  const [searchEngineLabel, setSearchEngineLabel] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchBoxDraft, setSearchBoxDraft] = useState('');

  // Visual Reader text for Find in Page
  const [readerPlainText, setReaderPlainText] = useState('');

  // Chrome 3-Dot Menu, Find in Page, Toast
  const [menuOpen, setMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [chromeToast, setChromeToast] = useState<string | null>(null);

  // Internal Panel states (History filter, Bookmarks add/edit)
  const [historyFilter, setHistoryFilter] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editBmTitle, setEditBmTitle] = useState('');
  const [editBmUrl, setEditBmUrl] = useState('');

  // Live Start Portal headlines state
  const [liveHeadlines, setLiveHeadlines] = useState<LiveHeadline[]>([]);
  const [headlinesLoading, setHeadlinesLoading] = useState(false);

  const findInputRef = useRef<HTMLInputElement>(null);
  const tabsRef = useRef(tabs);
  const activeTabIdRef = useRef(activeTabId);
  const uiOverlayRef = useRef({ menuOpen, findOpen });

  useEffect(() => {
    tabsRef.current = tabs;
    activeTabIdRef.current = activeTabId;
  }, [tabs, activeTabId]);

  useEffect(() => {
    uiOverlayRef.current = { menuOpen, findOpen };
  }, [menuOpen, findOpen]);

  // Auto-migrate any existing saved panditjionline.com bookmarks to https://www.panditjionline.online
  useEffect(() => {
    const needsMigration = profile.bookmarks.some((bm) =>
      /^https?:\/\/(?:www\.)?panditjionline\.com(\/.*)?$/i.test(bm.url.trim()),
    );
    if (!needsMigration) return;
    onUpdateProfile((prev) => ({
      ...prev,
      bookmarks: migrateLegacyBookmarks(prev.bookmarks),
    }));
  }, [profile.bookmarks, onUpdateProfile]);

  const showChromeToast = useCallback((msg: string) => {
    setChromeToast(msg);
    window.setTimeout(() => {
      setChromeToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  const isIncognito = Boolean(activeTab.incognito);
  const incognitoCount = tabs.filter((t) => t.incognito).length;
  const isStartPortal = activeTab.url === CHROME_START_URL;
  const isSearchPage = isSearchUrl(activeTab.url);
  const activeSearchQuery = useMemo(() => getSearchQueryFromUrl(activeTab.url), [activeTab.url]);
  const isHistoryPage = activeTab.url === CHROME_HISTORY_URL;
  const isDownloadsPage = activeTab.url === CHROME_DOWNLOADS_URL;
  const isBookmarksPage = activeTab.url === CHROME_BOOKMARKS_URL;
  const isWebPage = /^https?:\/\//i.test(activeTab.url);
  const isYouTubeHub = isWebPage && isYouTubeNonVideoPage(activeTab.url) && activeTab.renderMode === 'auto';

  const effectiveRenderMode: 'frame' | 'reader' = useMemo(() => {
    if (!isWebPage) return 'frame';
    if (activeTab.renderMode === 'frame') return 'frame';
    if (activeTab.renderMode === 'reader') return 'reader';
    return shouldDefaultToVisualReader(activeTab.url) ? 'reader' : 'frame';
  }, [isWebPage, activeTab.renderMode, activeTab.url]);

  // Sync address bar with active tab URL
  useEffect(() => {
    setAddressInput(activeTab.url === CHROME_START_URL ? '' : activeTab.url);
    if (isSearchUrl(activeTab.url)) {
      setSearchBoxDraft(getSearchQueryFromUrl(activeTab.url));
    }
    setReaderPlainText('');
  }, [activeTab.id, activeTab.url]);

  // Execute live in-app search whenever active tab is on omniflow://search?q=...
  useEffect(() => {
    if (!isSearchPage || !activeSearchQuery) {
      setSearchResults([]);
      setSearchEngineLabel('');
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchResults([]);

    void fetchLiveWebSearchContext(activeSearchQuery, controller.signal)
      .then((res) => {
        if (cancelled) return;
        setSearchResults(res.sources);
        setSearchEngineLabel(res.engine);
      })
      .catch(() => {
        if (!cancelled) {
          setSearchResults([]);
          setSearchEngineLabel('Offline');
        }
      })
      .finally(() => {
        if (!cancelled) setSearchLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isSearchPage, activeSearchQuery, reloadNonce]);

  const goBackInternal = useCallback((): boolean => {
    if (uiOverlayRef.current.menuOpen) {
      setMenuOpen(false);
      return true;
    }
    if (uiOverlayRef.current.findOpen) {
      setFindOpen(false);
      setFindQuery('');
      return true;
    }

    const currentTabs = tabsRef.current;
    const currentId = activeTabIdRef.current;
    const current = currentTabs.find((t) => t.id === currentId) || currentTabs[0];
    if (!current) return false;

    if (current.historyIndex > 0) {
      const prevIndex = current.historyIndex - 1;
      const prevUrl = current.history[prevIndex];
      const resolved = resolveBrowserInput(prevUrl);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === current.id
            ? {
                ...t,
                historyIndex: prevIndex,
                url: prevUrl,
                renderMode: 'auto',
                title: current.incognito && prevUrl === CHROME_START_URL ? 'Incognito' : resolved.title,
              }
            : t,
        ),
      );
      return true;
    }

    return false;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      canGoBack: () => {
        if (uiOverlayRef.current.menuOpen || uiOverlayRef.current.findOpen) return true;
        const current =
          tabsRef.current.find((t) => t.id === activeTabIdRef.current) || tabsRef.current[0];
        return Boolean(current && current.historyIndex > 0);
      },
      goBack: goBackInternal,
    }),
    [goBackInternal],
  );

  useEffect(() => {
    if (injectedText) {
      setAddressInput((prev) => prev + injectedText);
      onClearInjectedText?.();
    }
  }, [injectedText, onClearInjectedText]);

  // Fetch live tech/web headlines once for the Start Portal
  useEffect(() => {
    let cancelled = false;
    setHeadlinesLoading(true);
    fetch('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=6')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.hits) return;
        const items: LiveHeadline[] = data.hits
          .filter((h: Record<string, unknown>) => typeof h.title === 'string' && h.title)
          .slice(0, 6)
          .map((h: Record<string, unknown>, idx: number) => ({
            id: String(h.objectID || idx),
            title: String(h.title),
            url:
              typeof h.url === 'string' && h.url.startsWith('http')
                ? h.url
                : `https://news.ycombinator.com/item?id=${h.objectID}`,
            points: typeof h.points === 'number' ? h.points : undefined,
          }));
        setLiveHeadlines(items);
      })
      .catch(() => {
        // Silent fallback if offline
      })
      .finally(() => {
        if (!cancelled) setHeadlinesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const recordHistoryIfNotIncognito = useCallback(
    (title: string, url: string, tabIsIncognito: boolean) => {
      if (tabIsIncognito || isInternalChromeUrl(url)) return;
      onUpdateProfile((prev) => ({
        ...prev,
        browserHistory: [
          {
            id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            title,
            url,
            visitedAt: Date.now(),
          },
          ...prev.browserHistory.filter((h) => h.url !== url).slice(0, 99),
        ],
      }));
    },
    [onUpdateProfile],
  );

  // ALWAYS navigate inside OmniFlow's Desktop Chrome window — NEVER auto-redirect to external Chrome!
  const navigateInApp = useCallback(
    (rawInput: string, explicitTitle?: string, forcedMode: TabRenderMode = 'auto') => {
      const resolved = resolveBrowserInput(rawInput);
      const displayTitle = explicitTitle || resolved.title;
      setMenuOpen(false);

      const current =
        tabsRef.current.find((t) => t.id === activeTabIdRef.current) || tabsRef.current[0];
      if (!current) return;

      if (resolved.url !== current.url) {
        onPushNavHistory?.();
      }

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== current.id) return t;
          const nextHistory =
            t.url === resolved.url
              ? t.history
              : [...t.history.slice(0, t.historyIndex + 1), resolved.url];
          return {
            ...t,
            title: t.incognito && resolved.url === CHROME_START_URL ? 'Incognito' : displayTitle,
            url: resolved.url,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
            renderMode: forcedMode,
          };
        }),
      );

      if (/^https?:\/\//i.test(resolved.url)) {
        recordHistoryIfNotIncognito(displayTitle, resolved.url, Boolean(current.incognito));
      }
    },
    [onPushNavHistory, recordHistoryIfNotIncognito],
  );

  const setActiveTabRenderMode = useCallback((mode: TabRenderMode) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTabIdRef.current ? { ...t, renderMode: mode } : t)),
    );
  }, []);

  const updateActiveTabTitle = useCallback((nextTitle: string) => {
    const clean = nextTitle.trim().slice(0, 60);
    if (!clean) return;
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTabIdRef.current ? { ...t, title: clean } : t)),
    );
  }, []);

  // Explicit user-initiated external open ONLY
  const openCurrentInExternalChrome = useCallback(
    (overrideUrl?: string) => {
      const targetUrl =
        overrideUrl ||
        (isWebPage
          ? activeTab.url
          : isSearchPage && activeSearchQuery
            ? `https://www.google.com/search?q=${encodeURIComponent(activeSearchQuery)}`
            : '');
      if (!targetUrl) {
        showChromeToast('Open a website or search first to launch in External Chrome');
        return;
      }
      window.open(targetUrl, '_blank', 'noopener');
      showChromeToast('Opened in External Chrome ↗');
    },
    [isWebPage, isSearchPage, activeTab.url, activeSearchQuery, showChromeToast],
  );

  const openNewTab = useCallback(
    (rawInput: string = CHROME_START_URL, incognitoFlag?: boolean) => {
      const resolved = resolveBrowserInput(rawInput);
      const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const current =
        tabsRef.current.find((t) => t.id === activeTabIdRef.current) || tabsRef.current[0];
      const nextIncognito =
        typeof incognitoFlag === 'boolean' ? incognitoFlag : Boolean(current?.incognito);

      setMenuOpen(false);
      onPushNavHistory?.();
      const newTab: ChromeTab = {
        id,
        title: nextIncognito && resolved.url === CHROME_START_URL ? 'Incognito' : resolved.title,
        url: resolved.url,
        history:
          resolved.url === CHROME_START_URL ? [CHROME_START_URL] : [CHROME_START_URL, resolved.url],
        historyIndex: resolved.url === CHROME_START_URL ? 0 : 1,
        incognito: nextIncognito,
        renderMode: 'auto',
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(id);
    },
    [onPushNavHistory],
  );

  const handleCloseTab = useCallback(
    (id: string) => {
      const target = tabsRef.current.find((t) => t.id === id);
      if (tabsRef.current.length <= 1) {
        setTabs([
          {
            id: `tab_${Date.now()}`,
            title: 'OmniFlow Home',
            url: CHROME_START_URL,
            history: [CHROME_START_URL],
            historyIndex: 0,
            incognito: false,
            renderMode: 'auto',
          },
        ]);
        if (target?.incognito) showChromeToast('Incognito session cleared');
        return;
      }
      const remaining = tabsRef.current.filter((t) => t.id !== id);
      setTabs(remaining);
      if (activeTabIdRef.current === id) setActiveTabId(remaining[0].id);
      if (target?.incognito) {
        showChromeToast('Incognito tab closed');
      }
    },
    [showChromeToast],
  );

  const handleClearBrowsingData = useCallback(() => {
    onUpdateProfile((prev) => ({
      ...prev,
      browserHistory: [],
    }));
    setHistoryFilter('');
    setMenuOpen(false);
    showChromeToast(`Cleared browsing history for ${profile.username}`);
  }, [onUpdateProfile, profile.username, showChromeToast]);

  // Keyboard Shortcuts inside Chrome window
  const handleChromeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) {
      if (e.key === 'Escape') {
        if (menuOpen) setMenuOpen(false);
        if (findOpen) {
          setFindOpen(false);
          setFindQuery('');
        }
      }
      return;
    }
    const lower = e.key.toLowerCase();
    if (lower === 't' && !e.shiftKey) {
      e.preventDefault();
      openNewTab(CHROME_START_URL, false);
    } else if (lower === 'n' && e.shiftKey) {
      e.preventDefault();
      openNewTab(CHROME_START_URL, true);
    } else if (lower === 'h' && !e.shiftKey) {
      e.preventDefault();
      navigateInApp(CHROME_HISTORY_URL);
    } else if (lower === 'j' && !e.shiftKey) {
      e.preventDefault();
      navigateInApp(CHROME_DOWNLOADS_URL);
    } else if (lower === 'o' && e.shiftKey) {
      e.preventDefault();
      navigateInApp(CHROME_BOOKMARKS_URL);
    } else if (lower === 'f' && !e.shiftKey) {
      e.preventDefault();
      setFindOpen(true);
      window.setTimeout(() => findInputRef.current?.focus(), 40);
    }
  };

  // Saved bookmarks bar (from isolated user profile)
  const pinnedBookmarksBar = useMemo(() => {
    if (profile.bookmarks.length > 0) return profile.bookmarks;
    return START_PORTAL_QUICK_BOOKMARKS.map((qb) => ({
      id: qb.id,
      title: qb.title,
      url: qb.url,
    }));
  }, [profile.bookmarks]);

  // Quick Bookmark Cards on Start Portal (core 6 + custom user bookmarks)
  const mergedPortalBookmarks = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      id: string;
      title: string;
      subtitle: string;
      url: string;
      modeLabel: string;
      badgeColor: string;
    }> = [];
    for (const qb of START_PORTAL_QUICK_BOOKMARKS) {
      seen.add(qb.url.toLowerCase());
      list.push(qb);
    }
    for (const bm of profile.bookmarks) {
      const key = bm.url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: bm.id,
        title: bm.title,
        subtitle: extractDomainHost(bm.url) || bm.url,
        url: bm.url,
        modeLabel: shouldDefaultToVisualReader(bm.url) ? 'Visual Reader' : '1366×768 Frame',
        badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
      });
    }
    return list;
  }, [profile.bookmarks]);

  const downloadedFiles = useMemo(
    () =>
      profile.files
        .filter((f) => f.kind === 'file' && f.parentPath === 'C:/Downloads')
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    [profile.files],
  );

  const filteredHistoryEntries = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return profile.browserHistory;
    return profile.browserHistory.filter(
      (h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q),
    );
  }, [profile.browserHistory, historyFilter]);

  // Live Find-in-Page match counter
  const findMatchesCount = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!findOpen || !q) return 0;
    let haystack = `${activeTab.title} ${activeTab.url}`;
    if (isStartPortal) {
      haystack += ` ${mergedPortalBookmarks.map((b) => `${b.title} ${b.url}`).join(' ')} ${liveHeadlines
        .map((h) => h.title)
        .join(' ')}`;
    } else if (isSearchPage) {
      haystack += ` ${searchResults.map((r) => `${r.title} ${r.url} ${r.snippet || ''}`).join(' ')}`;
    } else if (isHistoryPage) {
      haystack += ` ${profile.browserHistory.map((h) => `${h.title} ${h.url}`).join(' ')}`;
    } else if (isDownloadsPage) {
      haystack += ` ${downloadedFiles.map((f) => f.name).join(' ')}`;
    } else if (isBookmarksPage) {
      haystack += ` ${profile.bookmarks.map((b) => `${b.title} ${b.url}`).join(' ')}`;
    } else if (readerPlainText) {
      haystack += ` ${readerPlainText}`;
    }
    const lowerHaystack = haystack.toLowerCase();
    let count = 0;
    let idx = lowerHaystack.indexOf(q);
    while (idx !== -1 && count < 99) {
      count += 1;
      idx = lowerHaystack.indexOf(q, idx + q.length);
    }
    return count;
  }, [
    findOpen,
    findQuery,
    activeTab.title,
    activeTab.url,
    isStartPortal,
    mergedPortalBookmarks,
    liveHeadlines,
    isSearchPage,
    searchResults,
    isHistoryPage,
    profile.browserHistory,
    isDownloadsPage,
    downloadedFiles,
    isBookmarksPage,
    profile.bookmarks,
    readerPlainText,
  ]);

  const isCurrentPageBookmarked = useMemo(
    () =>
      isWebPage &&
      profile.bookmarks.some((b) => b.url.toLowerCase() === activeTab.url.toLowerCase()),
    [isWebPage, profile.bookmarks, activeTab.url],
  );

  const handleToggleCurrentBookmark = () => {
    if (!isWebPage) return;
    const url = activeTab.url;
    const title = activeTab.title || extractDomainHost(url) || 'Bookmark';
    const already = profile.bookmarks.some((b) => b.url.toLowerCase() === url.toLowerCase());
    onUpdateProfile((prev) => {
      if (prev.bookmarks.some((b) => b.url.toLowerCase() === url.toLowerCase())) {
        return {
          ...prev,
          bookmarks: prev.bookmarks.filter((b) => b.url.toLowerCase() !== url.toLowerCase()),
        };
      }
      return {
        ...prev,
        bookmarks: [...prev.bookmarks, { id: `bm_${Date.now()}`, title: title.slice(0, 26), url }],
      };
    });
    showChromeToast(already ? 'Removed from Bookmarks' : 'Added to Bookmarks ★');
  };

  const handleAddBookmarkFromManager = (e: FormEvent) => {
    e.preventDefault();
    const t = newBmTitle.trim();
    const rawU = newBmUrl.trim();
    if (!t || !rawU) return;
    const normalizedUrl = /^https?:\/\//i.test(rawU) ? rawU : `https://${rawU}`;
    onUpdateProfile((prev) => ({
      ...prev,
      bookmarks: [...prev.bookmarks, { id: `bm_${Date.now()}`, title: t, url: normalizedUrl }],
    }));
    setNewBmTitle('');
    setNewBmUrl('');
    showChromeToast(`Pinned "${t}" to Bookmarks Bar`);
  };

  const handleSaveEditBookmark = (e: FormEvent) => {
    e.preventDefault();
    if (!editingBmId) return;
    const t = editBmTitle.trim();
    const rawU = editBmUrl.trim();
    if (!t || !rawU) return;
    const normalizedUrl = /^https?:\/\//i.test(rawU) ? rawU : `https://${rawU}`;
    onUpdateProfile((prev) => ({
      ...prev,
      bookmarks: prev.bookmarks.map((b) =>
        b.id === editingBmId ? { ...b, title: t, url: normalizedUrl } : b,
      ),
    }));
    setEditingBmId(null);
    showChromeToast('Bookmark updated');
  };

  const handleMoveBookmark = (index: number, dir: -1 | 1) => {
    onUpdateProfile((prev) => {
      const nextIndex = index + dir;
      if (nextIndex < 0 || nextIndex >= prev.bookmarks.length) return prev;
      const copy = [...prev.bookmarks];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return { ...prev, bookmarks: copy };
    });
  };

  const adjustZoom = (delta: number) => {
    setZoomPercent((prev) => Math.max(50, Math.min(175, prev + delta)));
  };

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleChromeKeyDown}
      onClick={() => {
        if (menuOpen) setMenuOpen(false);
      }}
      className={`relative flex h-full min-h-0 flex-col outline-none ${
        isIncognito ? 'bg-[#1c1d20] text-zinc-100' : 'bg-zinc-950 text-zinc-100'
      }`}
    >
      {/* Multi-Tab Strip */}
      <div
        className={`flex items-center gap-1 overflow-x-auto border-b px-2 pt-1.5 ${
          isIncognito ? 'border-[#3c4043] bg-[#202124]' : 'border-zinc-800 bg-zinc-900'
        }`}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              className={`flex max-w-[172px] shrink-0 items-center gap-1.5 rounded-t-lg border-x border-t px-2.5 py-1.5 text-xs ${
                isActive
                  ? tab.incognito
                    ? 'border-[#4a4d52] bg-[#292a2d] text-zinc-100'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-100'
                  : tab.incognito
                    ? 'border-transparent bg-[#202124] text-zinc-400 hover:bg-[#2c2d31]'
                    : 'border-transparent bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/70'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveTabId(tab.id)}
                className="flex min-w-0 flex-1 touch-manipulation items-center gap-1.5 truncate text-left"
              >
                {tab.incognito ? (
                  <IncognitoBadgeSvg className="h-3.5 w-3.5 shrink-0 text-zinc-200" />
                ) : (
                  <Globe className="h-3 w-3 shrink-0 text-sky-400" />
                )}
                <span className="truncate">{tab.title}</span>
              </button>
              {(tabs.length > 1 || tab.incognito) && (
                <button
                  type="button"
                  onClick={() => handleCloseTab(tab.id)}
                  className="touch-manipulation rounded p-0.5 text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
                  aria-label="Close tab"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => openNewTab(CHROME_START_URL, isIncognito)}
          className="mb-1 inline-flex h-7 w-7 shrink-0 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
          aria-label="New tab"
          title={isIncognito ? 'New Incognito Tab' : 'New Tab (Ctrl+T)'}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        {isIncognito && (
          <div className="ml-auto mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#5f6368] bg-[#35363a] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-100">
            <IncognitoBadgeSvg className="h-3.5 w-3.5 text-zinc-100" />
            <span>Incognito{incognitoCount > 1 ? ` (${incognitoCount})` : ''}</span>
          </div>
        )}
      </div>

      {/* Navigation, Address Bar, Smart 2-Mode Controls & 3-Dot Menu (⋮) */}
      <div
        className={`relative flex flex-wrap items-center gap-1 border-b px-2 py-1.5 ${
          isIncognito ? 'border-[#3c4043] bg-[#292a2d]' : 'border-zinc-800 bg-zinc-950'
        }`}
      >
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={activeTab.historyIndex <= 0}
            onClick={() => goBackInternal()}
            className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 disabled:opacity-35"
            aria-label="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={activeTab.historyIndex >= activeTab.history.length - 1}
            onClick={() =>
              setTabs((prev) =>
                prev.map((t) => {
                  if (t.id !== activeTab.id || t.historyIndex >= t.history.length - 1) return t;
                  const nextUrl = t.history[t.historyIndex + 1];
                  const resolved = resolveBrowserInput(nextUrl);
                  return {
                    ...t,
                    historyIndex: t.historyIndex + 1,
                    url: nextUrl,
                    renderMode: 'auto',
                    title:
                      t.incognito && nextUrl === CHROME_START_URL ? 'Incognito' : resolved.title,
                  };
                }),
              )
            }
            className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 disabled:opacity-35"
            aria-label="Forward"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Reload Page"
            aria-label="Reload"
            className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigateInApp(CHROME_START_URL)}
            className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10"
            title="Start Portal (omniflow://home)"
            aria-label="Home"
          >
            <Home className={`h-3.5 w-3.5 ${isIncognito ? 'text-zinc-200' : 'text-sky-400'}`} />
          </button>
        </div>

        {/* Address / In-App Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!addressInput.trim()) return;
            navigateInApp(addressInput);
          }}
          className="relative flex min-w-[160px] flex-1 items-center"
        >
          <input
            type="text"
            value={addressInput}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder={
              isIncognito
                ? 'Search in-app or type URL (Incognito)...'
                : 'Search web in-app or enter URL (e.g. panditjionline.online)...'
            }
            className={`min-h-[34px] min-w-0 flex-1 rounded-full border pr-9 pl-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none ${
              isIncognito
                ? 'border-[#5f6368] bg-[#202124] focus:border-zinc-300'
                : 'border-zinc-800 bg-zinc-900 focus:border-sky-400'
            }`}
          />
          {isWebPage ? (
            <button
              type="button"
              onClick={handleToggleCurrentBookmark}
              title={isCurrentPageBookmarked ? 'Remove Bookmark' : 'Bookmark this page'}
              aria-label="Bookmark current page"
              className={`absolute right-1.5 inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
                isCurrentPageBookmarked ? 'text-amber-400' : 'text-zinc-400 hover:text-amber-300'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isCurrentPageBookmarked ? 'fill-current' : ''}`} />
            </button>
          ) : (
            <button
              type="submit"
              title="Search or Open In-App"
              aria-label="Go"
              className="absolute right-1.5 inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-full text-sky-400 hover:bg-white/10"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        {/* Smart 2-Mode Toolbar Controls + Explicit External Chrome Button */}
        <div className="flex shrink-0 items-center gap-1">
          {/* Desktop 1366×768 View Toggle */}
          <button
            type="button"
            onClick={() => {
              setDesktopView((v) => !v);
              showChromeToast(!desktopView ? 'Desktop View (1366×768) ON' : 'Responsive View ON');
            }}
            title={desktopView ? 'Desktop View 1366×768 (ON)' : 'Responsive Mobile View'}
            className={`inline-flex h-8 shrink-0 touch-manipulation items-center gap-1 rounded-lg border px-2 text-[10.5px] font-semibold transition-colors ${
              desktopView
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {desktopView ? (
              <Monitor className="h-3.5 w-3.5" />
            ) : (
              <Smartphone className="h-3.5 w-3.5" />
            )}
            <span className="hidden lg:inline">{desktopView ? '1366×768' : 'Mobile'}</span>
          </button>

          {/* 2-Mode Frame / Visual Reader Toggle (visible on web pages) */}
          {isWebPage && (
            <button
              type="button"
              onClick={() => {
                const nextMode = effectiveRenderMode === 'frame' ? 'reader' : 'frame';
                setActiveTabRenderMode(nextMode);
                showChromeToast(
                  nextMode === 'reader'
                    ? 'Switched to Styled Visual Reader'
                    : 'Switched to 1366×768 Direct Frame',
                );
              }}
              title={
                effectiveRenderMode === 'frame'
                  ? 'Currently Direct Frame — tap for Styled Visual Reader'
                  : 'Currently Styled Visual Reader — tap for Direct 1366×768 Frame'
              }
              className={`inline-flex h-8 shrink-0 touch-manipulation items-center gap-1 rounded-lg border px-2 text-[10.5px] font-semibold transition-colors ${
                effectiveRenderMode === 'reader'
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400/50'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {effectiveRenderMode === 'reader' ? 'Reader' : 'Frame'}
              </span>
            </button>
          )}

          {/* Explicit "Open in External Chrome ↗" Button (ONLY way external Chrome opens) */}
          {(isWebPage || isSearchPage) && (
            <button
              type="button"
              onClick={() => openCurrentInExternalChrome()}
              title="Open in External Chrome ↗"
              className="inline-flex h-8 shrink-0 touch-manipulation items-center gap-1 rounded-lg border border-sky-500/40 bg-[#0078d4]/25 px-2 text-[10.5px] font-semibold text-sky-100 transition-colors hover:bg-[#0078d4]/45"
            >
              <span className="hidden md:inline">Open in External Chrome</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Chrome 3-Dot Menu (⋮) Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            title="Customize and control Chrome"
            aria-label="Chrome Menu"
            className={`inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg transition-colors ${
              menuOpen ? 'bg-[#0078d4] text-white' : 'text-zinc-200 hover:bg-white/10'
            }`}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* CHROME 3-DOT DROPDOWN MENU */}
        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backdropFilter: 'blur(20px)' }}
            className={`absolute top-full right-2 z-[65] mt-1 w-64 rounded-xl border p-1.5 text-xs shadow-2xl ${
              isIncognito
                ? 'border-[#5f6368] bg-[#292a2d]/98 text-zinc-100'
                : 'border-zinc-700/90 bg-[#182030]/96 text-zinc-100'
            }`}
          >
            <button
              type="button"
              onClick={() => openNewTab(CHROME_START_URL, false)}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <Plus className="h-3.5 w-3.5 text-sky-400" />
                <span>New Tab</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+T</span>
            </button>

            <button
              type="button"
              onClick={() => openNewTab(CHROME_START_URL, true)}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <IncognitoBadgeSvg className="h-3.5 w-3.5 text-zinc-200" />
                <span>New Incognito Tab</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+Shift+N</span>
            </button>

            <div className="my-1 border-t border-white/10" />

            <button
              type="button"
              onClick={() => navigateInApp(CHROME_HISTORY_URL)}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <Clock className="h-3.5 w-3.5 text-sky-300" />
                <span>History</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+H</span>
            </button>

            <button
              type="button"
              onClick={() => navigateInApp(CHROME_DOWNLOADS_URL)}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                <span>Downloads</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+J</span>
            </button>

            <button
              type="button"
              onClick={() => navigateInApp(CHROME_BOOKMARKS_URL)}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <Bookmark className="h-3.5 w-3.5 text-amber-400" />
                <span>Bookmarks</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+Shift+O</span>
            </button>

            <div className="my-1 border-t border-white/10" />

            {/* Zoom Controls (- | 100% | +) */}
            <div className="flex min-h-[36px] items-center justify-between rounded-lg px-2.5">
              <span className="text-zinc-200">Zoom</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => adjustZoom(-10)}
                  aria-label="Zoom Out"
                  className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md border border-white/10 bg-white/5 hover:bg-white/15"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPercent(100)}
                  title="Reset Zoom to 100%"
                  className="min-w-[44px] rounded-md px-1.5 py-1 text-center font-mono text-[11px] font-semibold text-sky-300 hover:bg-white/10 tabular-nums"
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  onClick={() => adjustZoom(10)}
                  aria-label="Zoom In"
                  className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md border border-white/10 bg-white/5 hover:bg-white/15"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setFindOpen(true);
                window.setTimeout(() => findInputRef.current?.focus(), 40);
              }}
              className="flex min-h-[36px] w-full touch-manipulation items-center justify-between rounded-lg px-2.5 text-left hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <Search className="h-3.5 w-3.5 text-sky-400" />
                <span>Find in Page</span>
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Ctrl+F</span>
            </button>

            {(isWebPage || isSearchPage) && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openCurrentInExternalChrome();
                }}
                className="flex min-h-[36px] w-full touch-manipulation items-center gap-2.5 rounded-lg px-2.5 text-left text-sky-200 hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5 text-sky-400" />
                <span>Open in External Chrome ↗</span>
              </button>
            )}

            <div className="my-1 border-t border-white/10" />

            <button
              type="button"
              onClick={handleClearBrowsingData}
              className="flex min-h-[36px] w-full touch-manipulation items-center gap-2.5 rounded-lg px-2.5 text-left font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Clear Browsing Data</span>
            </button>
          </div>
        )}
      </div>

      {/* Bookmarks Bar (Opens In-App Inside OmniFlow Chrome) */}
      <div
        className={`flex items-center gap-1.5 overflow-x-auto border-b px-2.5 py-1.5 ${
          isIncognito
            ? 'border-[#3c4043] bg-[#242528]'
            : 'border-zinc-800/80 bg-zinc-900/50'
        }`}
      >
        {pinnedBookmarksBar.map((bm) => {
          const host = extractDomainHost(bm.url);
          const isCurrent = activeTab.url.toLowerCase() === bm.url.toLowerCase();
          return (
            <button
              key={bm.id}
              type="button"
              onClick={() => navigateInApp(bm.url, bm.title)}
              title={`Open ${bm.url} inside OmniFlow Desktop Chrome`}
              className={`inline-flex min-h-[28px] shrink-0 touch-manipulation items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                isCurrent
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                  : isIncognito
                    ? 'border-[#3c4043] bg-[#202124] text-zinc-200 hover:border-zinc-400'
                    : 'border-zinc-800 bg-zinc-950/90 text-zinc-300 hover:border-sky-400/50 hover:text-sky-200'
              }`}
            >
              {host ? (
                <img
                  src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`}
                  alt=""
                  className="h-3.5 w-3.5 shrink-0 rounded-sm"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <Globe className="h-3 w-3 text-sky-400" />
              )}
              <span>{bm.title}</span>
            </button>
          );
        })}
      </div>

      {/* Floating Find in Page Mini Search Bar (Ctrl+F) */}
      {findOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-[94px] right-3 z-[60] flex items-center gap-1.5 rounded-xl border border-white/18 bg-[#182030]/96 px-2.5 py-1.5 text-xs shadow-2xl backdrop-blur-md"
        >
          <Search className="h-3.5 w-3.5 text-sky-400" />
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find in page..."
            className="w-40 bg-transparent text-xs text-white placeholder:text-zinc-400 focus:outline-none"
          />
          {findQuery.trim() && (
            <span className="font-mono text-[10.5px] text-sky-300 tabular-nums">
              {findMatchesCount} {findMatchesCount === 1 ? 'match' : 'matches'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setFindOpen(false);
              setFindQuery('');
            }}
            aria-label="Close Find in Page"
            className="inline-flex h-6 w-6 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Chrome Internal Toast Feedback */}
      {chromeToast && (
        <div className="pointer-events-none absolute right-3 bottom-3 z-[64] rounded-lg border border-sky-400/35 bg-[#101827]/95 px-3 py-1.5 text-[11px] font-medium text-sky-100 shadow-xl backdrop-blur-md">
          {chromeToast}
        </div>
      )}

      {/* MAIN IN-APP VIEWPORT */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isSearchPage ? (
          /* IN-APP LIVE WEB SEARCH RESULTS (omniflow://search?q=...) */
          <div className="h-full overflow-y-auto bg-[#0a0f1c] p-4 sm:p-5">
            <div className="mx-auto max-w-3xl space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!searchBoxDraft.trim()) return;
                  navigateInApp(searchBoxDraft);
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-sky-400" />
                  <input
                    type="text"
                    value={searchBoxDraft}
                    onChange={(e) => setSearchBoxDraft(e.target.value)}
                    placeholder="Search the web inside OmniFlow..."
                    className="min-h-[40px] w-full rounded-full border border-white/15 bg-[#11192b] pr-4 pl-10 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-full bg-[#0078d4] px-4 text-xs font-semibold text-white hover:bg-[#1988dd]"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Search In-App</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5 text-[11px]">
                <div className="flex items-center gap-2 text-zinc-300">
                  <span>
                    In-App Results for{' '}
                    <strong className="text-white">&ldquo;{activeSearchQuery}&rdquo;</strong>
                  </span>
                  {searchEngineLabel && (
                    <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-300">
                      {searchEngineLabel}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openCurrentInExternalChrome(
                      `https://www.google.com/search?q=${encodeURIComponent(activeSearchQuery)}`,
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300 hover:underline"
                >
                  <span>Open in External Chrome</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {searchLoading ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#11192b]/80 py-14 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
                  <p className="mt-3 text-xs font-medium text-zinc-200">
                    Fetching live results for &ldquo;{activeSearchQuery}&rdquo;...
                  </p>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#11192b]/70 p-6 text-center">
                  <p className="text-xs text-zinc-300">
                    No instant results returned for &ldquo;{activeSearchQuery}&rdquo;. Try refining
                    your query, opening Wikipedia directly, or launching External Chrome.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigateInApp(
                          `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(activeSearchQuery)}`,
                          `Wikipedia: ${activeSearchQuery}`,
                        )
                      }
                      className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span>Search on Wikipedia In-App</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openCurrentInExternalChrome(
                          `https://www.google.com/search?q=${encodeURIComponent(activeSearchQuery)}`,
                        )
                      }
                      className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-xs font-semibold text-white hover:bg-[#1988dd]"
                    >
                      <span>Open in External Chrome</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {searchResults.map((res, idx) => {
                    const host = extractDomainHost(res.url);
                    const usesReader = shouldDefaultToVisualReader(res.url);
                    const isYtVideo = Boolean(extractYouTubeVideoId(res.url));
                    return (
                      <div
                        key={`${res.url}_${idx}`}
                        className="group rounded-xl border border-white/10 bg-[#11192b]/85 p-3.5 transition-colors hover:border-sky-400/50 hover:bg-[#141f35]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigateInApp(res.url, res.title)}
                            className="min-w-0 flex-1 touch-manipulation text-left"
                          >
                            <div className="flex items-center gap-2 text-[10.5px] text-zinc-400">
                              {host && (
                                <img
                                  src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`}
                                  alt=""
                                  className="h-3.5 w-3.5 shrink-0 rounded-sm"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              )}
                              <span className="truncate font-mono">{host || res.url}</span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                                  isYtVideo
                                    ? 'bg-rose-500/15 text-rose-300'
                                    : usesReader
                                      ? 'bg-sky-500/15 text-sky-300'
                                      : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {isYtVideo
                                  ? 'YouTube Embed'
                                  : usesReader
                                    ? 'Visual Reader'
                                    : '1366×768 Frame'}
                              </span>
                            </div>
                            <div className="mt-1 text-sm font-semibold text-sky-300 group-hover:text-sky-200 group-hover:underline">
                              {res.title}
                            </div>
                            {res.snippet && (
                              <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-zinc-300">
                                {res.snippet}
                              </p>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openCurrentInExternalChrome(res.url)}
                            title="Open this result in External Chrome ↗"
                            aria-label="Open externally"
                            className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 hover:border-sky-400/50 hover:text-sky-200"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : isYouTubeHub ? (
          /* IN-APP YOUTUBE PLAYER HUB (No Gray Frame Error on youtube.com Homepage) */
          <div className="h-full overflow-y-auto bg-[#0b0f18] p-4 sm:p-6">
            <div className="mx-auto max-w-2xl space-y-5">
              <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-950/35 via-[#131926] to-[#0f1523] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-white">YouTube In-App Player</h2>
                      <p className="text-[11px] text-zinc-400">
                        Paste any YouTube video link or search videos — plays directly inside OmniFlow via{' '}
                        <code className="text-rose-300">youtube-nocookie.com</code> (zero Error 153).
                      </p>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = ytInput.trim();
                    if (!val) return;
                    if (extractYouTubeVideoId(val)) {
                      navigateInApp(val, 'YouTube Video', 'frame');
                    } else if (/^[a-zA-Z0-9_-]{11}$/.test(val)) {
                      navigateInApp(`https://www.youtube.com/watch?v=${val}`, 'YouTube Video', 'frame');
                    } else {
                      navigateInApp(`youtube ${val}`);
                    }
                    setYtInput('');
                  }}
                  className="mt-4 flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={ytInput}
                    onChange={(e) => setYtInput(e.target.value)}
                    placeholder="Paste YouTube URL (watch?v=... / youtu.be/...) or search videos..."
                    className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 text-xs text-white placeholder:text-zinc-500 focus:border-rose-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Play / Search</span>
                  </button>
                </form>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setActiveTabRenderMode('reader')}
                    className="inline-flex min-h-[30px] touch-manipulation items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-zinc-200 hover:bg-white/10"
                  >
                    <BookOpen className="h-3 w-3 text-sky-400" />
                    <span>Open Visual Reader</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCurrentInExternalChrome('https://www.youtube.com')}
                    className="inline-flex min-h-[30px] touch-manipulation items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2.5 text-sky-200 hover:bg-sky-500/25"
                  >
                    <span>Open in External Chrome</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : isWebPage ? (
          /* SMART 2-MODE RENDERING: DIRECT 1366×768 DESKTOP FRAME vs STYLED VISUAL READER */
          effectiveRenderMode === 'frame' ? (
            <DesktopViewportFrame
              url={activeTab.url}
              desktopMode={desktopView}
              zoomPercent={zoomPercent}
              reloadNonce={reloadNonce}
              onSwitchToReader={() => setActiveTabRenderMode('reader')}
              onOpenExternal={() => openCurrentInExternalChrome()}
            />
          ) : (
            <VisualReaderView
              url={activeTab.url}
              reloadNonce={reloadNonce}
              zoomPercent={zoomPercent}
              findQuery={findOpen ? findQuery : ''}
              onNavigateInApp={(nextUrl, title) => navigateInApp(nextUrl, title)}
              onSearchInApp={(q) => navigateInApp(q)}
              onSwitchToFrame={() => setActiveTabRenderMode('frame')}
              onOpenExternal={() => openCurrentInExternalChrome()}
              onTitleResolved={updateActiveTabTitle}
              onPlainTextLoaded={setReaderPlainText}
            />
          )
        ) : isHistoryPage ? (
          /* INTERACTIVE HISTORY PANEL (omniflow://history) */
          <div className="h-full overflow-y-auto bg-zinc-950 p-4 sm:p-5">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-base font-semibold text-white">
                    <Clock className="h-4.5 w-4.5 text-sky-400" />
                    <span>Browsing History</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    Click any link to reopen inside OmniFlow Desktop Chrome · Incognito visits are never saved.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={profile.browserHistory.length === 0}
                  onClick={() => {
                    onUpdateProfile((prev) => ({ ...prev, browserHistory: [] }));
                    showChromeToast('All browsing history cleared');
                  }}
                  className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear All History</span>
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Filter visited URLs or page titles..."
                  className="min-h-[38px] w-full rounded-xl border border-zinc-800 bg-zinc-900 pr-3 pl-9 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              {filteredHistoryEntries.length === 0 ? (
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center text-xs text-zinc-400">
                  {profile.browserHistory.length === 0
                    ? 'Your browsing history is clean. Visited websites will appear here.'
                    : 'No history entries match your filter.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredHistoryEntries.map((entry) => {
                    const host = extractDomainHost(entry.url);
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 hover:border-sky-400/40"
                      >
                        <button
                          type="button"
                          onClick={() => navigateInApp(entry.url, entry.title)}
                          className="flex min-w-0 flex-1 touch-manipulation items-center gap-2.5 text-left"
                        >
                          {host ? (
                            <img
                              src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}`}
                              alt=""
                              className="h-4 w-4 shrink-0 rounded-sm bg-zinc-800"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <Globe className="h-4 w-4 shrink-0 text-sky-400" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-zinc-100 hover:text-sky-300">
                              {entry.title}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10.5px] text-zinc-400">
                              {entry.url}
                            </div>
                          </div>
                        </button>
                        <span className="hidden shrink-0 font-mono text-[10px] text-zinc-500 tabular-nums sm:inline">
                          {new Date(entry.visitedAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProfile((prev) => ({
                              ...prev,
                              browserHistory: prev.browserHistory.filter((h) => h.id !== entry.id),
                            }))
                          }
                          title="Delete history entry"
                          aria-label="Delete history item"
                          className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : isDownloadsPage ? (
          /* DOWNLOADS PANEL (omniflow://downloads) */
          <div className="h-full overflow-y-auto bg-zinc-950 p-4 sm:p-5">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-base font-semibold text-white">
                    <Download className="h-4.5 w-4.5 text-emerald-400" />
                    <span>Downloads</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    Synced with <strong className="font-mono text-zinc-200">C:/Downloads</strong> for{' '}
                    <strong className="font-mono text-emerald-300">{profile.username}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenThisPcDownloads?.()}
                  className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-xs font-semibold text-white hover:bg-[#1988dd]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Open in This PC</span>
                </button>
              </div>

              {downloadedFiles.length === 0 ? (
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-8 text-center text-xs text-zinc-400">
                  No files in C:/Downloads yet. Upload or save files inside This PC to view them here.
                </div>
              ) : (
                <div className="space-y-2">
                  {downloadedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <FileText className="h-5 w-5 shrink-0 text-sky-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-100">
                            {file.name}
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] text-zinc-400 tabular-nums">
                            {(file.content?.length ?? file.sizeBytes ?? 0).toLocaleString()} bytes ·{' '}
                            {new Date(file.updatedAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenThisPcDownloads?.()}
                          className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Open in This PC</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerFileDownload(file.name, file.content || '')}
                          title="Export file to device"
                          className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : isBookmarksPage ? (
          /* BOOKMARKS MANAGER PANEL (omniflow://bookmarks) */
          <div className="h-full overflow-y-auto bg-zinc-950 p-4 sm:p-5">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2 text-base font-semibold text-white">
                  <Bookmark className="h-4.5 w-4.5 text-amber-400" />
                  <span>Bookmarks Manager</span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Add, edit, reorder, or open bookmarks directly inside OmniFlow for {profile.username}.
                </p>
              </div>

              <form
                onSubmit={handleAddBookmarkFromManager}
                className="grid gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 sm:grid-cols-[1fr_1.4fr_auto]"
              >
                <input
                  type="text"
                  value={newBmTitle}
                  onChange={(e) => setNewBmTitle(e.target.value)}
                  placeholder="Title (e.g. PanditJiOnline)"
                  className="min-h-[36px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={newBmUrl}
                  onChange={(e) => setNewBmUrl(e.target.value)}
                  placeholder="https://www.panditjionline.online"
                  className="min-h-[36px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] touch-manipulation items-center justify-center gap-1 rounded-lg bg-[#0078d4] px-3.5 text-xs font-semibold text-white hover:bg-[#1988dd]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>

              <div className="space-y-2">
                {profile.bookmarks.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-6 text-center text-xs text-zinc-400">
                    No bookmarks pinned yet. Add your favorite sites above.
                  </div>
                ) : (
                  profile.bookmarks.map((bm, idx) => (
                    <div
                      key={bm.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5"
                    >
                      {editingBmId === bm.id ? (
                        <form
                          onSubmit={handleSaveEditBookmark}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editBmTitle}
                            onChange={(e) => setEditBmTitle(e.target.value)}
                            className="min-h-[34px] flex-1 rounded-lg border border-sky-400 bg-zinc-950 px-2.5 text-xs text-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={editBmUrl}
                            onChange={(e) => setEditBmUrl(e.target.value)}
                            className="min-h-[34px] flex-[1.4] rounded-lg border border-sky-400 bg-zinc-950 px-2.5 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="min-h-[34px] touch-manipulation rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBmId(null)}
                            className="min-h-[34px] touch-manipulation rounded-lg bg-zinc-800 px-2.5 text-xs text-zinc-300"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigateInApp(bm.url, bm.title)}
                            className="min-w-0 flex-1 touch-manipulation text-left"
                          >
                            <div className="truncate text-xs font-semibold text-zinc-100 hover:text-sky-300">
                              {bm.title}
                            </div>
                            <div className="truncate font-mono text-[10.5px] text-zinc-400">
                              {bm.url}
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveBookmark(idx, -1)}
                              title="Move Up"
                              className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === profile.bookmarks.length - 1}
                              onClick={() => handleMoveBookmark(idx, 1)}
                              title="Move Down"
                              className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBmId(bm.id);
                                setEditBmTitle(bm.title);
                                setEditBmUrl(bm.url);
                              }}
                              title="Edit Bookmark"
                              className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProfile((prev) => ({
                                  ...prev,
                                  bookmarks: prev.bookmarks.filter((item) => item.id !== bm.id),
                                }))
                              }
                              title="Delete Bookmark"
                              className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          /* START PORTAL (omniflow://home) — 100% IN-APP BY DEFAULT */
          <div
            className={`h-full overflow-y-auto p-4 sm:p-5 ${
              isIncognito
                ? 'bg-[#202124]'
                : 'bg-gradient-to-b from-[#0b1322] via-zinc-950 to-zinc-950'
            }`}
          >
            <div className="mx-auto max-w-3xl space-y-5">
              {/* Header & In-App Search / URL Bar */}
              <div className="pt-1 text-center">
                {isIncognito ? (
                  <>
                    <div className="mx-auto mb-2.5 flex h-14 w-14 items-center justify-center rounded-full border border-[#5f6368] bg-[#292a2d] text-zinc-100">
                      <IncognitoBadgeSvg className="h-8 w-8" />
                    </div>
                    <h2 className="text-lg font-semibold text-white">Incognito Desktop Browser</h2>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-400">
                      Browse inside OmniFlow privately without saving visits to{' '}
                      <strong className="text-zinc-200">{profile.username}&apos;s</strong> History.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-2 text-lg font-semibold text-white">
                      <Globe className="h-5 w-5 text-[#60cdff]" />
                      <span>OmniFlow Desktop Chrome</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      Smart In-App Browsing: 1366×768 Direct Desktop Frame + Styled Visual Reader — stays inside OmniFlow by default.
                    </p>
                  </>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!portalQuery.trim()) return;
                    navigateInApp(portalQuery);
                    setPortalQuery('');
                  }}
                  className="mt-4 flex flex-col gap-2 sm:flex-row"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-sky-400" />
                    <input
                      type="text"
                      value={portalQuery}
                      onChange={(e) => setPortalQuery(e.target.value)}
                      placeholder={
                        isIncognito
                          ? 'Search privately in-app or enter any URL...'
                          : 'Search the web in-app or type any URL (e.g. panditjionline.online)...'
                      }
                      className={`min-h-[44px] w-full rounded-full border pr-4 pl-10 text-xs text-white placeholder:text-zinc-500 focus:outline-none ${
                        isIncognito
                          ? 'border-[#5f6368] bg-[#292a2d] focus:border-zinc-300'
                          : 'border-white/15 bg-zinc-900/90 focus:border-[#60cdff]'
                      }`}
                    />
                  </div>
                  <button
                    type="submit"
                    className={`inline-flex min-h-[44px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-full px-5 text-xs font-semibold text-white ${
                      isIncognito
                        ? 'bg-[#3c4043] hover:bg-[#4e5257]'
                        : 'bg-[#0078d4] hover:bg-[#1988dd]'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Browse In-App</span>
                  </button>
                </form>
              </div>

              {/* Quick Bookmark Cards (All Open Inside OmniFlow Desktop Chrome) */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Quick Bookmarks
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateInApp(CHROME_BOOKMARKS_URL)}
                    className="touch-manipulation font-mono text-[10px] text-sky-400 hover:underline"
                  >
                    Manage Bookmarks
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                  {mergedPortalBookmarks.map((bm) => {
                    const host = extractDomainHost(bm.url);
                    return (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => navigateInApp(bm.url, bm.title)}
                        className={`group flex touch-manipulation flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors ${
                          isIncognito
                            ? 'border-[#3c4043] bg-[#292a2d] hover:border-zinc-400'
                            : 'border-zinc-800 bg-zinc-900/65 hover:border-[#60cdff]/55 hover:bg-zinc-900'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg border text-xs font-bold ${bm.badgeColor}`}
                          >
                            {host ? (
                              <img
                                src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}`}
                                alt={bm.title}
                                className="h-4 w-4 rounded-sm"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              bm.title.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <span className="text-[9px] font-medium text-zinc-500 group-hover:text-sky-300">
                            {bm.modeLabel === 'Visual Reader' ? 'Reader' : 'Frame'}
                          </span>
                        </div>
                        <span className="max-w-full truncate text-xs font-semibold text-zinc-100">
                          {bm.title}
                        </span>
                        <span className="max-w-full truncate text-[10px] text-zinc-400">
                          {bm.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent History + Live Tech & Web Headlines */}
              <div className="grid gap-3 md:grid-cols-2">
                <div
                  className={`rounded-xl border p-3.5 ${
                    isIncognito
                      ? 'border-[#3c4043] bg-[#292a2d]'
                      : 'border-zinc-800 bg-zinc-900/55'
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Recent History
                    </span>
                    <button
                      type="button"
                      onClick={() => navigateInApp(CHROME_HISTORY_URL)}
                      className="touch-manipulation text-[10.5px] text-sky-400 hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  {isIncognito ? (
                    <div className="rounded-lg border border-white/8 bg-black/25 p-3 text-[11px] text-zinc-400">
                      Incognito active — visits opened in this tab are not recorded.
                    </div>
                  ) : profile.browserHistory.length === 0 ? (
                    <div className="rounded-lg border border-white/8 bg-black/25 p-3 text-[11px] text-zinc-400">
                      No recent visits yet. Search or tap any bookmark above to browse inside OmniFlow.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {profile.browserHistory.slice(0, 5).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateInApp(item.url, item.title)}
                          className="flex w-full touch-manipulation items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/25 px-2.5 py-2 text-left transition-colors hover:border-[#60cdff]/50"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[11.5px] font-medium text-zinc-200">
                              {item.title}
                            </div>
                            <div className="truncate font-mono text-[10px] text-zinc-500">
                              {extractDomainHost(item.url) || item.url}
                            </div>
                          </div>
                          <Globe className="h-3 w-3 shrink-0 text-sky-400/70" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className={`rounded-xl border p-3.5 ${
                    isIncognito
                      ? 'border-[#3c4043] bg-[#292a2d]'
                      : 'border-zinc-800 bg-zinc-900/55'
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                      Live Tech &amp; Web News
                    </span>
                    {headlinesLoading && (
                      <span className="text-[10px] text-zinc-500">Updating...</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {liveHeadlines.length === 0 && !headlinesLoading ? (
                      <div className="rounded-lg border border-white/8 bg-black/25 p-3 text-[11px] text-zinc-400">
                        Headlines unavailable offline.
                      </div>
                    ) : (
                      liveHeadlines.map((hl) => (
                        <button
                          key={hl.id}
                          type="button"
                          onClick={() => navigateInApp(hl.url, hl.title)}
                          className="flex w-full touch-manipulation items-start justify-between gap-2 rounded-lg border border-white/8 bg-black/25 px-2.5 py-2 text-left transition-colors hover:border-[#60cdff]/50"
                        >
                          <span className="min-w-0 flex-1 text-[11.5px] font-medium leading-snug text-zinc-200">
                            {hl.title}
                          </span>
                          <BookOpen className="mt-0.5 h-3 w-3 shrink-0 text-sky-400/75" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
