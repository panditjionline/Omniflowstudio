import {
  AlertTriangle,
  Archive,
  BatteryCharging,
  ChevronRight,
  Clipboard,
  Cloud,
  Columns2,
  Copy,
  Cpu,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  Hand,
  Info,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Power,
  Search,
  Settings,
  Sparkles,
  Square,
  Store,
  Terminal,
  Trash2,
  Volume2,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import {
  FormEvent,
  forwardRef,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BrowserStorageHealth,
  cleanTempCacheInProfile,
  CloudPcProfile,
  downloadIsolatedProfileBackupZip,
  estimateBrowserStorageHealth,
  getOrCreateInstantBootProfile,
  InstalledDesktopApp,
  loadIsolatedProfileFromIdbFallback,
  saveIsolatedWindowsProfile,
  setActiveSessionUsername,
  WIN_WALLPAPERS,
  WinAppId,
  WindowsProfileData,
  WinFsNode,
} from '../services/windowsProfileStore';
import { VirtualFile } from '../types/studio';
import { AppStoreApp } from './pc/AppStoreApp';
import { BrowserX86Handle, BrowserX86PcView } from './pc/BrowserX86PcView';
import { CloudPcView } from './pc/CloudPcView';
import {
  CloudConnectionUpdate,
  CloudSessionWindow,
  CloudSessionWindowState,
  postOmniBridgeMessage,
} from './pc/CloudSessionWindow';
import { MediaPdfViewerApp } from './pc/MediaPdfViewerApp';
import { VirtualMousePad } from './pc/VirtualMousePad';
import {
  CalculatorApp,
  ChromeBrowserApp,
  ChromeBrowserHandle,
  NotepadApp,
  NotepadDocument,
  PowerShellApp,
  RecycleBinApp,
  TaskManagerApp,
  ThisPcApp,
  WindowsSettingsApp,
} from './pc/WindowsDesktopApps';
import { WindowsAppIcon, WindowsStartLogo } from './pc/WindowsFluentIcons';
import { WindowsLockScreen } from './pc/WindowsLockScreen';
import {
  dispatchHardwareKeyToFocusedElement,
  HardwareKeyPayload,
  WindowsOskKeyboard,
} from './pc/WindowsOskKeyboard';
import { QuickHelpButton } from './QuickHelpButton';

type PcEngineMode = 'instant_windows' | 'cloud_pc' | 'browser_x86';

interface WinWindowState {
  id: WinAppId;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minimized: boolean;
  maximized: boolean;
  zIndex: number;
}

export interface PcWorkstationHandle {
  handleBackPress: () => boolean;
}

interface PcWorkstationViewProps {
  workspaceFiles: VirtualFile[];
  onUpdateWorkspaceFile: (path: string, content: string) => void;
  onCreateWorkspaceFile: (path: string, content?: string) => void;
  onRenameWorkspaceFile: (oldPath: string, newPath: string) => void;
  onDeleteWorkspaceFile: (path: string) => void;
  theaterMode: boolean;
  onToggleTheaterMode: (next: boolean) => void;
  onPushNavHistory?: () => void;
}

const APP_CATALOG: Array<{
  id: WinAppId;
  title: string;
  shortTitle: string;
  defaultW: number;
  defaultH: number;
}> = [
  { id: 'this_pc', title: 'This PC — File Explorer', shortTitle: 'This PC', defaultW: 740, defaultH: 470 },
  { id: 'chrome', title: 'Desktop Chrome', shortTitle: 'Chrome', defaultW: 790, defaultH: 500 },
  { id: 'app_store', title: 'App Store — Software Center', shortTitle: 'App Store', defaultW: 780, defaultH: 510 },
  { id: 'terminal', title: 'Terminal (Linux · Python · JS)', shortTitle: 'Terminal', defaultW: 700, defaultH: 450 },
  { id: 'notepad', title: 'Code & Text Editor', shortTitle: 'Editor', defaultW: 680, defaultH: 450 },
  { id: 'media_viewer', title: 'Media & PDF Viewer', shortTitle: 'Media / PDF', defaultW: 740, defaultH: 480 },
  { id: 'calculator', title: 'Calculator', shortTitle: 'Calculator', defaultW: 320, defaultH: 430 },
  { id: 'task_manager', title: 'Task Manager', shortTitle: 'Task Mgr', defaultW: 560, defaultH: 410 },
  { id: 'settings', title: 'Settings', shortTitle: 'Settings', defaultW: 620, defaultH: 480 },
  { id: 'recycle_bin', title: 'Recycle Bin', shortTitle: 'Recycle Bin', defaultW: 520, defaultH: 370 },
];

const PINNED_TASKBAR_APPS: WinAppId[] = ['this_pc', 'chrome', 'app_store', 'terminal', 'notepad', 'media_viewer'];

export const PcWorkstationView = forwardRef<PcWorkstationHandle, PcWorkstationViewProps>(
  function PcWorkstationView(
    {
      workspaceFiles,
      onUpdateWorkspaceFile,
      onCreateWorkspaceFile,
      onRenameWorkspaceFile,
      onDeleteWorkspaceFile,
      theaterMode,
      onToggleTheaterMode,
      onPushNavHistory,
    },
    ref,
  ) {
    // Zero-login instant boot directly into a persistent browser-native Desktop OS
    const [profile, setProfile] = useState<WindowsProfileData | null>(() =>
      getOrCreateInstantBootProfile(),
    );

    const [engineMode, setEngineMode] = useState<PcEngineMode>('instant_windows');
    const [advancedMenuOpen, setAdvancedMenuOpen] = useState(false);
    const [oskVisible, setOskVisible] = useState(false);
    const [mousePadVisible, setMousePadVisible] = useState(false);
    const [startMenuOpen, setStartMenuOpen] = useState(false);
    const [startSearch, setStartSearch] = useState('');
    const [nowDate, setNowDate] = useState(() => new Date());
    const [batteryPct, setBatteryPct] = useState<number>(100);
    const [thisPcTargetLocation, setThisPcTargetLocation] = useState<{
      path: string;
      nonce: number;
    } | null>(null);
    const [mediaViewerNodeId, setMediaViewerNodeId] = useState<string | null>(null);
    const [terminalRunRequest, setTerminalRunRequest] = useState<{
      fileName: string;
      content: string;
      nonce: number;
    } | null>(null);

  // Isolated browser storage quota guard
  const [storageHealth, setStorageHealth] = useState<BrowserStorageHealth | null>(null);

  // Open desktop windows & simultaneous movable Cloud PC windows (shared z-order)
  const [windows, setWindows] = useState<WinWindowState[]>([]);
  const [activeWinId, setActiveWinId] = useState<WinAppId | null>(null);
  const [cloudWindows, setCloudWindows] = useState<CloudSessionWindowState[]>([]);
  const [activeCloudWinId, setActiveCloudWinId] = useState<string | null>(null);
  const [selectedDesktopApp, setSelectedDesktopApp] = useState<string | null>(null);
  const [desktopIconLabels, setDesktopIconLabels] = useState<Partial<Record<WinAppId, string>>>({});
  const [desktopClipboard, setDesktopClipboard] = useState<string | null>(null);
  const zCounterRef = useRef(20);

  // Active Notepad document
  const [notepadDoc, setNotepadDoc] = useState<NotepadDocument>({
    source: 'profile',
    idOrPath: 'draft_welcome',
    name: 'notes.txt',
    content: '',
  });
  const [notepadSaveNonce, setNotepadSaveNonce] = useState(0);

  // Touch-Deck injected text & Virtual Cursor state
  const [injectedText, setInjectedText] = useState<{ target: WinAppId | null; text: string }>({
    target: null,
    text: '',
  });
  const [virtualCursor, setVirtualCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 180,
    y: 160,
    visible: false,
  });

  // Desktop Long-Press Ripple + Context Menu + Properties + Win+R Run Dialog + 3-Step Guide
  const [desktopRipple, setDesktopRipple] = useState<{ x: number; y: number; id: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    appId?: WinAppId;
    installedAppId?: string;
  } | null>(null);
  const [desktopPropertiesApp, setDesktopPropertiesApp] = useState<WinAppId | null>(null);
  const [renamingDesktopApp, setRenamingDesktopApp] = useState<WinAppId | null>(null);
  const [renameDesktopDraft, setRenameDesktopDraft] = useState('');
  const [runDialogOpen, setRunDialogOpen] = useState(false);
  const [runCommandText, setRunCommandText] = useState('notepad');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const startSearchRef = useRef<HTMLInputElement>(null);
  const x86Ref = useRef<BrowserX86Handle>(null);
  const chromeRef = useRef<ChromeBrowserHandle>(null);
  const desktopLongPressRef = useRef<number | null>(null);
  const desktopLongPressFiredRef = useRef(false);
  const desktopLastTapRef = useRef<{ appId: string | null; time: number }>({
    appId: null,
    time: 0,
  });
  const dragWinRef = useRef<{
    id: WinAppId;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const dragCloudWinRef = useRef<{
    windowId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const cloudIframeMapRef = useRef<Map<string, HTMLIFrameElement>>(new Map());
  const cloudMousePosRef = useRef<{ x: number; y: number }>({ x: 640, y: 360 });
  const virtualCursorRef = useRef(virtualCursor);
  useEffect(() => {
    virtualCursorRef.current = virtualCursor;
  }, [virtualCursor]);

  // Live 2-line Time & Date clock
  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Optional browser Battery Status API for System Tray
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number }>;
    };
    if (!nav.getBattery) return;
    let active = true;
    void nav
      .getBattery()
      .then((bat) => {
        if (active && typeof bat.level === 'number') {
          setBatteryPct(Math.round(bat.level * 100));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Auto-exit theater mode on unmount for clean navigation safety
  useEffect(() => {
    return () => {
      onToggleTheaterMode(false);
    };
  }, [onToggleTheaterMode]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const updateProfile = useCallback(
    (updater: (prev: WindowsProfileData) => WindowsProfileData) => {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        saveIsolatedWindowsProfile(next);
        return next;
      });
    },
    [],
  );

  // Refresh storage quota health
  const refreshStorageHealth = useCallback(() => {
    void estimateBrowserStorageHealth().then(setStorageHealth);
  }, []);

  useEffect(() => {
    if (!profile) return;
    refreshStorageHealth();
  }, [profile, profile?.files.length, profile?.recycleBin.length, refreshStorageHealth]);

  // Hydrate IndexedDB fallback on first mount if localStorage had fewer files
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    void loadIsolatedProfileFromIdbFallback(profile.username).then((idbProfile) => {
      if (cancelled || !idbProfile) return;
      if (idbProfile.files.length > profile.files.length) {
        setProfile(idbProfile);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-pop 6-row OSK when focusing text fields inside the workstation (if enabled)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !profile?.autoPopOsk) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        setOskVisible(true);
      }
    };
    stage.addEventListener('focusin', onFocusIn);
    return () => stage.removeEventListener('focusin', onFocusIn);
  }, [profile?.autoPopOsk]);

  const handleUnlock = (unlockedProfile: WindowsProfileData) => {
    setActiveSessionUsername(unlockedProfile.username);
    setProfile(unlockedProfile);
    setWindows([]);
    setActiveWinId(null);
    setCloudWindows([]);
    setActiveCloudWinId(null);
    setStartMenuOpen(false);
    setAdvancedMenuOpen(false);
    const welcomeFile = unlockedProfile.files.find((f) => f.name === 'Welcome.txt');
    if (welcomeFile) {
      setNotepadDoc({
        source: 'profile',
        idOrPath: welcomeFile.id,
        name: welcomeFile.name,
        content: welcomeFile.content || '',
      });
    }
  };

  const handleLockPc = () => {
    setActiveSessionUsername(null);
    setProfile(null);
    setWindows([]);
    setActiveWinId(null);
    setCloudWindows([]);
    setActiveCloudWinId(null);
    setStartMenuOpen(false);
    setOskVisible(false);
    setMousePadVisible(false);
    setVirtualCursor((c) => ({ ...c, visible: false }));
    onToggleTheaterMode(false);
  };

  const toggleOsk = useCallback(
    (force?: boolean) => {
      setOskVisible((prev) => {
        const next = typeof force === 'boolean' ? force : !prev;
        if (next && !prev) onPushNavHistory?.();
        return next;
      });
    },
    [onPushNavHistory],
  );

  const toggleMousePad = useCallback(
    (force?: boolean) => {
      setMousePadVisible((prev) => {
        const next = typeof force === 'boolean' ? force : !prev;
        if (next && !prev) {
          onPushNavHistory?.();
          const stageRect = stageRef.current?.getBoundingClientRect();
          const stageW = stageRect?.width || 380;
          const stageH = stageRect?.height || 520;
          const initialPos = {
            x: Math.round(stageW * 0.48),
            y: Math.round(stageH * 0.42),
            visible: true,
          };
          virtualCursorRef.current = initialPos;
          setVirtualCursor(initialPos);
        } else if (!next) {
          const hiddenPos = { ...virtualCursorRef.current, visible: false };
          virtualCursorRef.current = hiddenPos;
          setVirtualCursor(hiddenPos);
        }
        return next;
      });
    },
    [onPushNavHistory],
  );

  const toggleStartMenu = useCallback(
    (force?: boolean) => {
      setStartMenuOpen((prev) => {
        const next = typeof force === 'boolean' ? force : !prev;
        if (next && !prev) onPushNavHistory?.();
        return next;
      });
    },
    [onPushNavHistory],
  );

  const openApp = useCallback(
    (appId: WinAppId) => {
      setStartMenuOpen(false);
      setContextMenu(null);
      const meta = APP_CATALOG.find((a) => a.id === appId);
      if (!meta) return;

      onPushNavHistory?.();
      zCounterRef.current += 1;
      const nextZ = zCounterRef.current;

      setWindows((prev) => {
        const existing = prev.find((w) => w.id === appId);
        if (existing) {
          return prev.map((w) =>
            w.id === appId ? { ...w, minimized: false, zIndex: nextZ } : w,
          );
        }
        const stageW = stageRef.current?.clientWidth || 380;
        const stageH = stageRef.current?.clientHeight || 520;
        const isCompact = stageW < 640;
        const offset = (prev.length % 5) * 24;
        return [
          ...prev,
          {
            id: appId,
            title: meta.title,
            x: isCompact ? 0 : Math.min(Math.max(18, 56 + offset), Math.max(18, stageW - meta.defaultW - 18)),
            y: isCompact ? 0 : Math.min(Math.max(14, 28 + offset), Math.max(14, stageH - meta.defaultH - 70)),
            w: Math.min(meta.defaultW, stageW - 24),
            h: Math.min(meta.defaultH, stageH - 76),
            minimized: false,
            maximized: isCompact,
            zIndex: nextZ,
          },
        ];
      });
      setActiveWinId(appId);
      setActiveCloudWinId(null);
    },
    [onPushNavHistory],
  );

  const focusWindow = useCallback(
    (appId: WinAppId) => {
      if (activeWinId !== appId) {
        onPushNavHistory?.();
      }
      zCounterRef.current += 1;
      const nextZ = zCounterRef.current;
      setWindows((prev) =>
        prev.map((w) => (w.id === appId ? { ...w, minimized: false, zIndex: nextZ } : w)),
      );
      setActiveWinId(appId);
      setActiveCloudWinId(null);
    },
    [activeWinId, onPushNavHistory],
  );

  const closeWindow = useCallback((appId: WinAppId) => {
    setWindows((prev) => prev.filter((w) => w.id !== appId));
    setActiveWinId((curr) => (curr === appId ? null : curr));
  }, []);

  // Multi-Server Simultaneous Movable Cloud PC Windows
  const handleLaunchCloudServerWindow = useCallback(
    (server: CloudPcProfile) => {
      const cleanUrl = server.url.trim();
      if (!cleanUrl) {
        showToast('Enter a valid Cloud PC URL before connecting');
        return;
      }
      setEngineMode('instant_windows');
      setAdvancedMenuOpen(false);
      setStartMenuOpen(false);
      setContextMenu(null);
      onPushNavHistory?.();

      zCounterRef.current += 1;
      const nextZ = zCounterRef.current;
      const winId = `cloudWin_${server.id}`;

      setCloudWindows((prev) => {
        const existing = prev.find((w) => w.serverId === server.id);
        if (existing) {
          return prev.map((w) =>
            w.serverId === server.id
              ? {
                  ...w,
                  name: server.name,
                  url: cleanUrl,
                  password: server.password || '',
                  endpointPreset:
                    server.endpointPreset ||
                    (/\/omni\.html/i.test(cleanUrl) ? 'omni_bridge' : 'standard_novnc'),
                  resolutionWidth: server.resolutionWidth || 1280,
                  resolutionHeight: server.resolutionHeight || 720,
                  providerTag: server.providerTag,
                  autoScale: server.autoScale,
                  minimized: false,
                  zIndex: nextZ,
                }
              : w,
          );
        }
        const stageW = stageRef.current?.clientWidth || 820;
        const stageH = stageRef.current?.clientHeight || 560;
        const isCompact = stageW < 640;
        const offset = (prev.length % 5) * 28;
        const defaultW = Math.min(720, Math.max(320, stageW - 44));
        const defaultH = Math.min(480, Math.max(280, stageH - 84));
        return [
          ...prev,
          {
            windowId: winId,
            serverId: server.id,
            name: server.name,
            url: cleanUrl,
            password: server.password || '',
            endpointPreset:
              server.endpointPreset ||
              (/\/omni\.html/i.test(cleanUrl) ? 'omni_bridge' : 'standard_novnc'),
            resolutionWidth: server.resolutionWidth || 1280,
            resolutionHeight: server.resolutionHeight || 720,
            providerTag: server.providerTag,
            autoScale: server.autoScale,
            x: isCompact ? 0 : Math.min(Math.max(16, 40 + offset), Math.max(16, stageW - defaultW - 16)),
            y: isCompact ? 0 : Math.min(Math.max(12, 22 + offset), Math.max(12, stageH - defaultH - 64)),
            w: defaultW,
            h: defaultH,
            minimized: false,
            maximized: isCompact,
            zIndex: nextZ,
          },
        ];
      });

      setActiveCloudWinId(winId);
      setActiveWinId(null);
      showToast(`Connected "${server.name}" in movable desktop window`);
    },
    [onPushNavHistory, showToast],
  );

  const handleFocusCloudWindow = useCallback(
    (windowId: string) => {
      setEngineMode('instant_windows');
      setAdvancedMenuOpen(false);
      zCounterRef.current += 1;
      const nextZ = zCounterRef.current;
      setCloudWindows((prev) =>
        prev.map((w) => (w.windowId === windowId ? { ...w, minimized: false, zIndex: nextZ } : w)),
      );
      setActiveCloudWinId(windowId);
      setActiveWinId(null);
    },
    [],
  );

  const handleCloseCloudWindow = useCallback((windowId: string) => {
    setCloudWindows((prev) => prev.filter((w) => w.windowId !== windowId));
    setActiveCloudWinId((curr) => (curr === windowId ? null : curr));
  }, []);

  const handleToggleMinimizeCloudWindow = useCallback((windowId: string) => {
    setCloudWindows((prev) =>
      prev.map((w) => (w.windowId === windowId ? { ...w, minimized: !w.minimized } : w)),
    );
  }, []);

  const handleToggleMaximizeCloudWindow = useCallback((windowId: string) => {
    setCloudWindows((prev) =>
      prev.map((w) => (w.windowId === windowId ? { ...w, maximized: !w.maximized } : w)),
    );
  }, []);

  const handleToggleAutoScaleCloudWindow = useCallback((windowId: string) => {
    setCloudWindows((prev) =>
      prev.map((w) => (w.windowId === windowId ? { ...w, autoScale: !w.autoScale } : w)),
    );
  }, []);

  const handleRegisterCloudIframe = useCallback(
    (windowId: string, iframe: HTMLIFrameElement | null) => {
      if (iframe) {
        cloudIframeMapRef.current.set(windowId, iframe);
      } else {
        cloudIframeMapRef.current.delete(windowId);
      }
    },
    [],
  );

  const handleUpdateCloudConnection = useCallback(
    (windowId: string, serverId: string, patch: CloudConnectionUpdate) => {
      const cleaned = patch.url.trim();
      if (!cleaned) return;
      setCloudWindows((prev) =>
        prev.map((w) =>
          w.windowId === windowId
            ? {
                ...w,
                url: cleaned,
                password: patch.password,
                endpointPreset: patch.endpointPreset,
                resolutionWidth: patch.resolutionWidth,
                resolutionHeight: patch.resolutionHeight,
              }
            : w,
        ),
      );
      updateProfile((prev) => ({
        ...prev,
        cloudProfiles: prev.cloudProfiles.map((cp) =>
          cp.id === serverId
            ? {
                ...cp,
                url: cleaned,
                password: patch.password,
                endpointPreset: patch.endpointPreset,
                resolutionWidth: patch.resolutionWidth,
                resolutionHeight: patch.resolutionHeight,
              }
            : cp,
        ),
      }));
      showToast('Saved connection settings & reconnecting...');
    },
    [updateProfile, showToast],
  );

  // Resolve live iframe for a Cloud PC window (with DOM query fallback if ref map was reset)
  const resolveCloudIframe = useCallback((windowId: string): HTMLIFrameElement | null => {
    const cached = cloudIframeMapRef.current.get(windowId);
    if (cached && cached.isConnected && cached.contentWindow) {
      return cached;
    }
    const queried = stageRef.current?.querySelector<HTMLIFrameElement>(
      `iframe[data-cloud-win-id="${windowId}"]`,
    );
    if (queried && queried.contentWindow) {
      cloudIframeMapRef.current.set(windowId, queried);
      return queried;
    }
    return cached || queried || null;
  }, []);

  // Resolve the topmost active Remote/Local PC session + iframe for universal routing
  const getActiveCloudTarget = useCallback((): {
    iframe: HTMLIFrameElement;
    session: CloudSessionWindowState;
  } | null => {
    if (engineMode !== 'instant_windows') return null;

    if (activeCloudWinId) {
      const activeSession = cloudWindows.find(
        (w) => w.windowId === activeCloudWinId && !w.minimized,
      );
      if (activeSession) {
        const el = resolveCloudIframe(activeSession.windowId);
        if (el) return { iframe: el, session: activeSession };
      }
    }

    const visibleClouds = cloudWindows
      .filter((w) => !w.minimized)
      .sort((a, b) => b.zIndex - a.zIndex);
    const topCloud = visibleClouds[0];
    if (!topCloud) return null;

    const visibleApps = windows
      .filter((w) => !w.minimized)
      .sort((a, b) => b.zIndex - a.zIndex);
    const topApp = visibleApps[0];

    if (!topApp || topCloud.zIndex >= topApp.zIndex) {
      const el = resolveCloudIframe(topCloud.windowId);
      if (el) return { iframe: el, session: topCloud };
    }
    return null;
  }, [engineMode, activeCloudWinId, cloudWindows, windows, resolveCloudIframe]);

  const handleTileCloudWindows = useCallback(() => {
    setEngineMode('instant_windows');
    setAdvancedMenuOpen(false);
    setCloudWindows((prev) => {
      if (prev.length === 0) return prev;
      const stageW = stageRef.current?.clientWidth || 860;
      const stageH = (stageRef.current?.clientHeight || 580) - 56;
      const cols = prev.length === 1 ? 1 : 2;
      const rows = Math.ceil(prev.length / cols);
      const pad = 8;
      const tileW = Math.max(260, Math.floor((stageW - pad * (cols + 1)) / cols));
      const tileH = Math.max(220, Math.floor((stageH - pad * (rows + 1)) / rows));

      return prev.map((w, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        zCounterRef.current += 1;
        return {
          ...w,
          minimized: false,
          maximized: false,
          x: pad + col * (tileW + pad),
          y: pad + row * (tileH + pad),
          w: tileW,
          h: tileH,
          zIndex: zCounterRef.current,
        };
      });
    });
    showToast('Tiled active Cloud PC windows side-by-side');
  }, [showToast]);

  const handleOpenThisPcDownloads = useCallback(() => {
    setThisPcTargetLocation({ path: 'C:/Downloads', nonce: Date.now() });
    openApp('this_pc');
  }, [openApp]);

  // Multi-level Hardware Back-Button Handler (Step 1 -> Step 2 -> Step 3)
  const pcStateRef = useRef({
    advancedMenuOpen,
    oskVisible,
    mousePadVisible,
    startMenuOpen,
    contextMenu,
    runDialogOpen,
    desktopPropertiesApp,
    windows,
    activeWinId,
    cloudWindows,
    engineMode,
  });
  useEffect(() => {
    pcStateRef.current = {
      advancedMenuOpen,
      oskVisible,
      mousePadVisible,
      startMenuOpen,
      contextMenu,
      runDialogOpen,
      desktopPropertiesApp,
      windows,
      activeWinId,
      cloudWindows,
      engineMode,
    };
  }, [
    advancedMenuOpen,
    oskVisible,
    mousePadVisible,
    startMenuOpen,
    contextMenu,
    runDialogOpen,
    desktopPropertiesApp,
    windows,
    activeWinId,
    cloudWindows,
    engineMode,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      handleBackPress: () => {
        const s = pcStateRef.current;

        // Step 1: Close Advanced Remote Link menu, OSK, Virtual Mouse Pad, Start Menu, or desktop popups first
        if (s.advancedMenuOpen) {
          setAdvancedMenuOpen(false);
          return true;
        }
        if (s.oskVisible) {
          setOskVisible(false);
          return true;
        }
        if (s.mousePadVisible) {
          setMousePadVisible(false);
          setVirtualCursor((c) => ({ ...c, visible: false }));
          return true;
        }
        if (s.startMenuOpen) {
          setStartMenuOpen(false);
          return true;
        }
        if (s.runDialogOpen) {
          setRunDialogOpen(false);
          return true;
        }
        if (s.desktopPropertiesApp) {
          setDesktopPropertiesApp(null);
          return true;
        }
        if (s.contextMenu) {
          setContextMenu(null);
          return true;
        }

        // Step 2: Check topmost visible window across both built-in apps and Cloud PC sessions
        if (s.engineMode === 'instant_windows') {
          const visibleApps = s.windows
            .filter((w) => !w.minimized)
            .sort((a, b) => b.zIndex - a.zIndex);
          const visibleClouds = s.cloudWindows
            .filter((w) => !w.minimized)
            .sort((a, b) => b.zIndex - a.zIndex);
          const topApp = visibleApps[0];
          const topCloud = visibleClouds[0];

          if (topCloud && (!topApp || topCloud.zIndex > topApp.zIndex)) {
            setCloudWindows((prev) => prev.filter((w) => w.windowId !== topCloud.windowId));
            setActiveCloudWinId((curr) => (curr === topCloud.windowId ? null : curr));
            return true;
          }

          if (topApp?.id === 'chrome' && chromeRef.current?.goBack()) {
            return true;
          }

          // Step 3: Close topmost active Windows app window back to desktop
          if (topApp) {
            setWindows((prev) => prev.filter((w) => w.id !== topApp.id));
            const nextTop = visibleApps[1] || null;
            setActiveWinId(nextTop ? nextTop.id : null);
            return true;
          }
        }

        return false;
      },
    }),
    [],
  );

  const toggleMinimize = (appId: WinAppId) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === appId ? { ...w, minimized: !w.minimized } : w)),
    );
  };

  const toggleMaximize = (appId: WinAppId) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === appId ? { ...w, maximized: !w.maximized } : w)),
    );
  };

  const handleShowDesktopSliver = () => {
    setStartMenuOpen(false);
    setContextMenu(null);
    const anyVisible =
      windows.some((w) => !w.minimized) || cloudWindows.some((w) => !w.minimized);
    setWindows((prev) => prev.map((w) => ({ ...w, minimized: anyVisible })));
    setCloudWindows((prev) => prev.map((w) => ({ ...w, minimized: anyVisible })));
    if (anyVisible) {
      setActiveWinId(null);
      setActiveCloudWinId(null);
    }
  };

  const handleQuickRepairUi = useCallback(() => {
    setStartMenuOpen(false);
    setContextMenu(null);
    setDesktopPropertiesApp(null);
    setRunDialogOpen(false);
    setVirtualCursor((v) => ({ ...v, visible: false }));
    setWindows((prev) =>
      prev.map((w, idx) => ({
        ...w,
        x: 24 + (idx % 4) * 20,
        y: 20 + (idx % 4) * 20,
        minimized: false,
        maximized: (stageRef.current?.clientWidth || 380) < 640,
      })),
    );
    setCloudWindows((prev) =>
      prev.map((w, idx) => ({
        ...w,
        x: 36 + (idx % 4) * 24,
        y: 28 + (idx % 4) * 24,
        minimized: false,
        maximized: (stageRef.current?.clientWidth || 380) < 640,
      })),
    );
    showToast('UI repaired — windows & menus reset safely (all files preserved)');
  }, [showToast]);

  const handleCleanTempCache = useCallback(() => {
    updateProfile((prev) => cleanTempCacheInProfile(prev));
    refreshStorageHealth();
    showToast('Temp cache, old history & Recycle Bin cleared');
  }, [updateProfile, refreshStorageHealth, showToast]);

  const handleDownloadBackupZip = useCallback(() => {
    if (!profile) return;
    void downloadIsolatedProfileBackupZip(profile, workspaceFiles).then(() => {
      showToast(`Exported ${profile.username} .ZIP backup`);
    });
  }, [profile, workspaceFiles, showToast]);

  const handleOpenFileInNotepad = (file: NotepadDocument) => {
    setNotepadDoc(file);
    openApp('notepad');
  };

  const handleOpenInMediaViewer = useCallback(
    (node: WinFsNode) => {
      setMediaViewerNodeId(node.id);
      openApp('media_viewer');
    },
    [openApp],
  );

  const handleRunScriptInTerminal = useCallback(
    (fileName: string, content: string) => {
      setTerminalRunRequest({ fileName, content, nonce: Date.now() });
      openApp('terminal');
    },
    [openApp],
  );

  const handleInstallDesktopApp = useCallback(
    (app: InstalledDesktopApp) => {
      updateProfile((prev) => {
        const existing = prev.installedDesktopApps || [];
        const filtered = existing.filter((item) => item.id !== app.id);
        return {
          ...prev,
          installedDesktopApps: [app, ...filtered],
        };
      });
      showToast(`Installed "${app.name}" onto Desktop`);
    },
    [updateProfile, showToast],
  );

  const handleUninstallDesktopApp = useCallback(
    (appId: string) => {
      const removed = profile?.installedDesktopApps?.find((item) => item.id === appId);
      updateProfile((prev) => ({
        ...prev,
        installedDesktopApps: (prev.installedDesktopApps || []).filter((item) => item.id !== appId),
      }));
      setContextMenu(null);
      setSelectedDesktopApp((curr) => (curr === `installed:${appId}` ? null : curr));
      showToast(removed ? `Uninstalled "${removed.name}" from Desktop` : 'App uninstalled');
    },
    [profile?.installedDesktopApps, updateProfile, showToast],
  );

  const handleLaunchInstalledApp = useCallback(
    (app: InstalledDesktopApp) => {
      setStartMenuOpen(false);
      setContextMenu(null);
      if (app.launchTarget === 'x86_vm') {
        setEngineMode('browser_x86');
        showToast(`Launching ${app.name} in x86 WebAssembly VM`);
        return;
      }
      window.open(app.url, '_blank', 'noopener');
      updateProfile((prev) => ({
        ...prev,
        browserHistory: [
          {
            id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: app.name,
            url: app.url,
            visitedAt: Date.now(),
          },
          ...prev.browserHistory.filter((h) => h.url !== app.url),
        ].slice(0, 120),
      }));
      showToast(`Opened ${app.name} in real browser tab`);
    },
    [updateProfile, showToast],
  );

  const handleSaveNotepadDoc = (doc: NotepadDocument) => {
    setNotepadDoc(doc);
    if (doc.source === 'workspace') {
      const exists = workspaceFiles.some((f) => f.path === doc.idOrPath);
      if (exists) {
        onUpdateWorkspaceFile(doc.idOrPath, doc.content);
      } else {
        onCreateWorkspaceFile(doc.name, doc.content);
      }
      showToast(`Saved ${doc.name} to OmniFlow Workspace (D:)`);
      return;
    }

    updateProfile((prev) => {
      const exists = prev.files.some((f) => f.id === doc.idOrPath);
      if (exists) {
        return {
          ...prev,
          files: prev.files.map((f) =>
            f.id === doc.idOrPath
              ? {
                  ...f,
                  name: doc.name,
                  content: doc.content,
                  sizeBytes: doc.content.length,
                  updatedAt: Date.now(),
                }
              : f,
          ),
          notepadDrafts: { ...prev.notepadDrafts, [doc.name]: doc.content },
        };
      }
      const newId = `note_${Date.now()}`;
      setNotepadDoc({ ...doc, idOrPath: newId });
      return {
        ...prev,
        files: [
          ...prev.files,
          {
            id: newId,
            name: doc.name,
            parentPath: 'C:/Desktop',
            kind: 'file',
            content: doc.content,
            sizeBytes: doc.content.length,
            updatedAt: Date.now(),
          },
        ],
        notepadDrafts: { ...prev.notepadDrafts, [doc.name]: doc.content },
      };
    });
    showToast(`Saved ${doc.name} to ${profile?.username}'s isolated storage`);
  };

  // Long-press 500ms helper for desktop & desktop icons
  const clearDesktopLongPress = () => {
    if (desktopLongPressRef.current !== null) {
      window.clearTimeout(desktopLongPressRef.current);
      desktopLongPressRef.current = null;
    }
  };

  const openDesktopContextAt = (
    clientX: number,
    clientY: number,
    appId?: WinAppId,
    installedAppId?: string,
  ) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    setDesktopRipple({ x: relX, y: relY, id: Date.now() });
    window.setTimeout(() => setDesktopRipple(null), 550);
    setContextMenu({
      x: Math.max(8, Math.min(relX, Math.max(8, rect.width - 216))),
      y: Math.max(8, Math.min(relY, Math.max(8, rect.height - 280))),
      appId,
      installedAppId,
    });
    try {
      navigator.vibrate?.(15);
    } catch {
      // ignore
    }
  };

  const startDesktopLongPress = (
    e: ReactPointerEvent<HTMLElement>,
    appId?: WinAppId,
    installedAppId?: string,
  ) => {
    clearDesktopLongPress();
    desktopLongPressFiredRef.current = false;
    const cx = e.clientX;
    const cy = e.clientY;
    desktopLongPressRef.current = window.setTimeout(() => {
      desktopLongPressFiredRef.current = true;
      openDesktopContextAt(cx, cy, appId, installedAppId);
    }, 500);
  };

  // Window titlebar dragging
  const handleTitlePointerDown = (e: ReactPointerEvent<HTMLDivElement>, win: WinWindowState) => {
    if (win.maximized) return;
    focusWindow(win.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragWinRef.current = {
      id: win.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y,
    };
  };

  const handleTitlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragWinRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setWindows((prev) =>
      prev.map((w) =>
        w.id === drag.id
          ? { ...w, x: Math.max(0, drag.origX + dx), y: Math.max(0, drag.origY + dy) }
          : w,
      ),
    );
  };

  const handleTitlePointerUp = () => {
    dragWinRef.current = null;
  };

  // Movable Cloud PC Session Window dragging
  const handleCloudTitlePointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    session: CloudSessionWindowState,
  ) => {
    if (session.maximized) return;
    handleFocusCloudWindow(session.windowId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragCloudWinRef.current = {
      windowId: session.windowId,
      startX: e.clientX,
      startY: e.clientY,
      origX: session.x,
      origY: session.y,
    };
  };

  const handleCloudTitlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragCloudWinRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setCloudWindows((prev) =>
      prev.map((w) =>
        w.windowId === drag.windowId
          ? { ...w, x: Math.max(0, drag.origX + dx), y: Math.max(0, drag.origY + dy) }
          : w,
      ),
    );
  };

  const handleCloudTitlePointerUp = () => {
    dragCloudWinRef.current = null;
  };

  // Safe same-origin DOM KeyboardEvent fallback inside an iframe when accessible
  const dispatchSameOriginIframeKey = (iframe: HTMLIFrameElement, payload: HardwareKeyPayload) => {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const target = (doc.activeElement as HTMLElement | null) || doc.body || doc;
      const init: KeyboardEventInit = {
        key: payload.key,
        code: payload.code,
        keyCode: payload.keyCode,
        ctrlKey: payload.ctrlKey,
        altKey: payload.altKey,
        shiftKey: payload.shiftKey,
        metaKey: payload.metaKey,
        bubbles: true,
        cancelable: true,
      };
      target.dispatchEvent(new KeyboardEvent('keydown', init));
      window.setTimeout(() => {
        try {
          target.dispatchEvent(new KeyboardEvent('keyup', init));
        } catch {
          // ignore
        }
      }, 28);
    } catch {
      // Cross-origin iframe: postMessage bridge handles input cleanly
    }
  };

  // Safe same-origin DOM pointer/mouse fallback inside an iframe when accessible
  const dispatchSameOriginIframeMouse = (
    iframe: HTMLIFrameElement,
    localX: number,
    localY: number,
    kind: 'move' | 'left' | 'right' | 'double',
  ) => {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const target = (doc.elementFromPoint(localX, localY) as HTMLElement | null) || doc.body;
      if (!target) return;
      if (kind === 'move') {
        target.dispatchEvent(
          new PointerEvent('pointermove', { bubbles: true, clientX: localX, clientY: localY }),
        );
        target.dispatchEvent(
          new MouseEvent('mousemove', { bubbles: true, clientX: localX, clientY: localY }),
        );
        return;
      }
      const button = kind === 'right' ? 2 : 0;
      target.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          clientX: localX,
          clientY: localY,
          button,
        }),
      );
      target.dispatchEvent(
        new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: localX,
          clientY: localY,
          button,
        }),
      );
      target.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          clientX: localX,
          clientY: localY,
          button,
        }),
      );
      target.dispatchEvent(
        new MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
          clientX: localX,
          clientY: localY,
          button,
        }),
      );
      if (kind === 'right') {
        target.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: localX,
            clientY: localY,
            button: 2,
          }),
        );
      } else {
        target.click?.();
        if (kind === 'double') {
          target.dispatchEvent(
            new MouseEvent('dblclick', {
              bubbles: true,
              cancelable: true,
              clientX: localX,
              clientY: localY,
              button: 0,
            }),
          );
        }
      }
    } catch {
      // Cross-origin iframe: OMNI_MOUSE postMessage handles input cleanly
    }
  };

  // Full 6-Row Hardware On-Screen Virtual Keyboard handler
  const sendOmniKeyEvent = (iframe: HTMLIFrameElement, payload: HardwareKeyPayload) => {
    const mods: Array<{ key: string; code: string }> = [];
    if (payload.ctrlKey && payload.key !== 'Control') {
      mods.push({ key: 'Control', code: 'ControlLeft' });
    }
    if (payload.altKey && payload.key !== 'Alt') {
      mods.push({ key: 'Alt', code: 'AltLeft' });
    }
    if (payload.shiftKey && payload.key !== 'Shift') {
      mods.push({ key: 'Shift', code: 'ShiftLeft' });
    }
    if (payload.metaKey && payload.key !== 'Meta') {
      mods.push({ key: 'Meta', code: 'MetaLeft' });
    }

    for (const mod of mods) {
      postOmniBridgeMessage(iframe, {
        type: 'OMNI_KEY',
        key: mod.key,
        code: mod.code,
        down: true,
      });
    }

    postOmniBridgeMessage(iframe, {
      type: 'OMNI_KEY',
      key: payload.key,
      code: payload.code,
      down: true,
    });

    window.setTimeout(() => {
      postOmniBridgeMessage(iframe, {
        type: 'OMNI_KEY',
        key: payload.key,
        code: payload.code,
        down: false,
      });
      for (let i = mods.length - 1; i >= 0; i -= 1) {
        postOmniBridgeMessage(iframe, {
          type: 'OMNI_KEY',
          key: mods[i].key,
          code: mods[i].code,
          down: false,
        });
      }
    }, 28);

    dispatchSameOriginIframeKey(iframe, payload);
  };

  const handleHardwareOskKey = (payload: HardwareKeyPayload) => {
    if (engineMode === 'browser_x86') {
      if (payload.charToInsert && !payload.ctrlKey && !payload.altKey && !payload.metaKey) {
        x86Ref.current?.sendText(payload.charToInsert);
      } else {
        x86Ref.current?.sendKeyCombo(payload.key, {
          ctrl: payload.ctrlKey,
          alt: payload.altKey,
          shift: payload.shiftKey,
          win: payload.metaKey,
        });
      }
      return;
    }

    // Route all custom PC keys to the active Remote/Local PC iframe via postMessage + same-origin fallback
    const activeTarget = getActiveCloudTarget();
    if (activeTarget) {
      const activeCloudIframe = activeTarget.iframe;
      if (payload.ctrlKey && !payload.altKey && !payload.metaKey && payload.key.toLowerCase() === 'v') {
        void navigator.clipboard
          ?.readText()
          .then((clip) => {
            if (clip) {
              postOmniBridgeMessage(activeCloudIframe, { type: 'OMNI_PASTE', text: clip });
              showToast('Pasted clipboard to PC');
            } else {
              sendOmniKeyEvent(activeCloudIframe, payload);
            }
          })
          .catch(() => {
            sendOmniKeyEvent(activeCloudIframe, payload);
          });
        return;
      }
      sendOmniKeyEvent(activeCloudIframe, payload);
      return;
    }

    if (engineMode === 'cloud_pc') {
      dispatchHardwareKeyToFocusedElement(payload);
      const comboLabel = `${payload.ctrlKey ? 'Ctrl+' : ''}${payload.altKey ? 'Alt+' : ''}${payload.metaKey ? 'Win+' : ''}${payload.key}`;
      if (payload.ctrlKey || payload.altKey || payload.metaKey || payload.key.startsWith('F')) {
        showToast(`Sent ${comboLabel} to Cloud PC`);
      }
      return;
    }

    // Instant Windows 11 shortcuts
    const lowerKey = payload.key.toLowerCase();

    if (payload.metaKey && lowerKey === 'r') {
      setRunDialogOpen(true);
      return;
    }
    if (payload.key === 'Meta' && !payload.ctrlKey && !payload.altKey) {
      setStartMenuOpen((v) => !v);
      return;
    }
    if (payload.altKey && payload.key === 'Tab') {
      if (windows.length > 0) {
        const idx = windows.findIndex((w) => w.id === activeWinId);
        const next = windows[(idx + 1) % windows.length];
        if (next) focusWindow(next.id);
      }
      return;
    }
    if (payload.altKey && payload.key === 'F4') {
      if (activeWinId) {
        closeWindow(activeWinId);
        showToast('Closed active window (Alt+F4)');
      }
      return;
    }
    if (payload.ctrlKey && lowerKey === 's' && activeWinId === 'notepad') {
      setNotepadSaveNonce((n) => n + 1);
      return;
    }
    if (payload.key === 'PrintScreen') {
      showToast('Screenshot saved to Windows Clipboard (PrtSc)');
      return;
    }
    if (payload.key === 'Escape') {
      setStartMenuOpen(false);
      setContextMenu(null);
      setRunDialogOpen(false);
      setDesktopPropertiesApp(null);
      return;
    }
    if (payload.ctrlKey && lowerKey === 'v') {
      void navigator.clipboard
        ?.readText()
        .then((clip) => {
          if (!clip) return;
          const active = document.activeElement;
          if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
            dispatchHardwareKeyToFocusedElement({
              ...payload,
              ctrlKey: false,
              charToInsert: clip,
            });
          } else if (activeWinId) {
            setInjectedText({ target: activeWinId, text: clip });
          }
          showToast('Pasted (Ctrl+V)');
        })
        .catch(() => showToast('Clipboard read blocked by browser'));
      return;
    }

    const handled = dispatchHardwareKeyToFocusedElement(payload);
    if (!handled && payload.charToInsert && activeWinId && ['notepad', 'terminal', 'chrome'].includes(activeWinId)) {
      setInjectedText({ target: activeWinId, text: payload.charToInsert });
    }
  };

  // Mode B (Phone Keyboard) text input & clipboard paste universal bridge
  const handleOskSendText = (text: string) => {
    if (!text) return;
    if (engineMode === 'browser_x86') {
      x86Ref.current?.sendText(text);
      return;
    }
    const activeTarget = getActiveCloudTarget();
    if (activeTarget) {
      postOmniBridgeMessage(activeTarget.iframe, { type: 'OMNI_TEXT', text });
      return;
    }
    if (activeWinId && ['notepad', 'terminal', 'chrome'].includes(activeWinId)) {
      setInjectedText({ target: activeWinId, text });
    }
  };

  const handleOskSendPaste = (text: string) => {
    if (!text) return;
    if (engineMode === 'browser_x86') {
      x86Ref.current?.sendText(text);
      showToast('Pasted text to x86 VM');
      return;
    }
    const activeTarget = getActiveCloudTarget();
    if (activeTarget) {
      postOmniBridgeMessage(activeTarget.iframe, { type: 'OMNI_PASTE', text });
      showToast('Pasted text to PC');
      return;
    }
    if (activeWinId && ['notepad', 'terminal', 'chrome'].includes(activeWinId)) {
      setInjectedText({ target: activeWinId, text });
      showToast('Pasted text');
    }
  };

  // Win+R Run Dialog execution
  const handleExecuteRunDialog = (e: FormEvent) => {
    e.preventDefault();
    const cmd = runCommandText.trim().toLowerCase();
    setRunDialogOpen(false);
    if (!cmd) return;
    if (cmd === 'cmd' || cmd === 'powershell' || cmd === 'wt' || cmd === 'bash' || cmd === 'terminal' || cmd === 'python') openApp('terminal');
    else if (cmd === 'notepad' || cmd === 'code' || cmd === 'editor') openApp('notepad');
    else if (cmd === 'media' || cmd === 'pdf' || cmd === 'photos') openApp('media_viewer');
    else if (cmd === 'calc' || cmd === 'calculator') openApp('calculator');
    else if (cmd === 'chrome' || cmd === 'msedge' || cmd === 'browser') openApp('chrome');
    else if (cmd === 'store' || cmd === 'appstore' || cmd === 'ms-windows-store:') openApp('app_store');
    else if (cmd === 'explorer' || cmd === 'thispc') openApp('this_pc');
    else if (cmd === 'taskmgr') openApp('task_manager');
    else if (cmd === 'ms-settings:' || cmd === 'settings' || cmd === 'control') openApp('settings');
    else showToast(`Unknown command "${cmd}". Try: terminal, notepad, media, calc, chrome, store, explorer`);
  };

  // Map virtual cursor position onto active Remote/Local PC iframe normalized to VNC resolution (default 1280x720)
  const mapCursorToCloudResolution = (
    iframe: HTMLIFrameElement,
    session: CloudSessionWindowState,
    cursorX: number,
    cursorY: number,
  ): { x: number; y: number; localX: number; localY: number; inside: boolean } => {
    const resW = session.resolutionWidth || 1280;
    const resH = session.resolutionHeight || 720;
    const stageRect = stageRef.current?.getBoundingClientRect();
    const frameRect = iframe.getBoundingClientRect();
    if (stageRect && frameRect.width > 0 && frameRect.height > 0) {
      const absX = stageRect.left + cursorX;
      const absY = stageRect.top + cursorY;
      const localX = absX - frameRect.left;
      const localY = absY - frameRect.top;
      const inside =
        absX >= frameRect.left &&
        absX <= frameRect.right &&
        absY >= frameRect.top &&
        absY <= frameRect.bottom;
      const nx = Math.max(0, Math.min(resW, Math.round((localX / frameRect.width) * resW)));
      const ny = Math.max(0, Math.min(resH, Math.round((localY / frameRect.height) * resH)));
      cloudMousePosRef.current = { x: nx, y: ny };
      return { x: nx, y: ny, localX, localY, inside };
    }
    return { ...cloudMousePosRef.current, localX: 0, localY: 0, inside: true };
  };

  // Optional Virtual Mouse Pad integration (local Windows desktop cursor + same-origin fallback;
  // VNC OMNI_MOUSE & OMNI_WHEEL broadcasts are sent directly by VirtualMousePad to all iframes)
  const handleVirtualMouseMove = (dx: number, dy: number) => {
    if (engineMode === 'browser_x86') {
      x86Ref.current?.sendMouseDelta(dx, dy);
      return;
    }
    if (engineMode === 'instant_windows') {
      const stageRect = stageRef.current?.getBoundingClientRect();
      const stageW = stageRect?.width || 380;
      const stageH = stageRect?.height || 520;
      const activeTarget = getActiveCloudTarget();

      // Skip stage cursor re-renders when an active Omni Bridge / VNC window owns pointer control
      if (activeTarget && (hideWhiteCursorForOmniBridge || activeTarget.session.maximized)) {
        return;
      }

      const nextX = Math.max(4, Math.min(stageW - 10, virtualCursorRef.current.x + dx));
      const nextY = Math.max(4, Math.min(stageH - 10, virtualCursorRef.current.y + dy));
      virtualCursorRef.current = { x: nextX, y: nextY, visible: true };
      setVirtualCursor({ x: nextX, y: nextY, visible: true });

      if (activeTarget) {
        const mapped = mapCursorToCloudResolution(
          activeTarget.iframe,
          activeTarget.session,
          nextX,
          nextY,
        );
        if (mapped.inside) {
          dispatchSameOriginIframeMouse(activeTarget.iframe, mapped.localX, mapped.localY, 'move');
        }
      }
    }
  };

  const handleVirtualMouseClick = (action: 'left' | 'right' | 'double') => {
    if (engineMode === 'browser_x86') {
      if (action === 'double') {
        x86Ref.current?.sendMouseClick('left');
        window.setTimeout(() => x86Ref.current?.sendMouseClick('left'), 70);
      } else {
        x86Ref.current?.sendMouseClick(action);
      }
      return;
    }
    if (engineMode === 'instant_windows') {
      const stage = stageRef.current;
      if (!stage) return;
      const cur = virtualCursorRef.current;
      const cursorX = cur.visible ? cur.x : stage.clientWidth * 0.48;
      const cursorY = cur.visible ? cur.y : stage.clientHeight * 0.42;

      // Active VNC iframe already received OMNI_MOUSE directly from VirtualMousePad; avoid duplicate click or desktop bleed-through
      const activeTarget = getActiveCloudTarget();
      if (activeTarget) {
        const mapped = mapCursorToCloudResolution(
          activeTarget.iframe,
          activeTarget.session,
          cursorX,
          cursorY,
        );
        if (mapped.inside || hideWhiteCursorForOmniBridge || activeTarget.session.maximized) {
          if (mapped.inside) {
            dispatchSameOriginIframeMouse(activeTarget.iframe, mapped.localX, mapped.localY, action);
          }
          return;
        }
      }

      const rect = stage.getBoundingClientRect();
      const absX = rect.left + cursorX;
      const absY = rect.top + cursorY;

      if (action === 'right') {
        const el = document.elementFromPoint(absX, absY) as HTMLElement | null;
        if (el && stage.contains(el)) {
          const ctxEvent = new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: absX,
            clientY: absY,
            button: 2,
          });
          el.dispatchEvent(ctxEvent);
        } else {
          openDesktopContextAt(absX, absY);
        }
        return;
      }

      const el = document.elementFromPoint(absX, absY) as HTMLElement | null;
      if (el && stage.contains(el)) {
        el.focus?.();
        el.click();
        if (action === 'double') {
          window.setTimeout(() => {
            el.click();
            el.dispatchEvent(
              new MouseEvent('dblclick', {
                bubbles: true,
                cancelable: true,
                clientX: absX,
                clientY: absY,
              }),
            );
          }, 60);
        }
      }
    }
  };

  const handleVirtualMouseScroll = (deltaY: number) => {
    const activeTarget = getActiveCloudTarget();
    if (activeTarget) {
      // Active VNC iframe already received OMNI_WHEEL directly from VirtualMousePad
      const stage = stageRef.current;
      const cur = virtualCursorRef.current;
      const cursorX = cur.visible ? cur.x : (stage?.clientWidth || 380) * 0.5;
      const cursorY = cur.visible ? cur.y : (stage?.clientHeight || 520) * 0.45;
      const mapped = mapCursorToCloudResolution(
        activeTarget.iframe,
        activeTarget.session,
        cursorX,
        cursorY,
      );
      if (mapped.inside) {
        try {
          const doc = activeTarget.iframe.contentDocument;
          const targetEl = doc?.elementFromPoint(mapped.localX, mapped.localY) || doc?.body;
          targetEl?.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY,
              bubbles: true,
              cancelable: true,
              clientX: mapped.localX,
              clientY: mapped.localY,
            }),
          );
        } catch {
          // Cross-origin iframe: OMNI_WHEEL postMessage handles scrolling cleanly
        }
      }
      return;
    }

    if (engineMode === 'instant_windows' && stageRef.current) {
      const stage = stageRef.current;
      const rect = stage.getBoundingClientRect();
      const absX = rect.left + virtualCursorRef.current.x;
      const absY = rect.top + virtualCursorRef.current.y;
      let node = document.elementFromPoint(absX, absY) as HTMLElement | null;
      while (node && node !== stage) {
        if (node.scrollHeight > node.clientHeight + 4) {
          node.scrollTop += deltaY;
          return;
        }
        node = node.parentElement;
      }
      const fallbackScroll = stage.querySelector('.overflow-y-auto');
      if (fallbackScroll) fallbackScroll.scrollTop += deltaY;
    }
  };

  const hideWhiteCursorForOmniBridge = useMemo(() => {
    const visibleClouds = cloudWindows
      .filter((w) => !w.minimized)
      .sort((a, b) => b.zIndex - a.zIndex);
    if (visibleClouds.length === 0) return false;

    const visibleApps = windows
      .filter((w) => !w.minimized)
      .sort((a, b) => b.zIndex - a.zIndex);
    const topApp = visibleApps[0];

    const activeCloud =
      (activeCloudWinId && visibleClouds.find((w) => w.windowId === activeCloudWinId)) ||
      (!topApp || visibleClouds[0].zIndex >= topApp.zIndex ? visibleClouds[0] : null);

    if (activeCloud) {
      const isOmniBridge =
        activeCloud.endpointPreset === 'omni_bridge' || /\/omni\.html/i.test(activeCloud.url);
      if (isOmniBridge || activeCloud.maximized) {
        return true;
      }
      const cx = virtualCursor.x;
      const cy = virtualCursor.y;
      if (
        cx >= activeCloud.x &&
        cx <= activeCloud.x + activeCloud.w &&
        cy >= activeCloud.y &&
        cy <= activeCloud.y + activeCloud.h
      ) {
        return true;
      }
    }
    return false;
  }, [cloudWindows, windows, activeCloudWinId, virtualCursor.x, virtualCursor.y]);

  const wallpaperCss = useMemo(() => {
    const found = WIN_WALLPAPERS.find((w) => w.id === profile?.wallpaperId);
    return found?.backgroundCss || WIN_WALLPAPERS[0].backgroundCss;
  }, [profile?.wallpaperId]);

  const filteredStartApps = useMemo(() => {
    const q = startSearch.trim().toLowerCase();
    if (!q) return APP_CATALOG;
    return APP_CATALOG.filter(
      (a) => a.title.toLowerCase().includes(q) || a.shortTitle.toLowerCase().includes(q),
    );
  }, [startSearch]);

  const filteredInstalledApps = useMemo(() => {
    const installed = profile?.installedDesktopApps || [];
    const q = startSearch.trim().toLowerCase();
    if (!q) return installed;
    return installed.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.url.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q),
    );
  }, [profile?.installedDesktopApps, startSearch]);

  // Taskbar app icons = pinned core apps + any additional currently open windows
  const taskbarApps = useMemo(() => {
    const extraOpen = windows
      .map((w) => w.id)
      .filter((id) => !PINNED_TASKBAR_APPS.includes(id));
    return [...PINNED_TASKBAR_APPS, ...extraOpen];
  }, [windows]);

  // Entry Gate: Windows 11 Multi-User Lock Screen
  if (!profile) {
    return <WindowsLockScreen onUnlock={handleUnlock} />;
  }

  const touchMode = profile.touchModeEnabled;
  const taskbarHeightPx = touchMode ? 52 : 44;
  const timeText = nowDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateText = nowDate.toLocaleDateString([], {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#080d16] text-zinc-100">
      {/* BROWSER-NATIVE ZERO-SETUP TOP BAR (No Server / GitHub Clutter) */}
      <div className="relative z-30 shrink-0 border-b border-white/10 bg-[#0b1220]/95 px-2.5 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
            {/* Mode 1: Instant Browser-Native Touch PC */}
            <button
              type="button"
              onClick={() => {
                setEngineMode('instant_windows');
                setAdvancedMenuOpen(false);
              }}
              className={`flex min-w-0 flex-col rounded-xl border px-3 py-1.5 text-left transition-all ${
                engineMode === 'instant_windows'
                  ? 'border-[#38bdf8]/70 bg-[#0078d4]/25 shadow-sm'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5 shrink-0 text-[#60cdff]" />
                <span className="truncate text-[11px] font-semibold text-white sm:text-xs">
                  Instant Touch PC
                </span>
              </div>
              <span className="mt-0.5 truncate text-[10px] font-medium text-emerald-300">
                Browser-Native OS · Ready
              </span>
            </button>

            {/* Mode 2: Built-in WebAssembly x86 Runner (v86) */}
            <button
              type="button"
              onClick={() => {
                setEngineMode('browser_x86');
                setAdvancedMenuOpen(false);
              }}
              className={`flex min-w-0 flex-col rounded-xl border px-3 py-1.5 text-left transition-all ${
                engineMode === 'browser_x86'
                  ? 'border-[#38bdf8]/70 bg-[#0078d4]/25 shadow-sm'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                <span className="truncate text-[11px] font-semibold text-white sm:text-xs">
                  x86 WebAssembly VM
                </span>
              </div>
              <span className="mt-0.5 truncate text-[10px] font-medium text-zinc-400">
                v86 Linux / DOS · Zero-Server
              </span>
            </button>
          </div>

          <div className="relative flex shrink-0 items-center gap-1">
            {/* Hidden "⚙️ Advanced Remote Link" Menu for Optional Remote noVNC */}
            <button
              type="button"
              onClick={() => setAdvancedMenuOpen((v) => !v)}
              title="Advanced Remote Link & Session Options"
              aria-label="Advanced Remote Link"
              aria-expanded={advancedMenuOpen}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                advancedMenuOpen || engineMode === 'cloud_pc'
                  ? 'border-[#60cdff] bg-[#0078d4]/30 text-white'
                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-sky-400/50 hover:text-white'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            <QuickHelpButton
              topic="pc"
              size="md"
              className="border-white/10 bg-white/[0.04] text-zinc-200 hover:border-sky-400/50 hover:text-sky-200"
            />

            <button
              type="button"
              onClick={() => onToggleTheaterMode(!theaterMode)}
              title={theaterMode ? 'Exit Fullscreen' : 'Fullscreen Desktop'}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors sm:w-auto sm:gap-1.5 sm:px-2.5 ${
                theaterMode
                  ? 'border-[#60cdff] bg-[#0078d4]/30 text-white'
                  : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-sky-400/50'
              }`}
            >
              {theaterMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden text-xs font-semibold lg:inline">
                {theaterMode ? 'Exit' : 'Fullscreen'}
              </span>
            </button>

            {advancedMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute top-12 right-0 z-[90] w-72 rounded-2xl border border-white/15 bg-[#121a2a]/98 p-2 text-xs text-zinc-200 shadow-2xl backdrop-blur-xl"
              >
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400">
                  <span>⚙️ Multi-Server Cloud PC</span>
                  {cloudWindows.length > 0 && (
                    <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      {cloudWindows.length} Live
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEngineMode('cloud_pc');
                    setAdvancedMenuOpen(false);
                  }}
                  className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors ${
                    engineMode === 'cloud_pc'
                      ? 'bg-[#0078d4]/25 font-semibold text-sky-200'
                      : 'hover:bg-white/10'
                  }`}
                >
                  <Cloud className="h-4 w-4 shrink-0 text-sky-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-white">
                      Multi-Server Cloud PC Manager
                    </div>
                    <div className="truncate text-[10px] text-zinc-400">
                      Add, edit &amp; launch multiple remote PCs
                    </div>
                  </div>
                </button>

                {/* Quick 1-Click Connect Shortcuts for Saved Cloud PCs */}
                {profile.cloudProfiles.filter((cp) => cp.url.trim()).length > 0 && (
                  <div className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5">
                    <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      1-Click Connect (Movable Window)
                    </div>
                    {profile.cloudProfiles
                      .filter((cp) => cp.url.trim())
                      .slice(0, 5)
                      .map((cp) => {
                        const isLive = cloudWindows.some((w) => w.serverId === cp.id);
                        return (
                          <button
                            key={cp.id}
                            type="button"
                            onClick={() => handleLaunchCloudServerWindow(cp)}
                            className="flex min-h-[34px] w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left hover:bg-white/10"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isLive ? 'bg-emerald-400' : 'bg-sky-400/60'
                                }`}
                              />
                              <span className="truncate text-[11.5px] font-medium text-zinc-100">
                                {cp.name}
                              </span>
                            </div>
                            <span className="shrink-0 text-[10px] font-semibold text-emerald-300">
                              {isLive ? 'Focus' : 'Connect'}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}

                {cloudWindows.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleTileCloudWindows}
                    className="mt-1.5 flex min-h-[34px] w-full items-center gap-2.5 rounded-xl bg-emerald-500/15 px-2.5 text-left font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Columns2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Tile {cloudWindows.length} Cloud PC Windows</span>
                  </button>
                )}

                <div className="my-1.5 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setAdvancedMenuOpen(false);
                    handleLockPc();
                  }}
                  className="flex min-h-[36px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-zinc-300 hover:bg-white/10"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#60cdff]" />
                  <span className="truncate">Switch Local User ({profile.username})</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AUTOMATIC STORAGE QUOTA >80% WARNING BANNER */}
      {storageHealth?.isNearLimit && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-950/55 px-3 py-2 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Browser storage is at <strong className="font-mono">{storageHealth.percentUsed}%</strong>{' '}
              capacity. Clean temp cache or save a .ZIP backup to stay safe.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCleanTempCache}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-400 px-2.5 text-[11px] font-semibold text-zinc-950"
            >
              <Sparkles className="h-3 w-3" />
              <span>Clean Temp</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadBackupZip}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-300/40 bg-black/30 px-2.5 text-[11px] font-semibold text-amber-100"
            >
              <Archive className="h-3 w-3" />
              <span>Backup .ZIP</span>
            </button>
          </div>
        </div>
      )}

      {/* MAIN ACTIVE ENGINE VIEWPORT */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {engineMode === 'instant_windows' && (
          <div
            ref={stageRef}
            onClick={() => {
              setContextMenu(null);
              setSelectedDesktopApp(null);
              if (startMenuOpen) setStartMenuOpen(false);
            }}
            onPointerDown={(e) => {
              if (e.target === stageRef.current) {
                startDesktopLongPress(e);
              }
            }}
            onPointerUp={clearDesktopLongPress}
            onPointerMove={clearDesktopLongPress}
            onPointerCancel={clearDesktopLongPress}
            onContextMenu={(e) => {
              e.preventDefault();
              openDesktopContextAt(e.clientX, e.clientY);
            }}
            className="relative flex h-full w-full flex-col overflow-hidden select-none"
            style={{ background: wallpaperCss }}
          >
            {/* TRUE WINDOWS 11 FLUENT DESKTOP ICONS (Built-in + App Store Installed Shortcuts) */}
            <div
              className={`grid max-h-[calc(100%-56px)] auto-rows-max content-start gap-1.5 overflow-y-auto p-3 sm:max-w-[340px] sm:grid-cols-3 ${
                touchMode ? 'max-w-lg grid-cols-3 sm:max-w-[360px]' : 'max-w-md grid-cols-4'
              }`}
            >
              {APP_CATALOG.map((app) => {
                const isSelected = selectedDesktopApp === app.id;
                const displayName = desktopIconLabels[app.id] || app.shortTitle;

                return (
                  <div
                    key={app.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      startDesktopLongPress(e, app.id);
                    }}
                    onPointerUp={clearDesktopLongPress}
                    onPointerMove={clearDesktopLongPress}
                    onPointerCancel={clearDesktopLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedDesktopApp(app.id);
                      openDesktopContextAt(e.clientX, e.clientY, app.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (desktopLongPressFiredRef.current) {
                        desktopLongPressFiredRef.current = false;
                        return;
                      }
                      setSelectedDesktopApp(app.id);
                      if (touchMode) {
                        openApp(app.id);
                        return;
                      }
                      const now = performance.now();
                      const isDouble =
                        desktopLastTapRef.current.appId === app.id &&
                        now - desktopLastTapRef.current.time < 420;
                      desktopLastTapRef.current = { appId: app.id, time: now };
                      if (isDouble) {
                        openApp(app.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') openApp(app.id);
                    }}
                    className={`group flex cursor-pointer touch-manipulation flex-col items-center justify-start gap-1 rounded-md px-1.5 py-2 text-center transition-colors ${
                      touchMode ? 'min-h-[82px]' : 'min-h-[72px]'
                    } ${
                      isSelected
                        ? 'bg-white/22 ring-1 ring-white/45 backdrop-blur-[2px]'
                        : 'bg-transparent hover:bg-white/14 active:bg-white/20'
                    }`}
                  >
                    <WindowsAppIcon
                      appId={app.id}
                      recycleHasItems={profile.recycleBin.length > 0}
                      className={`drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] transition-transform group-active:scale-95 ${
                        touchMode ? 'h-11 w-11' : 'h-10 w-10'
                      }`}
                    />
                    {renamingDesktopApp === app.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const next = renameDesktopDraft.trim();
                          if (next) {
                            setDesktopIconLabels((prev) => ({ ...prev, [app.id]: next }));
                          }
                          setRenamingDesktopApp(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={renameDesktopDraft}
                          onChange={(e) => setRenameDesktopDraft(e.target.value)}
                          onBlur={() => setRenamingDesktopApp(null)}
                          className="w-full rounded bg-zinc-950/90 px-1 py-0.5 text-center text-[11px] text-white outline-none ring-1 ring-[#60cdff]"
                        />
                      </form>
                    ) : (
                      <span className="max-w-full truncate text-[11.5px] font-medium leading-tight text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.92),0_0_2px_rgba(0,0,0,0.85)]">
                        {displayName}
                      </span>
                    )}
                  </div>
                );
              })}

              {/* User-Installed Software & Web Apps from App Store */}
              {(profile.installedDesktopApps || []).map((installedApp) => {
                const selectKey = `installed:${installedApp.id}`;
                const isSelected = selectedDesktopApp === selectKey;
                const isVmTool = installedApp.launchTarget === 'x86_vm';

                return (
                  <div
                    key={selectKey}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      startDesktopLongPress(e, undefined, installedApp.id);
                    }}
                    onPointerUp={clearDesktopLongPress}
                    onPointerMove={clearDesktopLongPress}
                    onPointerCancel={clearDesktopLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedDesktopApp(selectKey);
                      openDesktopContextAt(e.clientX, e.clientY, undefined, installedApp.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (desktopLongPressFiredRef.current) {
                        desktopLongPressFiredRef.current = false;
                        return;
                      }
                      setSelectedDesktopApp(selectKey);
                      if (touchMode) {
                        handleLaunchInstalledApp(installedApp);
                        return;
                      }
                      const now = performance.now();
                      const isDouble =
                        desktopLastTapRef.current.appId === selectKey &&
                        now - desktopLastTapRef.current.time < 420;
                      desktopLastTapRef.current = { appId: selectKey, time: now };
                      if (isDouble) {
                        handleLaunchInstalledApp(installedApp);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    title={`${installedApp.name} — Right-click or long-press to uninstall`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleLaunchInstalledApp(installedApp);
                    }}
                    className={`group flex cursor-pointer touch-manipulation flex-col items-center justify-start gap-1 rounded-md px-1.5 py-2 text-center transition-colors ${
                      touchMode ? 'min-h-[82px]' : 'min-h-[72px]'
                    } ${
                      isSelected
                        ? 'bg-white/22 ring-1 ring-white/45 backdrop-blur-[2px]'
                        : 'bg-transparent hover:bg-white/14 active:bg-white/20'
                    }`}
                  >
                    <div
                      className={`relative flex items-center justify-center rounded-xl border border-white/25 bg-[#121c30]/75 shadow-[0_3px_8px_rgba(0,0,0,0.45)] backdrop-blur-md transition-transform group-active:scale-95 ${
                        touchMode ? 'h-11 w-11 text-2xl' : 'h-10 w-10 text-xl'
                      }`}
                    >
                      <span aria-hidden="true">{installedApp.icon || '🌐'}</span>
                      <span
                        className={`absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/25 shadow ${
                          isVmTool ? 'bg-indigo-600 text-white' : 'bg-[#0078d4] text-white'
                        }`}
                      >
                        {isVmTool ? (
                          <Cpu className="h-2.5 w-2.5" />
                        ) : (
                          <ExternalLink className="h-2.5 w-2.5" />
                        )}
                      </span>
                    </div>
                    <span className="max-w-full truncate text-[11.5px] font-medium leading-tight text-white [text-shadow:0_1px_4px_rgba(0,0,0,0.92),0_0_2px_rgba(0,0,0,0.85)]">
                      {installedApp.name}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* AUTHENTIC WINDOWS 11 APPLICATION WINDOWS (8px Rounded Chrome + Red-Hover Close) */}
            {windows.map((win) => {
              if (win.minimized) return null;
              const isActive = activeWinId === win.id;
              return (
                <div
                  key={win.id}
                  onPointerDown={() => focusWindow(win.id)}
                  style={
                    win.maximized
                      ? { inset: `0 0 ${taskbarHeightPx}px 0`, zIndex: win.zIndex }
                      : {
                          left: `${win.x}px`,
                          top: `${win.y}px`,
                          width: `${win.w}px`,
                          height: `${win.h}px`,
                          zIndex: win.zIndex,
                        }
                  }
                  className={`absolute flex flex-col overflow-hidden border bg-[#1c1f26] shadow-[0_18px_50px_rgba(0,0,0,0.58)] ${
                    win.maximized ? 'rounded-none border-white/10' : 'rounded-[8px]'
                  } ${isActive ? 'border-white/25' : 'border-white/10'}`}
                >
                  {/* Windows 11 Mica Title Bar */}
                  <div
                    onPointerDown={(e) => handleTitlePointerDown(e, win)}
                    onPointerMove={handleTitlePointerMove}
                    onPointerUp={handleTitlePointerUp}
                    onPointerCancel={handleTitlePointerUp}
                    onDoubleClick={() => toggleMaximize(win.id)}
                    className={`flex shrink-0 cursor-move touch-none items-center justify-between gap-2 border-b border-white/10 pl-3 ${
                      touchMode ? 'h-11' : 'h-9'
                    } ${isActive ? 'bg-[#1f2633]/95' : 'bg-[#181c24]/92'}`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <WindowsAppIcon
                        appId={win.id}
                        recycleHasItems={profile.recycleBin.length > 0}
                        className="h-4 w-4 shrink-0"
                      />
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {win.title}
                      </span>
                    </div>

                    {/* Classic Windows 11 Top-Right Controls: Minimize (—), Maximize (□), Red-Hover Close (✕) */}
                    <div
                      className="flex h-full shrink-0 items-stretch"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleMinimize(win.id)}
                        className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-white/10 hover:text-white ${
                          touchMode ? 'w-11' : 'w-10'
                        }`}
                        aria-label="Minimize"
                        title="Minimize"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMaximize(win.id)}
                        className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-white/10 hover:text-white ${
                          touchMode ? 'w-11' : 'w-10'
                        }`}
                        aria-label="Maximize"
                        title="Maximize / Restore"
                      >
                        <Square className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => closeWindow(win.id)}
                        className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-[#c42b1c] hover:text-white active:bg-[#b02315] ${
                          touchMode ? 'w-11' : 'w-10'
                        }`}
                        aria-label="Close"
                        title="Close"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Window App Content */}
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {win.id === 'this_pc' && (
                      <ThisPcApp
                        profile={profile}
                        onUpdateProfile={updateProfile}
                        workspaceFiles={workspaceFiles}
                        onCreateWorkspaceFile={onCreateWorkspaceFile}
                        onRenameWorkspaceFile={onRenameWorkspaceFile}
                        onDeleteWorkspaceFile={onDeleteWorkspaceFile}
                        onOpenInNotepad={handleOpenFileInNotepad}
                        onOpenInMediaViewer={handleOpenInMediaViewer}
                        touchMode={touchMode}
                        navigateRequest={thisPcTargetLocation}
                      />
                    )}
                    {win.id === 'chrome' && (
                      <ChromeBrowserApp
                        ref={chromeRef}
                        profile={profile}
                        onUpdateProfile={updateProfile}
                        injectedText={injectedText.target === 'chrome' ? injectedText.text : undefined}
                        onClearInjectedText={() => setInjectedText({ target: null, text: '' })}
                        onPushNavHistory={onPushNavHistory}
                        onOpenThisPcDownloads={handleOpenThisPcDownloads}
                      />
                    )}
                    {win.id === 'app_store' && (
                      <AppStoreApp
                        profile={profile}
                        onInstallApp={handleInstallDesktopApp}
                        onUninstallApp={handleUninstallDesktopApp}
                        onLaunchInstalledApp={handleLaunchInstalledApp}
                      />
                    )}
                    {win.id === 'terminal' && (
                      <PowerShellApp
                        profile={profile}
                        onUpdateProfile={updateProfile}
                        workspaceFiles={workspaceFiles}
                        onCreateWorkspaceFile={onCreateWorkspaceFile}
                        injectedText={
                          injectedText.target === 'terminal' ? injectedText.text : undefined
                        }
                        onClearInjectedText={() => setInjectedText({ target: null, text: '' })}
                        onCloseSelf={() => closeWindow('terminal')}
                        onOpenX86Runner={() => setEngineMode('browser_x86')}
                        runScriptRequest={terminalRunRequest}
                      />
                    )}
                    {win.id === 'notepad' && (
                      <NotepadApp
                        profile={profile}
                        doc={notepadDoc}
                        onSaveDoc={handleSaveNotepadDoc}
                        saveTriggerNonce={notepadSaveNonce}
                        injectedText={injectedText.target === 'notepad' ? injectedText.text : undefined}
                        onClearInjectedText={() => setInjectedText({ target: null, text: '' })}
                        onRunInTerminal={handleRunScriptInTerminal}
                      />
                    )}
                    {win.id === 'media_viewer' && (
                      <MediaPdfViewerApp
                        profile={profile}
                        onUpdateProfile={updateProfile}
                        initialNodeId={mediaViewerNodeId}
                      />
                    )}
                    {win.id === 'task_manager' && (
                      <TaskManagerApp
                        username={profile.username}
                        runningApps={windows.map((w) => ({
                          id: w.id,
                          title: w.title,
                          minimized: w.minimized,
                        }))}
                        onEndTask={closeWindow}
                        onQuickRepairUi={handleQuickRepairUi}
                      />
                    )}
                    {win.id === 'settings' && (
                      <WindowsSettingsApp
                        profile={profile}
                        onUpdateProfile={updateProfile}
                        onLockPc={handleLockPc}
                        storageHealth={storageHealth}
                        onCleanTempCache={handleCleanTempCache}
                        onDownloadBackupZip={handleDownloadBackupZip}
                        onQuickRepairUi={handleQuickRepairUi}
                        onOpenRemoteLink={() => setEngineMode('cloud_pc')}
                      />
                    )}
                    {win.id === 'calculator' && <CalculatorApp />}
                    {win.id === 'recycle_bin' && (
                      <RecycleBinApp profile={profile} onUpdateProfile={updateProfile} />
                    )}
                  </div>
                </div>
              );
            })}

            {/* SIMULTANEOUS MOVABLE MULTI-SERVER CLOUD PC SESSION WINDOWS */}
            {cloudWindows.map((session) => (
              <CloudSessionWindow
                key={session.windowId}
                session={session}
                isActive={activeCloudWinId === session.windowId}
                touchMode={touchMode}
                taskbarHeightPx={taskbarHeightPx}
                onFocus={() => handleFocusCloudWindow(session.windowId)}
                onTitlePointerDown={(e) => handleCloudTitlePointerDown(e, session)}
                onTitlePointerMove={handleCloudTitlePointerMove}
                onTitlePointerUp={handleCloudTitlePointerUp}
                onMinimize={() => handleToggleMinimizeCloudWindow(session.windowId)}
                onToggleMaximize={() => handleToggleMaximizeCloudWindow(session.windowId)}
                onClose={() => handleCloseCloudWindow(session.windowId)}
                onToggleAutoScale={() => handleToggleAutoScaleCloudWindow(session.windowId)}
                onUpdateConnection={(patch) =>
                  handleUpdateCloudConnection(session.windowId, session.serverId, patch)
                }
                onRegisterIframe={handleRegisterCloudIframe}
              />
            ))}

            {/* Long-Press Visual Ripple Ring */}
            {desktopRipple && (
              <span
                key={desktopRipple.id}
                style={{ left: `${desktopRipple.x - 24}px`, top: `${desktopRipple.y - 24}px` }}
                className="pointer-events-none absolute z-[65] h-12 w-12 animate-ping rounded-full border-2 border-[#60cdff] bg-[#60cdff]/25"
              />
            )}

            {/* Authentic Windows 11 Acrylic Right-Click / Long-Press Context Menu */}
            {contextMenu && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${contextMenu.x}px`,
                  top: `${contextMenu.y}px`,
                  backdropFilter: 'blur(20px)',
                }}
                className="absolute z-[65] w-52 rounded-xl border border-white/15 bg-[#1b2232]/90 p-1.5 text-xs text-zinc-100 shadow-2xl"
              >
                {contextMenu.installedAppId ? (
                  (() => {
                    const targetInstalled = (profile.installedDesktopApps || []).find(
                      (a) => a.id === contextMenu.installedAppId,
                    );
                    if (!targetInstalled) return null;
                    const isVmTool = targetInstalled.launchTarget === 'x86_vm';
                    return (
                      <>
                        <div className="flex items-center gap-2 border-b border-white/10 px-2.5 py-1.5">
                          <span className="text-base leading-none">{targetInstalled.icon || '🌐'}</span>
                          <span className="truncate text-[11px] font-semibold text-zinc-200">
                            {targetInstalled.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleLaunchInstalledApp(targetInstalled)}
                          className="mt-1 flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-semibold text-white hover:bg-white/10"
                        >
                          {isVmTool ? (
                            <Cpu className="h-3.5 w-3.5 text-indigo-300" />
                          ) : (
                            <ExternalLink className="h-3.5 w-3.5 text-[#60cdff]" />
                          )}
                          <span>{isVmTool ? 'Boot in x86 VM' : 'Open App'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openApp('app_store')}
                          className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                        >
                          <Store className="h-3.5 w-3.5 text-sky-300" />
                          <span>Manage in App Store</span>
                        </button>
                        <div className="my-1 border-t border-white/10" />
                        <button
                          type="button"
                          onClick={() => handleUninstallDesktopApp(targetInstalled.id)}
                          className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Uninstall from Desktop</span>
                        </button>
                      </>
                    );
                  })()
                ) : contextMenu.appId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openApp(contextMenu.appId!)}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-semibold text-white hover:bg-white/10"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-[#60cdff]" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const meta = APP_CATALOG.find((a) => a.id === contextMenu.appId);
                        setDesktopClipboard(meta?.title || contextMenu.appId || '');
                        showToast(`Copied "${meta?.shortTitle}" shortcut`);
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Copy className="h-3.5 w-3.5 text-sky-300" />
                      <span>Copy</span>
                    </button>
                    <button
                      type="button"
                      disabled={!desktopClipboard}
                      onClick={() => {
                        if (desktopClipboard) {
                          updateProfile((prev) => ({
                            ...prev,
                            files: [
                              ...prev.files,
                              {
                                id: `shortcut_${Date.now()}`,
                                name: `${desktopClipboard.replace(/\s+/g, '_')}.lnk.txt`,
                                parentPath: 'C:/Desktop',
                                kind: 'file',
                                content: `Windows Shortcut: ${desktopClipboard}\n`,
                                sizeBytes: 42,
                                updatedAt: Date.now(),
                              },
                            ],
                          }));
                          showToast('Pasted shortcut to C:/Desktop');
                        }
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10 disabled:opacity-40"
                    >
                      <Clipboard className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Paste</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const meta = APP_CATALOG.find((a) => a.id === contextMenu.appId);
                        setRenamingDesktopApp(contextMenu.appId!);
                        setRenameDesktopDraft(
                          desktopIconLabels[contextMenu.appId!] || meta?.shortTitle || '',
                        );
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        showToast('Core Windows shortcuts stay pinned for safety');
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setDesktopPropertiesApp(contextMenu.appId!);
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Info className="h-3.5 w-3.5 text-zinc-300" />
                      <span>Properties</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handleOpenFileInNotepad({
                          source: 'profile',
                          idOrPath: `note_${Date.now()}`,
                          name: `note-${Date.now().toString().slice(-4)}.txt`,
                          content: '',
                        });
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#60cdff]" />
                      <span>New Text Document</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const folderName = `New Folder ${Math.floor(10 + Math.random() * 89)}`;
                        updateProfile((prev) => ({
                          ...prev,
                          files: [
                            ...prev.files,
                            {
                              id: `dir_${Date.now()}`,
                              name: folderName,
                              parentPath: 'C:/Desktop',
                              kind: 'folder',
                              updatedAt: Date.now(),
                            },
                          ],
                        }));
                        showToast(`Created "${folderName}" in C:/Desktop`);
                        setContextMenu(null);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <FolderPlus className="h-3.5 w-3.5 text-amber-300" />
                      <span>New Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openApp('terminal')}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Terminal className="h-3.5 w-3.5 text-sky-300" />
                      <span>Open in PowerShell</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openApp('app_store')}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Store className="h-3.5 w-3.5 text-[#60cdff]" />
                      <span>Install Apps (App Store)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openApp('settings')}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-white/10"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#60cdff]" />
                      <span>Personalize Wallpaper</span>
                    </button>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={handleQuickRepairUi}
                      className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-emerald-300 hover:bg-white/10"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      <span>Quick Repair / Reset UI</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Desktop Shortcut Properties Modal */}
            {desktopPropertiesApp && (
              <div
                onClick={() => setDesktopPropertiesApp(null)}
                className="absolute inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xs rounded-xl border border-white/15 bg-[#1b2232]/95 p-4 text-xs text-zinc-100 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <div className="flex items-center gap-2">
                      <WindowsAppIcon appId={desktopPropertiesApp} className="h-5 w-5" />
                      <span className="font-semibold">
                        {APP_CATALOG.find((a) => a.id === desktopPropertiesApp)?.shortTitle} Properties
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDesktopPropertiesApp(null)}
                      className="rounded p-1 text-zinc-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <dl className="mt-3 space-y-2 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Target</dt>
                      <dd className="font-mono text-zinc-100">C:\Windows\Apps\{desktopPropertiesApp}.exe</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Type</dt>
                      <dd className="text-zinc-200">Windows 11 Application</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">User Session</dt>
                      <dd className="font-mono text-[#60cdff]">{profile.username}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {/* Authentic Windows Run Dialog (Win+R) */}
            {runDialogOpen && (
              <div
                onClick={() => setRunDialogOpen(false)}
                className="absolute inset-0 z-[72] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
              >
                <form
                  onSubmit={handleExecuteRunDialog}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm rounded-xl border border-white/15 bg-[#1b2232]/95 p-4 text-xs text-zinc-100 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-semibold text-white">Run (Win+R)</span>
                    <button
                      type="button"
                      onClick={() => setRunDialogOpen(false)}
                      className="rounded p-1 text-zinc-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-2.5 text-[11px] text-zinc-300">
                    Type the name of a program to open (e.g. <code>cmd</code>, <code>notepad</code>,{' '}
                    <code>calc</code>, <code>chrome</code>, <code>explorer</code>, <code>taskmgr</code>):
                  </p>
                  <input
                    type="text"
                    autoFocus
                    value={runCommandText}
                    onChange={(e) => setRunCommandText(e.target.value)}
                    className="mt-2.5 min-h-[38px] w-full rounded-lg border border-white/15 bg-black/40 px-3 font-mono text-xs text-white focus:border-[#60cdff] focus:outline-none"
                  />
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRunDialogOpen(false)}
                      className="min-h-[34px] rounded-lg border border-white/15 px-3 text-xs text-zinc-300 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[34px] rounded-lg bg-[#0078d4] px-4 text-xs font-semibold text-white hover:bg-[#1988dd]"
                    >
                      OK
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Precision Windows Arrow Cursor Overlay (Hidden inside Omni Bridge / VNC windows to prevent double cursors) */}
            {mousePadVisible && virtualCursor.visible && !hideWhiteCursorForOmniBridge && (
              <div
                style={{
                  transform: `translate3d(${virtualCursor.x}px, ${virtualCursor.y}px, 0)`,
                }}
                className="pointer-events-none absolute top-0 left-0 z-[75]"
              >
                <svg
                  width="22"
                  height="26"
                  viewBox="0 0 22 26"
                  fill="none"
                  className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
                >
                  <path
                    d="M2 2L2 21L7.4 15.8L11.2 23.2L14.2 21.7L10.4 14.3L17.8 14.3L2 2Z"
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}

            {/* AUTHENTIC WINDOWS 11 ACRYLIC START MENU */}
            {startMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  bottom: `${taskbarHeightPx + 10}px`,
                  backdropFilter: 'blur(24px)',
                }}
                className="absolute left-1/2 z-[60] w-[min(94%,420px)] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/18 bg-[#182235]/84 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
              >
                <div className="max-h-[60vh] overflow-y-auto p-4">
                  {/* Top Windows 11 Search Pill */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#60cdff]" />
                    <input
                      ref={startSearchRef}
                      type="text"
                      value={startSearch}
                      onChange={(e) => setStartSearch(e.target.value)}
                      placeholder="Search for apps, settings, and documents"
                      className="min-h-[38px] w-full rounded-full border border-white/15 bg-black/35 pr-4 pl-9 text-xs text-white placeholder:text-zinc-400 focus:border-[#60cdff] focus:outline-none"
                    />
                  </div>

                  <div className="mt-3.5 flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold text-zinc-200">Pinned</span>
                    <span className="text-[10.5px] text-zinc-400">Windows 11 Apps</span>
                  </div>

                  {/* Pinned Apps Grid */}
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {filteredStartApps.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => openApp(app.id)}
                        className={`flex touch-manipulation flex-col items-center justify-center gap-1.5 rounded-xl text-center transition-colors hover:bg-white/12 active:bg-white/18 ${
                          touchMode ? 'min-h-[76px] p-2.5' : 'min-h-[66px] p-2'
                        }`}
                      >
                        <WindowsAppIcon
                          appId={app.id}
                          recycleHasItems={profile.recycleBin.length > 0}
                          className={touchMode ? 'h-9 w-9' : 'h-8 w-8'}
                        />
                        <span className="max-w-full truncate text-[11px] font-medium text-zinc-100">
                          {app.shortTitle}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Installed Software & Web Apps from App Store */}
                  {filteredInstalledApps.length > 0 && (
                    <>
                      <div className="mt-3.5 flex items-center justify-between px-1">
                        <span className="text-[11px] font-semibold text-zinc-200">Installed Apps</span>
                        <span className="text-[10.5px] text-sky-300">
                          {filteredInstalledApps.length} installed
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-1.5">
                        {filteredInstalledApps.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => handleLaunchInstalledApp(app)}
                            className={`flex touch-manipulation flex-col items-center justify-center gap-1.5 rounded-xl text-center transition-colors hover:bg-white/12 active:bg-white/18 ${
                              touchMode ? 'min-h-[76px] p-2.5' : 'min-h-[66px] p-2'
                            }`}
                          >
                            <span
                              className={`flex items-center justify-center rounded-xl border border-white/15 bg-white/10 ${
                                touchMode ? 'h-9 w-9 text-xl' : 'h-8 w-8 text-lg'
                              }`}
                            >
                              {app.icon || '🌐'}
                            </span>
                            <span className="max-w-full truncate text-[11px] font-medium text-zinc-100">
                              {app.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Start Menu Profile & Power / Lock Footer */}
                <div className="flex items-center justify-between gap-2 border-t border-white/12 bg-black/28 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow"
                      style={{ backgroundColor: profile.accentColor || '#0078d4' }}
                    >
                      {profile.username.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {profile.username}
                      </div>
                      <div className="text-[10px] text-zinc-400">Isolated Local Session</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleLockPc}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2.5 text-xs font-medium text-white hover:bg-white/15"
                      title="Switch User / Lock PC"
                    >
                      <Lock className="h-3.5 w-3.5 text-[#60cdff]" />
                      <span>Switch User</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLockPc}
                      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/15 bg-white/8 text-zinc-200 hover:bg-rose-500/25 hover:text-rose-200"
                      title="Lock PC"
                      aria-label="Lock PC"
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* AUTHENTIC WINDOWS 11 ACRYLIC FROSTED GLASS TASKBAR & SYSTEM TRAY */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                height: `${taskbarHeightPx}px`,
                backdropFilter: 'blur(16px)',
              }}
              className="mt-auto flex shrink-0 items-center justify-between gap-1.5 border-t border-white/18 bg-[#0e1726]/74 pl-2 text-white shadow-[0_-4px_24px_rgba(0,0,0,0.35)]"
            >
              {/* Left: Touch Mode Pill + Single Keys Pill + Virtual Mouse Pill */}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updateProfile((prev) => ({
                      ...prev,
                      touchModeEnabled: !prev.touchModeEnabled,
                    }))
                  }
                  title={`Windows 11 Touch Mode: ${touchMode ? 'ON' : 'OFF'}`}
                  className={`inline-flex touch-manipulation items-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    touchMode ? 'h-9' : 'h-8'
                  } ${
                    touchMode
                      ? 'border-[#60cdff]/50 bg-[#0078d4]/30 text-[#bae6fd]'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <Hand className="h-3.5 w-3.5 shrink-0" />
                  <span>Touch: {touchMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleOsk()}
                  title="Toggle 6-Row Full PC On-Screen Virtual Keyboard"
                  aria-label="Toggle Full PC On-Screen Keyboard"
                  className={`inline-flex touch-manipulation items-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    touchMode ? 'h-9' : 'h-8'
                  } ${
                    oskVisible
                      ? 'border-[#60cdff] bg-[#0078d4] text-white shadow-sm'
                      : 'border-white/15 bg-white/10 text-zinc-100 hover:border-[#60cdff]/50 hover:bg-white/18'
                  }`}
                >
                  <span aria-hidden="true">⌨️</span>
                  <span>Keys</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleMousePad()}
                  title={`Virtual Mouse / Trackpad: ${mousePadVisible ? 'ON' : 'OFF'}`}
                  aria-label="Toggle Virtual Mouse Pad"
                  className={`inline-flex touch-manipulation items-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    touchMode ? 'h-9' : 'h-8'
                  } ${
                    mousePadVisible
                      ? 'border-[#60cdff] bg-[#0078d4] text-white shadow-sm'
                      : 'border-white/15 bg-white/10 text-zinc-100 hover:border-[#60cdff]/50 hover:bg-white/18'
                  }`}
                >
                  <span aria-hidden="true">🖱️</span>
                  <span>Mouse</span>
                </button>
              </div>

              {/* Center: Windows 11 4-Pane Start Button + Search Pill + Pinned & Running App Icons */}
              <div className="flex min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto px-1">
                {/* 4-Pane Blue Windows 11 Start Button */}
                <button
                  type="button"
                  onClick={() => toggleStartMenu()}
                  className={`inline-flex shrink-0 touch-manipulation items-center justify-center rounded-md transition-colors ${
                    touchMode ? 'h-10 w-10' : 'h-9 w-9'
                  } ${startMenuOpen ? 'bg-white/18' : 'hover:bg-white/12 active:bg-white/20'}`}
                  title="Start"
                  aria-label="Start Menu"
                >
                  <WindowsStartLogo className={touchMode ? 'h-5 w-5' : 'h-[18px] w-[18px]'} />
                </button>

                {/* Windows 11 Search Pill */}
                <button
                  type="button"
                  onClick={() => {
                    toggleStartMenu(true);
                    window.setTimeout(() => startSearchRef.current?.focus(), 60);
                  }}
                  className={`hidden shrink-0 touch-manipulation items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 text-[11px] text-zinc-200 transition-colors hover:bg-white/16 sm:inline-flex ${
                    touchMode ? 'h-9' : 'h-8'
                  }`}
                  title="Search Windows"
                >
                  <Search className="h-3.5 w-3.5 text-[#60cdff]" />
                  <span>Search</span>
                </button>

                {/* Pinned & Active Windows 11 Taskbar Icons */}
                {taskbarApps.map((appId) => {
                  const openWin = windows.find((w) => w.id === appId);
                  const isActive = activeWinId === appId && openWin && !openWin.minimized;
                  const meta = APP_CATALOG.find((a) => a.id === appId);

                  return (
                    <button
                      key={appId}
                      type="button"
                      onClick={() => {
                        if (!openWin) openApp(appId);
                        else if (isActive) toggleMinimize(appId);
                        else focusWindow(appId);
                      }}
                      title={meta?.shortTitle || appId}
                      className={`relative inline-flex shrink-0 touch-manipulation items-center justify-center rounded-md transition-colors ${
                        touchMode ? 'h-10 w-10' : 'h-9 w-9'
                      } ${
                        isActive
                          ? 'bg-white/16 ring-1 ring-white/15'
                          : 'hover:bg-white/12 active:bg-white/18'
                      }`}
                    >
                      <WindowsAppIcon
                        appId={appId}
                        recycleHasItems={profile.recycleBin.length > 0}
                        className={touchMode ? 'h-6 w-6' : 'h-5 w-5'}
                      />
                      {/* Windows 11 Running / Active Bottom Indicator Pill */}
                      {openWin && (
                        <span
                          className={`absolute bottom-0.5 rounded-full transition-all ${
                            isActive
                              ? 'h-[3px] w-4 bg-[#60cdff]'
                              : 'h-[3px] w-1.5 bg-white/60'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}

                {/* Active Multi-Server Cloud PC Windows on Taskbar (1-Tap Switching) */}
                {cloudWindows.map((session) => {
                  const isActiveCloud = activeCloudWinId === session.windowId && !session.minimized;
                  return (
                    <button
                      key={session.windowId}
                      type="button"
                      onClick={() => {
                        if (isActiveCloud) handleToggleMinimizeCloudWindow(session.windowId);
                        else handleFocusCloudWindow(session.windowId);
                      }}
                      title={`Cloud PC: ${session.name}`}
                      className={`relative inline-flex max-w-[110px] shrink-0 touch-manipulation items-center gap-1.5 rounded-md border px-2 text-[10.5px] font-medium transition-colors ${
                        touchMode ? 'h-10' : 'h-9'
                      } ${
                        isActiveCloud
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/10 bg-white/8 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                      <Cloud className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                      <span className="hidden truncate sm:inline">{session.name}</span>
                      <span
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 rounded-full transition-all ${
                          isActiveCloud
                            ? 'h-[3px] w-5 bg-emerald-400'
                            : 'h-[3px] w-2 bg-emerald-300/60'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Right: System Tray (Wi-Fi, Volume, Battery %, Live 2-Line Time/Date, Show Desktop Sliver) */}
              <div className="flex h-full shrink-0 items-center gap-1">
                {/* Wi-Fi + Volume + Battery % */}
                <div className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-zinc-200 hover:bg-white/10 md:flex">
                  <Wifi className="h-3.5 w-3.5" />
                  <Volume2 className="h-3.5 w-3.5" />
                  <span className="inline-flex items-center gap-0.5 font-mono text-[10.5px] tabular-nums">
                    <BatteryCharging className="h-3.5 w-3.5 text-emerald-300" />
                    <span>{batteryPct}%</span>
                  </span>
                </div>

                {/* Live 2-Line Time & Date */}
                <div className="flex flex-col items-end justify-center rounded-md px-1.5 py-0.5 text-right leading-[1.15] tabular-nums hover:bg-white/10">
                  <span className="text-[11px] font-medium text-white">{timeText}</span>
                  <span className="text-[10px] text-zinc-300">{dateText}</span>
                </div>

                {/* Far-Right Edge "Show Desktop" Sliver */}
                <button
                  type="button"
                  onClick={handleShowDesktopSliver}
                  title="Show Desktop (Minimize / Restore All)"
                  aria-label="Show Desktop"
                  className="h-full w-2.5 touch-manipulation border-l border-white/20 bg-white/[0.03] transition-colors hover:bg-white/25 active:bg-white/35"
                />
              </div>
            </div>
          </div>
        )}

        {engineMode === 'cloud_pc' && (
          <CloudPcView
            profile={profile}
            onUpdateProfile={updateProfile}
            openSessions={cloudWindows}
            onLaunchServerWindow={handleLaunchCloudServerWindow}
            onFocusServerWindow={handleFocusCloudWindow}
            onCloseServerWindow={handleCloseCloudWindow}
            onTileCloudWindows={handleTileCloudWindows}
            onSwitchToInstantMode={() => setEngineMode('instant_windows')}
          />
        )}

        {engineMode === 'browser_x86' && (
          <BrowserX86PcView ref={x86Ref} username={profile.username} />
        )}

        {/* Floating Hardware Keyboard Button in Cloud PC / Offline x86 modes too */}
        {engineMode !== 'instant_windows' && (
          <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleOsk()}
              title="Toggle 6-Row On-Screen Virtual Keyboard"
              className={`inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-xl backdrop-blur-md ${
                oskVisible
                  ? 'border-[#60cdff] bg-[#0078d4] text-white'
                  : 'border-white/15 bg-zinc-950/90 text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              <Keyboard className="h-4 w-4" />
              <span>Keys</span>
            </button>
            <button
              type="button"
              onClick={() => toggleMousePad()}
              title="Toggle Virtual Mouse Pad"
              className={`inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-xl backdrop-blur-md ${
                mousePadVisible
                  ? 'border-[#60cdff] bg-[#0078d4] text-white'
                  : 'border-white/15 bg-zinc-950/90 text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              <span aria-hidden="true">🖱️</span>
              <span>Mouse</span>
            </button>
          </div>
        )}

        {toastMsg && (
          <div className="pointer-events-none absolute top-3 right-3 z-[80] rounded-lg border border-[#60cdff]/40 bg-[#10192b]/92 px-3 py-1.5 text-xs font-medium text-sky-100 shadow-lg backdrop-blur-md">
            {toastMsg}
          </div>
        )}
      </div>

      {/* FULL 6-ROW HARDWARE-GRADE ON-SCREEN VIRTUAL KEYBOARD (OSK) + PHONE KEYBOARD MODE */}
      <WindowsOskKeyboard
        visible={oskVisible}
        autoPopEnabled={profile.autoPopOsk}
        onToggleAutoPop={(next) => updateProfile((prev) => ({ ...prev, autoPopOsk: next }))}
        onClose={() => setOskVisible(false)}
        onHardwareKey={handleHardwareOskKey}
        onSendText={handleOskSendText}
        onSendPaste={handleOskSendPaste}
      />

      {/* OPTIONAL MOVABLE / DOCKABLE VIRTUAL MOUSE PAD (OFF by default) */}
      <VirtualMousePad
        visible={mousePadVisible}
        onClose={() => toggleMousePad(false)}
        onMove={handleVirtualMouseMove}
        onClickAction={handleVirtualMouseClick}
        onScroll={handleVirtualMouseScroll}
      />
    </div>
  );
});
