import {
  BookOpen,
  Clapperboard,
  FolderCode,
  Globe,
  KeyRound,
  MessageSquareCode,
  Monitor,
  PanelLeft,
  PanelRight,
  Play,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiKeysView } from './components/ApiKeysView';
import {
  HistoryDrawer,
  MemoryManagerModal,
  SkillsManagerModal,
} from './components/ChatDrawerModals';
import { ChatMessageRoutedMedia, ChatToolsView } from './components/ChatToolsView';
import { FilesView } from './components/FilesView';
import { LivePreviewView } from './components/LivePreviewView';
import { IncomingMp4StudioDraft } from './components/media/CreatorRenderStudio';
import { MediaStudioView, MediaSubTab } from './components/MediaStudioView';
import { PcWorkstationHandle, PcWorkstationView } from './components/PcWorkstationView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SeoGeneratorModal } from './components/SeoGeneratorModal';
import { StudioToolsDrawer } from './components/StudioToolsDrawer';
import { OPEN_USER_GUIDE_EVENT, UserGuideModal } from './components/UserGuideModal';
import {
  hasCompletedWalkthrough,
  markWalkthroughCompleted,
  WelcomeWalkthrough,
} from './components/WelcomeWalkthrough';
import { Mp4StudioAutoFlowPrefs } from './data/creatorPresets';
import { GuideTabId } from './data/guideContent';
import {
  inferLanguageFromPath,
  STARTER_WORKSPACE_FILES,
} from './data/starterWorkspace';
import { sanitizeSkillRulebookText } from './services/attachmentProcessor';
import { applyScene2dTemplateToStoryboard } from './services/characterRig2dEngine';
import {
  loadCinemaStyleSelection,
  resolveEffectiveCinemaStyle,
} from './services/cinemaStyleStore';
import { sanitizeAndNormalizeBlueprint } from './services/blueprintContractSanitizer';
import {
  ALL_CUSTOM_LIBRARY_AUTO_ID,
  findExplicitMatchingLibraryGroup,
  isEligibleForGlobalHostOverride,
  listGroupedSavedCustomCharacters,
  loadActiveCustomCharacterOverrideId,
  loadCustomCharacterLibraryOverrideEnabled,
} from './services/customCharacterLibrary';
import { globalMediaManager } from './services/globalMediaManager';
import {
  enrichStoryboardWithMasterBlueprint,
  MasterBlueprintGlobalPatch,
} from './services/masterBlueprintAiEngine';
import {
  applyIterativeChatEditToStoryboard,
  BEGINNER_QUICK_TOPIC_CHIPS,
  buildDirectorConfigFromStoryboard,
  classifyDirectorChatIntent,
  detectsDirectMp4RenderRequest,
  detectsExplicitVideoCreationRequest,
  detectsMp4ApplyOrSendCommand,
  extractLatestChatScriptFromHistory,
  loadLiveMp4ProjectSnapshot,
  routeChatMediaAttachmentsToStoryboard,
  saveLiveMp4ProjectSnapshot,
} from './services/mp4ChatDirectorEngine';
import {
  buildStoryboardFromChatText,
  detectBrandPresetFromText,
  detectVoicePersonaFromScript,
  DirectorConversationTurn,
  isDefaultGenericBrand,
  loadMp4StudioAutoFlowPrefs,
  loadSavedBrandProfile,
  MP4_STUDIO_SYNC_EVENT,
  saveBrandProfile,
  saveMp4StudioAutoFlowPrefs,
  validateAndRepairStoryboardJson,
} from './services/mp4DirectorService';
import {
  createEmptySession,
  deleteSessionFromDb,
  deriveSmartSessionTitle,
  loadAllSessionsFromDb,
  saveMultipleSessionsToDb,
  saveSessionToDb,
} from './services/historyDb';
import {
  detectAutoMemoryFact,
  enhancePromptWithFastModel,
  generateMp4DirectorConfigFromIdea,
  runAgentWithAutoFallback,
} from './services/llmClient';
import { incrementDailyUsage } from './services/modelDiscoveryService';
import { SelectableModelOption } from './services/modelRouter';
import {
  buildStudioBackupJson,
  loadApiKeys,
  loadCloudflareConfig,
  loadCustomSkills,
  loadElevenLabsKeys,
  loadMemories,
  loadSeoForm,
  loadStickyModelLocks,
  loadVideoApiKeys,
  loadWorkspaceFiles,
  loadWorkspaceProjectName,
  parseStudioBackupJson,
  saveApiKeys,
  saveCloudflareConfig,
  saveCustomSkills,
  saveElevenLabsKeys,
  saveMemories,
  saveSeoForm,
  saveVideoApiKeys,
  saveWorkspaceFiles,
  saveWorkspaceProjectName,
  STICKY_LOCKS_EVENT,
  triggerFileDownload,
  updateStickyModelLock,
} from './services/storage';
import { sanitizeWorkspacePath } from './services/toolEngine';
import { pickBestEntryFile } from './services/projectImportService';
import { loadWorkspaceFilesFromDb, saveWorkspaceFilesToDb } from './services/workspaceDb';
import { ElevenLabsQuotaResult } from './services/ttsService';
import {
  ApiKeyEntry,
  AssistantPresetId,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  CloudflareConfig,
  ConsoleEntry,
  CustomSkill,
  ElevenLabsKeyEntry,
  KeyHealthStatus,
  MemoryItem,
  Mp4DirectorAutoConfig,
  SeoFormState,
  StickyLockCategory,
  StickyModelLocksState,
  StudioTab,
  VideoApiKeyEntry,
  VirtualFile,
} from './types/studio';

const NAV_TABS: Array<{
  id: StudioTab;
  label: string;
  shortLabel: string;
  icon: typeof MessageSquareCode;
}> = [
  { id: 'chat', label: 'Chat & Tools', shortLabel: 'Chat', icon: MessageSquareCode },
  { id: 'files', label: 'Files', shortLabel: 'Files', icon: FolderCode },
  { id: 'preview', label: 'Preview & Debug', shortLabel: 'Preview', icon: Play },
  { id: 'media', label: 'Media Studio', shortLabel: 'Media', icon: Clapperboard },
  { id: 'pc', label: 'Windows PC', shortLabel: 'PC', icon: Monitor },
  { id: 'keys', label: 'API Keys', shortLabel: 'API Keys', icon: KeyRound },
];

const NAV_ROUTE_STORAGE_KEY = 'omniflow_active_route_v1';
const VALID_STUDIO_TABS: StudioTab[] = ['chat', 'files', 'preview', 'media', 'pc', 'keys'];
const VALID_MEDIA_SUBTABS: MediaSubTab[] = ['image', 'animation', 'voice', 'video', 'bridge', 'rig'];

function resolveInitialNavigationRoute(): { tab: StudioTab; mediaSubTab: MediaSubTab } {
  let tab: StudioTab = 'chat';
  let mediaSubTab: MediaSubTab = 'image';

  // 1. Check URL hash first (e.g., #/media/bridge, #/media/rig, #/chat, #/files)
  try {
    const rawHash = (window.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
    if (rawHash) {
      const [seg1, seg2] = rawHash.split('/').filter(Boolean);
      const normalizedTab =
        seg1 === 'mp4-studio' || seg1 === 'mp4' || seg1 === 'quick-reel' || seg1 === 'rig-studio'
          ? 'media'
          : seg1;
      if (VALID_STUDIO_TABS.includes(normalizedTab as StudioTab)) {
        tab = normalizedTab as StudioTab;
        if (seg1 === 'mp4-studio' || seg1 === 'mp4') {
          mediaSubTab = 'bridge';
        } else if (seg1 === 'rig-studio') {
          mediaSubTab = 'rig';
        } else if (seg1 === 'quick-reel') {
          mediaSubTab = 'video';
        } else if (seg2) {
          const normalizedSub =
            seg2 === 'mp4-studio' || seg2 === 'mp4' || seg2 === 'mp4_studio'
              ? 'bridge'
              : seg2 === 'rig-studio' || seg2 === 'rig_studio'
                ? 'rig'
                : seg2;
          if (VALID_MEDIA_SUBTABS.includes(normalizedSub as MediaSubTab)) {
            mediaSubTab = normalizedSub as MediaSubTab;
          }
        }
        return { tab, mediaSubTab };
      }
    }
  } catch {
    // ignore hash parse errors
  }

  // 2. Fallback to localStorage saved route
  try {
    const raw = localStorage.getItem(NAV_ROUTE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { tab?: string; mediaSubTab?: string };
      if (parsed.tab && VALID_STUDIO_TABS.includes(parsed.tab as StudioTab)) {
        tab = parsed.tab as StudioTab;
      }
      if (parsed.mediaSubTab && VALID_MEDIA_SUBTABS.includes(parsed.mediaSubTab as MediaSubTab)) {
        mediaSubTab = parsed.mediaSubTab as MediaSubTab;
      }
    }
  } catch {
    // ignore storage errors
  }

  return { tab, mediaSubTab };
}

export function App() {
  const initialRouteRef = useRef<{ tab: StudioTab; mediaSubTab: MediaSubTab } | null>(null);
  if (!initialRouteRef.current) {
    initialRouteRef.current = resolveInitialNavigationRoute();
  }
  const [activeTab, setActiveTab] = useState<StudioTab>(() => initialRouteRef.current!.tab);
  const [pcTheaterMode, setPcTheaterMode] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [desktopSplitPreview, setDesktopSplitPreview] = useState(false);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [injectedPrompt, setInjectedPrompt] = useState<{ text: string; nonce: number } | null>(
    null,
  );

  const pcWorkstationRef = useRef<PcWorkstationHandle>(null);
  const lastBuilderPresetRef = useRef<AssistantPresetId>('web_builder');
  const tabHistoryRef = useRef<StudioTab[]>([]);
  const activeTabRef = useRef<StudioTab>(activeTab);
  const lastExitBackRef = useRef<number>(0);
  const exitToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const pushNavHistory = useCallback(() => {
    try {
      // Single-sentinel guard: only push a guard entry if we are sitting on root (or unguarded)
      // so repeated internal actions & iframe loads never bloat or desync mobile Back navigation.
      if (window.history.state?.omniflowSentinel !== 'guard') {
        window.history.pushState({ omniflowSentinel: 'guard', omniflowDepth: Date.now() }, '');
      }
    } catch {
      // ignore restricted history environments
    }
  }, []);

  const navigateMainTab = useCallback(
    (nextTab: StudioTab) => {
      if (nextTab === activeTabRef.current) return;
      tabHistoryRef.current = [...tabHistoryRef.current.slice(-24), activeTabRef.current];
      pushNavHistory();
      setActiveTab(nextTab);
    },
    [pushNavHistory],
  );

  const [apiKeys, setApiKeys] = useState<ApiKeyEntry[]>(() => loadApiKeys());
  const [videoApiKeys, setVideoApiKeys] = useState<VideoApiKeyEntry[]>(() => loadVideoApiKeys());
  const [elevenLabsKeys, setElevenLabsKeys] = useState<ElevenLabsKeyEntry[]>(() =>
    loadElevenLabsKeys(),
  );
  const [cloudflareConfig, setCloudflareConfig] = useState<CloudflareConfig>(() =>
    loadCloudflareConfig(),
  );
  const [stickyLocks, setStickyLocks] = useState<StickyModelLocksState>(() =>
    loadStickyModelLocks(),
  );
  const [preferredKeyId, setPreferredKeyId] = useState<string>('auto');
  const [activePreset, setActivePreset] = useState<AssistantPresetId>(() => {
    try {
      const saved = localStorage.getItem('omniflow_active_preset_v1');
      if (saved === 'render_bridge') {
        return 'mp4_director';
      }
      if (
        saved === 'normal_chat' ||
        saved === 'web_builder' ||
        saved === 'bug_fixer' ||
        saved === 'seo_schema' ||
        saved === 'script_writer' ||
        saved === 'mp4_director'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'web_builder';
  });
  const normalChatWebPrefRef = useRef<boolean>(true);

  const [files, setFiles] = useState<VirtualFile[]>(() => loadWorkspaceFiles());
  const [workspaceProjectName, setWorkspaceProjectName] = useState<string>(() =>
    loadWorkspaceProjectName(),
  );
  const [activeFilePath, setActiveFilePath] = useState<string>(() => {
    const initial = loadWorkspaceFiles();
    return initial[0]?.path || 'index.html';
  });

  // Multi-Session Chat History (IndexedDB-backed)
  const initialSessionRef = useRef<ChatSession | null>(null);
  if (!initialSessionRef.current) {
    initialSessionRef.current = createEmptySession();
  }
  const [sessions, setSessions] = useState<ChatSession[]>(() => [initialSessionRef.current!]);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => initialSessionRef.current!.id,
  );

  // Persistent AI Memory & Custom Skills (including uploaded .zip Active Skill Rulebook)
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [skills, setSkills] = useState<CustomSkill[]>(() =>
    loadCustomSkills().map((skill) =>
      skill.id.startsWith('skill_zip_') || /Active Skill Rulebook/i.test(skill.name)
        ? {
            ...skill,
            instructions:
              sanitizeSkillRulebookText(skill.instructions) || skill.instructions,
            outputFormat: skill.outputFormat
              ? sanitizeSkillRulebookText(skill.outputFormat)
              : '',
          }
        : skill,
    ),
  );
  const [activeSkillId, setActiveSkillId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('omniflow_active_skill_id_v1') || null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (activeSkillId) {
        localStorage.setItem('omniflow_active_skill_id_v1', activeSkillId);
      } else {
        localStorage.removeItem('omniflow_active_skill_id_v1');
      }
    } catch {
      // ignore
    }
  }, [activeSkillId]);
  const [autoMemoryNotice, setAutoMemoryNotice] = useState<{ id: string; content: string } | null>(
    null,
  );

  // Drawer & Modal states
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [skillsModalOpen, setSkillsModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideInitialTab, setGuideInitialTab] = useState<GuideTabId>('getting_started');
  const [walkthroughOpen, setWalkthroughOpen] = useState<boolean>(() => !hasCompletedWalkthrough());

  const [seoForm, setSeoForm] = useState<SeoFormState>(() => loadSeoForm());
  const [seoModalOpen, setSeoModalOpen] = useState(false);

  const openGuide = useCallback(
    (tab: GuideTabId = 'getting_started') => {
      setGuideInitialTab(tab);
      setGuideOpen(true);
      pushNavHistory();
    },
    [pushNavHistory],
  );

  // Allow any contextual "?" Quick-Help popover to open the central User Guide to its matching tab
  useEffect(() => {
    const onOpenGuideEvent = (ev: Event) => {
      const custom = ev as CustomEvent<{ tab?: GuideTabId }>;
      openGuide(custom.detail?.tab || 'getting_started');
    };
    window.addEventListener(OPEN_USER_GUIDE_EVENT, onOpenGuideEvent);
    return () => window.removeEventListener(OPEN_USER_GUIDE_EVENT, onOpenGuideEvent);
  }, [openGuide]);

  const [mediaSubTab, setMediaSubTab] = useState<MediaSubTab>(
    () => initialRouteRef.current!.mediaSubTab,
  );

  // Initialize strict global single-active-player & viewport auto-pause media manager once
  useEffect(() => {
    globalMediaManager.init();
  }, []);

  // Sync active main tab + Media sub-tab to URL hash & localStorage and pause all active media on tab switch
  useEffect(() => {
    globalMediaManager.pauseAll();
    try {
      localStorage.setItem(
        NAV_ROUTE_STORAGE_KEY,
        JSON.stringify({ tab: activeTab, mediaSubTab }),
      );
      const nextHash = activeTab === 'media' ? `#/media/${mediaSubTab}` : `#/${activeTab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(window.history.state, '', nextHash);
      }
    } catch {
      // ignore restricted history/storage environments
    }
  }, [activeTab, mediaSubTab]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = resolveInitialNavigationRoute();
      setActiveTab(parsed.tab);
      if (parsed.tab === 'media') {
        setMediaSubTab(parsed.mediaSubTab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [voiceScript, setVoiceScript] = useState(
    'Welcome to OmniFlow Mobile AI & Media Studio. Build apps, edit thumbnails, and generate clean voiceovers right in your smartphone browser.',
  );
  const [sharedVideoAudio, setSharedVideoAudio] = useState<{
    blob: Blob;
    label: string;
  } | null>(null);

  // Shared Browser-Native MP4 Studio Auto-Flow state (synced between Studio Controls & MP4 Studio)
  const [autoFlowPrefs, setAutoFlowPrefs] = useState<Mp4StudioAutoFlowPrefs>(() =>
    loadMp4StudioAutoFlowPrefs(),
  );
  const [incomingStudioDraft, setIncomingStudioDraft] = useState<IncomingMp4StudioDraft | null>(
    null,
  );
  const [chatMediaByMessageId, setChatMediaByMessageId] = useState<
    Record<
      string,
      ChatMessageRoutedMedia & { bgmFile?: File; voiceoverFile?: File }
    >
  >({});

  useEffect(() => {
    const onSync = () => {
      setAutoFlowPrefs(loadMp4StudioAutoFlowPrefs());
    };
    window.addEventListener(MP4_STUDIO_SYNC_EVENT, onSync);
    return () => window.removeEventListener(MP4_STUDIO_SYNC_EVENT, onSync);
  }, []);

  const handleChangeAutoFlowPrefs = useCallback((next: Mp4StudioAutoFlowPrefs) => {
    setAutoFlowPrefs(saveMp4StudioAutoFlowPrefs(next));
  }, []);

  const [enableTools, setEnableTools] = useState(true);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [progressText, setProgressText] = useState('');

  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [previewRevision, setPreviewRevision] = useState(1);

  const abortControllerRef = useRef<AbortController | null>(null);
  const filesRef = useRef<VirtualFile[]>(files);
  const consoleRef = useRef<ConsoleEntry[]>(consoleEntries);

  // Hydrate multi-session chat history from IndexedDB on initial mount
  useEffect(() => {
    let cancelled = false;
    void loadAllSessionsFromDb().then((loaded) => {
      if (cancelled || loaded.length === 0) return;
      setSessions(loaded);
      setActiveSessionId(loaded[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Multi-Level Mobile Back-Button & In-App History Interceptor + Double-Back Exit Guard
  const modalsRef = useRef({
    toolsDrawerOpen,
    seoModalOpen,
    historyDrawerOpen,
    memoryModalOpen,
    skillsModalOpen,
    guideOpen,
    walkthroughOpen,
    zenMode,
  });
  useEffect(() => {
    modalsRef.current = {
      toolsDrawerOpen,
      seoModalOpen,
      historyDrawerOpen,
      memoryModalOpen,
      skillsModalOpen,
      guideOpen,
      walkthroughOpen,
      zenMode,
    };
  }, [
    toolsDrawerOpen,
    seoModalOpen,
    historyDrawerOpen,
    memoryModalOpen,
    skillsModalOpen,
    guideOpen,
    walkthroughOpen,
    zenMode,
  ]);

  useEffect(() => {
    // Establish sentinel root + guard entry so a single Back press never exits accidentally
    try {
      if (!window.history.state?.omniflowSentinel) {
        window.history.replaceState({ omniflowSentinel: 'root' }, '');
        window.history.pushState({ omniflowSentinel: 'guard', omniflowDepth: Date.now() }, '');
      }
    } catch {
      // ignore restricted history environments
    }

    const ensureSentinelGuard = () => {
      try {
        if (window.history.state?.omniflowSentinel !== 'guard') {
          window.history.pushState({ omniflowSentinel: 'guard', omniflowDepth: Date.now() }, '');
        }
      } catch {
        // ignore
      }
    };

    const handlePopState = () => {
      const m = modalsRef.current;
      // Close any top-level OmniFlow drawer/modal first
      if (m.walkthroughOpen) {
        markWalkthroughCompleted();
        setWalkthroughOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.guideOpen) {
        setGuideOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.toolsDrawerOpen) {
        setToolsDrawerOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.seoModalOpen) {
        setSeoModalOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.memoryModalOpen) {
        setMemoryModalOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.skillsModalOpen) {
        setSkillsModalOpen(false);
        ensureSentinelGuard();
        return;
      }
      if (m.historyDrawerOpen) {
        setHistoryDrawerOpen(false);
        ensureSentinelGuard();
        return;
      }

      // Steps 1, 2, 3: Windows PC overlays (OSK / Mouse Pad / Start Menu) -> Chrome history -> Topmost Window
      if (activeTabRef.current === 'pc' && pcWorkstationRef.current?.handleBackPress()) {
        ensureSentinelGuard();
        return;
      }

      // Exit fullscreen Zen Mode cleanly on Back press
      if (m.zenMode) {
        setZenMode(false);
        ensureSentinelGuard();
        return;
      }

      // Step 4: Return to previously active OmniFlow main tab
      if (tabHistoryRef.current.length > 0) {
        const prevTab = tabHistoryRef.current.pop()!;
        setActiveTab(prevTab);
        ensureSentinelGuard();
        return;
      }

      // Root screen Double-Back Exit Guard (2-second window)
      const now = Date.now();
      if (now - lastExitBackRef.current < 2000) {
        setExitToastVisible(false);
        if (exitToastTimerRef.current) {
          window.clearTimeout(exitToastTimerRef.current);
          exitToastTimerRef.current = null;
        }
        // Allow browser exit
        if (window.history.state?.omniflowSentinel === 'root') {
          window.history.back();
        }
        return;
      }

      lastExitBackRef.current = now;
      setExitToastVisible(true);
      if (exitToastTimerRef.current) {
        window.clearTimeout(exitToastTimerRef.current);
      }
      exitToastTimerRef.current = window.setTimeout(() => {
        setExitToastVisible(false);
        exitToastTimerRef.current = null;
      }, 2000);

      // Re-push sentinel guard so the app stays open on the first Back press
      try {
        window.history.pushState({ omniflowSentinel: 'guard', omniflowDepth: Date.now() }, '');
      } catch {
        // ignore
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (exitToastTimerRef.current) {
        window.clearTimeout(exitToastTimerRef.current);
      }
    };
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || initialSessionRef.current!,
    [sessions, activeSessionId],
  );
  const messages = activeSession.messages;

  const activeSkill = useMemo(
    () => skills.find((s) => s.id === activeSkillId) || null,
    [skills, activeSkillId],
  );

  const updateActiveSessionMessages = useCallback(
    (updater: (prev: ChatMessage[]) => ChatMessage[], maybeFirstPrompt?: string) => {
      setSessions((prevSessions) => {
        const nextSessions = prevSessions.map((sess) => {
          if (sess.id !== activeSession.id) return sess;
          const nextMessages = updater(sess.messages);
          const nextTitle =
            sess.title === 'New Chat' && maybeFirstPrompt
              ? deriveSmartSessionTitle(maybeFirstPrompt)
              : sess.title;
          const updated: ChatSession = {
            ...sess,
            title: nextTitle,
            updatedAt: Date.now(),
            messages: nextMessages,
          };
          void saveSessionToDb(updated);
          return updated;
        });
        return nextSessions.sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    [activeSession.id],
  );

  // Hydrate large imported multi-file workspaces from IndexedDB on initial mount
  useEffect(() => {
    let cancelled = false;
    void loadWorkspaceFilesFromDb().then((dbFiles) => {
      if (cancelled || !dbFiles || dbFiles.length === 0) return;
      setFiles(dbFiles);
      filesRef.current = dbFiles;
      setActiveFilePath((curr) =>
        dbFiles.some((f) => f.path === curr) ? curr : pickBestEntryFile(dbFiles),
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    filesRef.current = files;
    saveWorkspaceFiles(files);
    void saveWorkspaceFilesToDb(files);
  }, [files]);

  useEffect(() => {
    consoleRef.current = consoleEntries;
  }, [consoleEntries]);

  useEffect(() => {
    saveApiKeys(apiKeys);
  }, [apiKeys]);

  useEffect(() => {
    saveVideoApiKeys(videoApiKeys);
  }, [videoApiKeys]);

  useEffect(() => {
    saveElevenLabsKeys(elevenLabsKeys);
  }, [elevenLabsKeys]);

  useEffect(() => {
    saveCloudflareConfig(cloudflareConfig);
  }, [cloudflareConfig]);

  useEffect(() => {
    saveMemories(memories);
  }, [memories]);

  useEffect(() => {
    saveCustomSkills(skills);
  }, [skills]);

  useEffect(() => {
    saveSeoForm(seoForm);
  }, [seoForm]);

  // Keep Sticky Model Locks synced whenever llmClient or imageService auto-locks/unlocks
  useEffect(() => {
    const onLocksChanged = (ev: Event) => {
      const custom = ev as CustomEvent<StickyModelLocksState>;
      if (custom.detail) {
        setStickyLocks(custom.detail);
      } else {
        setStickyLocks(loadStickyModelLocks());
      }
    };
    window.addEventListener(STICKY_LOCKS_EVENT, onLocksChanged);
    return () => window.removeEventListener(STICKY_LOCKS_EVENT, onLocksChanged);
  }, []);

  const handleManualLockModel = useCallback(
    (category: StickyLockCategory, option: SelectableModelOption) => {
      const next = updateStickyModelLock(category, {
        locked: true,
        category,
        keyId: option.keyId,
        provider: option.provider,
        providerLabel: option.providerLabel,
        model: option.model,
        lockedAt: Date.now(),
        source: 'manual',
      });
      setStickyLocks(next);
      if (category === 'text') {
        setPreferredKeyId('auto');
      }
    },
    [],
  );

  const handleUnlockModel = useCallback((category: StickyLockCategory) => {
    const next = updateStickyModelLock(category, null);
    setStickyLocks(next);
    if (category === 'text') {
      setPreferredKeyId('auto');
    }
  }, []);

  const handleUpdateElevenLabsQuota = useCallback(
    (keyId: string, quota: ElevenLabsQuotaResult) => {
      setElevenLabsKeys((prev) =>
        prev.map((k) =>
          k.id === keyId
            ? {
                ...k,
                characterCount:
                  typeof quota.characterCount === 'number'
                    ? quota.characterCount
                    : k.characterCount,
                characterLimit:
                  typeof quota.characterLimit === 'number'
                    ? quota.characterLimit
                    : k.characterLimit,
                tier: quota.tier || k.tier,
                lastCheckedAt: Date.now(),
                lastError: quota.ok ? undefined : quota.error,
              }
            : k,
        ),
      );
    },
    [],
  );

  const handleKeyHealthUpdate = useCallback(
    (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => {
      setApiKeys((prev) =>
        prev.map((k) => {
          if (k.id !== keyId) return k;
          const updated: ApiKeyEntry = {
            ...k,
            status,
            latencyMs: typeof latencyMs === 'number' ? latencyMs : k.latencyMs,
            lastError: status === 'healthy' ? undefined : detail,
            lastTestedAt: Date.now(),
          };
          return status === 'healthy' ? incrementDailyUsage(updated) : updated;
        }),
      );
    },
    [],
  );

  const handleSwitchKeyModel = useCallback((keyId: string, nextModel: string) => {
    const cleaned = nextModel.trim();
    if (!cleaned) return;
    setApiKeys((prev) => prev.map((k) => (k.id === keyId ? { ...k, model: cleaned } : k)));
  }, []);

  const handleChangeCloudflareModel = useCallback((nextModel: string) => {
    const cleaned = nextModel.trim();
    if (!cleaned) return;
    setCloudflareConfig((prev) => ({ ...prev, modelId: cleaned }));
  }, []);

  const handleRecordCloudflareUsage = useCallback(() => {
    setCloudflareConfig((prev) => incrementDailyUsage(prev));
  }, []);

  const handleAppendConsole = useCallback((entry: ConsoleEntry) => {
    setConsoleEntries((prev) => [...prev.slice(-149), entry]);
  }, []);

  const handleClearConsole = useCallback(() => {
    setConsoleEntries([]);
  }, []);

  const bumpPreview = useCallback(() => {
    setConsoleEntries([]);
    setPreviewRevision((r) => r + 1);
  }, []);

  const handleUpdateFileContent = useCallback((path: string, content: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === path ? { ...f, content, updatedAt: Date.now() } : f)),
    );
  }, []);

  const handleCreateFile = useCallback((path: string, content = '') => {
    const cleaned = sanitizeWorkspacePath(path);
    setFiles((prev) => {
      const exists = prev.some((f) => f.path === cleaned);
      if (exists) {
        return prev.map((f) =>
          f.path === cleaned
            ? { ...f, content, language: inferLanguageFromPath(cleaned), updatedAt: Date.now() }
            : f,
        );
      }
      return [
        ...prev,
        {
          path: cleaned,
          content,
          language: inferLanguageFromPath(cleaned),
          updatedAt: Date.now(),
        },
      ];
    });
    setActiveFilePath(cleaned);
    setPreviewRevision((r) => r + 1);
  }, []);

  const handleRenameFile = useCallback((oldPath: string, newPath: string) => {
    const cleaned = sanitizeWorkspacePath(newPath);
    if (!cleaned || cleaned === oldPath) return;
    setFiles((prev) => {
      if (prev.some((f) => f.path === cleaned)) return prev;
      return prev.map((f) =>
        f.path === oldPath
          ? { ...f, path: cleaned, language: inferLanguageFromPath(cleaned), updatedAt: Date.now() }
          : f,
      );
    });
    setActiveFilePath(cleaned);
  }, []);

  const handleDeleteFile = useCallback(
    (path: string) => {
      setFiles((prev) => {
        const next = prev.filter((f) => f.path !== path);
        if (activeFilePath === path && next[0]) {
          setActiveFilePath(next[0].path);
        }
        return next;
      });
      setPreviewRevision((r) => r + 1);
    },
    [activeFilePath],
  );

  const handleResetWorkspace = useCallback(() => {
    const fresh = STARTER_WORKSPACE_FILES.map((f) => ({ ...f, updatedAt: Date.now() }));
    setFiles(fresh);
    filesRef.current = fresh;
    setWorkspaceProjectName('');
    saveWorkspaceProjectName('');
    setActiveFilePath('index.html');
    bumpPreview();
  }, [bumpPreview]);

  const handleImportWorkspaceFiles = useCallback(
    (importedFiles: VirtualFile[], importedProjectName?: string) => {
      if (importedFiles.length === 0) return;
      setFiles(importedFiles);
      filesRef.current = importedFiles;
      const nextName = (importedProjectName || '').trim();
      setWorkspaceProjectName(nextName);
      saveWorkspaceProjectName(nextName);
      setActiveFilePath(pickBestEntryFile(importedFiles));
      bumpPreview();
    },
    [bumpPreview],
  );

  const handleApplySeoToWorkspace = useCallback(
    (bundle: {
      jsonLd: string;
      metaTags: string;
      sitemapXml: string;
      robotsTxt: string;
      injectIntoIndexHtml: boolean;
    }) => {
      const now = Date.now();
      setFiles((prev) => {
        const map = new Map(prev.map((f) => [f.path, f]));
        map.set('schema.json', {
          path: 'schema.json',
          content: bundle.jsonLd,
          language: 'json',
          updatedAt: now,
        });
        map.set('sitemap.xml', {
          path: 'sitemap.xml',
          content: bundle.sitemapXml,
          language: 'xml',
          updatedAt: now,
        });
        map.set('robots.txt', {
          path: 'robots.txt',
          content: bundle.robotsTxt,
          language: 'text',
          updatedAt: now,
        });

        if (bundle.injectIntoIndexHtml) {
          const idx = map.get('index.html');
          if (idx) {
            const seoBlock = `<!-- OmniFlow SEO Start -->\n${bundle.metaTags}\n<!-- OmniFlow SEO End -->`;
            let updatedHtml = idx.content;
            if (/<!-- OmniFlow SEO Start -->[\s\S]*?<!-- OmniFlow SEO End -->/.test(updatedHtml)) {
              updatedHtml = updatedHtml.replace(
                /<!-- OmniFlow SEO Start -->[\s\S]*?<!-- OmniFlow SEO End -->/,
                seoBlock,
              );
            } else if (/<\/head>/i.test(updatedHtml)) {
              updatedHtml = updatedHtml.replace(/<\/head>/i, `  ${seoBlock}\n</head>`);
            } else {
              updatedHtml = `${seoBlock}\n${updatedHtml}`;
            }
            map.set('index.html', { ...idx, content: updatedHtml, updatedAt: now });
          }
        }
        return Array.from(map.values());
      });
      setPreviewRevision((r) => r + 1);
    },
    [],
  );

  const handleNewSession = useCallback(() => {
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    void saveSessionToDb(fresh);
  }, []);

  const handleRenameSession = useCallback((id: string, title: string) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const updated = { ...s, title, updatedAt: Date.now() };
        void saveSessionToDb(updated);
        return updated;
      }),
    );
  }, []);

  const handleDeleteSession = useCallback(
    (id: string) => {
      void deleteSessionFromDb(id);
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptySession();
          setActiveSessionId(fresh.id);
          return [fresh];
        }
        if (activeSessionId === id) {
          setActiveSessionId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeSessionId],
  );

  const handleSaveToMemory = useCallback((rawText: string) => {
    const cleaned = rawText
      .replace(/```[\s\S]*?```/g, '[code snippet]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);
    if (!cleaned) return;
    const item: MemoryItem = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      content: cleaned,
      category: 'fact',
      enabled: true,
      createdAt: Date.now(),
    };
    setMemories((prev) => [item, ...prev]);
  }, []);

  const handleUndoAutoMemory = useCallback((id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    setAutoMemoryNotice(null);
  }, []);

  const handleExportStudioBackup = useCallback(() => {
    const json = buildStudioBackupJson(sessions, memories, skills);
    const stamp = new Date().toISOString().split('T')[0];
    triggerFileDownload(
      `omniflow-studio-backup-${stamp}.json`,
      json,
      'application/json;charset=utf-8',
    );
  }, [sessions, memories, skills]);

  const handleImportStudioBackup = useCallback(
    async (rawJson: string): Promise<{ ok: boolean; text: string }> => {
      const parsed = parseStudioBackupJson(rawJson);
      if (parsed.error) return { ok: false, text: parsed.error };

      if (parsed.sessions.length > 0) {
        await saveMultipleSessionsToDb(parsed.sessions);
        setSessions((prev) => {
          const map = new Map(prev.map((s) => [s.id, s]));
          for (const s of parsed.sessions) map.set(s.id, s);
          const merged = Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          if (merged[0]) setActiveSessionId(merged[0].id);
          return merged;
        });
      }

      if (parsed.memories.length > 0) {
        setMemories((prev) => {
          const map = new Map(prev.map((m) => [m.id, m]));
          for (const m of parsed.memories) map.set(m.id, m);
          return Array.from(map.values());
        });
      }

      if (parsed.skills.length > 0) {
        setSkills((prev) => {
          const map = new Map(prev.map((sk) => [sk.id, sk]));
          for (const sk of parsed.skills) map.set(sk.id, sk);
          return Array.from(map.values());
        });
      }

      return {
        ok: true,
        text: `Restored ${parsed.sessions.length} chats, ${parsed.memories.length} memories, and ${parsed.skills.length} skills.`,
      };
    },
    [],
  );

  const handleSendMessage = useCallback(
    async (
      promptText: string,
      overridePreset?: AssistantPresetId,
      attachments?: ChatAttachment[],
    ) => {
      const trimmed = promptText.trim();
      const hasAttachments = Boolean(attachments && attachments.length > 0);
      if ((!trimmed && !hasAttachments) || isGenerating) return;

      const effectivePrompt = trimmed || 'Please analyze and audit the attached file(s).';

      // Auto-detect Hindi / English "remember this" triggers and store in Persistent Memory
      let updatedMemories = memories;
      const autoFact = detectAutoMemoryFact(effectivePrompt);
      if (autoFact) {
        const newMem: MemoryItem = {
          id: `mem_auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          content: autoFact,
          category: 'preference',
          enabled: true,
          createdAt: Date.now(),
        };
        updatedMemories = [newMem, ...memories];
        setMemories(updatedMemories);
        setAutoMemoryNotice({ id: newMem.id, content: autoFact });
      }

      const userMsg: ChatMessage = {
        id: `msg_u_${Date.now()}`,
        role: 'user',
        content: effectivePrompt,
        createdAt: Date.now(),
        attachments: hasAttachments ? attachments : undefined,
      };

      const historySnapshot = [...messages];
      updateActiveSessionMessages((prev) => [...prev, userMsg], effectivePrompt);
      setIsGenerating(true);
      setProgressText('Selecting healthiest API key...');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const effectivePreset = overridePreset || activePreset;
        let resolvedActiveSkill = activeSkill;

        // 0. Uploaded .zip Skill Rulebook Handler:
        // Strictly store .md / .txt / .json instructions into Active Skill Rulebook state,
        // ignore all archive images (.png/.jpg/.webp/.svg), and reply with ONE clean non-duplicated summary
        // unless the user also explicitly asked for a script or video in the same message.
        const zipRuleAttachments = (attachments || []).filter(
          (a) => Boolean(a.fromZipName) && a.kind === 'text' && Boolean(a.textContent?.trim()),
        );
        if (zipRuleAttachments.length > 0) {
          const primaryZip = zipRuleAttachments[0];
          const zipLabel = (primaryZip.fromZipName || primaryZip.name).replace(/\.zip$/i, '');
          const rawCombinedRulebook = zipRuleAttachments
            .map((a) => a.textContent || '')
            .join('\n\n');
          const combinedRulebook = (
            sanitizeSkillRulebookText(rawCombinedRulebook) || rawCombinedRulebook
          ).slice(0, 14000);
          const allLoadedFiles = Array.from(
            new Set(zipRuleAttachments.flatMap((a) => a.zipRuleFiles || [])),
          );
          const allSkippedImages = Array.from(
            new Set(zipRuleAttachments.flatMap((a) => a.zipSkippedImages || [])),
          );

          const ruleSkillId = `skill_zip_${zipLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`;
          const nextRuleSkill: CustomSkill = {
            id: ruleSkillId,
            name: `Active Skill Rulebook: ${zipLabel}`,
            roleTrigger: `Loaded from ${primaryZip.fromZipName || 'ZIP archive'} (${allLoadedFiles.length || 1} rule file${allLoadedFiles.length === 1 ? '' : 's'}) — apply ONLY creative storytelling, pacing, hook, and caption style guidelines (all desktop CLI commands stripped for OmniFlow Browser-Native 60fps MP4 Studio).`,
            instructions: combinedRulebook,
            outputFormat: '',
            pinned: true,
            createdAt: Date.now(),
          };
          setSkills((prev) => {
            const exists = prev.some((s) => s.id === ruleSkillId);
            return exists
              ? prev.map((s) => (s.id === ruleSkillId ? nextRuleSkill : s))
              : [nextRuleSkill, ...prev];
          });
          setActiveSkillId(ruleSkillId);
          resolvedActiveSkill = nextRuleSkill;

          const zipIntentCheck = classifyDirectorChatIntent({
            text: effectivePrompt,
            attachments: undefined,
            hasExistingStoryboard: false,
            existingShotCount: 0,
          });
          const isUploadOnlyPrompt =
            effectivePrompt === 'Please analyze and audit the attached file(s).' ||
            (!zipIntentCheck.isScriptOnlyRequest &&
              zipIntentCheck.kind !== 'new_video_topic' &&
              zipIntentCheck.kind !== 'render_mp4_now' &&
              /(zip|skill|rule|load|upload|attach|isko|ye\s*file|follow|use\s*kar|apply|dekho|read)/i.test(
                effectivePrompt,
              ));

          if (isUploadOnlyPrompt) {
            const filesList =
              allLoadedFiles.length > 0
                ? allLoadedFiles.slice(0, 8).map((f) => `• ${f}`).join('\n')
                : `• ${primaryZip.name}`;
            const skippedLine =
              allSkippedImages.length > 0
                ? `\n• Ignored ${allSkippedImages.length} archive image(s) (${allSkippedImages.slice(0, 4).join(', ')}) — never attached to Shot 1.`
                : '\n• Zero archive images attached to video shots.';
            const singleSummaryMsg: ChatMessage = {
              id: `msg_a_${Date.now()}`,
              role: 'assistant',
              content: `✅ **Active Skill Rulebook Loaded:** \`${primaryZip.fromZipName || zipLabel}\`\n\n**Creative rules loaded (.md / .txt / .json — CLI/terminal commands stripped):**\n${filesList}${skippedLine}\n\nअब आप **"New script do"** लिखकर स्क्रिप्ट ले सकते हैं, या **"mp4 do"** / **"ok mp4 apply karo"** / **"video banao"** / **"ise studio me bhejo"** लिखकर MP4 Studio कार्ड खोल सकते हैं।`,
              createdAt: Date.now(),
            };
            updateActiveSessionMessages((prev) => [...prev, singleSummaryMsg]);
            return;
          }
        }

        let routedChatPreset: AssistantPresetId = effectivePreset;

        // Dedicated "🎬 MP4 Studio Director" routing:
        //  - Triggers whenever preset is `mp4_director` OR the user writes ANY explicit MP4/video action phrase
        //    ("mp4 do", "ok mp4 apply karo", "apply karo mp4 me", "mp4 me apply karo", "video banao",
        //    "reel banao", "render mp4", "ise studio me bhejo", etc.) — even right after getting a script in Chat!
        //  - Conversational Q&A (batao, kya, kaise, review, isko dekho) & Script-Only prompts (new script do, script do, script batao, script likho)
        //    stay pure formatted text/script in Chat — NEVER triggering MP4 config cards or auto-render.
        const isExplicitMp4FollowUp =
          detectsExplicitVideoCreationRequest(effectivePrompt) ||
          detectsDirectMp4RenderRequest(effectivePrompt);

        if (effectivePreset === 'mp4_director' || isExplicitMp4FollowUp) {
          const activeBrand = loadSavedBrandProfile();
          const liveSnapshot = loadLiveMp4ProjectSnapshot();
          const latestChatScript = extractLatestChatScriptFromHistory(historySnapshot);
          const intent = classifyDirectorChatIntent({
            text: effectivePrompt,
            attachments: hasAttachments ? attachments : undefined,
            hasExistingStoryboard: Boolean(liveSnapshot?.storyboard?.scenes?.length),
            existingShotCount: liveSnapshot?.storyboard?.scenes?.length || 0,
            hasLatestChatScript: Boolean(latestChatScript),
            hasNewerChatScriptThanLastCard: Boolean(latestChatScript?.isNewerThanLastMp4Card),
          });

          if (intent.kind === 'conversational_or_script_only') {
            routedChatPreset =
              effectivePreset === 'mp4_director'
                ? 'mp4_director'
                : effectivePreset;
          } else {
          // Case 0 (Instant Script-to-MP4 Handoff):
          // Whenever user writes "mp4 do", "ok mp4 apply karo", "apply karo mp4 me", "mp4 me apply karo",
          // "video banao", "reel banao", "render mp4", or "ise studio me bhejo" and a script exists in chat,
          // immediately parse that exact script into structured storyboard shots and render the interactive
          // MP4 Studio Configuration Ready card (waiting for explicit button click before rendering).
          const hasNonZipMediaAttachment = Boolean(
            attachments?.some(
              (a) =>
                !a.fromZipName &&
                (a.kind === 'image' || a.kind === 'audio' || a.kind === 'video'),
            ),
          );
          if (
            detectsMp4ApplyOrSendCommand(effectivePrompt) &&
            latestChatScript &&
            !hasNonZipMediaAttachment
          ) {
            const recognizedPreset = detectBrandPresetFromText(
              `${latestChatScript.scriptText}\n${resolvedActiveSkill?.instructions?.slice(0, 800) || ''}`,
              activeBrand,
            );
            const targetBrand =
              recognizedPreset && isDefaultGenericBrand(activeBrand)
                ? {
                    ...recognizedPreset.profile,
                    logoUrl: activeBrand.logoUrl || recognizedPreset.profile.logoUrl,
                  }
                : activeBrand;
            const skillInstructions = resolvedActiveSkill?.instructions || '';
            const instantBoard = buildStoryboardFromChatText(
              latestChatScript.scriptText,
              '',
              targetBrand,
            );
            const cleanBoardTitle =
              instantBoard.scenes[0]?.caption ||
              instantBoard.title ||
              'Chat Script Video';
            if (!instantBoard.title || /पंडित\s*जी|omniflow|mp4\s*studio/i.test(instantBoard.title)) {
              instantBoard.title = cleanBoardTitle.slice(0, 88);
            }
            // Apply creative pacing / shot-cadence hints from Active Skill Rulebook (e.g. fast-cut shorts vs calm documentary)
            const skillWantsFastCuts =
              /(fast\s*cut|quick\s*cut|2\.5\s*s|3\s*sec|rapid\s*pacing|punchy\s*hook|high[- ]retention\s*short)/i.test(
                skillInstructions,
              );
            const skillTunedBoard = skillWantsFastCuts
              ? {
                  ...instantBoard,
                  scenes: instantBoard.scenes.map((sc, idx) => ({
                    ...sc,
                    duration_sec: idx === 0 ? Math.min(sc.duration_sec || 3.5, 3.0) : Math.min(sc.duration_sec || 4.0, 3.5),
                  })),
                }
              : instantBoard;
            const templatedInstantBoard = intent.requestedTemplateId
              ? applyScene2dTemplateToStoryboard(skillTunedBoard, intent.requestedTemplateId)
              : skillTunedBoard;
            const finalInstantBoard = enrichStoryboardWithMasterBlueprint({
              storyboard: templatedInstantBoard,
              visualPreset: targetBrand.visualPreset,
              topicHint: templatedInstantBoard.title,
            });
            const targetRatio: '9:16' | '16:9' | '1:1' | '4:5' =
              /(16:9|landscape|youtube\s*long)/i.test(effectivePrompt)
                ? '16:9'
                : /(1:1|square)/i.test(effectivePrompt)
                  ? '1:1'
                  : /(4:5)/i.test(effectivePrompt)
                    ? '4:5'
                    : /(9:16|vertical|shorts?|reels?)/i.test(effectivePrompt)
                      ? '9:16'
                      : /(16:9|landscape)/i.test(skillInstructions) && !/(9:16|vertical|shorts?|reels?)/i.test(skillInstructions)
                        ? '16:9'
                        : '9:16';

            saveLiveMp4ProjectSnapshot({
              storyboard: finalInstantBoard,
              topicHint: finalInstantBoard.title,
              aspectRatio: targetRatio,
              bgmMode: 'auto_match',
              updatedAt: Date.now(),
            });

            const activeSkillLabel = resolvedActiveSkill?.name
              ? ` (Active Skill: ${resolvedActiveSkill.name})`
              : '';
            const instantCfg = buildDirectorConfigFromStoryboard({
              storyboard: finalInstantBoard,
              brand: targetBrand,
              topicHint: finalInstantBoard.title,
              aspectRatio: targetRatio,
              recommendedBgmMode: 'auto_match',
              rawSourceScript: latestChatScript.scriptText,
              summaryNote:
                `आपकी स्क्रिप्ट (${finalInstantBoard.scenes.length} शॉट्स · ~${Math.round(finalInstantBoard.scenes.reduce((s, sc) => s + (sc.durationSec || 4), 0))}s) तैयार है${activeSkillLabel}।`,
            });

            const instantMsg: ChatMessage = {
              id: `msg_a_${Date.now()}`,
              role: 'assistant',
              content:
                instantCfg.summaryNote ||
                'MP4 Studio Configuration Ready.',
              createdAt: Date.now(),
              mp4DirectorConfig: instantCfg,
              autoRenderMp4InChat: false,
            };
            updateActiveSessionMessages((prev) => [...prev, instantMsg]);

            if (autoFlowPrefs.autoPopulateStudio) {
              setIncomingStudioDraft({
                id: `mp4_handoff_${Date.now()}`,
                topicHint: instantCfg.topic,
                storyboard: finalInstantBoard,
                sourceLabel: '🎬 Chat Script → MP4 Studio',
                autoGenerateVoiceAndPreview: false,
                autoConfig: instantCfg,
                voicePersona: instantCfg.voicePersona,
              });
            }
            return;
          }

          // Case 1: Beginner hasn't given a topic yet -> offer 3 friendly 1-tap topic chips instead of an error
          if (intent.kind === 'missing_topic') {
            const helperMsg: ChatMessage = {
              id: `msg_a_${Date.now()}`,
              role: 'assistant',
              content:
                'नमस्ते! 🎬 MP4 Studio Director तैयार है। आप किस विषय पर वीडियो या शॉर्ट बनाना चाहते हैं? सीधे हिंदी/English में लिखें, कोई फोटो/ऑडियो/वीडियो क्लिप अटैच करें, या नीचे दिए गए 1-टैप आइडिया चुनें:',
              createdAt: Date.now(),
              quickTopicChips: BEGINNER_QUICK_TOPIC_CHIPS,
            };
            updateActiveSessionMessages((prev) => [...prev, helperMsg]);
            return;
          }

          // Case 2: Direct In-Chat MP4 render card (explicit click-to-render; never auto-restarts on tab return)
          if (intent.kind === 'render_mp4_now' && liveSnapshot) {
            const msgId = `msg_a_${Date.now()}`;
            const cfg = buildDirectorConfigFromStoryboard({
              storyboard: liveSnapshot.storyboard,
              brand: activeBrand,
              topicHint: liveSnapshot.topicHint,
              aspectRatio: liveSnapshot.aspectRatio,
              recommendedBgmMode: liveSnapshot.bgmMode,
              summaryNote:
                'आपके मौजूदा MP4 Studio प्रोजेक्ट का MP4 कार्ड तैयार है। नीचे "Apply to MP4 Studio & Open" या "Render MP4 Here" बटन पर क्लिक करके Pure 3D MP4 रेंडर और डाउनलोड करें।',
            });
            const renderMsg: ChatMessage = {
              id: msgId,
              role: 'assistant',
              content: cfg.summaryNote || 'Your MP4 Studio card is ready. Tap Render MP4 below.',
              createdAt: Date.now(),
              mp4DirectorConfig: cfg,
              autoRenderMp4InChat: false,
            };
            updateActiveSessionMessages((prev) => [...prev, renderMsg]);
            return;
          }

          // Case 3: Non-destructive iterative edit and/or media attachment routing onto existing storyboard
          if (intent.kind === 'edit_or_media_existing' && liveSnapshot) {
            setProgressText('Applying your media & scene edits to active MP4 Studio project...');
            let workingBoard = liveSnapshot.storyboard;
            const mediaBadges: string[] = [];
            const notes: string[] = [];
            let routedBgmFile: File | undefined;
            let routedVoiceoverFile: File | undefined;
            let routedGlobalBackdropUrl: string | undefined;

            if (hasAttachments && attachments && attachments.length > 0) {
              const routed = await routeChatMediaAttachmentsToStoryboard({
                storyboard: workingBoard,
                attachments,
                instruction: effectivePrompt,
              });
              workingBoard = routed.storyboard;
              routedBgmFile = routed.routedBgmFile;
              routedVoiceoverFile = routed.routedVoiceoverFile;
              routedGlobalBackdropUrl = routed.routedGlobalBackdropUrl;
              mediaBadges.push(...routed.badges);
              notes.push(...routed.notes);
            }

            let nextBgmMode = routedBgmFile ? 'upload_bgm' : liveSnapshot.bgmMode;
            let patchedShotIndices: number[] = [];
            let isSurgicalPatch = true;
            let narrationChanged = false;
            let globalPatches: MasterBlueprintGlobalPatch | undefined;
            const hasTextEditInstructions =
              effectivePrompt.replace(/\[attached.*?\]/gi, '').trim().length > 2;
            if (hasTextEditInstructions) {
              const editRes = await applyIterativeChatEditToStoryboard({
                storyboard: workingBoard,
                instruction: effectivePrompt,
                brand: activeBrand,
                keys: apiKeys,
                preferredKeyId: preferredKeyId === 'auto' ? null : preferredKeyId,
                signal: controller.signal,
                onKeyHealthUpdate: handleKeyHealthUpdate,
              });
              workingBoard = editRes.storyboard;
              patchedShotIndices = editRes.patchedShotIndices;
              isSurgicalPatch = editRes.isSurgicalPatch;
              narrationChanged = editRes.narrationChanged;
              globalPatches = editRes.globalPatches;
              if (editRes.recommendedBgmMode && !routedBgmFile) {
                nextBgmMode = editRes.recommendedBgmMode;
              }
              mediaBadges.push(...editRes.badges);
              if (editRes.summary) notes.push(editRes.summary);
            }

            const nextPatchRatio = globalPatches?.format?.aspectRatio;
            const resolvedPatchRatio: '9:16' | '16:9' | '1:1' | '4:5' =
              nextPatchRatio === '16:9' ||
              nextPatchRatio === '9:16' ||
              nextPatchRatio === '1:1' ||
              nextPatchRatio === '4:5'
                ? nextPatchRatio
                : liveSnapshot.aspectRatio;
            saveLiveMp4ProjectSnapshot({
              storyboard: workingBoard,
              topicHint: liveSnapshot.topicHint,
              aspectRatio: resolvedPatchRatio,
              bgmMode: nextBgmMode,
              updatedAt: Date.now(),
            });

            const msgId = `msg_a_${Date.now()}`;
            const updatedCfg = buildDirectorConfigFromStoryboard({
              storyboard: workingBoard,
              brand: activeBrand,
              topicHint: liveSnapshot.topicHint,
              aspectRatio: resolvedPatchRatio,
              recommendedBgmMode: nextBgmMode,
              summaryNote:
                notes.join(' ') ||
                'Active MP4 Studio shots updated cleanly while preserving all untouched shots.',
            });

            if (routedBgmFile || routedVoiceoverFile || routedGlobalBackdropUrl) {
              setChatMediaByMessageId((prev) => ({
                ...prev,
                [msgId]: {
                  bgmBlob: routedBgmFile || null,
                  voiceoverBlob: routedVoiceoverFile || null,
                  globalBackdropUrl: routedGlobalBackdropUrl || null,
                  bgmFile: routedBgmFile,
                  voiceoverFile: routedVoiceoverFile,
                },
              }));
            }

            const dedupedNotes = Array.from(
              new Set(
                notes
                  .flatMap((n) => n.split('\n'))
                  .map((line) => line.trim())
                  .filter(Boolean),
              ),
            );
            const editMsg: ChatMessage = {
              id: msgId,
              role: 'assistant',
              content:
                dedupedNotes.join('\n') ||
                'MP4 Studio प्रोजेक्ट अपडेट हो गया है (बाकी सभी शॉट्स सुरक्षित हैं)।',
              createdAt: Date.now(),
              mp4DirectorConfig: updatedCfg,
              autoRenderMp4InChat: false,
              mediaRouteBadges: Array.from(new Set(mediaBadges)),
            };
            updateActiveSessionMessages((prev) => [...prev, editMsg]);

            if (autoFlowPrefs.autoPopulateStudio) {
              setIncomingStudioDraft({
                id: `mp4_edit_${Date.now()}`,
                topicHint: updatedCfg.topic,
                storyboard: workingBoard,
                sourceLabel: '🎬 MP4 Studio Chat Edit',
                autoGenerateVoiceAndPreview: false,
                autoConfig: updatedCfg,
                routedBgmFile,
                routedVoiceoverFile,
                routedGlobalBackdropUrl,
                isSurgicalPatch,
                patchedShotIndices,
                preserveVoiceover: !narrationChanged && !routedVoiceoverFile,
                globalPatches,
                patchSummary: dedupedNotes.join(' '),
              });
            }
            return;
          }

          // Case 4: New video topic or multi-turn follow-up refinement (with recent 6-8 chat turns + active draft memory)
          const recentDirectorTurns: DirectorConversationTurn[] = historySnapshot
            .slice(-8)
            .map((m) => ({
              role: m.role === 'user' ? 'user' : 'assistant',
              content: m.content,
              topic: m.mp4DirectorConfig?.topic,
              brandName: m.mp4DirectorConfig?.brandName,
            }));

          const activeDraftSummary = liveSnapshot
            ? {
                topic: liveSnapshot.topicHint || liveSnapshot.storyboard.title,
                brandName: liveSnapshot.storyboard.brand?.name || activeBrand.brandName,
                language: liveSnapshot.storyboard.language,
                preset: liveSnapshot.storyboard.preset,
                sceneCount: liveSnapshot.storyboard.scenes?.length || 0,
              }
            : null;

          const extractedTextContext = (attachments || [])
            .filter((a) => a.kind === 'text' && typeof a.textContent === 'string' && a.textContent.trim())
            .map((a) => `\n\n[Attached Content: ${a.name}]\n${a.textContent!.slice(0, 6000)}`)
            .join('')
            .slice(0, 12000);

          const shouldConvertLatestChatScript = Boolean(
            latestChatScript &&
              (latestChatScript.isNewerThanLastMp4Card ||
                effectivePrompt.split(/\s+/).filter(Boolean).length <= 10 ||
                /(is\s*script|iska|iski|apply|bhejo|mp4\s*do|studio\s*me|render\s*mp4|make\s*video|video\s*banao|reel\s*banao)/i.test(
                  effectivePrompt,
                )),
          );
          const activeRulebookPayload = resolvedActiveSkill
            ? {
                name: resolvedActiveSkill.name,
                instructions: resolvedActiveSkill.instructions,
              }
            : null;

          const currentCinemaStyleSel = loadCinemaStyleSelection();
          const currentActiveCinemaStyle = resolveEffectiveCinemaStyle(
            currentCinemaStyleSel.activeStyleId,
            effectivePrompt,
            activeBrand.visualPreset,
          );
          let parsedResult: Awaited<ReturnType<typeof generateMp4DirectorConfigFromIdea>>;
          try {
            parsedResult = await generateMp4DirectorConfigFromIdea({
              ideaPrompt: extractedTextContext
                ? `${effectivePrompt}${extractedTextContext}`
                : effectivePrompt,
              keys: apiKeys,
              activeBrand,
              activeStyle: currentActiveCinemaStyle,
              isStyleLocked: currentCinemaStyleSel.isLocked,
              conversationHistory: recentDirectorTurns,
              activeDraft: activeDraftSummary,
              activeSkillRulebook: activeRulebookPayload,
              sourceChatScript: shouldConvertLatestChatScript
                ? latestChatScript?.scriptText || null
                : null,
              preferredKeyId: preferredKeyId === 'auto' ? null : preferredKeyId,
              signal: controller.signal,
              onKeyHealthUpdate: handleKeyHealthUpdate,
              onProgress: setProgressText,
            });
          } catch (directorErr) {
            // Safe deterministic script-to-storyboard fallback if LLM keys are rate-limited or offline
            const fallbackSourceText =
              (shouldConvertLatestChatScript && latestChatScript?.scriptText) ||
              extractedTextContext ||
              effectivePrompt;
            const rawFallbackBoard = buildStoryboardFromChatText(
              fallbackSourceText,
              fallbackSourceText.split(/\n/)[0]?.slice(0, 120) || effectivePrompt.slice(0, 120),
              activeBrand,
            );
            if (!rawFallbackBoard?.scenes?.length) {
              throw directorErr;
            }
            const fallbackBoard = enrichStoryboardWithMasterBlueprint({
              storyboard: rawFallbackBoard,
              visualPreset: activeBrand.visualPreset,
              topicHint: rawFallbackBoard.title || effectivePrompt.slice(0, 120),
            });
            const fallbackCfg = buildDirectorConfigFromStoryboard({
              storyboard: fallbackBoard,
              brand: activeBrand,
              topicHint: fallbackBoard.title || effectivePrompt.slice(0, 120),
              aspectRatio: '9:16',
              summaryNote:
                'Active Chat Script को MP4 Studio Configuration Card में कन्वर्ट कर दिया गया है। नीचे "Apply to MP4 Studio & Open" या "Render MP4 Here" पर क्लिक करें।',
            });
            parsedResult = {
              config: fallbackCfg,
              storyboard: fallbackBoard,
              providerLabel: 'Local Script Converter',
              modelUsed: 'deterministic-v3',
              latencyMs: 0,
              fallbacks: [],
            };
          }

          const incomingHasRecognizedBrand =
            parsedResult.config.brandPresetId === 'pandit_ji_online' ||
            (Boolean(parsedResult.config.brandName?.trim()) &&
              parsedResult.config.brandName.trim().toLowerCase() !== 'my creator studio');

          const useIncomingBrand =
            isDefaultGenericBrand(activeBrand) ||
            parsedResult.config.brandPresetId === 'pandit_ji_online' ||
            (incomingHasRecognizedBrand &&
              parsedResult.config.brandName.trim().toLowerCase() !==
                activeBrand.brandName.trim().toLowerCase());

          const mergedBrand = useIncomingBrand
            ? {
                ...activeBrand,
                brandName: parsedResult.config.brandName || activeBrand.brandName,
                websiteCta: parsedResult.config.websiteCta || activeBrand.websiteCta,
                visualPreset: parsedResult.config.visualPreset || activeBrand.visualPreset,
                language: parsedResult.config.language || activeBrand.language,
                tone: parsedResult.config.tone || activeBrand.tone,
                customTone: parsedResult.config.customTone || '',
              }
            : {
                ...activeBrand,
                language: parsedResult.config.language || activeBrand.language,
              };

          if (useIncomingBrand) {
            saveBrandProfile(mergedBrand);
          }

          let finalBoard = validateAndRepairStoryboardJson(
            parsedResult.config.storyboardJson,
            mergedBrand,
          ).normalized;
          if (parsedResult.storyboard.assetLibrary && !finalBoard.assetLibrary) {
            finalBoard = {
              ...finalBoard,
              assetLibrary: parsedResult.storyboard.assetLibrary,
            };
          }
          let finalConfig = parsedResult.config;
          const mediaBadges: string[] = [];
          let routedBgmFile: File | undefined;
          let routedVoiceoverFile: File | undefined;
          let routedGlobalBackdropUrl: string | undefined;

          // Auto-apply matching 1-Click 2D Scene Template if user requested 2D story/explainer/documentary/motivation
          if (intent.requestedTemplateId) {
            finalBoard = applyScene2dTemplateToStoryboard(finalBoard, intent.requestedTemplateId);
            mediaBadges.push(`🎭 2D Template: ${intent.requestedTemplateId.replace(/_/g, ' ')}`);
          }

          // Route any media attached alongside the new video idea
          if (hasAttachments && attachments && attachments.length > 0) {
            const routed = await routeChatMediaAttachmentsToStoryboard({
              storyboard: finalBoard,
              attachments,
              instruction: effectivePrompt,
            });
            finalBoard = routed.storyboard;
            routedBgmFile = routed.routedBgmFile;
            routedVoiceoverFile = routed.routedVoiceoverFile;
            routedGlobalBackdropUrl = routed.routedGlobalBackdropUrl;
            mediaBadges.push(...routed.badges);
          }

          // Enrich new Chat-generated storyboard with Master Video & Scene Blueprint 2D scenes
          // (preserves any uploaded media/video clips routed below)
          finalBoard = enrichStoryboardWithMasterBlueprint({
            storyboard: finalBoard,
            visualPreset: mergedBrand.visualPreset,
            topicHint: finalConfig.topic,
          });

          finalConfig = {
            ...finalConfig,
            storyboardJson: JSON.stringify(finalBoard, null, 2),
            recommendedBgmMode: routedBgmFile
              ? 'upload_bgm'
              : finalConfig.recommendedBgmMode,
          };

          saveLiveMp4ProjectSnapshot({
            storyboard: finalBoard,
            topicHint: finalConfig.topic,
            aspectRatio: finalConfig.aspectRatio,
            bgmMode: finalConfig.recommendedBgmMode || 'auto_match',
            updatedAt: Date.now(),
          });

          const msgId = `msg_a_${Date.now()}`;
          if (routedBgmFile || routedVoiceoverFile || routedGlobalBackdropUrl) {
            setChatMediaByMessageId((prev) => ({
              ...prev,
              [msgId]: {
                bgmBlob: routedBgmFile || null,
                voiceoverBlob: routedVoiceoverFile || null,
                globalBackdropUrl: routedGlobalBackdropUrl || null,
                bgmFile: routedBgmFile,
                voiceoverFile: routedVoiceoverFile,
              },
            }));
          }

          const wantsHindiChatSummary =
            finalConfig.language === 'hindi_devanagari' ||
            finalConfig.language === 'hinglish' ||
            /\b(hindi|hinglish|jyotish|kundli|kundali|banao|kahani|upay)\b|[\u0900-\u097F]/i.test(
              effectivePrompt,
            );
          const fallbackSummaryText = wantsHindiChatSummary
            ? `आपकी ${finalConfig.sceneCount} शॉट्स वाली MP4 Studio वीडियो कॉन्फ़िगरेशन (${finalConfig.brandName}) तैयार है। नीचे "Apply to MP4 Studio & Open" या "Render MP4 Here" पर क्लिक करें।`
            : `Prepared a ${finalConfig.formatLabel} (${finalConfig.scriptLengthLabel}, ${finalConfig.sceneCount} shots) Pure 3D MP4 Studio setup for ${finalConfig.brandName}. Tap "Apply to MP4 Studio & Open" or "Render MP4 Here" below.`;
          const rawSummary =
            finalConfig.summaryNote &&
            (!wantsHindiChatSummary || /[\u0900-\u097F]/.test(finalConfig.summaryNote))
              ? finalConfig.summaryNote
              : fallbackSummaryText;
          const dedupedSummary = Array.from(
            new Set(
              rawSummary
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean),
            ),
          ).join('\n');

          const assistantMsg: ChatMessage = {
            id: msgId,
            role: 'assistant',
            content: dedupedSummary,
            createdAt: Date.now(),
            providerLabel: parsedResult.providerLabel,
            modelUsed: parsedResult.modelUsed,
            latencyMs: parsedResult.latencyMs,
            fallbacks: parsedResult.fallbacks.length > 0 ? parsedResult.fallbacks : undefined,
            mp4DirectorConfig: finalConfig,
            autoRenderMp4InChat: false,
            mediaRouteBadges: mediaBadges.length > 0 ? Array.from(new Set(mediaBadges)) : undefined,
          };
          updateActiveSessionMessages((prev) => [...prev, assistantMsg]);

          if (autoFlowPrefs.autoPopulateStudio) {
            setIncomingStudioDraft({
              id: `mp4_auto_${Date.now()}`,
              topicHint: finalConfig.topic,
              storyboard: finalBoard,
              sourceLabel: '🎬 MP4 Studio AI Director',
              autoGenerateVoiceAndPreview: false,
              autoConfig: finalConfig,
              routedBgmFile,
              routedVoiceoverFile,
              routedGlobalBackdropUrl,
            });
          }
          return;
          }
        }

        const effectiveWebSearch = overridePreset === 'bug_fixer' ? false : webSearchEnabled;
        const result = await runAgentWithAutoFallback({
          keys: apiKeys,
          preferredKeyId: preferredKeyId === 'auto' ? null : preferredKeyId,
          presetId: routedChatPreset,
          memories: updatedMemories,
          activeSkill: resolvedActiveSkill,
          history: historySnapshot,
          userPrompt: effectivePrompt,
          attachments: hasAttachments ? attachments : undefined,
          enableTools:
            routedChatPreset === 'normal_chat' ||
            routedChatPreset === 'script_writer' ||
            routedChatPreset === 'mp4_director'
              ? false
              : enableTools,
          webSearch: effectiveWebSearch,
          signal: controller.signal,
          onKeyHealthUpdate: handleKeyHealthUpdate,
          onProgress: setProgressText,
          toolCtx: {
            getFiles: () => filesRef.current,
            setFiles: (updater) => {
              setFiles((prev) => {
                const next = updater(prev);
                filesRef.current = next;
                return next;
              });
            },
            getConsoleEntries: () => consoleRef.current,
          },
        });

        if (result.mutatedFiles) {
          bumpPreview();
        }

        // Deduplicate repeated identical lines in assistant replies (preserves code blocks intact)
        const dedupedReply = (() => {
          const lines = (result.reply || '').split('\n');
          const out: string[] = [];
          let inFence = false;
          const seenNonCodeLines = new Set<string>();
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('```')) {
              inFence = !inFence;
              out.push(line);
              continue;
            }
            if (inFence || !trimmed) {
              out.push(line);
              continue;
            }
            const norm = trimmed.replace(/\s+/g, ' ').toLowerCase();
            if (norm.length >= 24 && seenNonCodeLines.has(norm)) {
              continue;
            }
            if (norm.length >= 24) seenNonCodeLines.add(norm);
            out.push(line);
          }
          return out.join('\n').trim() || result.reply;
        })();

        const assistantMsg: ChatMessage = {
          id: `msg_a_${Date.now()}`,
          role: 'assistant',
          content: dedupedReply,
          createdAt: Date.now(),
          providerLabel: result.providerLabel,
          modelUsed: result.modelUsed,
          latencyMs: result.latencyMs,
          toolTraces: result.toolTraces.length > 0 ? result.toolTraces : undefined,
          fallbacks: result.fallbacks.length > 0 ? result.fallbacks : undefined,
          webSources: result.webSources && result.webSources.length > 0 ? result.webSources : undefined,
          usedWebSearch: result.usedWebSearch || undefined,
        };
        updateActiveSessionMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        const errMsg: ChatMessage = {
          id: `msg_e_${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Request failed across all configured providers.',
          createdAt: Date.now(),
          isError: true,
        };
        updateActiveSessionMessages((prev) => [...prev, errMsg]);
      } finally {
        setIsGenerating(false);
        setProgressText('');
        abortControllerRef.current = null;
      }
    },
    [
      activePreset,
      activeSkill,
      apiKeys,
      autoFlowPrefs,
      bumpPreview,
      enableTools,
      handleKeyHealthUpdate,
      isGenerating,
      memories,
      messages,
      preferredKeyId,
      updateActiveSessionMessages,
      webSearchEnabled,
    ],
  );

  const handleStopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleEnhancePrompt = useCallback(
    async (rawText: string) => {
      setIsEnhancing(true);
      try {
        return await enhancePromptWithFastModel(
          rawText,
          apiKeys,
          handleKeyHealthUpdate,
          activePreset,
        );
      } catch (err) {
        const errMsg: ChatMessage = {
          id: `msg_enh_err_${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Prompt Enhancer could not reach any enabled API key.',
          createdAt: Date.now(),
          isError: true,
        };
        updateActiveSessionMessages((prev) => [...prev, errMsg]);
        return null;
      } finally {
        setIsEnhancing(false);
      }
    },
    [activePreset, apiKeys, handleKeyHealthUpdate, updateActiveSessionMessages],
  );

  useEffect(() => {
    try {
      localStorage.setItem('omniflow_active_preset_v1', activePreset);
    } catch {
      // ignore
    }
  }, [activePreset]);

  useEffect(() => {
    if (activePreset === 'normal_chat') {
      normalChatWebPrefRef.current = webSearchEnabled;
    }
  }, [activePreset, webSearchEnabled]);

  const handleSelectPreset = useCallback((preset: AssistantPresetId) => {
    setActivePreset(preset);
    if (preset === 'normal_chat') {
      setWebSearchEnabled(normalChatWebPrefRef.current);
      return;
    }
    lastBuilderPresetRef.current = preset;
    // Keep Web Search OFF by default during Web Builder / Bug Fixer workspace edits so coding tools stay fast & focused
    if (preset === 'web_builder' || preset === 'bug_fixer') {
      setWebSearchEnabled(false);
    }
  }, []);

  const handleToggleHeaderMode = useCallback(() => {
    setActivePreset((curr) => {
      if (curr === 'normal_chat') {
        const targetBuilder = lastBuilderPresetRef.current || 'web_builder';
        if (targetBuilder === 'web_builder' || targetBuilder === 'bug_fixer') {
          setWebSearchEnabled(false);
        }
        return targetBuilder;
      }
      lastBuilderPresetRef.current = curr;
      setWebSearchEnabled(normalChatWebPrefRef.current);
      return 'normal_chat';
    });
    if (activeTabRef.current !== 'chat') {
      navigateMainTab('chat');
    }
  }, [navigateMainTab]);

  const handleToggleToolsDrawer = useCallback(() => {
    setToolsDrawerOpen((prev) => {
      const next = !prev;
      if (next) pushNavHistory();
      return next;
    });
  }, [pushNavHistory]);

  const handleToggleZenMode = useCallback(() => {
    setToolsDrawerOpen(false);
    setZenMode((prev) => {
      const next = !prev;
      if (next) pushNavHistory();
      return next;
    });
  }, [pushNavHistory]);

  const handleUsePinnedPrompt = useCallback(
    (promptText: string) => {
      setInjectedPrompt({ text: promptText, nonce: Date.now() });
      if (activeTabRef.current !== 'chat') {
        navigateMainTab('chat');
      }
    },
    [navigateMainTab],
  );

  const handleFixErrorsWithAi = useCallback(() => {
    const errors = consoleRef.current.filter((e) => e.level === 'error');
    if (errors.length === 0 || isGenerating) return;

    const errorReport = errors
      .slice(-5)
      .map(
        (e, i) =>
          `${i + 1}. ${e.message}${typeof e.line === 'number' ? ` (line ${e.line})` : ''}`,
      )
      .join('\n');

    const fixPrompt = `Auto-Debug Request: The Preview & Debug sandbox reported the following runtime JavaScript error(s):\n${errorReport}\n\nInspect the affected workspace files thoroughly using read_file, find the root cause from real code evidence, apply a minimal targeted patch using edit_file, and verify the modified section with read_file afterward.`;

    setActivePreset('bug_fixer');
    setWebSearchEnabled(false);
    setActiveTab('chat');
    void handleSendMessage(fixPrompt, 'bug_fixer');
  }, [handleSendMessage, isGenerating]);

  const handleSendToVoiceStudio = useCallback((text: string) => {
    setVoiceScript(text.replace(/```[\s\S]*?```/g, '').trim());
    setMediaSubTab('voice');
    setActiveTab('media');
  }, []);

  const handleSendToMp4Studio = useCallback(
    (text: string) => {
      const brandProfile = loadSavedBrandProfile();
      const parsedBoard = buildStoryboardFromChatText(text, activeSession.title, brandProfile);
      const storyboard = enrichStoryboardWithMasterBlueprint({
        storyboard: parsedBoard,
        visualPreset: brandProfile.visualPreset,
        topicHint: parsedBoard.title || activeSession.title,
      });
      const detectedVoice = detectVoicePersonaFromScript(text);
      setIncomingStudioDraft({
        id: `chat_draft_${Date.now()}`,
        topicHint: storyboard.title || activeSession.title,
        storyboard,
        sourceLabel: 'Chat Response',
        autoGenerateVoiceAndPreview: false,
        voicePersona: detectedVoice.voicePersona,
      });
      setMediaSubTab('bridge');
      setActiveTab('media');
    },
    [activeSession.title],
  );

  const handleApplyMp4DirectorConfig = useCallback(
    (config: Mp4DirectorAutoConfig, messageId?: string) => {
      const existingBrand = loadSavedBrandProfile();
      // Preserve active Brand Preset (e.g., पण्डित जी ऑनलाइन & uploaded logo) while loading storyboard
      const mergedBrand = {
        brandName: existingBrand.brandName || config.brandName,
        logoUrl: existingBrand.logoUrl,
        websiteCta: existingBrand.websiteCta || config.websiteCta,
        language: existingBrand.language || config.language,
        visualPreset: existingBrand.visualPreset || config.visualPreset,
        tone: config.tone || existingBrand.tone,
        customTone: config.customTone || existingBrand.customTone || '',
      };
      const repaired = validateAndRepairStoryboardJson(config.storyboardJson, mergedBrand);
      let enrichedBoard = enrichStoryboardWithMasterBlueprint({
        storyboard: repaired.normalized,
        visualPreset: mergedBrand.visualPreset,
        topicHint: config.topic || repaired.normalized.title,
      });
      // Preserve Custom Character Library ON/OFF override state on "Apply to MP4 Studio & Open":
      // When ON, stamp active library Base ID(s) cleanly onto each shot and block Acharya fallback.
      const customLibOverrideEnabled = loadCustomCharacterLibraryOverrideEnabled();
      const customLibOverrideId = customLibOverrideEnabled
        ? loadActiveCustomCharacterOverrideId()
        : null;
      const savedLibraryChars = customLibOverrideEnabled ? listGroupedSavedCustomCharacters() : [];
      if (customLibOverrideEnabled && customLibOverrideId && savedLibraryChars.length > 0) {
        const pickGroup = (idx: number) =>
          customLibOverrideId === ALL_CUSTOM_LIBRARY_AUTO_ID
            ? savedLibraryChars[idx % savedLibraryChars.length]
            : savedLibraryChars.find((g) => g.baseId === customLibOverrideId) ||
              savedLibraryChars[0];
        enrichedBoard = {
          ...enrichedBoard,
          scenes: enrichedBoard.scenes.map((sc) => {
            const bp = sc.customAnim?.blueprintShot;
            if (!bp) return sc;
            const existingChars = Array.isArray(bp.characters) ? bp.characters : [];
            const nextChars =
              existingChars.length > 0
                ? existingChars.map((ch, idx) => {
                    const explicitMatch = findExplicitMatchingLibraryGroup(ch, savedLibraryChars);
                    if (explicitMatch) {
                      return {
                        ...ch,
                        id: explicitMatch.baseId,
                        characterId: explicitMatch.baseId,
                        name: ch.name || explicitMatch.name,
                      };
                    }
                    // NEVER overwrite named story characters, animals, creatures, robots, or custom rigs!
                    if (!isEligibleForGlobalHostOverride(ch)) {
                      return ch;
                    }
                    const g = pickGroup(idx);
                    return {
                      ...ch,
                      id: g.baseId,
                      characterId: g.baseId,
                      name: ch.name || g.name,
                    };
                  })
                : (() => {
                    const g = pickGroup(0);
                    return [
                      {
                        id: g.baseId,
                        characterId: g.baseId,
                        name: g.name,
                        role: 'narrator' as const,
                        style: 'illustrated' as const,
                        position: 'center' as const,
                        pose: 'standing' as const,
                        action: 'speaking' as const,
                        expression: 'confident' as const,
                        scale: g.defaultScale || 1.0,
                        ...(g.voiceProfile ? { voiceProfile: g.voiceProfile } : {}),
                      },
                    ];
                  })();
            return {
              ...sc,
              customAnim: {
                ...sc.customAnim,
                blueprintShot: {
                  ...bp,
                  characters: nextChars,
                },
              },
            };
          }),
        };
      }
      enrichedBoard = sanitizeAndNormalizeBlueprint(enrichedBoard, {
        aspectRatio: config.aspectRatio || '9:16',
        hasLockedExternalAudio: false,
      }).normalized;
      const routed = messageId ? chatMediaByMessageId[messageId] : undefined;
      const detectedVoice =
        config.voicePersona ||
        detectVoicePersonaFromScript(`${config.elevenlabsScript || ''}\n${config.narration || ''}`).voicePersona;
      setIncomingStudioDraft({
        id: `mp4_cfg_${Date.now()}`,
        topicHint: config.topic || enrichedBoard.title,
        storyboard: enrichedBoard,
        sourceLabel: '🎬 MP4 Studio AI Director',
        // Manual trigger only — never auto-fire Gemini TTS or ElevenLabs in the background
        autoGenerateVoiceAndPreview: false,
        autoConfig: {
          ...config,
          storyboardJson: JSON.stringify(enrichedBoard, null, 2),
          voicePersona: detectedVoice,
          voicePersonaLabel:
            config.voicePersonaLabel ||
            detectVoicePersonaFromScript(`${config.elevenlabsScript || ''}\n${config.narration || ''}`).voicePersonaLabel,
        },
        voicePersona: detectedVoice,
        routedBgmFile: routed?.bgmFile,
        routedVoiceoverFile: routed?.voiceoverFile,
        routedGlobalBackdropUrl: routed?.globalBackdropUrl || undefined,
      });
      setMediaSubTab('bridge');
      setActiveTab('media');
    },
    [autoFlowPrefs.autoGenerateVoiceAndPreview, chatMediaByMessageId],
  );

  const handleOpenMp4StudioTab = useCallback(() => {
    setMediaSubTab('bridge');
    setActiveTab('media');
  }, []);

  const handleSendAudioToVideoStudio = useCallback((blob: Blob, label: string) => {
    setSharedVideoAudio({ blob, label });
    setMediaSubTab('video');
    setActiveTab('media');
  }, []);

  const consoleErrors = consoleEntries.filter((e) => e.level === 'error');
  const healthyKeyCount = apiKeys.filter((k) => k.enabled && k.status === 'healthy').length;
  const enabledKeyCount = apiKeys.filter((k) => k.enabled).length;

  const showSplitPane =
    desktopSplitPreview && (activeTab === 'chat' || activeTab === 'files');
  const hideChromeForPcTheater = activeTab === 'pc' && pcTheaterMode;
  const hideChrome = zenMode || hideChromeForPcTheater;
  const isNormalChat = activePreset === 'normal_chat';

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      {!hideChrome && (
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-800/90 bg-zinc-950 lg:flex">
        <div className="flex h-12 items-center border-b border-zinc-800/90 px-5">
          <span className="truncate text-base font-bold tracking-tight text-zinc-100">
            OmniFlow
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary Studio Navigation">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateMainTab(tab.id)}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-zinc-900 text-emerald-400'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span>{tab.label}</span>
                </span>
                {tab.id === 'preview' && consoleErrors.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-rose-400">
                    {consoleErrors.length} err
                  </span>
                )}
                {tab.id === 'files' && (
                  <span className="font-mono text-xs tabular-nums text-zinc-500">
                    {files.length}
                  </span>
                )}
                {tab.id === 'keys' && (
                  <span className="font-mono text-xs tabular-nums text-zinc-500">
                    {enabledKeyCount}
                  </span>
                )}
              </button>
            );
          })}

          <div className="my-3 border-t border-zinc-800/80 pt-3">
            <button
              type="button"
              onClick={() => openGuide('getting_started')}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-900/60 hover:text-emerald-300 whitespace-nowrap"
            >
              <BookOpen className="h-4.5 w-4.5 shrink-0 text-emerald-400" />
              <span>User Guide</span>
            </button>

            <button
              type="button"
              onClick={() => setSeoModalOpen(true)}
              className="mt-1 flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-900/60 hover:text-zinc-100 whitespace-nowrap"
            >
              <Globe className="h-4.5 w-4.5 shrink-0 text-emerald-400" />
              <span>SEO Generator</span>
            </button>

            {(activeTab === 'chat' || activeTab === 'files') && (
              <button
                type="button"
                onClick={() => setDesktopSplitPreview((v) => !v)}
                className={`mt-1 flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  desktopSplitPreview
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-100'
                }`}
              >
                <PanelRight className="h-4.5 w-4.5 shrink-0" />
                <span>{desktopSplitPreview ? 'Hide Split Preview' : 'Split Live Preview'}</span>
              </button>
            )}

            <PWAInstallButton variant="desktop-sidebar" />
          </div>
        </nav>

        <div className="border-t border-zinc-800/90 px-4 py-3 text-xs text-zinc-500">
          <div className="flex items-center justify-between">
            <span>AI Route</span>
            <span className="font-mono tabular-nums text-emerald-400">
              {enabledKeyCount === 0
                ? 'Keyless Free'
                : `${healthyKeyCount}/${enabledKeyCount} keys`}
            </span>
          </div>
        </div>
      </aside>
      )}

      {/* Workspace Column: Minimalist 1-Row Header + Main Stage + Mobile Bottom Nav */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Responsive Top Bar: 2-Row Compact Mobile Header (Zero Clipping) -> 1-Row Desktop Bar */}
        {!hideChrome && (
          <header className="shrink-0 border-b border-zinc-800/90 bg-zinc-950/95 px-2.5 py-1.5 backdrop-blur-md sm:flex sm:h-12 sm:items-center sm:justify-between sm:gap-2 sm:px-3 sm:py-0">
            {/* Row 1 (Mobile) / Left+Right Split (Desktop): Brand + Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:flex-nowrap sm:gap-2">
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm font-bold tracking-tight text-zinc-100 whitespace-nowrap lg:hidden">
                  OmniFlow
                </span>
                {/* Desktop/Tablet Inline Mode Pill (sm+) */}
                <button
                  type="button"
                  onClick={handleToggleHeaderMode}
                  title={
                    isNormalChat
                      ? 'Switch to Builder / MP4 Studio Director mode'
                      : 'Switch to zero-code Normal Chat mode'
                  }
                  className={`hidden min-h-[34px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap touch-manipulation sm:inline-flex ${
                    isNormalChat
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                      : activePreset === 'mp4_director'
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                  }`}
                >
                  <span>
                    {isNormalChat
                      ? '💬 Normal Chat'
                      : activePreset === 'mp4_director'
                        ? '🎬 MP4 Director'
                        : '🛠️ Builder'}
                  </span>
                </button>
              </div>

              {/* Mobile-only Compact Action Buttons (Row 1 Right) */}
              <div className="flex flex-wrap items-center justify-end gap-1 sm:hidden">
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen((open) => !open)}
                  aria-expanded={historyDrawerOpen}
                  aria-label="Open Chat History"
                  title="Chats History"
                  className={`inline-flex min-h-[32px] shrink-0 items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap touch-manipulation ${
                    historyDrawerOpen
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-sky-500/45 hover:text-sky-300'
                  }`}
                >
                  <PanelLeft className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>Chats</span>
                </button>

                <button
                  type="button"
                  onClick={() => openGuide('getting_started')}
                  aria-label="Open Interactive User Guide"
                  title="User Guide (EN / हिंदी)"
                  className={`inline-flex min-h-[32px] shrink-0 items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap touch-manipulation ${
                    guideOpen
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-emerald-500/45 hover:text-emerald-300'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Guide</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleToolsDrawer}
                  aria-expanded={toolsDrawerOpen}
                  aria-label="Toggle Studio Controls Drawer"
                  className={`relative inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap touch-manipulation ${
                    toolsDrawerOpen
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800'
                  }`}
                >
                  <span>🎛️ Tools</span>
                  {(webSearchEnabled || activeSkillId) && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-sky-400"
                      aria-hidden="true"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleZenMode}
                  aria-label="Enter Fullscreen Zen Mode"
                  title="Hide top and bottom bars (Zen Mode)"
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
                >
                  <span>⛶</span>
                  <span>Zen</span>
                </button>
              </div>
            </div>

            {/* Row 2 (Mobile < sm only): Full Unclipped Active Mode Pill + Quick Status */}
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-1.5 sm:hidden">
              <button
                type="button"
                onClick={handleToggleHeaderMode}
                title={
                  isNormalChat
                    ? 'Switch to Builder / MP4 Studio Director mode'
                    : 'Switch to zero-code Normal Chat mode'
                }
                className={`inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors whitespace-nowrap touch-manipulation ${
                  isNormalChat
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : activePreset === 'mp4_director'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                      : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                <span>
                  {isNormalChat
                    ? '💬 Normal Chat'
                    : activePreset === 'mp4_director'
                      ? '🎬 MP4 Director'
                      : '🛠️ Builder'}
                </span>
              </button>

              <span className="inline-flex items-center gap-1.5 truncate text-[10.5px] text-zinc-400">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    enabledKeyCount > 0 ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="truncate">
                  {enabledKeyCount === 0
                    ? 'No API key'
                    : `${healthyKeyCount}/${enabledKeyCount} keys ready`}
                </span>
              </span>
            </div>

            {/* Desktop/Tablet Action Buttons (sm+ Right) */}
            <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen((open) => !open)}
                aria-expanded={historyDrawerOpen}
                aria-label="Open Chat History"
                title="Chats History"
                className={`inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                  historyDrawerOpen
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-sky-500/45 hover:text-sky-300'
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span>Chats</span>
              </button>

              <button
                type="button"
                onClick={() => openGuide('getting_started')}
                aria-label="Open Interactive User Guide"
                title="User Guide (EN / हिंदी)"
                className={`inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                  guideOpen
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-emerald-500/45 hover:text-emerald-300'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>Guide</span>
              </button>

              <button
                type="button"
                onClick={handleToggleToolsDrawer}
                aria-expanded={toolsDrawerOpen}
                aria-label="Toggle Studio Controls Drawer"
                className={`relative inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                  toolsDrawerOpen
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800'
                }`}
              >
                <span>🎛️ Tools</span>
                {(webSearchEnabled || activeSkillId) && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-sky-400"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={handleToggleZenMode}
                aria-label="Enter Fullscreen Zen Mode"
                title="Hide top and bottom bars (Zen Mode)"
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
              >
                <span>⛶</span>
                <span>Zen</span>
              </button>
            </div>
          </header>
        )}

        {/* Main Content Stage */}
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <div
            className={`min-h-0 flex-1 overflow-hidden ${
              showSplitPane ? 'lg:border-r lg:border-zinc-800/90' : ''
            }`}
          >
            {activeTab === 'chat' && (
              <ChatToolsView
                messages={messages}
                keys={apiKeys}
                activePreset={activePreset}
                autoMemoryNotice={autoMemoryNotice}
                onUndoAutoMemory={handleUndoAutoMemory}
                onDismissAutoMemory={() => setAutoMemoryNotice(null)}
                onSaveToMemory={handleSaveToMemory}
                isGenerating={isGenerating}
                progressText={progressText}
                isEnhancing={isEnhancing}
                webSearchEnabled={webSearchEnabled}
                consoleErrors={consoleErrors}
                injectedPrompt={injectedPrompt}
                onSendMessage={(text, attachments) =>
                  void handleSendMessage(text, undefined, attachments)
                }
                onStopGeneration={handleStopGeneration}
                onEnhancePrompt={handleEnhancePrompt}
                onFixErrorsWithAi={handleFixErrorsWithAi}
                onSaveSnippetToWorkspace={handleCreateFile}
                onSendToVoiceStudio={handleSendToVoiceStudio}
                onSendToMp4Studio={handleSendToMp4Studio}
                onApplyMp4DirectorConfig={handleApplyMp4DirectorConfig}
                chatMediaByMessageId={chatMediaByMessageId}
                autoGenerateVoiceAndPreview={autoFlowPrefs.autoGenerateVoiceAndPreview}
                onNavigateTab={navigateMainTab}
              />
            )}

          {activeTab === 'files' && (
            <FilesView
              files={files}
              projectName={workspaceProjectName}
              activePath={activeFilePath}
              onSelectPath={setActiveFilePath}
              onUpdateFileContent={handleUpdateFileContent}
              onCreateFile={handleCreateFile}
              onRenameFile={handleRenameFile}
              onDeleteFile={handleDeleteFile}
              onImportWorkspaceFiles={handleImportWorkspaceFiles}
              onResetWorkspace={handleResetWorkspace}
            />
          )}

          {activeTab === 'preview' && (
            <LivePreviewView
              files={files}
              consoleEntries={consoleEntries}
              onAppendConsole={handleAppendConsole}
              onClearConsole={handleClearConsole}
              onFixErrorsWithAi={handleFixErrorsWithAi}
              isFixing={isGenerating}
              revision={previewRevision}
            />
          )}

          {activeTab === 'media' && (
            <MediaStudioView
              activeSubTab={mediaSubTab}
              onSelectSubTab={setMediaSubTab}
              apiKeys={apiKeys}
              videoApiKeys={videoApiKeys}
              elevenLabsKeys={elevenLabsKeys}
              cloudflareConfig={cloudflareConfig}
              lockedImageModel={stickyLocks.lockedImageModel}
              onLockImageModel={(opt) => handleManualLockModel('image', opt)}
              onUnlockImageModel={() => handleUnlockModel('image')}
              onSwitchKeyModel={handleSwitchKeyModel}
              onChangeCloudflareModel={handleChangeCloudflareModel}
              onRecordCloudflareUsage={handleRecordCloudflareUsage}
              onUpdateElevenLabsQuota={handleUpdateElevenLabsQuota}
              onKeyHealthUpdate={handleKeyHealthUpdate}
              onSaveToWorkspace={handleCreateFile}
              voiceScript={voiceScript}
              onChangeVoiceScript={setVoiceScript}
              sharedAudioBlob={sharedVideoAudio?.blob || null}
              sharedAudioLabel={sharedVideoAudio?.label || null}
              onSendAudioToVideoStudio={handleSendAudioToVideoStudio}
              onClearSharedAudio={() => setSharedVideoAudio(null)}
              incomingStudioDraft={incomingStudioDraft}
              onConsumeIncomingStudioDraft={() => setIncomingStudioDraft(null)}
              onSendRigDraftToMp4Studio={(draft) => {
                setIncomingStudioDraft(draft);
                setMediaSubTab('bridge');
                setActiveTab('media');
              }}
              onNavigateKeys={() => navigateMainTab('keys')}
            />
          )}

          {activeTab === 'pc' && (
            <PcWorkstationView
              ref={pcWorkstationRef}
              workspaceFiles={files}
              onUpdateWorkspaceFile={handleUpdateFileContent}
              onCreateWorkspaceFile={handleCreateFile}
              onRenameWorkspaceFile={handleRenameFile}
              onDeleteWorkspaceFile={handleDeleteFile}
              theaterMode={pcTheaterMode}
              onToggleTheaterMode={setPcTheaterMode}
              onPushNavHistory={pushNavHistory}
            />
          )}

          {activeTab === 'keys' && (
            <ApiKeysView
              keys={apiKeys}
              onChangeKeys={setApiKeys}
              videoKeys={videoApiKeys}
              onChangeVideoKeys={setVideoApiKeys}
              elevenLabsKeys={elevenLabsKeys}
              onChangeElevenLabsKeys={setElevenLabsKeys}
              cloudflareConfig={cloudflareConfig}
              onChangeCloudflareConfig={setCloudflareConfig}
              stickyLocks={stickyLocks}
              onLockModel={handleManualLockModel}
              onUnlockModel={handleUnlockModel}
            />
          )}
        </div>

        {/* Optional Desktop Side-by-Side Live Preview */}
        {showSplitPane && (
          <div className="hidden min-h-0 w-[44%] max-w-[540px] shrink-0 lg:block">
            <LivePreviewView
              files={files}
              consoleEntries={consoleEntries}
              onAppendConsole={handleAppendConsole}
              onClearConsole={handleClearConsole}
              onFixErrorsWithAi={handleFixErrorsWithAi}
              isFixing={isGenerating}
              revision={previewRevision}
            />
          </div>
        )}
      </main>

        {/* Mobile Fixed Thumb-Friendly 6-Tab Bottom Navigation Bar (56px) */}
        {!hideChrome && (
        <nav
          aria-label="Mobile Bottom Navigation"
          className="shrink-0 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className="grid h-14 grid-cols-6 items-center">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateMainTab(tab.id)}
                  className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                    active ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <div className="relative">
                    <Icon className="h-5 w-5" />
                    {tab.id === 'preview' && consoleErrors.length > 0 && (
                      <span className="absolute -top-1 -right-2.5 font-mono text-[10px] font-bold tabular-nums text-rose-400">
                        {consoleErrors.length}
                      </span>
                    )}
                  </div>
                  <span className="truncate text-[10.5px] font-medium tracking-tight whitespace-nowrap">
                    {tab.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
        )}
      </div>

      {/* Floating Top-Right Zen Mode Restore Pill */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          aria-label="Exit Zen Mode and show UI bars"
          className="fixed top-2 right-2.5 z-[115] inline-flex items-center gap-1 rounded-full border border-zinc-700/80 bg-zinc-900/85 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 shadow-lg backdrop-blur-md transition-all hover:border-emerald-500/60 hover:bg-zinc-900 touch-manipulation"
        >
          <span>↙ Show UI</span>
        </button>
      )}

      {/* Collapsible Expandable Studio Controls Drawer (🎛️ Tools) */}
      <StudioToolsDrawer
        open={toolsDrawerOpen}
        onClose={() => setToolsDrawerOpen(false)}
        sessionTitle={activeSession.title}
        hasMessages={messages.length > 0}
        keys={apiKeys}
        preferredKeyId={preferredKeyId}
        onPreferredKeyChange={setPreferredKeyId}
        onSwitchKeyModel={handleSwitchKeyModel}
        lockedTextModel={stickyLocks.lockedTextModel}
        onLockTextModel={(opt) => handleManualLockModel('text', opt)}
        onUnlockTextModel={() => handleUnlockModel('text')}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        enableTools={enableTools}
        onToggleTools={setEnableTools}
        webSearchEnabled={webSearchEnabled}
        onToggleWebSearch={setWebSearchEnabled}
        activeMemoriesCount={memories.filter((m) => m.enabled).length}
        skills={skills}
        activeSkillId={activeSkillId}
        onSelectActiveSkill={setActiveSkillId}
        onOpenMemory={() => setMemoryModalOpen(true)}
        onOpenSkills={() => setSkillsModalOpen(true)}
        onOpenSeoModal={() => setSeoModalOpen(true)}
        onOpenUserGuide={() => openGuide('getting_started')}
        onClearChat={() => updateActiveSessionMessages(() => [])}
        onUsePinnedPrompt={handleUsePinnedPrompt}
        canSplitPreview={activeTab === 'chat' || activeTab === 'files'}
        desktopSplitPreview={desktopSplitPreview}
        onToggleDesktopSplitPreview={() => setDesktopSplitPreview((v) => !v)}
        autoFlowPrefs={autoFlowPrefs}
        onChangeAutoFlowPrefs={handleChangeAutoFlowPrefs}
        onOpenMp4Studio={handleOpenMp4StudioTab}
      />

      {/* Central Interactive Bilingual User Guide Drawer/Modal */}
      <UserGuideModal
        open={guideOpen}
        initialTab={guideInitialTab}
        onClose={() => setGuideOpen(false)}
        onReplayTour={() => setWalkthroughOpen(true)}
      />

      {/* Optional First-Time 4-Step Interactive Welcome Walkthrough */}
      <WelcomeWalkthrough
        open={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
        onNavigateTab={navigateMainTab}
        onOpenFullGuide={() => openGuide('getting_started')}
      />

      {/* SEO & Structured Data Generator Modal */}
      <SeoGeneratorModal
        open={seoModalOpen}
        form={seoForm}
        onChange={setSeoForm}
        onClose={() => setSeoModalOpen(false)}
        onApplyToWorkspace={handleApplySeoToWorkspace}
      />

      {/* Multi-Session Chat History Slide-Out Drawer */}
      <HistoryDrawer
        open={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        sessions={sessions}
        activeSessionId={activeSession.id}
        onSelectSession={setActiveSessionId}
        onNewSession={handleNewSession}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
        memoriesCount={memories.filter((m) => m.enabled).length}
        skillsCount={skills.length}
        onOpenMemory={() => setMemoryModalOpen(true)}
        onOpenSkills={() => setSkillsModalOpen(true)}
        onExportBackup={handleExportStudioBackup}
        onImportBackup={handleImportStudioBackup}
      />

      {/* Persistent AI Memory Manager Modal */}
      <MemoryManagerModal
        open={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        memories={memories}
        onChangeMemories={setMemories}
      />

      {/* Custom Skills Creator & Pinning Modal */}
      <SkillsManagerModal
        open={skillsModalOpen}
        onClose={() => setSkillsModalOpen(false)}
        skills={skills}
        activeSkillId={activeSkillId}
        onSelectActiveSkill={setActiveSkillId}
        onChangeSkills={setSkills}
      />

      {/* Double-Back Exit Guard Bottom Toast */}
      {exitToastVisible && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-[120] -translate-x-1/2 rounded-full border border-zinc-700/90 bg-zinc-900/95 px-4 py-2 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur-md">
          Press Back again to exit OmniFlow
        </div>
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />
    </div>
  );
}

export default App;
