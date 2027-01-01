import {
  AlertTriangle,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Crosshair,
  Download,
  FileAudio,
  FileJson,
  Film,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Mic,
  Palette,
  Play,
  Redo2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { ChangeEvent, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { repairAndParseBlueprintJson } from '../../services/parametricSynthesisEngine';
import {
  BRAND_PLACEMENT_OPTIONS,
  BrandPlacementMode,
  CREATOR_VISUAL_PRESETS,
  CreatorBrandProfile,
  getVisualPresetById,
  SAVED_BRAND_PRESETS,
  SCRIPT_LANGUAGE_OPTIONS,
  ScriptLanguageId,
  VIDEO_TONE_OPTIONS,
  VideoToneId,
  VisualPresetId,
} from '../../data/creatorPresets';
import {
  BGM_MOOD_OPTIONS,
  BgmMode,
  BrowserExportFps,
  BrowserExportResolution,
  BrowserMotionThemeId,
  BrowserMp4ExportResult,
  buildStoryboardVoiceSpecs,
  buildVoiceSpecsSignature,
  decodeAudioBlobSafe,
  decodeAudioDurationSec,
  detectBrowserExportCapabilities,
  detectSilenceSnappedShotDurations,
  estimateBrowserExportMemory,
  exportBrowserNativeMp4,
  exportHighContrastCoverPng,
  exportMasterAudioWav,
  resolveBrowserExportDimensions,
} from '../../services/browserNativeMp4Engine';
import { CustomExportPreset } from '../../services/customExportPresetStore';
import {
  CUSTOM_VISUAL_SKILLS_CHANGED_EVENT,
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
  loadActiveVisualSkillId,
  loadCustomGraphics,
  loadVisualSkillProfiles,
} from '../../services/customVisualSkillStore';
import {
  clearPersistedCustomBgm,
  loadPersistedBgmMode,
  loadPersistedCustomBgm,
  savePersistedBgmMode,
  savePersistedCustomBgm,
} from '../../services/customBgmStore';
import {
  BGM_LIBRARY_CHANGED_EVENT,
  BgmLibraryTrack,
  loadBgmLibraryTracks,
  loadSelectedLibraryTrackId,
  loadSmartAutoSelectBgm,
  pickSmartLibraryTrackForContext,
  saveSelectedLibraryTrackId,
  saveSmartAutoSelectBgm,
} from '../../services/bgmLibraryStore';
import { getActiveGeminiKeys } from '../../services/imageService';
import { trackEvent } from '../../services/analytics';
import { CustomAssetVaultCard } from './CustomAssetVaultCard';
import {
  getCachedCustomAssetVaultItems,
  getCustomAssetVaultRevision,
  hydrateCustomAssetVaultFromDb,
  isCustomAssetVaultEnabled,
  setCustomAssetVaultEnabled,
  subscribeCustomAssetVault,
  upsertCustomAssetVaultItems,
} from '../../services/customAssetVaultService';
import {
  injectVisualAssetIntoBlueprintJson,
  UniversalVisualAssetImportSuccess,
  VisualAssetImportPlacement,
} from '../../services/universalFileImporter';
import {
  generateMp4DirectorConfigFromIdea,
  generateSelfCodedCanvasAnimationWithAi,
  generateVideoStoryboardWithFallback,
  StoryboardLengthMode,
} from '../../services/llmClient';
import {
  detectUnknownVisualConceptForShot,
  loadSelfCodedAnimations,
  saveSelfCodedAnimation,
} from '../../services/selfCodingCanvasEngine';
import {
  AttachedRenderAudio,
  BlueprintCharacterSpec,
  BlueprintDepthPreset,
  BlueprintMotionEasing,
  BlueprintRenderMode,
  BlueprintShotSpec,
  BRAND_PROFILE_SYNC_EVENT,
  buildAutoSyncedStoryboardFromNarration,
  buildDirectorStylePrompt,
  buildStoryboardFromChatText,
  ShotDialogueTurnTiming,
  clearElevenLabsBridgeKey,
  createStarterStoryboard,
  ELEVENLABS_FALLBACK_VOICE_ID,
  detectVoicePersonaFromScript,
  ELEVENLABS_FALLBACK_VOICE_NAME,
  ELEVENLABS_MODEL_CASCADE,
  enforceDiverseSceneVisuals,
  enforceDurationAndWordBudget,
  evaluateAudioSafety,
  isDefaultGenericBrand,
  loadSavedAudioPrefs,
  loadSavedBrandProfile,
  loadSavedElevenLabsBridgeKey,
  loadSavedRenderOutputPrefs,
  looksLikeBlueprintJsonPayload,
  MAX_UPLOAD_AUDIO_MB,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  RenderAudioMode,
  RenderAudioPrefs,
  ResolvedElevenLabsVoice,
  resolveEffectiveToneLabel,
  resolveElevenLabsVoiceAuto,
  saveAudioPrefs,
  saveBrandProfile,
  saveElevenLabsBridgeKey,
  saveRenderOutputPrefs,
  ShotCustomAnimationSpec,
  StoryboardSceneItem,
  stripSsmlBreakTags,
  synthesizeElevenLabsBridgeAudio,
  validateAndRepairStoryboardJson,
} from '../../services/mp4DirectorService';
import { StudioProjectDraft } from '../../services/studioVaultService';
import {
  countNonSpokenTags,
  FREE_HINDI_VOICES,
  FreeHindiVoiceId,
  GEMINI_TTS_VOICES,
  generateFreeUnlimitedHindiVoice,
  generatePerShotVoiceoverWithFallback,
  generateVoiceoverWithFallback,
  isExplicitMaleFreeVoiceId,
  isTtsEndpoint404Error,
  normalizeFreeVoiceModeId,
  sanitizeScriptForTts,
  SHOT_INTER_PAUSE_SEC,
  speakBrowserPreviewFallback,
  synthesizeDirectFemaleFallbackWithWarmthEq,
  synthesizeDirectMaleFallbackWithPitchAndWarmthEq,
  synthesizeVoicePersonaSample,
} from '../../services/ttsService';
import { globalMediaManager } from '../../services/globalMediaManager';
import {
  CinemaVisualStyleMode,
  extractCoverBadgeTitle,
  loadPersistedCinemaVisualStyle,
  loadPersistedEnable3dCharacter,
  runBroadcastPreRenderAudit,
  savePersistedCinemaVisualStyle,
  savePersistedEnable3dCharacter,
} from '../../services/cinemaMixEngine';
import {
  AutoPilotAnalysisResult,
  loadPersistedAutoPilotEnabled,
  runScriptAutoPilot,
  savePersistedAutoPilotEnabled,
} from '../../services/autoPilotEngine';
import { initCharacterDnaStore } from '../../services/characterDnaStore';
import { runAutonomousOnePromptProduction } from '../../services/autonomousProductionEngine';
import {
  detectDeviceCapabilities,
  resolveActiveProviderTier,
} from '../../services/universalProviderManager';
import {
  exportStudioBackupToJsonFile,
  restoreStudioBackupFromJsonFile,
} from '../../services/studioBackupService';
import {
  ActiveMp4WorkspaceSnapshot,
  clearActiveMp4WorkspaceSnapshot,
  computeShotTextHash,
  createNewMp4SessionId,
  deleteMp4HistoryProject,
  listMp4HistoryProjects,
  loadActiveMp4WorkspaceSnapshot,
  loadActiveMp4WorkspaceSnapshotAsync,
  loadActiveSessionBlobs,
  loadAutoSaveProjectJson,
  MP4_STUDIO_HISTORY_CHANGED_EVENT,
  Mp4StudioHistoryProject,
  saveActiveMp4WorkspaceSnapshot,
  saveAutoSaveProjectJson,
  saveActiveSessionGeneratedAudio,
  saveActiveSessionRenderedMp4,
  saveActiveSessionUploadedAudio,
  ShotAudioBlobEntry,
  upsertMp4HistoryProject,
} from '../../services/mp4StudioSessionStore';
import {
  stampShotDurationFromAudioTime,
  validateAndAutoFixImportJson,
  type ImportJsonAutoFixResult,
} from '../../services/studioQolUtilities';
import { RecentProjectsHistoryBar } from './RecentProjectsHistoryBar';
import {
  deleteViralFormatTemplate,
  loadVideoStyleLockState,
  loadViralFormatTemplates,
  rotateToNextVideoStyleVariant,
  saveVideoStyleLockState,
  saveViralFormatTemplate,
  VideoStyleLockState,
  VideoStyleVariant,
  ViralFormatTemplate,
} from '../../services/videoStyleVariantService';
import {
  loadAdaptiveStyleMemory,
  recordStylePreferenceSignal,
  ShareablePackPresetDefaults,
} from '../../services/adaptiveStyleMemory';
import { applyScene2dTemplateToStoryboard } from '../../services/characterRig2dEngine';
import {
  clearStaticBackgroundCache,
  setBlueprint2dContractTier,
} from '../../services/blueprint2dSceneEngine';
import {
  applyDirectBlueprintControlsToStoryboard,
  compileScriptToV5BlueprintJson,
  loadSavedProBlueprintConfig,
  ProBlueprintCompilerConfig,
  saveProBlueprintConfig,
} from '../../services/localScriptBlueprintCompiler';
import {
  AUTO_FIX_JSON_CHANGED_EVENT,
  loadAutoFixSanitizeJsonMode,
  loadOfflineLocalOnlyMode,
  loadPreserveBrandOnImport,
  OFFLINE_LOCAL_ONLY_CHANGED_EVENT,
  PRESERVE_BRAND_ON_IMPORT_CHANGED_EVENT,
  sanitizeAndNormalizeBlueprint,
  saveAutoFixSanitizeJsonMode,
  saveOfflineLocalOnlyMode,
  savePreserveBrandOnImport,
} from '../../services/blueprintContractSanitizer';
import {
  optimizeBlueprintFrameBudget,
  validateAndAutoFixBlueprint,
} from '../../services/blueprintSchemaValidator';
import { BlueprintJsonHealthSummary } from './BlueprintJsonHealthSummary';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import {
  ExtractedAudioMixMode,
  VideoAudioExtractionResult,
} from '../../services/videoToAudioExtractor';
import { saveLiveMp4ProjectSnapshot } from '../../services/mp4ChatDirectorEngine';
import {
  ApiKeyEntry,
  ElevenLabsKeyEntry,
  GeminiVoiceName,
  KeyHealthStatus,
  Mp4DirectorAutoConfig,
} from '../../types/studio';
import {
  BrowserExportProgressState,
  BrowserMp4ExportPanel,
} from './BrowserMp4ExportPanel';
import { CustomVisualSkillStudio } from './CustomVisualSkillStudio';
import {
  BatchQueueStatus,
  ProStudioAutomationDrawer,
} from './ProStudioAutomationDrawer';
import { SmartBgmLibraryPanel } from './SmartBgmLibraryPanel';
import { VisualSceneDirector } from './VisualSceneDirector';
import { CinemaStyleBar } from './CinemaStyleBar';
import { ActiveStyleOnlyBadgeInfo, StudioPresetBar } from './StudioPresetBar';
import { ProQuickScriptAutoFillBar } from './ProQuickScriptAutoFillBar';
import { ProBlueprintControlsPanel } from './ProBlueprintControlsPanel';
import { VideoToAudioExtractorCard } from './VideoToAudioExtractorCard';
import { SocialSeoKitCard } from './SocialSeoKitCard';
import {
  generateViralSocialSeoPack,
  toStoryboardSeoMetadata,
} from '../../services/socialSeoGenerator';
import {
  SimplePipelineProgress,
  SimpleStudioModeView,
} from './SimpleStudioModeView';
import { SimpleStaticPreviewCanvas } from './SimpleStaticPreviewCanvas';
import {
  BrandCaptionPillStyle,
  buildBrandFormatDnaFromStudioState,
  buildCurrentStudioPresetFile,
  CINEMA_STYLES_CHANGED_EVENT,
  CinemaStyleSelectionState,
  getCinemaStyleById,
  loadActiveUploadedStyleConfig,
  loadCinemaStyleSelection,
  loadReusableBrandFormat,
  loadRich2dSceneEngineEnabled,
  loadSavedVolumetricRenderMode,
  loadStudioUiMode,
  mapCinemaStyleIdToVisualPreset,
  mapVisualPresetToCinemaStyleId,
  OmniFlowSmartPresetFile,
  parseAndValidatePresetJson,
  parseCustomArtDirectionNote,
  resolveBrandProfileOnBlueprintImport,
  resolveEffectiveCinemaStyle,
  saveCinemaStyleSelection,
  saveReusableBrandFormat,
  saveRich2dSceneEngineEnabled,
  saveStudioUiMode,
  saveVolumetricRenderMode,
  stripBlueprintToStyleOnlyPreset,
  StudioUiMode,
  StyleAnimationConfigBlock,
  upsertCustomStyleFromPresetFile,
  VOLUMETRIC_RENDER_MODE_CHANGED_EVENT,
} from '../../services/cinemaStyleStore';
import {
  applyCinemaStyleToStoryboard,
  buildVerbatimScriptStoryboard,
  buildZeroConfigOneMinuteStoryboard,
  distributeShotDurationsToAudioSec,
  isStructuredBlueprintStoryboard,
  looksLikeMultiSentenceVerbatimScript,
  regenerateSingleShotCinemaVisual,
  syncStoryboardAudioDurationsPreservingBlueprint,
} from '../../services/customShotRendererEngine';
import { generateAiScriptDrivenCanvasShots } from '../../services/selfCodingCanvasEngine';
import {
  applyAiMasterBlueprintEdit,
  enrichStoryboardWithMasterBlueprint,
  extractPrimaryBlueprintCharacters,
  MasterBlueprintGlobalPatch,
} from '../../services/masterBlueprintAiEngine';
import { StructuredJsonImageAttachment } from '../../services/llmClient';
import {
  ChunkedBlueprintJobRecord,
  createChunkedBlueprintJob,
  deleteChunkedBlueprintJob,
  loadLatestIncompleteChunkedJob,
  runChunkedBlueprintQueueJob,
} from '../../services/chunkedBlueprintQueueService';

function buildEnrichedStarterStoryboard(
  profile: CreatorBrandProfile,
  topicOverride?: string,
  styleId?: string,
): NormalizedStoryboardDoc {
  const starter = createStarterStoryboard(profile, topicOverride);
  const effectiveStyleId = styleId || loadCinemaStyleSelection().activeStyleId;
  const resolvedStyle = resolveEffectiveCinemaStyle(
    effectiveStyleId,
    starter.title,
    profile.visualPreset,
  );
  return enrichStoryboardWithMasterBlueprint({
    storyboard: starter,
    visualPreset: profile.visualPreset,
    style: resolvedStyle,
    topicHint: starter.title,
  });
}

function ensureV4EnrichedStoryboardJson(
  rawJson: string,
  profile: CreatorBrandProfile,
  styleId?: string,
  topicHint?: string,
): string {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return JSON.stringify(buildEnrichedStarterStoryboard(profile, topicHint, styleId), null, 2);
  }
  const rep = validateAndRepairStoryboardJson(trimmed, profile);
  if (rep.syntaxError) return rawJson;
  const hasAnyBlueprint = rep.normalized.scenes.some((sc) =>
    Boolean(sc.customAnim?.blueprintShot && Object.keys(sc.customAnim.blueprintShot).length > 0),
  );
  if (hasAnyBlueprint || rep.normalized.scenes.length === 0) {
    return rawJson;
  }
  const effectiveStyleId = styleId || loadCinemaStyleSelection().activeStyleId;
  const resolvedStyle = resolveEffectiveCinemaStyle(
    effectiveStyleId,
    topicHint || rep.normalized.title,
    profile.visualPreset,
  );
  const enriched = enrichStoryboardWithMasterBlueprint({
    storyboard: rep.normalized,
    visualPreset: profile.visualPreset,
    style: resolvedStyle,
    topicHint: topicHint || rep.normalized.title,
  });
  return JSON.stringify(enriched, null, 2);
}

export interface IncomingMp4StudioDraft {
  id: string;
  topicHint: string;
  storyboard: NormalizedStoryboardDoc;
  sourceLabel: string;
  autoGenerateVoiceAndPreview?: boolean;
  autoConfig?: Mp4DirectorAutoConfig;
  voicePersona?: FreeHindiVoiceId;
  routedBgmFile?: File;
  routedVoiceoverFile?: File;
  routedGlobalBackdropUrl?: string;
  isSurgicalPatch?: boolean;
  patchedShotIndices?: number[];
  preserveVoiceover?: boolean;
  globalPatches?: MasterBlueprintGlobalPatch;
  patchSummary?: string;
}

interface CreatorRenderStudioProps {
  apiKeys: ApiKeyEntry[];
  elevenLabsKeys: ElevenLabsKeyEntry[];
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  sharedAudioBlob: Blob | null;
  sharedAudioLabel: string | null;
  incomingDraft?: IncomingMp4StudioDraft | null;
  onConsumeIncomingDraft?: () => void;
  onSwitchToBrowserReel: () => void;
  onNavigateKeys: () => void;
}

export function CreatorRenderStudio({
  apiKeys,
  elevenLabsKeys,
  onKeyHealthUpdate,
  sharedAudioBlob,
  sharedAudioLabel,
  incomingDraft,
  onConsumeIncomingDraft,
  onSwitchToBrowserReel,
  onNavigateKeys,
}: CreatorRenderStudioProps) {
  // 1. Browser-Native MP4 Capability Detection (Zero external server needed)
  const browserCaps = useMemo(() => detectBrowserExportCapabilities(), []);

  // 1b. Synchronous Active Session Snapshot (zero-flicker Page-Refresh Persistence)
  const initialSessionSnapshotRef = useRef<ActiveMp4WorkspaceSnapshot | null | undefined>(
    undefined,
  );
  if (initialSessionSnapshotRef.current === undefined) {
    initialSessionSnapshotRef.current = loadActiveMp4WorkspaceSnapshot();
  }
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => initialSessionSnapshotRef.current?.sessionId || createNewMp4SessionId(),
  );
  const [recentProjects, setRecentProjects] = useState<Mp4StudioHistoryProject[]>([]);
  const generatedShotBlobsRef = useRef<ShotAudioBlobEntry[]>([]);

  // 2. Universal Brand & Preset Profile
  const [brand, setBrand] = useState<CreatorBrandProfile>(
    () => initialSessionSnapshotRef.current?.brand || loadSavedBrandProfile(),
  );
  const [brandSectionOpen, setBrandSectionOpen] = useState(true);
  const [logoWarning, setLogoWarning] = useState<string | null>(null);
  const [logoThumbError, setLogoThumbError] = useState(false);

  // 2.2 Browser-Native IndexedDB Custom Graphics & Visual Skill Profiles
  const [customGraphics, setCustomGraphics] = useState<CustomUploadedGraphic[]>([]);
  const [visualSkills, setVisualSkills] = useState<CustomVisualSkillProfile[]>([]);
  const [activeVisualSkillId, setActiveVisualSkillId] = useState<string | null>(() =>
    loadActiveVisualSkillId(),
  );

  useEffect(() => {
    let active = true;
    const refreshVisualLibrary = async () => {
      const [gfx, skills] = await Promise.all([
        loadCustomGraphics(),
        loadVisualSkillProfiles(),
      ]);
      if (!active) return;
      setCustomGraphics(gfx);
      setVisualSkills(skills);
      setActiveVisualSkillId(loadActiveVisualSkillId());
    };
    void refreshVisualLibrary();
    const onChanged = () => {
      void refreshVisualLibrary();
    };
    window.addEventListener(CUSTOM_VISUAL_SKILLS_CHANGED_EVENT, onChanged);
    return () => {
      active = false;
      window.removeEventListener(CUSTOM_VISUAL_SKILLS_CHANGED_EVENT, onChanged);
    };
  }, []);

  const activeVisualSkill = useMemo(
    () => visualSkills.find((s) => s.id === activeVisualSkillId) || null,
    [visualSkills, activeVisualSkillId],
  );

  // 2.4 Unified 4-Mode Auto-Cinema-Mix Visual Style Selector + Faceless Mode Toggle (persisted)
  const [visualStyleMode, setVisualStyleMode] = useState<CinemaVisualStyleMode>(
    () => initialSessionSnapshotRef.current?.visualStyleMode || loadPersistedCinemaVisualStyle(),
  );
  const [enable3dCharacter, setEnable3dCharacter] = useState<boolean>(
    () =>
      initialSessionSnapshotRef.current?.enable3dCharacter ?? loadPersistedEnable3dCharacter(),
  );
  const enable3dCharacterRef = useRef<boolean>(enable3dCharacter);
  enable3dCharacterRef.current = enable3dCharacter;
  const handleToggleEnable3dCharacter = useCallback((nextEnabled?: boolean) => {
    const resolved =
      typeof nextEnabled === 'boolean' ? nextEnabled : !enable3dCharacterRef.current;
    setEnable3dCharacter(resolved);
    savePersistedEnable3dCharacter(resolved);
  }, []);
  const handleChangeVisualStyleMode = useCallback((mode: CinemaVisualStyleMode) => {
    setVisualStyleMode(mode);
    savePersistedCinemaVisualStyle(mode);
    if (mode === 'digital_human_3d') {
      setEnable3dCharacter(true);
      savePersistedEnable3dCharacter(true);
    }
  }, []);

  // 2.4b Master ⚡ Auto-Pilot Mode (Script-Driven Zero-Touch Engine) + Collapsible Manual Override & Secondary Pro Drawers
  const [autoPilotEnabled, setAutoPilotEnabled] = useState<boolean>(() =>
    loadPersistedAutoPilotEnabled(),
  );
  const [manualOverrideOpen, setManualOverrideOpen] = useState<boolean>(false);
  const [proUtilitiesOpen, setProUtilitiesOpen] = useState<boolean>(false);
  const [proAdvancedAudioOpen, setProAdvancedAudioOpen] = useState<boolean>(false);
  const [autoPilotNotice, setAutoPilotNotice] = useState<string | null>(null);
  const manualOverrideRef = useRef<HTMLDivElement | null>(null);
  const narrationAutoPilotTimerRef = useRef<number | null>(null);

  // 2.5 Compact "✨ AI Auto-Setup from Idea" bar inside MP4 Studio tab
  const [ideaAutoPrompt, setIdeaAutoPrompt] = useState('');
  const [runningIdeaAutoSetup, setRunningIdeaAutoSetup] = useState(false);
  const [ideaAutoStatus, setIdeaAutoStatus] = useState<string | null>(null);
  const [ideaAutoError, setIdeaAutoError] = useState<string | null>(null);
  const [ideaAutoNotice, setIdeaAutoNotice] = useState<string | null>(null);

  // 3. Topic-to-Storyboard & Resilient JSON Editor
  const [topicInput, setTopicInput] = useState<string>(
    () => initialSessionSnapshotRef.current?.topicInput || '',
  );
  const [scriptLength, setScriptLength] = useState<StoryboardLengthMode>(
    () =>
      initialSessionSnapshotRef.current?.scriptLength ||
      (loadSavedRenderOutputPrefs().aspectRatio === '16:9' ? 'long_3m' : 'reel_60s'),
  );
  const [generatingStoryboard, setGeneratingStoryboard] = useState(false);
  const [storyboardStatus, setStoryboardStatus] = useState<string | null>(null);
  const [storyboardError, setStoryboardError] = useState<string | null>(null);
  const [storyboardNotice, setStoryboardNotice] = useState<string | null>(null);
  const [aiErrorToast, setAiErrorToast] = useState<{
    source: 'auto_setup' | 'storyboard';
    message: string;
    retryIdea?: string;
  } | null>(null);
  const [jsonText, setJsonText] = useState<string>(() => {
    const initBrand = initialSessionSnapshotRef.current?.brand || loadSavedBrandProfile();
    const snapJson = initialSessionSnapshotRef.current?.storyboardJson;
    if (snapJson) {
      return ensureV4EnrichedStoryboardJson(
        snapJson,
        initBrand,
        undefined,
        initialSessionSnapshotRef.current?.topicInput,
      );
    }
    return JSON.stringify(buildEnrichedStarterStoryboard(initBrand), null, 2);
  });
  const [copiedJson, setCopiedJson] = useState(false);
  const [storyboardEditorMode, setStoryboardEditorMode] = useState<'auto' | 'manual'>('auto');
  const [directorPanelOpen, setDirectorPanelOpen] = useState<boolean>(true);
  const [manualJsonOpen, setManualJsonOpen] = useState<boolean>(false);
  const [highlightedShotIndices, setHighlightedShotIndices] = useState<number[]>([]);
  const [aiBlueprintEditPrompt, setAiBlueprintEditPrompt] = useState<string>('');
  const [aiBlueprintEditBusy, setAiBlueprintEditBusy] = useState<boolean>(false);
  const [aiBlueprintEditNotice, setAiBlueprintEditNotice] = useState<string | null>(null);
  const [aiBlueprintEditError, setAiBlueprintEditError] = useState<string | null>(null);
  const [aiPatchBusyShotIndex, setAiPatchBusyShotIndex] = useState<number | null>(null);
  const [activePreviewShotIndex, setActivePreviewShotIndex] = useState<number>(0);
  const [lockedEditShotIndex, setLockedEditShotIndex] = useState<number | null>(null);
  const [jsonUndoStack, setJsonUndoStack] = useState<Array<{ json: string; label: string; savedAt: number }>>([]);
  const [jsonRedoStack, setJsonRedoStack] = useState<Array<{ json: string; label: string; savedAt: number }>>([]);
  const [aiEditReferenceImage, setAiEditReferenceImage] = useState<
    (StructuredJsonImageAttachment & { previewUrl: string }) | null
  >(null);
  const aiEditScreenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [chunkedJob, setChunkedJob] = useState<ChunkedBlueprintJobRecord | null>(null);
  const [chunkedQueueRunning, setChunkedQueueRunning] = useState<boolean>(false);
  const [chunkedQueueProgressMsg, setChunkedQueueProgressMsg] = useState<string | null>(null);
  const chunkedQueueAbortRef = useRef<AbortController | null>(null);
  const [lockedMasterBlueprintMeta, setLockedMasterBlueprintMeta] = useState<{
    presetName: string;
    shotCount: number;
    lockedTopic: string;
  } | null>(() => initialSessionSnapshotRef.current?.lockedMasterBlueprintMeta ?? null);
  const [presetImportWarnings, setPresetImportWarnings] = useState<string[]>([]);

  // 4. Smart Audio Prefs (Local .mp3, ElevenLabs Auto Voice, Gemini Voice, Direct Upload)
  const [audioPrefs, setAudioPrefs] = useState<RenderAudioPrefs>(() => {
    const loaded = loadSavedAudioPrefs();
    const snapAudio = initialSessionSnapshotRef.current?.audioPrefs;
    const merged: RenderAudioPrefs = snapAudio
      ? { ...loaded, ...snapAudio, elevenLabsApiKey: loaded.elevenLabsApiKey }
      : loaded;
    if (!merged.geminiStylePrompt.trim()) {
      return {
        ...merged,
        geminiStylePrompt: buildDirectorStylePrompt(
          initialSessionSnapshotRef.current?.brand || loadSavedBrandProfile(),
        ),
      };
    }
    return merged;
  });
  const [elevenLabsSsmlScript, setElevenLabsSsmlScript] = useState<string>(
    () =>
      initialSessionSnapshotRef.current?.elevenLabsSsmlScript ||
      createStarterStoryboard(loadSavedBrandProfile()).elevenlabs_script,
  );
  const [savedBridgeElevenKey, setSavedBridgeElevenKey] = useState<string>(() =>
    loadSavedElevenLabsBridgeKey(),
  );
  const [editingElevenKey, setEditingElevenKey] = useState<boolean>(false);
  const [elevenKeyDraft, setElevenKeyDraft] = useState<string>('');
  const [showLocalKey, setShowLocalKey] = useState(false);

  // Auto-resolved ElevenLabs voice & model info
  const [resolvedAutoVoice, setResolvedAutoVoice] = useState<ResolvedElevenLabsVoice | null>(null);
  const [resolvingAutoVoice, setResolvingAutoVoice] = useState(false);

  // Generated (Gemini Voice / ElevenLabs) & Directly Uploaded Audio clips
  const [generatedAudio, setGeneratedAudio] = useState<AttachedRenderAudio | null>(null);
  const [generatedAudioSignature, setGeneratedAudioSignature] = useState<string>('');
  const [generatedPreviewUrl, setGeneratedPreviewUrl] = useState<string | null>(null);
  const [uploadedAudio, setUploadedAudio] = useState<AttachedRenderAudio | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadedAudioDurationSec, setUploadedAudioDurationSec] = useState<number | null>(null);
  const [uploadedAudioPlaying, setUploadedAudioPlaying] = useState<boolean>(false);
  const [simpleUploadAudioError, setSimpleUploadAudioError] = useState<string | null>(null);
  const uploadedAudioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [audioActionError, setAudioActionError] = useState<string | null>(null);
  const [audioActionNotice, setAudioActionNotice] = useState<string | null>(null);

  // 4b. Browser-Native Motion Theme, AI Backdrop, Aspect Ratio, Resolution, FPS & Optional BGM
  const [motionTheme, setMotionTheme] = useState<BrowserMotionThemeId>(() => {
    if (initialSessionSnapshotRef.current?.motionTheme) {
      return initialSessionSnapshotRef.current.motionTheme;
    }
    const mem = loadAdaptiveStyleMemory();
    return mem.totalInteractions >= 2 && mem.preferredTheme ? mem.preferredTheme : 'inside-out';
  });
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(null);
  const [bgmMode, setBgmMode] = useState<BgmMode>(() => {
    if (initialSessionSnapshotRef.current?.bgmMode) {
      return initialSessionSnapshotRef.current.bgmMode;
    }
    const persistedMode = loadPersistedBgmMode();
    if (persistedMode) return persistedMode;
    const mem = loadAdaptiveStyleMemory();
    return mem.totalInteractions >= 2 &&
      mem.preferredBgmMode &&
      mem.preferredBgmMode !== 'upload_bgm'
      ? mem.preferredBgmMode
      : 'auto_match';
  });
  const lastActiveBgmModeRef = useRef<BgmMode>(bgmMode !== 'none' ? bgmMode : 'auto_match');
  const [proBlueprintConfig, setProBlueprintConfig] = useState<ProBlueprintCompilerConfig>(() => {
    const saved = loadSavedProBlueprintConfig();
    return {
      ...saved,
      bgmEnabled: bgmMode !== 'none',
      bgmMode,
    };
  });
  const [proCompileNotice, setProCompileNotice] = useState<string | null>(null);
  const [activeStyleOnlyDna, setActiveStyleOnlyDna] = useState<{
    presetName: string;
    characters: BlueprintCharacterSpec[];
    assetLibrary?: NormalizedStoryboardDoc['assetLibrary'];
    defaultDepthPreset: BlueprintDepthPreset;
    defaultEasing: BlueprintMotionEasing;
    safeZoneLock1080x1920: boolean;
    devanagariAutoShrink: boolean;
    bgmEnabled: boolean;
  } | null>(null);
  const [extractedVideoAudio, setExtractedVideoAudio] =
    useState<VideoAudioExtractionResult | null>(null);
  const [extractedAudioMixMode, setExtractedAudioMixMode] =
    useState<ExtractedAudioMixMode>('full_mix');
  const aiBlueprintEditInputRef = useRef<HTMLInputElement | null>(null);
  const [bgmBlob, setBgmBlob] = useState<Blob | null>(null);
  const [bgmFileName, setBgmFileName] = useState<string | null>(null);
  const [bgmLibraryTracks, setBgmLibraryTracks] = useState<BgmLibraryTrack[]>([]);
  const [smartAutoSelectBgm, setSmartAutoSelectBgm] = useState<boolean>(() =>
    typeof initialSessionSnapshotRef.current?.smartAutoSelectBgm === 'boolean'
      ? initialSessionSnapshotRef.current.smartAutoSelectBgm
      : loadSmartAutoSelectBgm(),
  );
  const [selectedLibraryTrackId, setSelectedLibraryTrackId] = useState<string | null>(() =>
    initialSessionSnapshotRef.current?.selectedLibraryTrackId !== undefined
      ? initialSessionSnapshotRef.current.selectedLibraryTrackId
      : loadSelectedLibraryTrackId(),
  );

  const refreshBgmLibrary = useCallback(() => {
    void loadBgmLibraryTracks().then((list) => {
      setBgmLibraryTracks(list);
      setSmartAutoSelectBgm(loadSmartAutoSelectBgm());
      setSelectedLibraryTrackId(loadSelectedLibraryTrackId());
    });
  }, []);

  // Hydrate persisted custom MP3/WAV BGM + multi-track Smart BGM Library from IndexedDB across reloads
  useEffect(() => {
    let active = true;
    void Promise.all([loadPersistedCustomBgm(), loadBgmLibraryTracks()]).then(
      ([savedSingle, libraryList]) => {
        if (!active) return;
        if (savedSingle) {
          setBgmBlob(savedSingle.blob);
          setBgmFileName(savedSingle.fileName);
        } else {
          setBgmMode((prev) => (prev === 'upload_bgm' ? 'none' : prev));
        }
        setBgmLibraryTracks(libraryList);
      },
    );
    const onLibChanged = () => {
      if (active) refreshBgmLibrary();
    };
    window.addEventListener(BGM_LIBRARY_CHANGED_EVENT, onLibChanged);
    return () => {
      active = false;
      window.removeEventListener(BGM_LIBRARY_CHANGED_EVENT, onLibChanged);
    };
  }, [refreshBgmLibrary]);
  const [enableOutro, setEnableOutro] = useState<boolean>(
    () => initialSessionSnapshotRef.current?.enableOutro ?? false,
  );
  const [enableAutoSfx, setEnableAutoSfx] = useState<boolean>(
    () => initialSessionSnapshotRef.current?.enableAutoSfx ?? true,
  );
  const [studioUiMode, setStudioUiMode] = useState<StudioUiMode>(() => loadStudioUiMode());
  const [exportFullRes3d, setExportFullRes3d] = useState<boolean>(false);
  const isBrowserOnline = useOnlineStatus();
  const [offlineLocalOnlyMode, setOfflineLocalOnlyMode] = useState<boolean>(() =>
    loadOfflineLocalOnlyMode(),
  );
  const isEffectiveOffline = !isBrowserOnline || offlineLocalOnlyMode;
  const [autoFixSanitizeJson, setAutoFixSanitizeJson] = useState<boolean>(() =>
    loadAutoFixSanitizeJsonMode(),
  );
  const [preserveBrandOnImport, setPreserveBrandOnImport] = useState<boolean>(() =>
    loadPreserveBrandOnImport(),
  );
  const [rawJsonExpanded, setRawJsonExpanded] = useState<boolean>(true);
  const lastAutoCompiledSigRef = useRef<string>('');
  const [cinemaStyleSel, setCinemaStyleSel] = useState<CinemaStyleSelectionState>(() =>
    loadCinemaStyleSelection(),
  );
  const [brandGlowIntensity, setBrandGlowIntensity] = useState<number>(
    () =>
      loadActiveUploadedStyleConfig()?.glowIntensity ??
      loadReusableBrandFormat()?.lighting.glowIntensity ??
      0.88,
  );
  const [brandCaptionPillStyle, setBrandCaptionPillStyle] = useState<BrandCaptionPillStyle>(
    () =>
      loadActiveUploadedStyleConfig()?.captionPillStyle ??
      loadReusableBrandFormat()?.captionStyle.pillStyle ??
      'glass_cinema',
  );
  const [activeJsonAnimConfig, setActiveJsonAnimConfig] = useState<StyleAnimationConfigBlock | null>(
    () => loadActiveUploadedStyleConfig()?.animation ?? null,
  );
  const [proQuickBuilding, setProQuickBuilding] = useState<boolean>(false);
  const [proQuickProgressText, setProQuickProgressText] = useState<string | null>(null);
  const [styleRethemeNotice, setStyleRethemeNotice] = useState<string | null>(null);
  const [simplePipeline, setSimplePipeline] = useState<SimplePipelineProgress>({
    phase: 'idle',
    percent: 0,
    message: '',
    error: null,
  });
  const simpleAbortRef = useRef<AbortController | null>(null);
  const [sampleVoiceLoadingId, setSampleVoiceLoadingId] = useState<FreeHindiVoiceId | null>(null);
  const [sampleVoicePlayingId, setSampleVoicePlayingId] = useState<FreeHindiVoiceId | null>(null);
  const sampleAudioElRef = useRef<HTMLAudioElement | null>(null);
  const sampleAudioUrlRef = useRef<string | null>(null);
  const sampleAbortRef = useRef<AbortController | null>(null);
  const [enableLowerThird, setEnableLowerThird] = useState<boolean>(
    () => initialSessionSnapshotRef.current?.enableLowerThird ?? false,
  );
  const [tickerText, setTickerText] = useState<string>(
    () => initialSessionSnapshotRef.current?.tickerText || '',
  );
  const [batchStatus, setBatchStatus] = useState<BatchQueueStatus>({
    running: false,
    currentIndex: 0,
    total: 0,
    currentTopic: '',
    percent: 0,
    message: '',
    completedCount: 0,
  });
  const [lastSyncedAudioDurSec, setLastSyncedAudioDurSec] = useState<number | null>(
    () => initialSessionSnapshotRef.current?.lastSyncedAudioDurSec ?? null,
  );
  const [aspectRatio, setAspectRatio] = useState<RenderAspectRatio>(
    () =>
      initialSessionSnapshotRef.current?.aspectRatio || loadSavedRenderOutputPrefs().aspectRatio,
  );
  const [aspectRatioLocked, setAspectRatioLocked] = useState<boolean>(() =>
    typeof initialSessionSnapshotRef.current?.aspectRatioLocked === 'boolean'
      ? initialSessionSnapshotRef.current.aspectRatioLocked
      : loadSavedRenderOutputPrefs().aspectRatioLocked,
  );
  const [resolution, setResolution] = useState<BrowserExportResolution>(() => {
    if (initialSessionSnapshotRef.current?.resolution) {
      return initialSessionSnapshotRef.current.resolution;
    }
    const savedRes = loadSavedRenderOutputPrefs().resolution;
    return savedRes === '480p' || savedRes === '720p' ? savedRes : '1080p';
  });
  const [fps, setFps] = useState<BrowserExportFps>(
    () => initialSessionSnapshotRef.current?.fps || loadSavedRenderOutputPrefs().fps,
  );

  // 5. Browser-Native MP4 Export Progress & Rendered Video Blob State
  const [exportProgress, setExportProgress] = useState<BrowserExportProgressState>({
    state: 'idle',
    percent: 0,
    frameIndex: 0,
    totalFrames: 0,
    message: 'Ready to encode H.264 + AAC MP4 directly in your browser.',
  });
  const [exportResult, setExportResult] = useState<BrowserMp4ExportResult | null>(null);
  const [exportVideoUrl, setExportVideoUrl] = useState<string | null>(null);
  const [exportingCoverPng, setExportingCoverPng] = useState(false);

  // Style Consistency (1 cohesive style all shots) + Auto-Rotate across videos + Viral Format Lock
  const [styleLockState, setStyleLockState] = useState<VideoStyleLockState>(() =>
    loadVideoStyleLockState(brand.visualPreset),
  );
  const [viralTemplates, setViralTemplates] = useState<ViralFormatTemplate[]>(() =>
    loadViralFormatTemplates(),
  );
  const [rich2dSceneEngineEnabled, setRich2dSceneEngineEnabled] = useState<boolean>(() =>
    typeof initialSessionSnapshotRef.current?.rich2dSceneEngineEnabled === 'boolean'
      ? initialSessionSnapshotRef.current.rich2dSceneEngineEnabled
      : loadRich2dSceneEngineEnabled(),
  );
  const handleToggleRich2dSceneEngine = useCallback((nextEnabled: boolean) => {
    setRich2dSceneEngineEnabled(nextEnabled);
    saveRich2dSceneEngineEnabled(nextEnabled);
    setStyleRethemeNotice(
      nextEnabled
        ? 'Rich 2D/2.5D Scene & Caption Engine is ON — active 7 styles, custom directives & full-phrase captions.'
        : 'Rich 2D Scene Engine is OFF — using standard/legacy 2D canvas & concise captions.',
    );
  }, []);

  const [volumetricRenderMode, setVolumetricRenderMode] = useState<BlueprintRenderMode>(() =>
    loadSavedVolumetricRenderMode(),
  );
  const handleToggleVolumetricRenderMode = useCallback((nextEnabled: boolean) => {
    const nextMode: BlueprintRenderMode = nextEnabled ? 'volumetric_25d' : '2d';
    setVolumetricRenderMode(nextMode);
    saveVolumetricRenderMode(nextMode);
    setProBlueprintConfig((prevCfg) => {
      const nextCfg: ProBlueprintCompilerConfig = { ...prevCfg, renderMode: nextMode };
      saveProBlueprintConfig(nextCfg);
      return nextCfg;
    });
    setStyleRethemeNotice(
      nextEnabled
        ? 'Volumetric 3D-Look is ON — directional 3-stop volume shading, rim highlights, foot/wheel contact shadows, prop extrusions & seamless orbit360 wrap.'
        : 'Volumetric 3D-Look is OFF — classic flat 2D rendering active.',
    );
  }, []);
  useEffect(() => {
    const syncVolumetric = () => setVolumetricRenderMode(loadSavedVolumetricRenderMode());
    window.addEventListener(VOLUMETRIC_RENDER_MODE_CHANGED_EVENT, syncVolumetric);
    return () => window.removeEventListener(VOLUMETRIC_RENDER_MODE_CHANGED_EVENT, syncVolumetric);
  }, []);

  const [assetVaultRevision, setAssetVaultRevision] = useState<number>(() =>
    getCustomAssetVaultRevision(),
  );
  const [selectedVaultRigKey, setSelectedVaultRigKey] = useState<string>('');
  const vaultRigItems = useMemo(
    () => (isCustomAssetVaultEnabled() ? getCachedCustomAssetVaultItems() : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assetVaultRevision],
  );
  useEffect(() => {
    if (isCustomAssetVaultEnabled()) {
      void hydrateCustomAssetVaultFromDb();
    }
    return subscribeCustomAssetVault(() => {
      setAssetVaultRevision(getCustomAssetVaultRevision());
    });
  }, []);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const aiRequestInFlightRef = useRef<'auto_setup' | 'storyboard' | null>(null);
  const aiRequestAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const isAnyAiRequestRunning = runningIdeaAutoSetup || generatingStoryboard;

  const cancelActiveExport = useCallback(() => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      aiRequestInFlightRef.current = null;
      if (aiRequestAbortRef.current) {
        aiRequestAbortRef.current.abort();
        aiRequestAbortRef.current = null;
      }
      if (activeAbortRef.current) {
        activeAbortRef.current.abort();
        activeAbortRef.current = null;
      }
      if (batchAbortRef.current) {
        batchAbortRef.current.abort();
        batchAbortRef.current = null;
      }
      if (narrationAutoPilotTimerRef.current !== null) {
        window.clearTimeout(narrationAutoPilotTimerRef.current);
        narrationAutoPilotTimerRef.current = null;
      }
    };
  }, []);

  const brandLatestRef = useRef(brand);
  useEffect(() => {
    brandLatestRef.current = brand;
  }, [brand]);

  const bgmModeLatestRef = useRef(bgmMode);
  useEffect(() => {
    bgmModeLatestRef.current = bgmMode;
  }, [bgmMode]);

  // Object URL lifecycle cleanup for exported MP4 & inline audio previews
  useEffect(() => {
    if (!exportResult?.blob) {
      setExportVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(exportResult.blob);
    setExportVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [exportResult]);

  const geminiPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const shouldAutoPlayGeminiRef = useRef(false);

  useEffect(() => {
    if (!generatedAudio?.blob) {
      setGeneratedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(generatedAudio.blob);
    setGeneratedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [generatedAudio]);

  // Strict User-Click Play Only: never auto-play generated voiceovers on mount or completion
  useEffect(() => {
    shouldAutoPlayGeminiRef.current = false;
  }, [generatedPreviewUrl]);

  const resolveAudioBlobDurationSec = useCallback(async (blob: Blob): Promise<number | null> => {
    const decoded = await decodeAudioDurationSec(blob);
    if (decoded && Number.isFinite(decoded) && decoded > 0.2) {
      return decoded;
    }
    return new Promise<number | null>((resolve) => {
      const tempUrl = URL.createObjectURL(blob);
      const audio = new Audio();
      let settled = false;
      const finish = (val: number | null) => {
        if (settled) return;
        settled = true;
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.src = '';
        URL.revokeObjectURL(tempUrl);
        resolve(val);
      };
      const timer = window.setTimeout(() => finish(null), 4000);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const d = audio.duration;
        finish(Number.isFinite(d) && d > 0.2 ? Number(d.toFixed(2)) : null);
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      audio.src = tempUrl;
    });
  }, []);

  const stopUploadedAudioPreview = useCallback(() => {
    if (uploadedAudioPreviewRef.current) {
      try {
        uploadedAudioPreviewRef.current.pause();
        uploadedAudioPreviewRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      uploadedAudioPreviewRef.current = null;
    }
    setUploadedAudioPlaying(false);
  }, []);

  useEffect(() => {
    stopUploadedAudioPreview();
    if (!uploadedAudio?.blob) {
      setUploadedPreviewUrl(null);
      setUploadedAudioDurationSec(null);
      return;
    }
    const url = URL.createObjectURL(uploadedAudio.blob);
    setUploadedPreviewUrl(url);
    let active = true;
    void resolveAudioBlobDurationSec(uploadedAudio.blob).then((dur) => {
      if (active) setUploadedAudioDurationSec(dur);
    });
    return () => {
      active = false;
      stopUploadedAudioPreview();
      URL.revokeObjectURL(url);
    };
  }, [uploadedAudio, resolveAudioBlobDurationSec, stopUploadedAudioPreview]);

  // Persist Brand Profile & Audio Prefs locally (never wipes persisted ElevenLabs key)
  useEffect(() => {
    saveBrandProfile(brand);
  }, [brand]);

  useEffect(() => {
    saveAudioPrefs(audioPrefs);
  }, [audioPrefs]);

  useEffect(() => {
    saveRenderOutputPrefs({ aspectRatio, resolution, fps, aspectRatioLocked });
  }, [aspectRatio, resolution, fps, aspectRatioLocked]);

  useEffect(() => {
    saveVideoStyleLockState(styleLockState);
  }, [styleLockState]);

  // Hydrate Recent 5 Projects history & active session IndexedDB audio/MP4 blobs on mount
  const sessionHydratedRef = useRef(false);
  useEffect(() => {
    let active = true;
    const refreshHistory = () => {
      void listMp4HistoryProjects().then((list) => {
        if (active) setRecentProjects(list);
      });
    };
    refreshHistory();
    window.addEventListener(MP4_STUDIO_HISTORY_CHANGED_EVENT, refreshHistory);
    const handleExternalBrandSync = () => {
      if (!active) return;
      const latest = loadSavedBrandProfile();
      setBrand((prev) =>
        prev.visualPreset === latest.visualPreset && prev.tone === latest.tone
          ? prev
          : { ...prev, visualPreset: latest.visualPreset, tone: latest.tone },
      );
    };
    window.addEventListener(BRAND_PROFILE_SYNC_EVENT, handleExternalBrandSync);

    const snap = initialSessionSnapshotRef.current;
    if (snap && !sessionHydratedRef.current) {
      sessionHydratedRef.current = true;
      void loadActiveSessionBlobs(snap.sessionId).then((blobs) => {
        if (!active) return;
        if (blobs.shotBlobs.length > 0) {
          generatedShotBlobsRef.current = blobs.shotBlobs;
        }
        if (blobs.generatedMasterBlob && snap.generatedAudioMeta) {
          setGeneratedAudio({
            source: snap.generatedAudioMeta.source,
            blob: blobs.generatedMasterBlob,
            fileName: snap.generatedAudioMeta.fileName,
            mimeType: snap.generatedAudioMeta.mimeType,
            sizeBytes: blobs.generatedMasterBlob.size,
            label: snap.generatedAudioMeta.label,
            voiceName: snap.generatedAudioMeta.voiceName,
            modelId: snap.generatedAudioMeta.modelId,
            shotAudioDurationsSec: snap.generatedAudioMeta.shotAudioDurationsSec,
          });
          if (snap.generatedAudioMeta.signature) {
            setGeneratedAudioSignature(snap.generatedAudioMeta.signature);
          }
        }
        if (blobs.uploadedMasterBlob && snap.uploadedAudioMeta) {
          setUploadedAudio({
            source: 'upload_audio',
            blob: blobs.uploadedMasterBlob,
            fileName: snap.uploadedAudioMeta.fileName,
            mimeType: snap.uploadedAudioMeta.mimeType,
            sizeBytes: blobs.uploadedMasterBlob.size,
            label: snap.uploadedAudioMeta.label,
            shotAudioDurationsSec: snap.uploadedAudioMeta.shotAudioDurationsSec,
          });
        }
        if (blobs.renderedMp4Blob && snap.renderedMp4Meta) {
          const meta = snap.renderedMp4Meta;
          setExportResult({
            blob: blobs.renderedMp4Blob,
            mimeType: meta.mimeType,
            extension: meta.extension,
            engineUsed: 'webcodecs_mp4',
            videoCodecUsed: meta.videoCodecUsed || 'H.264',
            audioCodecUsed: meta.audioCodecUsed || 'aac',
            audioSourceLabel: meta.audioSourceLabel || 'Cached Session',
            durationSec: meta.durationSec,
            width: meta.width,
            height: meta.height,
            fps: meta.fps,
            sizeBytes: blobs.renderedMp4Blob.size,
            memoryGuard: {
              estimatedSizeMb: Number((blobs.renderedMp4Blob.size / (1024 * 1024)).toFixed(2)),
              effectiveFps: meta.fps,
              fpsFallbackApplied: false,
              targetVideoBitrateBps: 5_000_000,
              audioBitrateBps: 128_000,
              memoryGuardActive: false,
              advisory: 'Restored cached MP4 from previous session.',
            },
          });
          setExportProgress({
            state: 'done',
            percent: 100,
            frameIndex: Math.round(meta.durationSec * meta.fps),
            totalFrames: Math.round(meta.durationSec * meta.fps),
            message: `Restored cached ${(blobs.renderedMp4Blob.size / (1024 * 1024)).toFixed(2)} MB ${meta.extension.toUpperCase()} (${meta.width}×${meta.height} @ ${meta.fps}fps).`,
          });
        }
      });
    }

    return () => {
      active = false;
      window.removeEventListener(MP4_STUDIO_HISTORY_CHANGED_EVENT, refreshHistory);
      window.removeEventListener(BRAND_PROFILE_SYNC_EVENT, handleExternalBrandSync);
    };
  }, []);

  const buildCurrentWorkspaceSnapshot = useCallback(
    (overrides?: {
      sessionId?: string;
      storyboardJson?: string;
      topicInput?: string;
      brand?: CreatorBrandProfile;
      generatedAudio?: AttachedRenderAudio | null;
      generatedSignature?: string;
      uploadedAudio?: AttachedRenderAudio | null;
      renderedResult?: BrowserMp4ExportResult | null;
    }): ActiveMp4WorkspaceSnapshot => {
      const effBrand = overrides?.brand ?? brand;
      const effJson = overrides?.storyboardJson ?? jsonText;
      const effTopic = overrides?.topicInput ?? topicInput;
      const effGen = overrides?.generatedAudio !== undefined ? overrides.generatedAudio : generatedAudio;
      const effGenSig = overrides?.generatedSignature ?? generatedAudioSignature;
      const effUp = overrides?.uploadedAudio !== undefined ? overrides.uploadedAudio : uploadedAudio;
      const effMp4 = overrides?.renderedResult !== undefined ? overrides.renderedResult : exportResult;
      const parsedDoc = validateAndRepairStoryboardJson(effJson, effBrand).normalized;
      const firstSc = parsedDoc.scenes[0];
      const coverTitle = extractCoverBadgeTitle(
        firstSc
          ? {
              cleanCaption: firstSc.caption,
              cleanKicker: firstSc.kicker,
              cleanNarration: firstSc.narration,
            }
          : undefined,
        effTopic || parsedDoc.title || effBrand.brandName,
      );
      const { elevenLabsApiKey: _omitKey, ...safeAudioPrefs } = audioPrefs;
      void _omitKey;
      return {
        sessionId: overrides?.sessionId ?? activeSessionId,
        updatedAt: Date.now(),
        topicInput: effTopic,
        coverBadgeTitle: coverTitle,
        scriptLength,
        aspectRatio,
        resolution,
        fps,
        visualStyleMode,
        enable3dCharacter,
        motionTheme,
        brand: effBrand,
        bgmMode,
        smartAutoSelectBgm,
        selectedLibraryTrackId,
        enableAutoSfx,
        enableOutro,
        enableLowerThird,
        tickerText,
        audioPrefs: safeAudioPrefs,
        storyboardJson: effJson,
        elevenLabsSsmlScript,
        lastSyncedAudioDurSec,
        generatedAudioMeta: effGen
          ? {
              source: effGen.source === 'elevenlabs' ? 'elevenlabs' : 'gemini_voice',
              fileName: effGen.fileName,
              mimeType: effGen.mimeType,
              sizeBytes: effGen.sizeBytes,
              label: effGen.label,
              voiceName: effGen.voiceName,
              modelId: effGen.modelId,
              shotAudioDurationsSec: effGen.shotAudioDurationsSec,
              signature: effGenSig,
            }
          : null,
        uploadedAudioMeta: effUp
          ? {
              source: 'upload_audio',
              fileName: effUp.fileName,
              mimeType: effUp.mimeType,
              sizeBytes: effUp.sizeBytes,
              label: effUp.label,
              shotAudioDurationsSec: effUp.shotAudioDurationsSec,
            }
          : null,
        renderedMp4Meta: effMp4
          ? {
              width: effMp4.width,
              height: effMp4.height,
              fps: effMp4.fps,
              durationSec: effMp4.durationSec,
              extension: effMp4.extension,
              mimeType: effMp4.mimeType,
              sizeBytes: effMp4.sizeBytes,
              videoCodecUsed: effMp4.videoCodecUsed,
              audioCodecUsed: effMp4.audioCodecUsed,
              audioSourceLabel: effMp4.audioSourceLabel,
            }
          : null,
        lockedMasterBlueprintMeta,
        aspectRatioLocked,
        rich2dSceneEngineEnabled,
      };
    },
    [
      activeSessionId,
      aspectRatio,
      aspectRatioLocked,
      audioPrefs,
      bgmMode,
      brand,
      elevenLabsSsmlScript,
      enable3dCharacter,
      enableAutoSfx,
      enableLowerThird,
      enableOutro,
      exportResult,
      fps,
      generatedAudio,
      generatedAudioSignature,
      jsonText,
      lastSyncedAudioDurSec,
      lockedMasterBlueprintMeta,
      motionTheme,
      resolution,
      rich2dSceneEngineEnabled,
      scriptLength,
      selectedLibraryTrackId,
      smartAutoSelectBgm,
      tickerText,
      topicInput,
      uploadedAudio,
      visualStyleMode,
    ],
  );

  // 1200ms Debounced Auto-Save of Active MP4 Studio Workspace to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveActiveMp4WorkspaceSnapshot(buildCurrentWorkspaceSnapshot());
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [buildCurrentWorkspaceSnapshot]);

  // Phase 4: Studio QoL state (JSON auto-fix report, Mark Shot End notice, 10s IndexedDB auto-save)
  const [qolJsonReport, setQolJsonReport] = useState<ImportJsonAutoFixResult | null>(null);
  const [lastSyncNotice, setLastSyncNotice] = useState<string | null>(null);
  const [autoSavedAtMs, setAutoSavedAtMs] = useState<number | null>(null);
  const [hasAutoSaveBackup, setHasAutoSaveBackup] = useState(false);
  const latestAutoSavePayloadRef = useRef({
    sessionId: activeSessionId,
    jsonText,
    topicInput,
    aspectRatio,
    fps,
  });
  latestAutoSavePayloadRef.current = {
    sessionId: activeSessionId,
    jsonText,
    topicInput,
    aspectRatio,
    fps,
  };

  useEffect(() => {
    let active = true;
    void loadAutoSaveProjectJson().then((rec) => {
      if (!active || !rec || !rec.jsonText) return;
      setHasAutoSaveBackup(true);
      setAutoSavedAtMs(rec.savedAt);
    });
    if (!initialSessionSnapshotRef.current) {
      void loadActiveMp4WorkspaceSnapshotAsync().then((idbSnap) => {
        if (!active || !idbSnap) return;
        setActiveSessionId(idbSnap.sessionId);
        if (idbSnap.brand) setBrand(idbSnap.brand);
        if (idbSnap.storyboardJson) setJsonText(idbSnap.storyboardJson);
        if (idbSnap.topicInput) setTopicInput(idbSnap.topicInput);
        if (idbSnap.aspectRatio) setAspectRatio(idbSnap.aspectRatio);
        if (idbSnap.fps === 30 || idbSnap.fps === 60) setFps(idbSnap.fps);
        setStoryboardNotice('Restored large inline-image workspace from IndexedDB.');
      });
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const payload = latestAutoSavePayloadRef.current;
      if (!payload.jsonText.trim()) return;
      void saveAutoSaveProjectJson({
        sessionId: payload.sessionId,
        jsonText: payload.jsonText,
        topicInput: payload.topicInput,
        aspectRatio: payload.aspectRatio,
        fps: payload.fps,
      }).then((savedAt) => {
        if (savedAt) {
          setAutoSavedAtMs(savedAt);
          setHasAutoSaveBackup(true);
        }
      });
    }, 10000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleRestoreAutoSave = useCallback(() => {
    void loadAutoSaveProjectJson().then((rec) => {
      if (!rec?.jsonText) return;
      setJsonText(rec.jsonText);
      if (rec.topicInput) setTopicInput(rec.topicInput);
      if (rec.aspectRatio) setAspectRatio(rec.aspectRatio);
      if (rec.fps === 30 || rec.fps === 60) setFps(rec.fps);
      setAutoSavedAtMs(rec.savedAt);
      setStoryboardNotice('Restored latest IndexedDB auto-saved project backup.');
    });
  }, []);

  const handleRunQolAutoFix = useCallback(() => {
    const result = validateAndAutoFixImportJson(jsonText);
    setQolJsonReport(result);
    if (!result.ok) {
      setStoryboardNotice(result.syntaxError || 'JSON syntax error.');
      return;
    }
    const fixedTotal = result.stats.hex8Fixed + result.stats.negativeYClamped;
    if (fixedTotal > 0 && result.fixedJsonText !== jsonText) {
      setJsonText(result.fixedJsonText);
    }
    if (fixedTotal > 0 || result.warnings.length > 0) {
      const parts: string[] = [];
      if (fixedTotal > 0) parts.push(`${fixedTotal} auto-fixed`);
      if (result.warnings.length > 0) parts.push(`${result.warnings.length} missing ref warning(s)`);
      setStoryboardNotice(`JSON check: ${parts.join(' · ')}.`);
    } else {
      setStoryboardNotice('JSON check: Valid (no issues found).');
    }
  }, [jsonText]);

  const handleMarkShotEnd = useCallback(
    (audioTimeSec: number, shotIndex: number) => {
      let startSec = 0;
      try {
        const parsed = JSON.parse(jsonText) as { shots?: Array<{ durationSec?: number }>; scenes?: Array<{ durationSec?: number }> };
        const arr = Array.isArray(parsed.shots) ? parsed.shots : Array.isArray(parsed.scenes) ? parsed.scenes : [];
        for (let i = 0; i < shotIndex && i < arr.length; i++) {
          startSec += Number(arr[i]?.durationSec) || 0;
        }
      } catch {
        // leave startSec = 0 if JSON is unparseable
      }
      const res = stampShotDurationFromAudioTime({
        rawJson: jsonText,
        shotIndex,
        audioTimeSec,
        shotStartSec: startSec,
      });
      if (!res) return;
      setJsonText(res.updatedJson);
      const msg = `${res.shotLabel} → ${res.newDurationSec.toFixed(2)}s`;
      setLastSyncNotice(msg);
      setStoryboardNotice(`Stamped ${msg} from playback time.`);
    },
    [jsonText],
  );

  // Save/Upsert current project into Last-5-Projects History IndexedDB store (auto-prunes > 5)
  const persistCurrentProjectToHistory = useCallback(
    async (opts?: {
      sessionId?: string;
      overrideStoryboard?: NormalizedStoryboardDoc;
      overrideTopic?: string;
      overrideBrand?: CreatorBrandProfile;
      overrideGeneratedAudio?: AttachedRenderAudio | null;
      overrideGeneratedSig?: string;
      overrideShotBlobs?: ShotAudioBlobEntry[];
      overrideUploadedAudio?: AttachedRenderAudio | null;
      renderedResult?: BrowserMp4ExportResult | null;
    }) => {
      const effSessionId = opts?.sessionId ?? activeSessionId;
      const effBrand = opts?.overrideBrand ?? brand;
      const effJson = opts?.overrideStoryboard
        ? JSON.stringify(opts.overrideStoryboard, null, 2)
        : jsonText;
      const effTopic = opts?.overrideTopic ?? topicInput;
      const effDoc =
        opts?.overrideStoryboard ?? validateAndRepairStoryboardJson(effJson, effBrand).normalized;
      const firstSc = effDoc.scenes[0];
      const coverTitle = extractCoverBadgeTitle(
        firstSc
          ? {
              cleanCaption: firstSc.caption,
              cleanKicker: firstSc.kicker,
              cleanNarration: firstSc.narration,
            }
          : undefined,
        effTopic || effDoc.title || effBrand.brandName,
      );

      // Capture Shot 1 thumbnail cleanly from live 3D Canvas (never pulls external AI/Pollinations cache)
      let thumbnailBlob: Blob | null = null;
      if (previewCanvasRef.current) {
        try {
          thumbnailBlob = await new Promise<Blob | null>((resolve) => {
            previewCanvasRef.current?.toBlob((b) => resolve(b), 'image/jpeg', 0.72);
          });
        } catch {
          thumbnailBlob = null;
        }
      }

      const effGen =
        opts?.overrideGeneratedAudio !== undefined ? opts.overrideGeneratedAudio : generatedAudio;
      const effUp =
        opts?.overrideUploadedAudio !== undefined ? opts.overrideUploadedAudio : uploadedAudio;
      const effMp4 =
        opts?.renderedResult !== undefined ? opts.renderedResult : exportResult;
      const effShotBlobs = opts?.overrideShotBlobs ?? generatedShotBlobsRef.current;

      const snapshot = buildCurrentWorkspaceSnapshot({
        sessionId: effSessionId,
        storyboardJson: effJson,
        topicInput: effTopic,
        brand: effBrand,
        generatedAudio: effGen,
        generatedSignature: opts?.overrideGeneratedSig ?? generatedAudioSignature,
        uploadedAudio: effUp,
        renderedResult: effMp4,
      });

      const durSec = effDoc.scenes.reduce((sum, s) => sum + (s.duration_sec || s.durationSec || 4), 0);
      const voiceLabel =
        effGen?.voiceName ||
        (audioPrefs.mode === 'free_hindi_voice'
          ? 'Free Hindi Voice'
          : audioPrefs.mode === 'gemini_voice'
            ? `Gemini ${audioPrefs.geminiVoice}`
            : audioPrefs.mode === 'elevenlabs'
              ? 'ElevenLabs'
              : effUp
                ? 'Uploaded Voice'
                : 'Silent');

      const updatedList = await upsertMp4HistoryProject(
        {
          id: effSessionId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          coverTitle,
          topicInput: effTopic || effDoc.title || coverTitle,
          brandName: effBrand.brandName || 'My Creator Studio',
          resolution,
          fps,
          aspectRatio,
          visualStyleMode,
          motionTheme,
          bgmMode,
          voiceLabel,
          sceneCount: effDoc.scenes.length,
          durationSec: effMp4?.durationSec || durSec,
          workspaceSnapshot: snapshot,
          thumbnailBlob,
          generatedMasterAudioBlob: effGen?.blob ?? null,
          generatedShotAudioBlobs: effShotBlobs.length > 0 ? effShotBlobs : undefined,
          uploadedMasterAudioBlob: effUp?.blob ?? null,
          renderedMp4Blob: effMp4?.blob ?? null,
          renderedMp4Meta: snapshot.renderedMp4Meta ?? null,
        },
        effSessionId,
      );
      if (isMountedRef.current) {
        setRecentProjects(updatedList);
      }
    },
    [
      activeSessionId,
      aspectRatio,
      audioPrefs.geminiVoice,
      audioPrefs.mode,
      bgmMode,
      brand,
      buildCurrentWorkspaceSnapshot,
      exportResult,
      fps,
      generatedAudio,
      generatedAudioSignature,
      jsonText,
      motionTheme,
      resolution,
      topicInput,
      uploadedAudio,
      visualStyleMode,
    ],
  );

  // Debounce heavy JSON parsing/validation so typing or pasting large custom vector blueprints stays responsive
  const [debouncedJsonText, setDebouncedJsonText] = useState(jsonText);
  useEffect(() => {
    if (jsonText === debouncedJsonText) return;
    const delayMs = jsonText.length >= 4000 ? 180 : 60;
    const timer = window.setTimeout(() => {
      setDebouncedJsonText(jsonText);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [jsonText, debouncedJsonText]);
  const deferredJsonText = useDeferredValue(debouncedJsonText);

  // 1-second Pre-Flight JSON Auto-Sanitizer on paste/import:
  // Automatically normalizes Devanagari digits (०–९ → 0–9), strips empty/punctuation-only dialogueTurns[],
  // and surfaces a clean non-blocking warning if any assetRef or characterId reference is missing.
  const lastPreFlightSanitizedRef = useRef<string>('');
  useEffect(() => {
    if (!autoFixSanitizeJson) return;
    if (!jsonText.trim() || jsonText === lastPreFlightSanitizedRef.current) return;
    const timer = window.setTimeout(() => {
      lastPreFlightSanitizedRef.current = jsonText;
      const qolRes = validateAndAutoFixImportJson(jsonText);
      setQolJsonReport(qolRes);
      if (!qolRes.ok) return;
      const qolChanged =
        (qolRes.stats.hex8Fixed > 0 || qolRes.stats.negativeYClamped > 0) &&
        qolRes.fixedJsonText !== jsonText;
      const workingJson = qolChanged ? qolRes.fixedJsonText : jsonText;
      const report = validateAndAutoFixBlueprint(workingJson, {
        refreshContract: false,
        stripLegacyBloatHeaders: false,
      });
      if (!report.fixedObject) {
        if (qolChanged) {
          lastPreFlightSanitizedRef.current = workingJson;
          setJsonText(workingJson);
        }
        return;
      }
      const preFlightFixes = report.autoFixes.filter(
        (f) => f.code === 'DEVANAGARI_DIGITS_NORMALIZED' || f.code === 'EMPTY_DIALOGUE_TURN_STRIPPED',
      );
      const missingRefWarnings = report.warnings.filter(
        (w) =>
          w.code === 'BROKEN_BG_REF' ||
          w.code === 'BROKEN_CHAR_REF' ||
          w.code === 'BROKEN_PROP_REF' ||
          w.code === 'MISSING_SPEAKER_CHARACTER_REF' ||
          w.code === 'MISSING_TURN_SPEAKER_REF' ||
          w.code === 'MISSING_PROP_ATTACH_TARGET',
      );
      if (preFlightFixes.length > 0 && report.fixedJsonText && report.fixedJsonText !== jsonText) {
        lastPreFlightSanitizedRef.current = report.fixedJsonText;
        setJsonText(report.fixedJsonText);
        const totalFixed = preFlightFixes.length + qolRes.stats.hex8Fixed + qolRes.stats.negativeYClamped;
        const warnCount = missingRefWarnings.length + qolRes.stats.missingAssetRefs;
        const warnTail =
          warnCount > 0
            ? ` (${warnCount} missing ref warning${warnCount > 1 ? 's' : ''} — see Tools)`
            : '';
        setStoryboardNotice(
          `Pre-flight auto-sanitizer cleaned ${totalFixed} item${totalFixed > 1 ? 's' : ''}${warnTail}.`,
        );
      } else if (qolChanged) {
        lastPreFlightSanitizedRef.current = workingJson;
        setJsonText(workingJson);
        const fixedTotal = qolRes.stats.hex8Fixed + qolRes.stats.negativeYClamped;
        const warnTail =
          qolRes.stats.missingAssetRefs > 0
            ? ` (${qolRes.stats.missingAssetRefs} missing ref warning${qolRes.stats.missingAssetRefs > 1 ? 's' : ''})`
            : '';
        setStoryboardNotice(
          `Auto-fixed ${fixedTotal} JSON item${fixedTotal > 1 ? 's' : ''}${warnTail}.`,
        );
      } else if (missingRefWarnings.length > 0 || qolRes.stats.missingAssetRefs > 0) {
        const warnTotal = Math.max(missingRefWarnings.length, qolRes.stats.missingAssetRefs);
        setStoryboardNotice(
          `Pre-flight check: ${warnTotal} missing asset/character reference warning${warnTotal > 1 ? 's' : ''} (non-blocking).`,
        );
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [jsonText, autoFixSanitizeJson]);

  // Live non-crashing JSON validation + optional Layer 2 auto-sanitizer report
  const jsonReport = useMemo(
    () =>
      validateAndRepairStoryboardJson(deferredJsonText, brand, {
        aspectRatio,
        hasLockedExternalAudio: Boolean(uploadedAudio?.blob || generatedAudio?.blob),
        autoFixEnabled: autoFixSanitizeJson,
      }),
    [deferredJsonText, brand, aspectRatio, uploadedAudio?.blob, generatedAudio?.blob, autoFixSanitizeJson, assetVaultRevision],
  );
  const mergedHealthWarnings = useMemo(
    () => Array.from(new Set([...jsonReport.warnings, ...presetImportWarnings])),
    [jsonReport.warnings, presetImportWarnings],
  );

  // Sync Volumetric 3D-Look toggle when pasted/edited JSON explicitly changes top-level renderMode
  const prevJsonRenderModeRef = useRef<BlueprintRenderMode | undefined>(
    jsonReport.normalized.renderMode,
  );
  useEffect(() => {
    const nextDocMode = jsonReport.normalized.renderMode;
    if (nextDocMode !== prevJsonRenderModeRef.current) {
      prevJsonRenderModeRef.current = nextDocMode;
      // Preserve the user's active Volumetric 3D-Look toggle whenever a JSON omits `renderMode`
      if (nextDocMode === 'volumetric_25d' || nextDocMode === '2d') {
        setVolumetricRenderMode(nextDocMode);
        saveVolumetricRenderMode(nextDocMode);
      }
    }
  }, [jsonReport.normalized.renderMode]);

  // Strict schema diagnostics (broken $refs, shape aliases, unknown keys, unified bounds, mobile media budget, linter checks)
  const schemaReport = useMemo(
    () =>
      validateAndAutoFixBlueprint(deferredJsonText, {
        refreshContract: false,
        stripLegacyBloatHeaders: false,
        hasLockedExternalAudio: Boolean(uploadedAudio?.blob || generatedAudio?.blob),
        linterContext: {
          voiceMode: audioPrefs.freeHindiVoice,
          brandLanguage: brand.language,
        },
      }),
    [
      deferredJsonText,
      assetVaultRevision,
      audioPrefs.freeHindiVoice,
      brand.language,
      uploadedAudio?.blob,
      generatedAudio?.blob,
    ],
  );

  const detectedJsonAspectRatio: RenderAspectRatio | null = useMemo(() => {
    const candidate = schemaReport.stats.detectedAspectRatio || jsonReport.normalized.format?.aspectRatio;
    return candidate === '9:16' ||
      candidate === '16:9' ||
      candidate === '1:1' ||
      candidate === '4:5'
      ? candidate
      : null;
  }, [schemaReport.stats.detectedAspectRatio, jsonReport.normalized.format?.aspectRatio]);

  // Auto-apply JSON `format.aspectRatio` whenever a blueprint JSON is loaded/pasted,
  // unless the user has explicitly locked their manual UI aspect ratio selection.
  const lastAutoSyncedJsonFormatSigRef = useRef<string>('');
  useEffect(() => {
    if (aspectRatioLocked) return;
    const fixedObj = schemaReport.fixedObject as Record<string, unknown> | null;
    const rawFormat =
      fixedObj?.format && typeof fixedObj.format === 'object' && !Array.isArray(fixedObj.format)
        ? (fixedObj.format as Record<string, unknown>)
        : null;
    const rawContent =
      fixedObj?.content && typeof fixedObj.content === 'object' && !Array.isArray(fixedObj.content)
        ? (fixedObj.content as Record<string, unknown>)
        : null;
    const candidate =
      (typeof rawFormat?.aspectRatio === 'string' && rawFormat.aspectRatio.trim()) ||
      (typeof rawContent?.aspectRatio === 'string' && rawContent.aspectRatio.trim()) ||
      (typeof fixedObj?.aspectRatio === 'string' && fixedObj.aspectRatio.trim()) ||
      schemaReport.stats.detectedAspectRatio ||
      jsonReport.normalized.format?.aspectRatio ||
      '';
    if (candidate !== '9:16' && candidate !== '16:9' && candidate !== '1:1' && candidate !== '4:5') return;
    const firstShot = jsonReport.normalized.scenes[0];
    const firstShotKey =
      firstShot?.title ||
      firstShot?.caption?.slice(0, 24) ||
      firstShot?.narration?.slice(0, 24) ||
      '';
    const sig = `${candidate}|${jsonReport.normalized.scenes.length}|${firstShotKey}`;
    if (sig === lastAutoSyncedJsonFormatSigRef.current) return;
    lastAutoSyncedJsonFormatSigRef.current = sig;
    if (aspectRatio !== candidate) {
      setAspectRatio(candidate);
      saveRenderOutputPrefs({ aspectRatio: candidate, resolution, fps, aspectRatioLocked: false });
    }
  }, [
    schemaReport.fixedObject,
    schemaReport.stats.detectedAspectRatio,
    jsonReport.normalized,
    aspectRatio,
    aspectRatioLocked,
    fps,
    resolution,
  ]);

  const handleApplyStaleTemplateMismatchFix = useCallback(
    (mode: 'recommended' | 'mute_bgm') => {
      const mismatch = schemaReport.staleTemplateMismatch;
      if (!mismatch) return;
      const nextPreset = mismatch.suggestedVisualPreset as VisualPresetId;
      const nextBgm: BgmMode = mode === 'mute_bgm' ? 'none' : mismatch.suggestedBgmMode;
      const nextBrand: CreatorBrandProfile = {
        ...brand,
        visualPreset: nextPreset,
      };
      setBrand(nextBrand);
      saveBrandProfile(nextBrand);
      setBgmMode(nextBgm);
      savePersistedBgmMode(nextBgm);
      setProBlueprintConfig((prev) => {
        const updated = { ...prev, bgmEnabled: nextBgm !== 'none', bgmMode: nextBgm };
        saveProBlueprintConfig(updated);
        return updated;
      });
      const repaired = repairAndParseBlueprintJson(jsonText);
      if (repaired.ok) {
        const obj = { ...repaired.parsed };
        if (obj.visualPreset !== undefined || obj.preset === 'vedic_astrology') {
          obj.visualPreset = nextPreset;
        }
        if (obj.preset === 'vedic_astrology') {
          obj.preset = nextPreset;
        }
        const audioRec =
          obj.audio && typeof obj.audio === 'object' && !Array.isArray(obj.audio)
            ? { ...(obj.audio as Record<string, unknown>) }
            : {};
        audioRec.bgmMode = nextBgm;
        audioRec.bgmEnabled = nextBgm !== 'none';
        obj.audio = audioRec;
        setJsonText(JSON.stringify(obj, null, 2));
      }
      setStoryboardNotice(
        `Switched theme to "${nextPreset}" & BGM to "${nextBgm}" for ${mismatch.detectedGenre}.`,
      );
    },
    [schemaReport.staleTemplateMismatch, brand, jsonText],
  );

  const activeBlueprintShotsForStylePreview = useMemo(() => {
    const scenes = jsonReport.normalized?.scenes || [];
    const shots: BlueprintShotSpec[] = [];
    for (const sc of scenes) {
      if (sc.customAnim?.blueprintShot) {
        shots.push(sc.customAnim.blueprintShot);
      }
    }
    return shots;
  }, [jsonReport.normalized]);

  const liveSocialSeoPack = useMemo(
    () =>
      generateViralSocialSeoPack({
        storyboard: jsonReport.normalized,
        brand,
        topicHint: topicInput,
      }),
    [jsonReport.normalized, brand, topicInput],
  );

  const handleSyncSeoIntoJson = () => {
    const nextDoc: NormalizedStoryboardDoc = {
      ...jsonReport.normalized,
      seo: toStoryboardSeoMetadata(liveSocialSeoPack),
    };
    setJsonText(JSON.stringify(nextDoc, null, 2));
  };

  // Keep SSML ElevenLabs script state synced cleanly with the latest storyboard JSON
  useEffect(() => {
    const nextSsml = (jsonReport.normalized.elevenlabs_script || '').trim();
    if (nextSsml) {
      setElevenLabsSsmlScript(nextSsml);
    }
  }, [jsonReport.normalized.elevenlabs_script]);

  // Reset thumbnail error flag whenever logoUrl changes
  useEffect(() => {
    setLogoThumbError(false);
  }, [brand.logoUrl]);

  // Resolve available API keys
  const activeGeminiKeys = useMemo(() => getActiveGeminiKeys(apiKeys), [apiKeys]);
  const activeStudioElevenKey = useMemo(
    () => elevenLabsKeys.find((k) => k.enabled && k.apiKey.trim()) || null,
    [elevenLabsKeys],
  );
  const hasSavedElevenKey = Boolean(savedBridgeElevenKey.trim() || activeStudioElevenKey);
  const activeDraftElevenKey = !hasSavedElevenKey || editingElevenKey ? elevenKeyDraft.trim() : '';
  const resolvedElevenLabsKey =
    activeDraftElevenKey ||
    savedBridgeElevenKey.trim() ||
    audioPrefs.elevenLabsApiKey.trim() ||
    activeStudioElevenKey?.apiKey.trim() ||
    '';

  // Automatically resolve best ElevenLabs voice when Voice ID is blank
  useEffect(() => {
    if (audioPrefs.mode !== 'elevenlabs') return;
    let cancelled = false;
    const customId = audioPrefs.elevenLabsVoiceId.trim();

    if (customId) {
      setResolvedAutoVoice({
        voiceId: customId,
        voiceName: `Custom Voice (${customId.slice(0, 12)})`,
        source: 'custom',
        modelId: ELEVENLABS_MODEL_CASCADE[0],
      });
      setResolvingAutoVoice(false);
      return;
    }

    if (!resolvedElevenLabsKey) {
      setResolvedAutoVoice({
        voiceId: ELEVENLABS_FALLBACK_VOICE_ID,
        voiceName: ELEVENLABS_FALLBACK_VOICE_NAME,
        source: 'fallback',
        modelId: 'eleven_multilingual_v2',
      });
      setResolvingAutoVoice(false);
      return;
    }

    setResolvingAutoVoice(true);
    void resolveElevenLabsVoiceAuto(resolvedElevenLabsKey, '')
      .then((res) => {
        if (!cancelled && isMountedRef.current) {
          setResolvedAutoVoice(res);
        }
      })
      .finally(() => {
        if (!cancelled && isMountedRef.current) {
          setResolvingAutoVoice(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [audioPrefs.mode, audioPrefs.elevenLabsVoiceId, resolvedElevenLabsKey]);

  const effectiveAudioPrefsForSafety = useMemo<RenderAudioPrefs>(
    () => ({
      ...audioPrefs,
      elevenLabsApiKey: resolvedElevenLabsKey,
    }),
    [audioPrefs, resolvedElevenLabsKey],
  );

  const audioSafety = useMemo(() => {
    const base = evaluateAudioSafety({
      audioPrefs: effectiveAudioPrefsForSafety,
      narrationText: jsonReport.normalized.narration,
      hasSavedStudioElevenKey: Boolean(activeStudioElevenKey),
      hasActiveGeminiKey: activeGeminiKeys.length > 0,
      sharedAudioBlob,
      uploadedAudio,
      generatedAudio,
    });
    if (isEffectiveOffline && base.blockingError && effectiveAudioPrefsForSafety.mode !== 'upload_audio') {
      return {
        ...base,
        canRender: true,
        blockingError: null,
        warnings: [
          ...base.warnings,
          'Offline / Local-Only Engine active: MP4 export will render 100% locally with procedural BGM or uploaded audio (zero internet/API key required).',
        ],
      };
    }
    return base;
  }, [
    effectiveAudioPrefsForSafety,
    jsonReport.normalized.narration,
    activeStudioElevenKey,
    activeGeminiKeys.length,
    sharedAudioBlob,
    uploadedAudio,
    generatedAudio,
    isEffectiveOffline,
  ]);

  const effectiveElevenLabsScript =
    elevenLabsSsmlScript.trim() ||
    jsonReport.normalized.elevenlabs_script.trim() ||
    jsonReport.normalized.narration.trim();

  const ssmlBreakCount = useMemo(
    () => (effectiveElevenLabsScript.match(/<break\b[^>]*\/?>/gi) || []).length,
    [effectiveElevenLabsScript],
  );

  const nonSpokenTagCount = useMemo(
    () => countNonSpokenTags(jsonReport.normalized.narration),
    [jsonReport.normalized.narration],
  );

  const buildProsodyNarrationForVoice = useCallback(
    (doc: NormalizedStoryboardDoc, narrationOverride?: string): string => {
      if (narrationOverride && narrationOverride.trim()) return narrationOverride.trim();
      const rawScript = (doc.elevenlabs_script || '').trim();
      if (/\[\s*(?:female|male|pause|thoughtful)\s*\]|\*[^*]+\*/i.test(rawScript)) {
        return rawScript;
      }
      const getSceneSpokenLine = (s: StoryboardSceneItem): string => {
        const direct = (s.elevenlabs_script || s.narration || '').trim();
        if (direct) return direct;
        const turns = s.customAnim?.blueprintShot?.dialogueTurns;
        if (Array.isArray(turns) && turns.length > 0) {
          const joined = turns
            .map((t) => {
              const txt = typeof t?.text === 'string' ? t.text.trim() : '';
              if (!txt) return '';
              if (t?.speaker && !/\[\s*(?:female|male)\s*\]/i.test(txt)) {
                return `[${t.speaker}] ${txt}`;
              }
              return txt;
            })
            .filter(Boolean)
            .join(' [pause] ')
            .trim();
          if (joined) return joined;
        }
        return (s.caption || '').trim();
      };
      const hasSpeakerTurns = doc.scenes.some(
        (s) =>
          Boolean(s.speaker) ||
          (Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns) &&
            s.customAnim!.blueprintShot!.dialogueTurns!.some(
              (t) => typeof t?.text === 'string' && t.text.trim().length > 0,
            )),
      );
      if (hasSpeakerTurns) {
        return doc.scenes
          .map((s) => {
            const line = getSceneSpokenLine(s);
            if (!line) return '';
            if (s.speaker && !/\[\s*(?:female|male)\s*\]/i.test(line)) {
              return `[${s.speaker}] ${line}`;
            }
            return line;
          })
          .filter(Boolean)
          .join(' [pause] ');
      }
      if (rawScript || (doc.narration || '').trim()) {
        return rawScript || doc.narration || '';
      }
      return doc.scenes.map(getSceneSpokenLine).filter(Boolean).join(' ').trim();
    },
    [],
  );

  const stopVoicePersonaSample = useCallback(() => {
    sampleAbortRef.current?.abort();
    sampleAbortRef.current = null;
    if (sampleAudioElRef.current) {
      try {
        sampleAudioElRef.current.pause();
        sampleAudioElRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      sampleAudioElRef.current = null;
    }
    if (sampleAudioUrlRef.current) {
      URL.revokeObjectURL(sampleAudioUrlRef.current);
      sampleAudioUrlRef.current = null;
    }
    setSampleVoiceLoadingId(null);
    setSampleVoicePlayingId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopVoicePersonaSample();
    };
  }, [stopVoicePersonaSample]);

  const handlePreviewVoiceSample = useCallback(
    async (voiceId: FreeHindiVoiceId) => {
      if (sampleVoicePlayingId === voiceId || sampleVoiceLoadingId === voiceId) {
        stopVoicePersonaSample();
        return;
      }
      stopVoicePersonaSample();
      const ctrl = new AbortController();
      sampleAbortRef.current = ctrl;
      setSampleVoiceLoadingId(voiceId);
      setAudioActionError(null);
      try {
        const res = await synthesizeVoicePersonaSample(voiceId, apiKeys, ctrl.signal);
        if (ctrl.signal.aborted || !isMountedRef.current) return;
        const url = URL.createObjectURL(res.blob);
        sampleAudioUrlRef.current = url;
        const audio = new Audio(url);
        sampleAudioElRef.current = audio;
        globalMediaManager.notifyPlay(audio);
        audio.onended = () => {
          if (isMountedRef.current) setSampleVoicePlayingId(null);
        };
        audio.onerror = () => {
          if (isMountedRef.current) {
            setSampleVoicePlayingId(null);
            setAudioActionError('Could not play sample audio.');
          }
        };
        setSampleVoiceLoadingId(null);
        setSampleVoicePlayingId(voiceId);
        await audio.play();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (isMountedRef.current) {
          setSampleVoiceLoadingId(null);
          setSampleVoicePlayingId(null);
          setAudioActionError(
            err instanceof Error ? err.message : 'Voice sample preview failed.',
          );
        }
      }
    },
    [apiKeys, sampleVoiceLoadingId, sampleVoicePlayingId, stopVoicePersonaSample],
  );

  const userLockedVoiceInSessionRef = useRef<FreeHindiVoiceId | null>(null);

  const handleSelectFreeHindiVoice = useCallback(
    (voiceId: FreeHindiVoiceId) => {
      userLockedVoiceInSessionRef.current = voiceId;
      stopUploadedAudioPreview();
      setSimpleUploadAudioError(null);
      setAudioActionError(null);
      const nextPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: 'free_hindi_voice',
        freeHindiVoice: voiceId,
      };
      setAudioPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);
      setJsonText((prev) => {
        const repaired = repairAndParseBlueprintJson(prev);
        if (repaired.ok) {
          const parsed = repaired.parsed;
          const curAudio =
            parsed.audio && typeof parsed.audio === 'object' && !Array.isArray(parsed.audio)
              ? (parsed.audio as Record<string, unknown>)
              : {};
          return JSON.stringify(
            {
              ...parsed,
              audio: {
                ...curAudio,
                voiceMode: voiceId,
              },
            },
            null,
            2,
          );
        }
        return prev;
      });
    },
    [audioPrefs, stopUploadedAudioPreview],
  );

  const currentAudioSignature = useMemo(() => {
    const voiceSpecSig = buildVoiceSpecsSignature(buildStoryboardVoiceSpecs(jsonReport.normalized));
    if (audioPrefs.mode === 'free_hindi_voice') {
      const voiceId = audioPrefs.freeHindiVoice || 'hi_madhur_male';
      const prosodyText = buildProsodyNarrationForVoice(jsonReport.normalized);
      const holdSecs = jsonReport.normalized.scenes.map((s) =>
        Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
      );
      const holdSig = holdSecs.some((h) => h > 0.01)
        ? `|h:${holdSecs.map((h) => h.toFixed(2)).join(',')}`
        : '';
      const langSig = jsonReport.normalized.language ? `|lang:${jsonReport.normalized.language}` : '';
      return `free_hindi|${voiceId}|${voiceSpecSig}${holdSig}${langSig}|${prosodyText}`;
    }
    if (audioPrefs.mode === 'gemini_voice') {
      return `gemini|${audioPrefs.geminiVoice}|${audioPrefs.geminiStylePrompt.trim()}|${voiceSpecSig}|${sanitizeScriptForTts(jsonReport.normalized.narration)}`;
    }
    if (audioPrefs.mode === 'elevenlabs') {
      return `elevenlabs|${audioPrefs.elevenLabsVoiceId.trim()}|${sanitizeScriptForTts(effectiveElevenLabsScript, { preserveSsmlBreaks: false })}`;
    }
    return '';
  }, [
    audioPrefs.mode,
    audioPrefs.freeHindiVoice,
    audioPrefs.geminiVoice,
    audioPrefs.geminiStylePrompt,
    audioPrefs.elevenLabsVoiceId,
    jsonReport.normalized,
    effectiveElevenLabsScript,
    buildProsodyNarrationForVoice,
  ]);

  const isGeneratedAudioFresh =
    Boolean(generatedAudio) &&
    generatedAudio?.source === audioPrefs.mode &&
    generatedAudioSignature === currentAudioSignature &&
    (generatedAudio?.sizeBytes || 0) > 0;

  // Persistent ElevenLabs key handlers
  const handleSaveElevenKey = () => {
    const cleaned = elevenKeyDraft.trim();
    if (!cleaned) {
      setAudioActionError('Please paste a valid ElevenLabs API key before saving.');
      return;
    }
    const persisted = saveElevenLabsBridgeKey(cleaned);
    setSavedBridgeElevenKey(persisted);
    setAudioPrefs((prev) => ({
      ...prev,
      elevenLabsApiKey: persisted,
      rememberLocalKey: true,
    }));
    setElevenKeyDraft('');
    setEditingElevenKey(false);
    setShowLocalKey(false);
    setAudioActionError(null);
    setAudioActionNotice('ElevenLabs API key saved locally — it will auto-load every time.');
  };

  const handleClearElevenKey = () => {
    clearElevenLabsBridgeKey();
    setSavedBridgeElevenKey('');
    setElevenKeyDraft('');
    setEditingElevenKey(false);
    setAudioPrefs((prev) => ({
      ...prev,
      elevenLabsApiKey: '',
      rememberLocalKey: false,
    }));
    setAudioActionError(null);
    setAudioActionNotice('Cleared saved MP4 Studio ElevenLabs key.');
  };

  // Upgrade 3: Audio-First Auto-Storyboard Sync helper (preserves structured 2D blueprint shots & snaps cuts to silence valleys)
  const syncStoryboardToAudioBlob = useCallback(
    async (
      audioBlob: Blob,
      options?: {
        narrationOverride?: string;
        forceResync?: boolean;
        sourceLabel?: string;
        snapSilenceOnUpload?: boolean;
        storyboardOverride?: NormalizedStoryboardDoc;
        isUploadAudioActive?: boolean;
      },
    ): Promise<NormalizedStoryboardDoc | null> => {
      const durationSec = await resolveAudioBlobDurationSec(audioBlob);
      if (!durationSec || !isMountedRef.current) return null;
      setLastSyncedAudioDurSec(durationSec);

      const currentDoc = options?.storyboardOverride ?? jsonReport.normalized;
      const isStructuredBlueprint = isStructuredBlueprintStoryboard(currentDoc);
      const narration = stripSsmlBreakTags(
        options?.narrationOverride ?? currentDoc.narration,
      ).trim();
      if (!narration && !isStructuredBlueprint) return null;

      const existingJoined = currentDoc.scenes
        .map((s) => {
          const turnText = Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns)
            ? s.customAnim!.blueprintShot!.dialogueTurns!
                .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
                .filter(Boolean)
                .join(' ')
            : '';
          return stripSsmlBreakTags(s.narration || turnText || s.caption);
        })
        .filter(Boolean)
        .join(' ')
        .trim();
      const existingDur = currentDoc.scenes.reduce(
        (acc, s) => acc + Math.max(0.5, Number(s.duration_sec || s.durationSec || 4)),
        0,
      );
      const textDiverged =
        !isStructuredBlueprint &&
        existingJoined.replace(/\s+/g, ' ') !== narration.replace(/\s+/g, ' ');
      const durDiverged = Math.abs(existingDur - durationSec) > Math.max(1.0, durationSec * 0.08);

      let usedSilenceSnap = false;
      let snappedDurations: number[] | undefined;
      if (currentDoc.scenes.length > 1) {
        const decodedBuf = await decodeAudioBlobSafe(audioBlob).catch(() => null);
        if (!isMountedRef.current) return null;
        if (decodedBuf) {
          const candidateBase = isStructuredBlueprint
            ? currentDoc
            : buildAutoSyncedStoryboardFromNarration({
                narration,
                audioDurationSec: durationSec,
                brand,
                topicHint: topicInput.trim() || currentDoc.title,
                existingDoc: currentDoc,
              });
          const snapped = detectSilenceSnappedShotDurations(decodedBuf, candidateBase);
          if (snapped && snapped.length === candidateBase.scenes.length) {
            usedSilenceSnap = true;
            snappedDurations = snapped;
          }
        }
      }

      if (
        !isStructuredBlueprint &&
        !options?.forceResync &&
        !textDiverged &&
        !durDiverged &&
        !usedSilenceSnap &&
        !options?.snapSilenceOnUpload
      ) {
        return currentDoc;
      }

      if (
        isStructuredBlueprint &&
        !options?.forceResync &&
        !durDiverged &&
        !usedSilenceSnap &&
        !options?.snapSilenceOnUpload
      ) {
        const currentDurs = currentDoc.scenes.map((sc) =>
          Number(Math.max(0.25, Number(sc.duration_sec || sc.durationSec || 4)).toFixed(2)),
        );
        if (options?.isUploadAudioActive || audioPrefs.mode === 'upload_audio') {
          setUploadedAudio((prev) =>
            prev ? { ...prev, shotAudioDurationsSec: currentDurs } : prev,
          );
        }
        return currentDoc;
      }

      const syncResult = syncStoryboardAudioDurationsPreservingBlueprint({
        storyboard: currentDoc,
        audioDurationSec: durationSec,
        brand,
        topicHint: topicInput.trim() || currentDoc.title,
        silenceSnappedDurations: snappedDurations,
        narrationOverride: narration,
      });

      const uploadActive = options?.isUploadAudioActive || audioPrefs.mode === 'upload_audio';
      if (uploadActive) {
        setUploadedAudio((prev) =>
          prev ? { ...prev, shotAudioDurationsSec: syncResult.shotDurationsSec } : prev,
        );
      }

      const serializedSynced = JSON.stringify(syncResult.syncedDoc, null, 2);
      lastPreFlightSanitizedRef.current = serializedSynced;
      setJsonText(serializedSynced);
      setElevenLabsSsmlScript(syncResult.syncedDoc.elevenlabs_script);
      setStoryboardNotice(
        syncResult.preservedBlueprint
          ? `Audio-Synced Blueprint (${options?.sourceLabel || 'Uploaded Audio'}): preserved all ${syncResult.syncedDoc.scenes.length} custom 2D shot${
              syncResult.syncedDoc.scenes.length > 1 ? 's' : ''
            } & locked ${usedSilenceSnap ? 'silence-snapped' : 'proportional'} timings to ${durationSec.toFixed(1)}s.`
          : `Audio-First Sync (${options?.sourceLabel || 'Voiceover'}): ${
              usedSilenceSnap ? 'silence-snapped' : 'split into'
            } ${syncResult.syncedDoc.scenes.length} shots locked to ${durationSec.toFixed(1)}s audio.`,
      );
      return syncResult.syncedDoc;
    },
    [audioPrefs.mode, brand, jsonReport.normalized, resolveAudioBlobDurationSec, topicInput],
  );

  // Generate Gemini Voice audio with strict per-shot timing lock (manual trigger only; auto-strips non-spoken tags)
  const handleGenerateGeminiVoice = useCallback(
    async (
      narrationOverride?: string,
      options?: { storyboardOverride?: NormalizedStoryboardDoc },
    ): Promise<AttachedRenderAudio | null> => {
      const normalizedDoc = options?.storyboardOverride || jsonReport.normalized;
      const derivedDefaultNarration = buildProsodyNarrationForVoice(normalizedDoc);
      const defaultNarration = sanitizeScriptForTts(normalizedDoc.narration || derivedDefaultNarration);
      const cleanNarration = sanitizeScriptForTts(
        narrationOverride ?? (normalizedDoc.narration || derivedDefaultNarration),
      );
      if (!cleanNarration) {
        setAudioActionError(
          'Narration script is empty after removing stage tags. Enter spoken text before generating Gemini Voice.',
        );
        return null;
      }
      if (activeGeminiKeys.length === 0) {
        setAudioActionError(
          'No active Gemini API key found. Add a Gemini key in API Keys, or switch to Free Unlimited Hindi Voice / ElevenLabs below.',
        );
        return null;
      }
      const resolvedGeminiVoice = audioPrefs.geminiVoice || 'Charon';
      const effectiveStyle =
        audioPrefs.geminiStylePrompt.trim() || buildDirectorStylePrompt(brand);
      setGeneratingAudio(true);
      setAudioActionError(null);
      setAudioActionNotice(`Connecting to Gemini Native Audio (${resolvedGeminiVoice})...`);
      try {
        const hasAnyDialogueTurns = normalizedDoc.scenes.some(
          (s) =>
            Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns) &&
            s.customAnim!.blueprintShot!.dialogueTurns!.some(
              (t) => t && typeof t.text === 'string' && t.text.trim().length > 0,
            ),
        );
        const usePerShotSync =
          (normalizedDoc.scenes.length > 1 || hasAnyDialogueTurns) &&
          (!narrationOverride || cleanNarration === defaultNarration);

        let resultBlob: Blob;
        let resultExtension: 'mp3' | 'wav';
        let resultMimeType: string;
        let resultProviderLabel: string;
        let resultDurationSec: number | undefined;
        let shotAudioDurationsSec: number[] | undefined;
        let shotTurnTimingsSec: ShotDialogueTurnTiming[][] | undefined;
        let perShotAudioEntries: ShotAudioBlobEntry[] = [];

        if (usePerShotSync) {
          const shotTexts = normalizedDoc.scenes.map((s) => {
            const turnText = Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns)
              ? s.customAnim!.blueprintShot!.dialogueTurns!
                  .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
                  .filter(Boolean)
                  .join(' ')
              : '';
            return sanitizeScriptForTts(s.narration || turnText || s.caption || '');
          });
          const shotVoiceSpecs = buildStoryboardVoiceSpecs(normalizedDoc);
          const shotHoldEndSecs = normalizedDoc.scenes.map((s) =>
            Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
          );
          const shotFallbackDurationsSec = normalizedDoc.scenes.map((s) =>
            Math.max(0.8, Math.min(15, Number(s.duration_sec || s.durationSec || 1.2) || 1.2)),
          );
          const perShot = await generatePerShotVoiceoverWithFallback({
            shotTexts,
            shotVoiceSpecs,
            shotHoldEndSecs,
            shotFallbackDurationsSec,
            preferMode: 'gemini',
            apiKeys,
            elevenLabsKeys: [],
            elevenVoiceId: '',
            elevenVoiceName: '',
            elevenModelId: 'eleven_multilingual_v2',
            geminiVoice: resolvedGeminiVoice,
            geminiStylePrompt: effectiveStyle,
            freeVoiceId: 'nova',
            onKeyHealthUpdate,
            onStatus: (statusMsg) => {
              if (isMountedRef.current) setAudioActionNotice(statusMsg);
            },
            onShotProgress: (idx, total) => {
              if (isMountedRef.current) {
                setAudioActionNotice(
                  `Synthesizing shot ${idx + 1}/${total} via Gemini Native Audio...`,
                );
              }
            },
          });
          resultBlob = perShot.blob;
          resultExtension = perShot.extension;
          resultMimeType = perShot.mimeType;
          resultProviderLabel = perShot.providerLabel;
          resultDurationSec = perShot.durationSec;
          if (perShot.shotAudioDurationsSec.length === normalizedDoc.scenes.length) {
            shotAudioDurationsSec = perShot.shotAudioDurationsSec;
          }
          if (
            perShot.shotTurnTimingsSec &&
            perShot.shotTurnTimingsSec.length === normalizedDoc.scenes.length
          ) {
            shotTurnTimingsSec = perShot.shotTurnTimingsSec;
          }
          if (perShot.shotAudioBlobs && perShot.shotAudioBlobs.length > 0) {
            perShotAudioEntries = perShot.shotAudioBlobs.map((entry) => ({
              shotIndex: entry.shotIndex,
              textHash: computeShotTextHash(entry.text),
              blob: entry.blob,
            }));
          }
        } else {
          const single = await generateVoiceoverWithFallback({
            text: cleanNarration,
            preferMode: 'gemini',
            apiKeys,
            elevenLabsKeys: [],
            elevenVoiceId: '',
            elevenVoiceName: '',
            elevenModelId: 'eleven_multilingual_v2',
            geminiVoice: resolvedGeminiVoice,
            geminiStylePrompt: effectiveStyle,
            freeVoiceId: 'nova',
            onKeyHealthUpdate,
            onStatus: (statusMsg) => {
              if (isMountedRef.current) setAudioActionNotice(statusMsg);
            },
          });
          resultBlob = single.blob;
          resultExtension = single.extension;
          resultMimeType = single.mimeType;
          resultProviderLabel = single.providerLabel;
          resultDurationSec = single.durationSec;
        }

        if (!resultBlob || resultBlob.size < 44) {
          throw new Error('Gemini Voice returned empty audio (0 bytes). Please try again.');
        }
        const voiceMeta = GEMINI_TTS_VOICES.find((v) => v.id === resolvedGeminiVoice);
        const durTag =
          typeof resultDurationSec === 'number' && resultDurationSec > 0
            ? ` · ${resultDurationSec.toFixed(1)}s`
            : '';
        const clip: AttachedRenderAudio = {
          source: 'gemini_voice',
          blob: resultBlob,
          fileName: `gemini_${resolvedGeminiVoice.toLowerCase()}_${Date.now()}.${resultExtension}`,
          mimeType: resultMimeType || resultBlob.type || 'audio/wav',
          sizeBytes: resultBlob.size,
          label: `${voiceMeta?.label || resolvedGeminiVoice} (${Math.max(1, Math.round(resultBlob.size / 1024))} KB${durTag})`,
          voiceName: voiceMeta?.label || resolvedGeminiVoice,
          modelId: resultProviderLabel,
          shotAudioDurationsSec,
          ...(shotTurnTimingsSec ? { shotTurnTimingsSec } : {}),
        };
        const geminiVoiceSpecSig = buildVoiceSpecsSignature(buildStoryboardVoiceSpecs(normalizedDoc));
        const nextSignature = `gemini|${resolvedGeminiVoice}|${effectiveStyle}|${geminiVoiceSpecSig}|${cleanNarration}`;
        generatedShotBlobsRef.current = perShotAudioEntries;
        void saveActiveSessionGeneratedAudio({
          sessionId: activeSessionId,
          masterBlob: clip.blob,
          shotBlobs: perShotAudioEntries,
        });

        if (isMountedRef.current) {
          if (!narrationOverride) {
            shouldAutoPlayGeminiRef.current = true;
          }
          setGeneratedAudio(clip);
          setGeneratedAudioSignature(nextSignature);
          if (shotAudioDurationsSec && shotAudioDurationsSec.length === normalizedDoc.scenes.length) {
            const lockedScenes = normalizedDoc.scenes.map((sc, idx) => {
              const segDur = shotAudioDurationsSec![idx];
              const lockedDur = Number(Math.max(1.2, segDur).toFixed(2));
              return {
                ...sc,
                duration_sec: lockedDur,
                durationSec: lockedDur,
              };
            });
            const lockedDoc: NormalizedStoryboardDoc = {
              ...normalizedDoc,
              scenes: lockedScenes,
            };
            const totalLockedSec =
              resultDurationSec || lockedScenes.reduce((acc, s) => acc + (s.duration_sec || 0), 0);
            setJsonText(JSON.stringify(lockedDoc, null, 2));
            setLastSyncedAudioDurSec(totalLockedSec);
            setElevenLabsSsmlScript(lockedDoc.elevenlabs_script);
            setAudioActionNotice(
              `Gemini Native Audio ready: ${clip.voiceName} (${Math.max(1, Math.round(clip.sizeBytes / 1024))} KB · ${totalLockedSec.toFixed(1)}s WAV) via ${resultProviderLabel}.`,
            );
            setStoryboardNotice(
              `Audio-Synced Storyboard: ${lockedScenes.length} shots aligned cleanly to ${totalLockedSec.toFixed(1)}s Gemini WAV audio.`,
            );
            void persistCurrentProjectToHistory({
              overrideStoryboard: lockedDoc,
              overrideGeneratedAudio: clip,
              overrideGeneratedSig: nextSignature,
              overrideShotBlobs: perShotAudioEntries,
            });
          } else {
            setAudioActionNotice(
              `Gemini Native Audio ready: ${clip.voiceName} (${Math.max(1, Math.round(clip.sizeBytes / 1024))} KB WAV) via ${resultProviderLabel}.`,
            );
            void syncStoryboardToAudioBlob(clip.blob, {
              narrationOverride: cleanNarration,
              sourceLabel: 'Gemini Voice',
            });
            void persistCurrentProjectToHistory({
              overrideGeneratedAudio: clip,
              overrideGeneratedSig: nextSignature,
              overrideShotBlobs: perShotAudioEntries,
            });
          }
        }
        return clip;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to generate Gemini Voice audio.';
        if (isMountedRef.current) {
          setAudioActionError(msg);
        }
        return null;
      } finally {
        if (isMountedRef.current) setGeneratingAudio(false);
      }
    },
    [
      activeGeminiKeys.length,
      activeSessionId,
      apiKeys,
      audioPrefs.geminiStylePrompt,
      audioPrefs.geminiVoice,
      brand,
      jsonReport.normalized,
      onKeyHealthUpdate,
      persistCurrentProjectToHistory,
      syncStoryboardToAudioBlob,
    ],
  );

  // Generate ElevenLabs Voice audio with Auto Voice, SSML <break> script & model cascade (auto-strips non-spoken tags)
  const handleGenerateElevenLabsVoice = useCallback(
    async (
      ssmlOverride?: string,
      options?: { storyboardOverride?: NormalizedStoryboardDoc },
    ): Promise<{
      clip: AttachedRenderAudio;
      resolvedVoice: ResolvedElevenLabsVoice;
    } | null> => {
      const scriptForElevenLabs = sanitizeScriptForTts(
        ssmlOverride ?? options?.storyboardOverride?.elevenlabs_script ?? effectiveElevenLabsScript,
        { preserveSsmlBreaks: false },
      );
      const keyToUse = activeDraftElevenKey || resolvedElevenLabsKey;
      if (!keyToUse) {
        setAudioActionError('Save an ElevenLabs API key first before generating voice.');
        return null;
      }
      if (!scriptForElevenLabs) {
        setAudioActionError(
          'Narration script is empty after stripping stage tags. Enter spoken text before generating voice.',
        );
        return null;
      }

      // If user typed a new key into draft and rememberLocalKey is checked, persist it cleanly
      if (activeDraftElevenKey && audioPrefs.rememberLocalKey) {
        const persisted = saveElevenLabsBridgeKey(activeDraftElevenKey);
        setSavedBridgeElevenKey(persisted);
        setAudioPrefs((prev) => ({ ...prev, elevenLabsApiKey: persisted }));
        setElevenKeyDraft('');
        setEditingElevenKey(false);
      }

      setGeneratingAudio(true);
      setAudioActionError(null);
      setAudioActionNotice(null);
      try {
        const synthesized = await synthesizeElevenLabsBridgeAudio({
          apiKey: keyToUse,
          text: scriptForElevenLabs,
          customVoiceId: audioPrefs.elevenLabsVoiceId,
        });
        const elevenSig = `elevenlabs|${audioPrefs.elevenLabsVoiceId.trim()}|${scriptForElevenLabs}`;
        void saveActiveSessionGeneratedAudio({
          sessionId: activeSessionId,
          masterBlob: synthesized.blob,
        });
        if (isMountedRef.current) {
          setResolvedAutoVoice(synthesized.resolvedVoice);
          setGeneratedAudio(synthesized);
          setGeneratedAudioSignature(elevenSig);
          setAudioActionNotice(
            `ElevenLabs audio ready: ${synthesized.resolvedVoice.voiceName} via ${synthesized.resolvedVoice.modelId} (${Math.max(1, Math.round(synthesized.sizeBytes / 1024))} KB). Auto-syncing shots...`,
          );
          void syncStoryboardToAudioBlob(synthesized.blob, {
            narrationOverride: stripSsmlBreakTags(scriptForElevenLabs),
            sourceLabel: 'ElevenLabs Voice',
          });
          void persistCurrentProjectToHistory({
            overrideGeneratedAudio: synthesized,
            overrideGeneratedSig: elevenSig,
          });
        }
        return { clip: synthesized, resolvedVoice: synthesized.resolvedVoice };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to synthesize ElevenLabs voice.';
        if (isMountedRef.current) {
          setAudioActionError(msg);
        }
        return null;
      } finally {
        if (isMountedRef.current) setGeneratingAudio(false);
      }
    },
    [
      activeDraftElevenKey,
      activeSessionId,
      audioPrefs.elevenLabsVoiceId,
      audioPrefs.rememberLocalKey,
      effectiveElevenLabsScript,
      persistCurrentProjectToHistory,
      resolvedElevenLabsKey,
      syncStoryboardToAudioBlob,
    ],
  );

  // Generate Genuine Hindi Neural Voice (Madhur / Swara / Dialogue + zero-tag prosody + -16 LUFS mastering)
  const handleGenerateFreeHindiVoice = useCallback(
    async (
      narrationOverride?: string,
      options?: { rethrow?: boolean; storyboardOverride?: NormalizedStoryboardDoc },
    ): Promise<AttachedRenderAudio | null> => {
      const normalizedDoc = options?.storyboardOverride || jsonReport.normalized;
      const prosodyScript = buildProsodyNarrationForVoice(normalizedDoc, narrationOverride);
      const dialogueTextFallback = normalizedDoc.scenes
        .flatMap((s) =>
          Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns)
            ? s.customAnim!.blueprintShot!.dialogueTurns!.map((t) =>
                typeof t?.text === 'string' ? t.text.trim() : '',
              )
            : [],
        )
        .filter(Boolean)
        .join(' ');
      const effectiveScript = prosodyScript || dialogueTextFallback;
      const cleanNarration = sanitizeScriptForTts(effectiveScript, { preserveSsmlBreaks: false });
      if (!cleanNarration) {
        const emptyErr =
          'Narration script is empty after stripping stage tags. Enter spoken text first.';
        setAudioActionError(emptyErr);
        if (options?.rethrow) throw new Error(emptyErr);
        return null;
      }
      const docAudioVoiceMode = (normalizedDoc.audio as { voiceMode?: string; voiceId?: string } | undefined)
        ?.voiceMode;
      const rawVoiceId = docAudioVoiceMode || audioPrefs.freeHindiVoice || 'hi_madhur_male';
      const hasExplicitFemaleTurnInDoc = normalizedDoc.scenes.some((s) =>
        Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns) &&
        s.customAnim!.blueprintShot!.dialogueTurns!.some(
          (t) =>
            t?.speaker === 'female' ||
            t?.voiceProfile === 'female_warm' ||
            t?.voiceProfile === 'female_bright',
        ),
      );
      const voiceId: FreeHindiVoiceId = normalizeFreeVoiceModeId(rawVoiceId, {
        hasDialogue:
          !isExplicitMaleFreeVoiceId(rawVoiceId) &&
          (Boolean(dialogueTextFallback) || hasExplicitFemaleTurnInDoc),
        language: normalizedDoc.language,
      });
      const voiceMeta = FREE_HINDI_VOICES.find((v) => v.id === voiceId) || FREE_HINDI_VOICES[0];

      setGeneratingAudio(true);
      setAudioActionError(null);
      setAudioActionNotice(`Synthesizing Genuine Neural Voice (${voiceMeta.label})...`);
      try {
        const shotTexts = normalizedDoc.scenes.map((s) => {
          const turnText = Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns)
            ? s.customAnim!.blueprintShot!.dialogueTurns!
                .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
                .filter(Boolean)
                .join(' ')
            : '';
          return sanitizeScriptForTts(s.narration || turnText || s.caption || '', {
            preserveSsmlBreaks: false,
          });
        });
        const shotVoiceSpecs = buildStoryboardVoiceSpecs(normalizedDoc);
        const shotHoldEndSecs = normalizedDoc.scenes.map((s) =>
          Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
        );
        const shotFallbackDurationsSec = normalizedDoc.scenes.map((s) =>
          Math.max(0.5, Math.min(20, Number(s.duration_sec || s.durationSec || 4) || 4)),
        );
        const docAutoExtend = Boolean(normalizedDoc.audio?.autoExtendDuration);
        const shotAutoExtendFlags = normalizedDoc.scenes.map((s) =>
          typeof s.customAnim?.blueprintShot?.autoExtendDuration === 'boolean'
            ? s.customAnim.blueprintShot.autoExtendDuration
            : docAutoExtend,
        );
        const res = await generateFreeUnlimitedHindiVoice({
          text: effectiveScript,
          shotTexts,
          shotVoiceSpecs,
          shotHoldEndSecs,
          shotFallbackDurationsSec,
          autoExtendDuration: docAutoExtend,
          shotAutoExtendFlags,
          voiceId,
          language: normalizedDoc.language,
          apiKeys,
          onStatus: (statusMsg) => {
            if (isMountedRef.current) setAudioActionNotice(statusMsg);
          },
        });
        if (!res.blob || res.blob.size < 44) {
          throw new Error('Genuine Neural Voice returned empty audio. Please retry.');
        }

        const durTag =
          typeof res.durationSec === 'number' && res.durationSec > 0
            ? ` · ${res.durationSec.toFixed(1)}s`
            : '';
        const syncedShotDurs =
          res.shotAudioDurationsSec.length === normalizedDoc.scenes.length
            ? res.shotAudioDurationsSec
            : undefined;
        const syncedTurnTimings =
          res.shotTurnTimingsSec && res.shotTurnTimingsSec.length === normalizedDoc.scenes.length
            ? res.shotTurnTimingsSec
            : undefined;

        const clip: AttachedRenderAudio = {
          source: 'free_hindi_voice',
          blob: res.blob,
          fileName: `free_hindi_${voiceId}_${Date.now()}.${res.extension}`,
          mimeType: res.mimeType || res.blob.type || 'audio/wav',
          sizeBytes: res.blob.size,
          label: `${voiceMeta.label} (${Math.max(1, Math.round(res.blob.size / 1024))} KB${durTag})`,
          voiceName: voiceMeta.label,
          modelId: res.providerLabel,
          shotAudioDurationsSec: syncedShotDurs,
          ...(syncedTurnTimings ? { shotTurnTimingsSec: syncedTurnTimings } : {}),
        };
        const voiceSpecSig = buildVoiceSpecsSignature(shotVoiceSpecs);
        const holdSig = shotHoldEndSecs.some((h) => h > 0.01)
          ? `|h:${shotHoldEndSecs.map((h) => h.toFixed(2)).join(',')}`
          : '';
        const langSig = normalizedDoc.language ? `|lang:${normalizedDoc.language}` : '';
        const nextSig = `free_hindi|${voiceId}|${voiceSpecSig}${holdSig}${langSig}|${prosodyScript}`;
        generatedShotBlobsRef.current = [];
        void saveActiveSessionGeneratedAudio({
          sessionId: activeSessionId,
          masterBlob: clip.blob,
        });

        if (isMountedRef.current) {
          if (!narrationOverride) {
            shouldAutoPlayGeminiRef.current = true;
          }
          setGeneratedAudio(clip);
          setGeneratedAudioSignature(nextSig);

          if (syncedShotDurs && syncedShotDurs.length === normalizedDoc.scenes.length) {
            const lockedScenes = normalizedDoc.scenes.map((sc, idx) => {
              const lockedDur = Number(Math.max(1.1, syncedShotDurs[idx]).toFixed(2));
              return {
                ...sc,
                duration_sec: lockedDur,
                durationSec: lockedDur,
              };
            });
            const lockedDoc: NormalizedStoryboardDoc = {
              ...normalizedDoc,
              scenes: lockedScenes,
            };
            const totalLockedSec =
              res.durationSec || lockedScenes.reduce((acc, s) => acc + (s.duration_sec || 0), 0);
            setJsonText(JSON.stringify(lockedDoc, null, 2));
            setLastSyncedAudioDurSec(totalLockedSec);
            setElevenLabsSsmlScript(lockedDoc.elevenlabs_script);
            setAudioActionNotice(
              `Free Unlimited Voice ready: ${voiceMeta.label} (${Math.max(1, Math.round(clip.sizeBytes / 1024))} KB · ${totalLockedSec.toFixed(1)}s) — ready for 60fps MP4 muxing!`,
            );
            setStoryboardNotice(
              `Audio-Synced Storyboard: ${lockedScenes.length} shots aligned cleanly to ${totalLockedSec.toFixed(1)}s Free Hindi Neural audio.`,
            );
            void persistCurrentProjectToHistory({
              overrideStoryboard: lockedDoc,
              overrideGeneratedAudio: clip,
              overrideGeneratedSig: nextSig,
            });
          } else {
            setAudioActionNotice(
              `Free Unlimited Voice ready: ${voiceMeta.label} (${Math.max(1, Math.round(clip.sizeBytes / 1024))} KB) — syncing storyboard...`,
            );
            void syncStoryboardToAudioBlob(clip.blob, {
              narrationOverride: cleanNarration,
              sourceLabel: 'Free Hindi Voice',
            });
            void persistCurrentProjectToHistory({
              overrideGeneratedAudio: clip,
              overrideGeneratedSig: nextSig,
            });
          }
        }
        return clip;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to generate Free Unlimited Hindi Voice.';
        console.warn('[CreatorRenderStudio] Free Neural Voice synthesis failed:', msg);
        if (isMountedRef.current) {
          setAudioActionError(msg);
        }
        if (options?.rethrow) {
          throw err instanceof Error ? err : new Error(msg);
        }
        return null;
      } finally {
        if (isMountedRef.current) setGeneratingAudio(false);
      }
    },
    [
      activeSessionId,
      apiKeys,
      audioPrefs.freeHindiVoice,
      buildProsodyNarrationForVoice,
      jsonReport.normalized,
      persistCurrentProjectToHistory,
      syncStoryboardToAudioBlob,
    ],
  );

  // Direct Audio File Upload handler (validates non-empty + duration + preserves custom blueprint scenes)
  const handleAudioFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAudioActionError(null);
    setAudioActionNotice(null);
    setSimpleUploadAudioError(null);

    if (file.size <= 0) {
      setAudioActionError(
        `The selected file "${file.name}" is empty (0 bytes). Please choose a valid audio file.`,
      );
      return;
    }
    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > MAX_UPLOAD_AUDIO_MB) {
      setAudioActionError(
        `"${file.name}" is ${sizeMb.toFixed(1)} MB (limit ${MAX_UPLOAD_AUDIO_MB} MB for browser upload). Place large files in your bridge folder and use "Local .mp3 on Bridge".`,
      );
      return;
    }

    stopVoicePersonaSample();
    stopUploadedAudioPreview();

    const dur = await resolveAudioBlobDurationSec(file);
    if (!isMountedRef.current) return;
    if (!dur || dur <= 0.2) {
      setAudioActionError(
        `Could not read audio duration from "${file.name}". Please pick a valid .mp3, .wav, or .m4a file.`,
      );
      return;
    }

    const mimeType =
      file.type ||
      (file.name.toLowerCase().endsWith('.wav')
        ? 'audio/wav'
        : file.name.toLowerCase().endsWith('.ogg')
          ? 'audio/ogg'
          : file.name.toLowerCase().endsWith('.m4a')
            ? 'audio/mp4'
            : 'audio/mpeg');

    const uploadedClip: AttachedRenderAudio = {
      source: 'upload_audio',
      blob: file,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      label: `${file.name} (${sizeMb >= 1 ? `${sizeMb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`})`,
    };
    setUploadedAudio(uploadedClip);
    setUploadedAudioDurationSec(dur);
    const nextPrefs: RenderAudioPrefs = {
      ...audioPrefs,
      mode: 'upload_audio',
    };
    setAudioPrefs(nextPrefs);
    saveAudioPrefs(nextPrefs);
    void saveActiveSessionUploadedAudio(activeSessionId, file);
    void persistCurrentProjectToHistory({ overrideUploadedAudio: uploadedClip });
    setAudioActionNotice(
      `Attached "${file.name}" (${dur.toFixed(1)}s) — syncing storyboard shot timings cleanly.`,
    );
    void syncStoryboardToAudioBlob(file, {
      sourceLabel: file.name,
      snapSilenceOnUpload: true,
      isUploadAudioActive: true,
    });
  };

  const handleBgmFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || file.size <= 0) return;
    setBgmBlob(file);
    setBgmFileName(file.name);
    setBgmMode('upload_bgm');
    savePersistedBgmMode('upload_bgm');
    void savePersistedCustomBgm(file, file.name);
    setAudioActionNotice(
      `Saved custom BGM "${file.name}" in browser (IndexedDB) — stays loaded across sessions & auto-ducks to ~16% under voice.`,
    );
  };

  const handleAttachSharedStudioClip = () => {
    if (!sharedAudioBlob || sharedAudioBlob.size <= 0) {
      setAudioActionError('No non-empty Studio voiceover clip is available yet.');
      return;
    }
    const ext = sharedAudioBlob.type.includes('wav') ? 'wav' : 'mp3';
    const fileName = `studio_voiceover_${Date.now()}.${ext}`;
    const sizeKb = Math.max(1, Math.round(sharedAudioBlob.size / 1024));
    const clipObj: AttachedRenderAudio = {
      source: 'upload_audio',
      blob: sharedAudioBlob,
      fileName,
      mimeType: sharedAudioBlob.type || 'audio/mpeg',
      sizeBytes: sharedAudioBlob.size,
      label: `${sharedAudioLabel || fileName} (${sizeKb} KB)`,
    };
    setUploadedAudio(clipObj);
    const nextPrefs: RenderAudioPrefs = {
      ...audioPrefs,
      mode: 'upload_audio',
    };
    setAudioPrefs(nextPrefs);
    saveAudioPrefs(nextPrefs);
    void saveActiveSessionUploadedAudio(activeSessionId, sharedAudioBlob);
    void persistCurrentProjectToHistory({ overrideUploadedAudio: clipObj });
    void resolveAudioBlobDurationSec(sharedAudioBlob).then((dur) => {
      if (isMountedRef.current && dur && dur > 0.2) {
        setUploadedAudioDurationSec(dur);
      }
    });
    setAudioActionError(null);
    setAudioActionNotice(`Attached Studio clip "${sharedAudioLabel || fileName}" — syncing shots.`);
    void syncStoryboardToAudioBlob(sharedAudioBlob, {
      sourceLabel: sharedAudioLabel || fileName,
      snapSilenceOnUpload: true,
      isUploadAudioActive: true,
    });
  };

  const updateBrandField = <K extends keyof CreatorBrandProfile>(
    key: K,
    value: CreatorBrandProfile[K],
  ) => {
    const nextBrand: CreatorBrandProfile = { ...brand, [key]: value };
    setBrand(nextBrand);
    if (key === 'tone' || key === 'customTone' || key === 'language') {
      setAudioPrefs((ap) => ({
        ...ap,
        geminiStylePrompt: buildDirectorStylePrompt(nextBrand),
      }));
    }
  };

  const handleApplySavedBrandPreset = (presetId: string) => {
    const found = SAVED_BRAND_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    const nextProfile: CreatorBrandProfile = {
      ...found.profile,
      logoUrl: brand.logoUrl || found.profile.logoUrl,
    };
    setBrand(nextProfile);
    const starter = buildEnrichedStarterStoryboard(
      nextProfile,
      topicInput.trim() || undefined,
      cinemaStyleSel.activeStyleId,
    );
    setJsonText(JSON.stringify(starter, null, 2));
    setElevenLabsSsmlScript(starter.elevenlabs_script);
    setLockedMasterBlueprintMeta(null);
    setAudioPrefs((prev) => ({
      ...prev,
      geminiStylePrompt: buildDirectorStylePrompt(nextProfile),
    }));
    setStoryboardNotice(`Applied "${found.label}" preset, v5 Master Blueprint starter JSON, and director voice style (uploaded logo preserved).`);
  };

  const handleSelectVisualPreset = (visualPreset: VisualPresetId) => {
    const nextBrand: CreatorBrandProfile = { ...brand, visualPreset };
    setBrand(nextBrand);
    setAudioPrefs((prev) => ({
      ...prev,
      geminiStylePrompt: buildDirectorStylePrompt(nextBrand),
    }));

    const mappedStyleId = mapVisualPresetToCinemaStyleId(visualPreset);
    const nextStyleSel: CinemaStyleSelectionState = {
      activeStyleId: mappedStyleId,
      isLocked: cinemaStyleSel.isLocked,
    };
    setCinemaStyleSel(nextStyleSel);
    saveCinemaStyleSelection(nextStyleSel);

    const presetMeta = getVisualPresetById(visualPreset);
    if (jsonReport.syntaxError) {
      const warn = `Visual preset switched to "${presetMeta.name}". Fix the JSON syntax error before syncing it into the storyboard JSON.`;
      setStoryboardNotice(warn);
      setStyleRethemeNotice(warn);
      return;
    }

    // Sync preset defaults AND re-theme per-shot 2D animations immediately without touching voiceover
    const currentDoc = jsonReport.normalized;
    const synced: NormalizedStoryboardDoc = {
      ...currentDoc,
      preset: visualPreset,
      language: nextBrand.language,
      tone: resolveEffectiveToneLabel(nextBrand),
      houses:
        visualPreset === 'vedic_astrology' && currentDoc.houses.length === 0
          ? [...presetMeta.defaultHouses]
          : currentDoc.houses,
      slices: currentDoc.slices.length > 0 ? currentDoc.slices : presetMeta.defaultSlices,
      brand: {
        name: nextBrand.brandName.trim() || 'My Creator Studio',
        logoUrl: nextBrand.logoUrl.trim(),
        cta: nextBrand.websiteCta.trim(),
      },
    };
    const rethemed = applyCinemaStyleToStoryboard({
      storyboard: synced,
      globalStyleId: mappedStyleId,
      topicHint: topicInput || synced.title,
      preserveShotOverrides: false,
    });
    setJsonText(JSON.stringify(rethemed, null, 2));
    const msg = `✨ Switched to "${presetMeta.name}" — re-themed all ${rethemed.scenes.length} shots with distinct 2D cards & palette!`;
    setStyleRethemeNotice(msg);
    setStoryboardNotice(msg);
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_200_000) {
      setLogoWarning(
        `Logo file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Use a compact PNG/WebP (<1 MB) or paste a hosted Logo URL to keep payloads fast.`,
      );
      return;
    }
    setLogoWarning(null);
    setLogoThumbError(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateBrandField('logoUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSyncBrandIntoJson = () => {
    if (jsonReport.syntaxError) {
      setStoryboardNotice(
        'Cannot sync brand into JSON while there is a JSON syntax error. Repair the JSON first so your script edits are not overwritten.',
      );
      return;
    }
    const doc = jsonReport.normalized;
    const updated = {
      ...doc,
      language: brand.language,
      preset: brand.visualPreset,
      tone: resolveEffectiveToneLabel(brand),
      brand: {
        name: brand.brandName.trim() || 'My Creator Studio',
        logoUrl: brand.logoUrl.trim(),
        cta: brand.websiteCta.trim(),
      },
    };
    setJsonText(JSON.stringify(updated, null, 2));
    setAudioPrefs((prev) => ({
      ...prev,
      geminiStylePrompt: buildDirectorStylePrompt(brand),
    }));
    setStoryboardNotice('Synced brand name, logo, CTA, tone, and language into JSON.');
  };

  const handleLoadSampleStoryboard = () => {
    const sample = createStarterStoryboard(brand, topicInput.trim() || undefined);
    setJsonText(JSON.stringify(sample, null, 2));
    setElevenLabsSsmlScript(sample.elevenlabs_script);
    setStoryboardNotice('Loaded clean starter storyboard JSON for your current preset.');
  };

  const handleSelectAspectRatio = useCallback(
    (nextRatio: RenderAspectRatio) => {
      setAspectRatio(nextRatio);
      if (nextRatio === '16:9') {
        setScriptLength('long_3m');
      } else {
        setScriptLength('reel_60s');
      }
      const hasBlueprintActive = Boolean(
        lockedMasterBlueprintMeta || schemaReport.stats.detectedAspectRatio,
      );
      const nextLocked = hasBlueprintActive ? true : aspectRatioLocked;
      if (nextLocked !== aspectRatioLocked) {
        setAspectRatioLocked(nextLocked);
      }
      saveRenderOutputPrefs({
        aspectRatio: nextRatio,
        resolution,
        fps,
        aspectRatioLocked: nextLocked,
      });
    },
    [
      aspectRatioLocked,
      fps,
      lockedMasterBlueprintMeta,
      resolution,
      schemaReport.stats.detectedAspectRatio,
    ],
  );

  const handleToggleAspectRatioLock = useCallback(() => {
    setAspectRatioLocked((prev) => {
      const next = !prev;
      saveRenderOutputPrefs({ aspectRatio, resolution, fps, aspectRatioLocked: next });
      setStyleRethemeNotice(
        next
          ? `Locked aspect ratio at ${aspectRatio} — JSON reloads will preserve your format choice.`
          : 'Aspect ratio unlocked — JSON blueprints can auto-sync format.aspectRatio.',
      );
      return next;
    });
  }, [aspectRatio, fps, resolution]);

  const handleSelectResolution = useCallback(
    (nextRes: BrowserExportResolution) => {
      setResolution(nextRes);
      saveRenderOutputPrefs({ aspectRatio, resolution: nextRes, fps, aspectRatioLocked });
    },
    [aspectRatio, aspectRatioLocked, fps],
  );

  const handleSelectFps = useCallback(
    (nextFps: BrowserExportFps) => {
      setFps(nextFps);
      saveRenderOutputPrefs({ aspectRatio, resolution, fps: nextFps, aspectRatioLocked });
    },
    [aspectRatio, aspectRatioLocked, resolution],
  );

  const handleGenerateAiStoryboard = async () => {
    if (aiRequestInFlightRef.current || generatingStoryboard || runningIdeaAutoSetup) return;

    const cleanTopic = topicInput.trim() || getVisualPresetById(brand.visualPreset).sampleTopic;
    if (!topicInput.trim()) {
      setTopicInput(cleanTopic);
    }
    // If user pasted a structured OmniFlow JSON blueprint into the Topic/Script box, import it directly!
    if (looksLikeBlueprintJsonPayload(cleanTopic)) {
      const preFlight = autoFixSanitizeJson
        ? validateAndAutoFixBlueprint(cleanTopic, {
            refreshContract: false,
            stripLegacyBloatHeaders: false,
          })
        : null;
      const pasteText = preFlight?.fixedJsonText || cleanTopic;
      let pastedBrand = brand;
      let pasteRich2dOverride: boolean | undefined;
      let pasteGlowIntensityOverride: number | undefined;
      let pastePillStyleOverride: BrandCaptionPillStyle | undefined;
      let pasteHasExplicitStyleBlock = false;
      let pasteExplicitVisualPreset: VisualPresetId | undefined;
      try {
        const rawPaste = JSON.parse(pasteText) as Record<string, unknown>;
        if (rawPaste && typeof rawPaste === 'object' && !Array.isArray(rawPaste)) {
          if (typeof rawPaste.rich2dSceneEngineEnabled === 'boolean') {
            pasteRich2dOverride = rawPaste.rich2dSceneEngineEnabled;
          }
          const rawPasteLighting =
            rawPaste.lighting && typeof rawPaste.lighting === 'object' && !Array.isArray(rawPaste.lighting)
              ? (rawPaste.lighting as Record<string, unknown>)
              : null;
          if (
            typeof rawPasteLighting?.glowIntensity === 'number' &&
            Number.isFinite(rawPasteLighting.glowIntensity)
          ) {
            pasteGlowIntensityOverride = rawPasteLighting.glowIntensity;
          }
          const rawPasteCaptionStyle =
            rawPaste.captionStyle &&
            typeof rawPaste.captionStyle === 'object' &&
            !Array.isArray(rawPaste.captionStyle)
              ? (rawPaste.captionStyle as Record<string, unknown>)
              : null;
          if (
            rawPasteCaptionStyle?.pillStyle === 'glass_cinema' ||
            rawPasteCaptionStyle?.pillStyle === 'minimal_dark' ||
            rawPasteCaptionStyle?.pillStyle === 'gold_outline'
          ) {
            pastePillStyleOverride = rawPasteCaptionStyle.pillStyle;
          }
          pasteHasExplicitStyleBlock = Boolean(
            (rawPaste.style && typeof rawPaste.style === 'object' && !Array.isArray(rawPaste.style)) ||
              (rawPaste.visualStyle &&
                typeof rawPaste.visualStyle === 'object' &&
                !Array.isArray(rawPaste.visualStyle)),
          );
          const rawPastePresetId =
            typeof rawPaste.visualPreset === 'string' && rawPaste.visualPreset.trim()
              ? rawPaste.visualPreset.trim()
              : typeof rawPaste.preset === 'string' && rawPaste.preset.trim()
                ? rawPaste.preset.trim()
                : undefined;
          if (rawPastePresetId) {
            pasteExplicitVisualPreset = rawPastePresetId as VisualPresetId;
          }
          const rawPasteBrand =
            rawPaste.brand && typeof rawPaste.brand === 'object' && !Array.isArray(rawPaste.brand)
              ? (rawPaste.brand as Record<string, unknown>)
              : null;
          const pasteBrandName =
            typeof rawPaste.brandName === 'string'
              ? rawPaste.brandName.trim()
              : typeof rawPasteBrand?.name === 'string'
                ? rawPasteBrand.name.trim()
                : typeof rawPasteBrand?.channelName === 'string'
                  ? rawPasteBrand.channelName.trim()
                  : typeof rawPasteBrand?.brandName === 'string'
                    ? rawPasteBrand.brandName.trim()
                    : undefined;
          const pasteFooter =
            typeof rawPaste.footerHandle === 'string'
              ? rawPaste.footerHandle
              : typeof rawPaste.websiteCta === 'string'
                ? rawPaste.websiteCta
                : typeof rawPasteBrand?.footerUrl === 'string'
                  ? rawPasteBrand.footerUrl
                  : typeof rawPasteBrand?.footerHandle === 'string'
                    ? rawPasteBrand.footerHandle
                    : typeof rawPasteBrand?.cta === 'string'
                      ? rawPasteBrand.cta
                      : typeof rawPasteBrand?.websiteCta === 'string'
                        ? rawPasteBrand.websiteCta
                        : undefined;
          pastedBrand = resolveBrandProfileOnBlueprintImport(
            brand,
            {
              ...(pasteBrandName !== undefined ? { brandName: pasteBrandName } : {}),
              ...(pasteFooter !== undefined ? { footerHandle: pasteFooter } : {}),
              ...(rawPasteBrand
                ? {
                    brand: {
                      ...(pasteBrandName !== undefined ? { name: pasteBrandName } : {}),
                      ...(typeof rawPasteBrand.logo === 'string' ? { logo: rawPasteBrand.logo } : {}),
                      ...(pasteFooter !== undefined ? { footerUrl: pasteFooter } : {}),
                    },
                  }
                : {}),
            },
            brand.visualPreset,
            false,
            { preserveBrandWhenOmitted: preserveBrandOnImport },
          );
        }
      } catch {
        // Fallback safely to validateAndRepairStoryboardJson below
      }
      const normalizedPastedBrand: CreatorBrandProfile = {
        ...pastedBrand,
        brandName: pastedBrand.brandName.trim(),
        websiteCta: pastedBrand.websiteCta.trim(),
      };
      const repaired = validateAndRepairStoryboardJson(pasteText, normalizedPastedBrand, {
        aspectRatio,
        hasLockedExternalAudio: Boolean(
          uploadedAudio?.blob || (isGeneratedAudioFresh && generatedAudio?.blob),
        ),
        autoFixEnabled: autoFixSanitizeJson,
      });
      if (repaired.ok && repaired.normalized.scenes.length > 0) {
        pastedBrand = {
          ...normalizedPastedBrand,
          ...(repaired.normalized.language ? { language: repaired.normalized.language } : {}),
          ...(pasteExplicitVisualPreset ? { visualPreset: pasteExplicitVisualPreset } : {}),
        };
        setBrand(pastedBrand);
        saveBrandProfile(pastedBrand);
        setPresetImportWarnings(repaired.warnings || []);
        const detectedRatio = repaired.normalized.format?.aspectRatio;
        const isValidRatio =
          detectedRatio === '9:16' ||
          detectedRatio === '16:9' ||
          detectedRatio === '1:1' ||
          detectedRatio === '4:5';
        const nextRatio = !aspectRatioLocked && isValidRatio ? detectedRatio : aspectRatio;
        const detectedPasteRes = repaired.normalized.format?.resolution;
        const nextPasteRes: BrowserExportResolution =
          detectedPasteRes === '480p' || detectedPasteRes === '720p' || detectedPasteRes === '1080p'
            ? detectedPasteRes
            : resolution;
        const detectedPasteFps = repaired.normalized.format?.fps;
        const nextPasteFps: BrowserExportFps =
          detectedPasteFps === 24 || detectedPasteFps === 30 || detectedPasteFps === 60
            ? detectedPasteFps
            : fps;
        if (!aspectRatioLocked && isValidRatio) {
          setAspectRatio(detectedRatio);
        }
        if (nextPasteRes !== resolution) {
          setResolution(nextPasteRes);
        }
        if (nextPasteFps !== fps) {
          setFps(nextPasteFps);
        }
        if ((!aspectRatioLocked && isValidRatio) || nextPasteRes !== resolution || nextPasteFps !== fps) {
          saveRenderOutputPrefs({
            aspectRatio: nextRatio,
            resolution: nextPasteRes,
            fps: nextPasteFps,
            aspectRatioLocked,
          });
        }
        if (pasteGlowIntensityOverride !== undefined) {
          setBrandGlowIntensity(pasteGlowIntensityOverride);
        }
        if (pastePillStyleOverride) {
          setBrandCaptionPillStyle(pastePillStyleOverride);
        }
        if (pasteHasExplicitStyleBlock) {
          const parsedPastePreset = parseAndValidatePresetJson(pasteText);
          if (parsedPastePreset.ok) {
            const savedPasteStyle = upsertCustomStyleFromPresetFile(parsedPastePreset.preset, {
              preferredExistingCustomId: cinemaStyleSel.activeStyleId.startsWith('custom_')
                ? cinemaStyleSel.activeStyleId
                : undefined,
            });
            setActiveJsonAnimConfig({
              defaultLayout: savedPasteStyle.defaultLayout || 'auto',
              defaultMotionDirection: savedPasteStyle.defaultMotionDirection || 'auto',
              captionMode:
                parsedPastePreset.preset.animation?.captionMode ||
                (pasteRich2dOverride === false ? 'standard_short' : 'rich_phrases'),
              sceneDirectives: savedPasteStyle.sceneDirectives || [],
            });
            const nextPasteStyleSel: CinemaStyleSelectionState = {
              activeStyleId: savedPasteStyle.id,
              isLocked: parsedPastePreset.preset.style.lockStyle === true,
            };
            setCinemaStyleSel(nextPasteStyleSel);
            saveCinemaStyleSelection(nextPasteStyleSel);
          }
        }
        const freshSessionId = createNewMp4SessionId();
        const isStructuredPaste = isStructuredBlueprintStoryboard(repaired.normalized);
        const keepUploadedOnPaste =
          audioPrefs.mode === 'upload_audio' && Boolean(uploadedAudio?.blob && uploadedAudio.blob.size > 0);
        let finalPastedDoc = repaired.normalized;
        let pastedUploadedMeta: ActiveMp4WorkspaceSnapshot['uploadedAudioMeta'] = null;
        if (keepUploadedOnPaste && uploadedAudio?.blob) {
          if (uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2) {
            const preSync = syncStoryboardAudioDurationsPreservingBlueprint({
              storyboard: finalPastedDoc,
              audioDurationSec: uploadedAudioDurationSec,
              brand: pastedBrand,
              topicHint: finalPastedDoc.title,
            });
            finalPastedDoc = preSync.syncedDoc;
            setUploadedAudio((prev) =>
              prev ? { ...prev, shotAudioDurationsSec: preSync.shotDurationsSec } : prev,
            );
            pastedUploadedMeta = {
              source: 'upload_audio',
              fileName: uploadedAudio.fileName,
              mimeType: uploadedAudio.mimeType,
              sizeBytes: uploadedAudio.sizeBytes,
              label: uploadedAudio.label,
              shotAudioDurationsSec: preSync.shotDurationsSec,
            };
          } else {
            pastedUploadedMeta = {
              source: 'upload_audio',
              fileName: uploadedAudio.fileName,
              mimeType: uploadedAudio.mimeType,
              sizeBytes: uploadedAudio.sizeBytes,
              label: uploadedAudio.label,
              shotAudioDurationsSec: uploadedAudio.shotAudioDurationsSec,
            };
          }
          void saveActiveSessionUploadedAudio(freshSessionId, uploadedAudio.blob);
        }
        const pasteVoiceMode = finalPastedDoc.audio?.voiceMode;
        const syncedPasteVoiceId = pasteVoiceMode
          ? normalizeFreeVoiceModeId(pasteVoiceMode, { language: finalPastedDoc.language })
          : null;
        const nextAudioPrefsForPaste: RenderAudioPrefs =
          syncedPasteVoiceId && syncedPasteVoiceId !== audioPrefs.freeHindiVoice
            ? { ...audioPrefs, freeHindiVoice: syncedPasteVoiceId }
            : audioPrefs;
        if (nextAudioPrefsForPaste !== audioPrefs) {
          setAudioPrefs(nextAudioPrefsForPaste);
          saveAudioPrefs(nextAudioPrefsForPaste);
        }
        const pasteAudioObj = finalPastedDoc.audio;
        const nextEnableAutoSfxForPaste =
          typeof pasteAudioObj?.cinemaSfx === 'boolean' ? pasteAudioObj.cinemaSfx : enableAutoSfx;
        if (typeof pasteAudioObj?.cinemaSfx === 'boolean') {
          setEnableAutoSfx(pasteAudioObj.cinemaSfx);
        }
        const pasteRenderMode: BlueprintRenderMode | undefined =
          finalPastedDoc.renderMode ?? finalPastedDoc.blueprintConfig?.renderMode;
        if (pasteRenderMode === 'volumetric_25d' || pasteRenderMode === '2d') {
          setVolumetricRenderMode(pasteRenderMode);
          saveVolumetricRenderMode(pasteRenderMode);
        }
        let nextBgmModeForPaste: BgmMode | null = null;
        if (
          pasteAudioObj &&
          (typeof pasteAudioObj.bgmEnabled === 'boolean' ||
            (typeof pasteAudioObj.bgmMode === 'string' && pasteAudioObj.bgmMode.trim().length > 0))
        ) {
          const validBgmSet = new Set<BgmMode>([
            'none',
            'auto_match',
            'vedic_tanpura',
            'tech_cyber',
            'cinematic_rise',
            'corporate_news',
            'mystery_suspense',
            'upload_bgm',
          ]);
          const rawPasteBgmMode =
            typeof pasteAudioObj.bgmMode === 'string' &&
            validBgmSet.has(pasteAudioObj.bgmMode.trim() as BgmMode)
              ? (pasteAudioObj.bgmMode.trim() as BgmMode)
              : undefined;
          const resolvedPasteBgmEnabled =
            typeof pasteAudioObj.bgmEnabled === 'boolean'
              ? pasteAudioObj.bgmEnabled
              : rawPasteBgmMode !== 'none';
          const resolvedPasteBgmMode: BgmMode = !resolvedPasteBgmEnabled
            ? 'none'
            : rawPasteBgmMode && rawPasteBgmMode !== 'none'
              ? rawPasteBgmMode
              : lastActiveBgmModeRef.current !== 'none'
                ? lastActiveBgmModeRef.current
                : 'auto_match';
          nextBgmModeForPaste = resolvedPasteBgmMode;
          setBgmMode(resolvedPasteBgmMode);
          if (resolvedPasteBgmMode !== 'none') {
            lastActiveBgmModeRef.current = resolvedPasteBgmMode;
          }
          savePersistedBgmMode(resolvedPasteBgmMode);
        }
        if (finalPastedDoc.blueprintConfig || nextBgmModeForPaste) {
          const pasteBpCfg = finalPastedDoc.blueprintConfig;
          const nextProCfgForPaste: ProBlueprintCompilerConfig = {
            ...proBlueprintConfig,
            ...(pasteBpCfg
              ? {
                  depthMode: pasteBpCfg.depthMode,
                  wpm: pasteBpCfg.wpm,
                  segmentationMode: pasteBpCfg.segmentationMode,
                  safeZoneLock1080x1920: pasteBpCfg.safeZoneLock1080x1920,
                  devanagariAutoShrink: pasteBpCfg.devanagariAutoShrink,
                }
              : {}),
            ...(nextBgmModeForPaste
              ? { bgmEnabled: nextBgmModeForPaste !== 'none', bgmMode: nextBgmModeForPaste }
              : {}),
          };
          setProBlueprintConfig(nextProCfgForPaste);
          saveProBlueprintConfig(nextProCfgForPaste);
        }
        const serializedJson = JSON.stringify(finalPastedDoc, null, 2);
        const nextLockedPasteMeta = isStructuredPaste
          ? {
              presetName: finalPastedDoc.title || 'Pasted Blueprint JSON',
              shotCount: finalPastedDoc.scenes.length,
              lockedTopic: finalPastedDoc.title || 'Pasted Blueprint JSON',
            }
          : null;
        clearStaticBackgroundCache();
        generatedShotBlobsRef.current = [];
        setActiveSessionId(freshSessionId);
        setActivePreviewShotIndex(0);
        setExportResult(null);
        if (isStructuredPaste && finalPastedDoc.title) {
          setTopicInput(finalPastedDoc.title);
        }
        if (!keepUploadedOnPaste) {
          setLastSyncedAudioDurSec(null);
        } else if (uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2) {
          setLastSyncedAudioDurSec(uploadedAudioDurationSec);
        }
        setGeneratedAudio(null);
        setGeneratedAudioSignature('');
        setLockedMasterBlueprintMeta(nextLockedPasteMeta);
        lastPreFlightSanitizedRef.current = serializedJson;
        setJsonText(serializedJson);
        setElevenLabsSsmlScript(finalPastedDoc.elevenlabs_script);
        const nextRich2dForPaste =
          typeof pasteRich2dOverride === 'boolean' ? pasteRich2dOverride : true;
        setRich2dSceneEngineEnabled(nextRich2dForPaste);
        saveRich2dSceneEngineEnabled(nextRich2dForPaste);
        saveActiveMp4WorkspaceSnapshot({
          ...buildCurrentWorkspaceSnapshot(),
          sessionId: freshSessionId,
          updatedAt: Date.now(),
          brand: pastedBrand,
          audioPrefs: nextAudioPrefsForPaste,
          enableAutoSfx: nextEnableAutoSfxForPaste,
          ...(nextBgmModeForPaste ? { bgmMode: nextBgmModeForPaste } : {}),
          ...(isStructuredPaste && finalPastedDoc.title ? { topicInput: finalPastedDoc.title } : {}),
          aspectRatio: nextRatio,
          resolution: nextPasteRes,
          fps: nextPasteFps,
          storyboardJson: serializedJson,
          elevenLabsSsmlScript: finalPastedDoc.elevenlabs_script,
          lastSyncedAudioDurSec: keepUploadedOnPaste
            ? uploadedAudioDurationSec ?? lastSyncedAudioDurSec
            : null,
          generatedAudioMeta: null,
          uploadedAudioMeta: pastedUploadedMeta,
          renderedMp4Meta: null,
          lockedMasterBlueprintMeta: nextLockedPasteMeta,
          rich2dSceneEngineEnabled: nextRich2dForPaste,
        });
        if (keepUploadedOnPaste && uploadedAudio?.blob) {
          void syncStoryboardToAudioBlob(uploadedAudio.blob, {
            sourceLabel: uploadedAudio.fileName,
            snapSilenceOnUpload: true,
            storyboardOverride: finalPastedDoc,
            isUploadAudioActive: true,
          });
        }
        setStoryboardNotice(
          `Detected & imported structured Blueprint JSON directly (${finalPastedDoc.scenes.length} shots)${
            keepUploadedOnPaste ? ' — synced with your uploaded audio' : ' — zero JSON text sent to narration.'
          }`,
        );
        return;
      }
    }
    // True 100% Offline fallback: compile locally without network or API keys
    if (isEffectiveOffline) {
      const activeStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        cleanTopic,
        brand.visualPreset,
      );
      const compiled = compileScriptToV5BlueprintJson({
        script: cleanTopic,
        title: jsonReport.normalized.title,
        brand,
        activeStyle,
        config: { ...proBlueprintConfig, bgmEnabled: bgmMode !== 'none', bgmMode },
        aspectRatio,
      });
      setJsonText(JSON.stringify(compiled.storyboard, null, 2));
      setRich2dSceneEngineEnabled(true);
      saveRich2dSceneEngineEnabled(true);
      setStoryboardNotice(
        `Offline Local Engine compiled ${compiled.shotCount} sanitized 2D/2.5D shots (${compiled.totalDurationSec.toFixed(1)}s) with zero API calls.`,
      );
      return;
    }
    const langMeta = SCRIPT_LANGUAGE_OPTIONS.find((l) => l.id === brand.language);
    const presetMeta = getVisualPresetById(brand.visualPreset);
    const isVedic = brand.visualPreset === 'vedic_astrology';
    const toneLabel = resolveEffectiveToneLabel(brand);
    const ctaTarget =
      brand.hideBrandBadge === true ? '' : brand.websiteCta.trim();

    const lengthDirective =
      scriptLength === 'short_30s'
        ? 'Script Duration: 30s Reel — STRICTLY generate 5 to 6 shots (~5.0s per shot, total exact 30s) and keep total narration strictly 65–75 words max.'
        : scriptLength === 'long_3m'
          ? 'Script Duration: 3-Min Long Video (16:9 YouTube) — STRICTLY generate 24 to 30 shots (~6.0-7.5s per shot, total exact 180s) and keep total narration strictly 380–420 words max.'
          : 'Script Duration: 60s Reel — STRICTLY generate 10 to 12 shots (~5.0s per shot, total exact 60s) and keep total narration strictly 130–145 words max.';

    aiRequestInFlightRef.current = 'storyboard';
    const controller = new AbortController();
    aiRequestAbortRef.current = controller;

    setGeneratingStoryboard(true);
    setStoryboardNotice(null);
    setStoryboardError(null);
    setStoryboardStatus('Connecting to real AI provider (15s per-model failover)...');
    setAiErrorToast(null);
    // Auto-populate matching voice director style in Speaking Style & Pace
    setAudioPrefs((prev) => ({
      ...prev,
      geminiStylePrompt: buildDirectorStylePrompt(brand),
    }));

    try {
      const formulaDirective = isVedic
        ? `Vedic Golden Formula Requirements: Calm, authoritative pacing (3.5-4.5s per shot, NO hyper-cuts). Every shot must include "scene_type" (never repeat consecutively), smooth "camera_move" (zoom_in/zoom_out/pan_left/pan_right/beat_pulse, never repeat consecutively), "duration_sec" (3.5-4.5), 2-3 word "kicker" (max 24 chars), concise 2-4 word bottom "caption" (max 32 chars, never full sentences, never duplicate kicker, no <break> tags), complete Hindi sentence "narration" (10-16 words max per shot, ending strictly in "।" or "?", ZERO "..." ellipses and NO cut-off verbs), SSML "elevenlabs_script" with <break time="0.5s" /> at thoughtful beats, relevant Vedic "houses" array, and "accent_keyword" (shani/guru/mangal/budh/rahu/wealth).`
        : `Universal Documentary Requirements (STRICTLY NON-ASTROLOGY): Stay 100% focused on the topic and theme — DO NOT include any astrology, Jyotish, Kundali, graha-dasha, mantras, Vedic remedies, or Pandit Ji Online references. Calm, high-retention pacing (3.5-4.5s per shot). Every shot must include "scene_type" (prefer universal visuals: cosmic_hook, growth_chart, obstacle_lock, acharya_wisdom, eclipse_shadow, wealth_yantra, sacred_flame, divine_lotus, cta_seal; never repeat consecutively), smooth "camera_move" (never repeat consecutively), "duration_sec" (3.5-4.5), crisp 2-3 word "kicker" (max 24 chars), concise 2-4 word "caption" (max 32 chars, never duplicate kicker, no <break> tags), complete sentence "narration" (10-16 words max per shot, ending cleanly in "।", ".", or "?", ZERO "..." ellipses), SSML "elevenlabs_script" with <break time="0.5s" />, empty "houses": [], and neutral "accent_keyword" ("budh" or "wealth").`;

      const prompt = [
        `Topic: ${cleanTopic}`,
        `Brand Name: ${brand.brandName || 'My Creator Studio'}`,
        `Website CTA for final cta_seal shot: ${ctaTarget}`,
        `Language/Script: ${langMeta?.label || brand.language}`,
        `Tone: ${toneLabel}`,
        `Video Format / Preset: ${presetMeta.name}`,
        `Target Aspect Ratio: ${aspectRatio}`,
        lengthDirective,
        formulaDirective,
      ].join('\n');

      const result = await generateVideoStoryboardWithFallback(
        prompt,
        apiKeys,
        onKeyHealthUpdate,
        {
          lengthMode: scriptLength,
          visualPreset: brand.visualPreset,
          signal: controller.signal,
          onProgress: (status) => {
            if (isMountedRef.current) setStoryboardStatus(status);
          },
        },
      );
      if (!isMountedRef.current) return;

      const defaultShotDur =
        scriptLength === 'long_3m' ? 4.5 : scriptLength === 'short_30s' ? 3.8 : 4.0;
      const rawScenes = result.scenes.map((s, idx) => {
        const cleanCap = stripSsmlBreakTags(s.subtitle || s.title);
        const cleanNarr = stripSsmlBreakTags(s.narration || cleanCap);
        const cleanKicker = stripSsmlBreakTags(s.kicker || s.title);
        const durSec = s.durationSec || defaultShotDur;
        return {
          scene_type: s.scene_type,
          camera_move: s.camera_move,
          duration_sec: durSec,
          kicker: cleanKicker,
          title: cleanKicker,
          caption: cleanCap,
          narration: cleanNarr,
          elevenlabs_script: (s.elevenlabs_script || '').trim() || cleanNarr,
          visual: s.scene_type || s.imagePrompt || '',
          durationSec: durSec,
          houses: isVedic
            ? Array.isArray(s.houses) && s.houses.length > 0
              ? s.houses
              : idx === 1 || idx === 2
                ? presetMeta.defaultHouses.length > 0
                  ? [...presetMeta.defaultHouses]
                  : [1, 5, 9]
                : []
            : [],
          accent_keyword: isVedic ? s.accent_keyword : s.accent_keyword === 'wealth' ? 'wealth' : 'budh',
          slices: idx === 0 ? presetMeta.defaultSlices.map((sl) => ({ ...sl })) : [],
          ...(s.speaker ? { speaker: s.speaker } : {}),
          ...(s.speakerCharacterId ? { speakerCharacterId: s.speakerCharacterId } : {}),
          ...(s.blueprint
            ? {
                customAnim: {
                  mode: 'blueprint_2d' as const,
                  blueprintShot: s.blueprint,
                },
              }
            : {}),
        };
      });

      const diverseScenes = enforceDiverseSceneVisuals(rawScenes, cleanTopic, brand.visualPreset);
      const scenes = enforceDurationAndWordBudget(diverseScenes, scriptLength);
      const combinedNarration = scenes
        .map((s) => s.narration)
        .filter(Boolean)
        .join(' ')
        .trim();
      const combinedElevenLabs = scenes
        .map((s) => s.elevenlabs_script)
        .filter(Boolean)
        .join(' ')
        .trim();

      const fullNarration =
        combinedNarration ||
        (result.narration ? stripSsmlBreakTags(result.narration) : '');
      const fullElevenLabsScript =
        combinedElevenLabs ||
        (result.elevenlabs_script ? result.elevenlabs_script.trim() : fullNarration);

      const builtDoc = {
        title: scenes[0]?.kicker || cleanTopic.slice(0, 48),
        caption: scenes[0]?.caption || cleanTopic,
        visual: scenes[0]?.scene_type || 'cosmic_hook',
        language: brand.language,
        preset: brand.visualPreset,
        tone: toneLabel,
        narration: fullNarration,
        elevenlabs_script: fullElevenLabsScript,
        brand: {
          name: brand.brandName.trim() || 'My Creator Studio',
          logoUrl: brand.logoUrl.trim(),
          cta: brand.websiteCta.trim(),
        },
        houses:
          scenes.find((s) => s.houses.length > 0)?.houses ||
          (presetMeta.defaultHouses.length > 0 ? [...presetMeta.defaultHouses] : [1, 5, 9]),
        slices: presetMeta.defaultSlices.map((sl) => ({ ...sl })),
        scenes,
      };

      const verified = validateAndRepairStoryboardJson(JSON.stringify(builtDoc), brand);
      let finalDocForHistory = verified.normalized;
      let finalBrandForHistory = brand;
      if (autoPilotEnabled) {
        const autoApplied = applyScriptAutoPilot(verified.normalized, cleanTopic, brand);
        finalDocForHistory = autoApplied.analysis.enrichedStoryboard;
        finalBrandForHistory = autoApplied.nextBrand;
      }
      const isExplicitLegacyMode = !rich2dSceneEngineEnabled;
      if (!isExplicitLegacyMode) {
        const activeResolvedStyle = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          cleanTopic,
          finalBrandForHistory.visualPreset,
        );
        finalDocForHistory = enrichStoryboardWithMasterBlueprint({
          storyboard: finalDocForHistory,
          visualPreset: finalBrandForHistory.visualPreset,
          style: activeResolvedStyle,
          topicHint: cleanTopic,
          preferredCharacters: resolveLockedSeriesCharacters(cinemaStyleSel.activeStyleId),
        });
      }
      setJsonText(JSON.stringify(finalDocForHistory, null, 2));
      setElevenLabsSsmlScript(finalDocForHistory.elevenlabs_script);
      setHighlightedShotIndices([]);
      setAiBlueprintEditNotice(null);

      // Across different videos: Auto-Rotate Variant by default unless Viral Format Lock is enabled
      if (!styleLockState.locked) {
        setStyleLockState((prev) =>
          prev.locked
            ? prev
            : {
                ...prev,
                activeVariant: rotateToNextVideoStyleVariant(
                  prev.activeVariant,
                  finalBrandForHistory.visualPreset,
                ),
              },
        );
      }

      const wordCount = finalDocForHistory.narration
        .split(/\s+/)
        .filter(Boolean).length;
      setStoryboardNotice(
        `Generated ${finalDocForHistory.scenes.length} V3 micro-shots (~${wordCount} words synced to Narration Script + SSML ready) via ${result.usedLabel} (${result.latencyMs}ms)${autoPilotEnabled ? ' · ⚡ Auto-Pilot configured theme, BGM & per-shot actions' : styleLockState.locked ? ' · Locked Viral Format preserved' : ' · Auto-rotated to a fresh cohesive style variant'}.`,
      );
      void persistCurrentProjectToHistory({
        overrideStoryboard: finalDocForHistory,
        overrideTopic: cleanTopic,
        overrideBrand: finalBrandForHistory,
      });

      // Autonomous Self-Coding Visual Pass: detect up to 2 unknown visual concepts not covered by built-in styles
      // and ask the active Free AI model to write 60fps Canvas/3D code for them cleanly in the background.
      const existingSelfCoded = loadSelfCodedAnimations();
      const pendingConcepts: Array<{ shotIdx: number; concept: string }> = [];
      const seenConcepts = new Set<string>();
      finalDocForHistory.scenes.forEach((sc, idx) => {
        if (sc.customAnim?.selfCodedAnimationId || pendingConcepts.length >= 2) return;
        const shotText = `${sc.kicker || ''} ${sc.caption || ''} ${sc.narration || ''} ${sc.imagePrompt || ''}`;
        const concept = detectUnknownVisualConceptForShot(shotText, existingSelfCoded);
        if (concept && !seenConcepts.has(concept)) {
          seenConcepts.add(concept);
          pendingConcepts.push({ shotIdx: idx, concept });
        }
      });

      if (pendingConcepts.length > 0) {
        void (async () => {
          const codedUpdates = new Map<number, { id: string; name: string }>();
          for (const task of pendingConcepts) {
            try {
              const coded = await generateSelfCodedCanvasAnimationWithAi({
                prompt: task.concept,
                visualPreset: finalBrandForHistory.visualPreset,
                brand: finalBrandForHistory,
                keys: apiKeys,
                source: 'auto_coded',
                onKeyHealthUpdate,
              });
              saveSelfCodedAnimation(coded.preset);
              codedUpdates.set(task.shotIdx, {
                id: coded.preset.id,
                name: coded.preset.name,
              });
            } catch {
              // Silent graceful skip — built-in renderer already covers the shot cleanly
            }
          }
          if (codedUpdates.size > 0 && isMountedRef.current) {
            setJsonText((prevJson) => {
              const reparsed = validateAndRepairStoryboardJson(prevJson, finalBrandForHistory);
              const nextScenes = reparsed.normalized.scenes.map((sc, idx) => {
                const match = codedUpdates.get(idx);
                if (!match) return sc;
                return {
                  ...sc,
                  customAnim: {
                    ...(sc.customAnim || {}),
                    selfCodedAnimationId: match.id,
                    summaryLabel: `AI 3D: ${match.name}`,
                  },
                };
              });
              return JSON.stringify({ ...reparsed.normalized, scenes: nextScenes }, null, 2);
            });
            const names = Array.from(codedUpdates.values())
              .map((v) => v.name)
              .join(', ');
            setStoryboardNotice(
              (prev) => `${prev ? `${prev} · ` : ''}✨ Auto-Coded 3D Canvas: ${names}`,
            );
          }
        })();
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      const errMsg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'All real AI providers failed to generate a storyboard. Check your API keys or retry.';
      setStoryboardError(errMsg);
      setAiErrorToast({
        source: 'storyboard',
        message: errMsg,
      });
    } finally {
      aiRequestInFlightRef.current = null;
      if (aiRequestAbortRef.current === controller) {
        aiRequestAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setGeneratingStoryboard(false);
        setStoryboardStatus(null);
      }
    }
  };

  const pushJsonUndoSnapshot = useCallback(
    (label: string, explicitSnapshotJson?: string) => {
      const snap = explicitSnapshotJson ?? jsonText;
      if (!snap || !snap.trim()) return;
      setJsonUndoStack((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].json === snap) return prev;
        return [...prev.slice(-19), { json: snap, label, savedAt: Date.now() }];
      });
      setJsonRedoStack([]);
    },
    [jsonText],
  );

  const handleUndoJson = useCallback(() => {
    setJsonUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setJsonRedoStack((redoPrev) => [
        ...redoPrev.slice(-19),
        { json: jsonText, label: `Redo: ${target.label}`, savedAt: Date.now() },
      ]);
      setJsonText(target.json);
      const parsed = validateAndRepairStoryboardJson(target.json, brand, {
        aspectRatio,
        autoFixEnabled: false,
      });
      if (parsed.normalized.elevenlabs_script) {
        setElevenLabsSsmlScript(parsed.normalized.elevenlabs_script);
      }
      setStoryboardNotice(`↩️ Restored previous JSON (before ${target.label}).`);
      setAiBlueprintEditNotice(`↩️ Undid "${target.label}" — previous JSON restored cleanly.`);
      return prev.slice(0, -1);
    });
  }, [aspectRatio, brand, jsonText]);

  const handleRedoJson = useCallback(() => {
    setJsonRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setJsonUndoStack((undoPrev) => [
        ...undoPrev.slice(-19),
        { json: jsonText, label: target.label.replace(/^Redo:\s*/i, ''), savedAt: Date.now() },
      ]);
      setJsonText(target.json);
      const parsed = validateAndRepairStoryboardJson(target.json, brand, {
        aspectRatio,
        autoFixEnabled: false,
      });
      if (parsed.normalized.elevenlabs_script) {
        setElevenLabsSsmlScript(parsed.normalized.elevenlabs_script);
      }
      setStoryboardNotice(`↪️ Re-applied JSON (${target.label.replace(/^Redo:\s*/i, '')}).`);
      return prev.slice(0, -1);
    });
  }, [aspectRatio, brand, jsonText]);

  const handleFocusEditCurrentScene = useCallback(
    (shotIdx?: number) => {
      const total = jsonReport.normalized.scenes.length;
      const clampedIdx = Math.max(
        0,
        Math.min(Math.max(0, total - 1), typeof shotIdx === 'number' ? shotIdx : activePreviewShotIndex),
      );
      setActivePreviewShotIndex(clampedIdx);
      setLockedEditShotIndex(clampedIdx);
      setHighlightedShotIndices([clampedIdx]);
      setDirectorPanelOpen(true);
      setTimeout(() => {
        aiBlueprintEditInputRef.current?.focus();
        aiBlueprintEditInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    },
    [activePreviewShotIndex, jsonReport.normalized.scenes.length],
  );

  const handleApplyAutoRepair = () => {
    pushJsonUndoSnapshot('Auto-Fix Blueprint');
    const schemaPass = validateAndAutoFixBlueprint(jsonText, {
      refreshContract: true,
      stripLegacyBloatHeaders: true,
    });
    const sourceForRepair = schemaPass.fixedObject ? schemaPass.fixedJsonText : jsonText;
    const verified = validateAndRepairStoryboardJson(sourceForRepair, brand, {
      aspectRatio,
      hasLockedExternalAudio: Boolean(uploadedAudio?.blob || (isGeneratedAudioFresh && generatedAudio?.blob)),
      autoFixEnabled: false,
    });
    const detectedRatio = verified.normalized.format?.aspectRatio;
    const isValidDetectedRatio =
      detectedRatio === '9:16' ||
      detectedRatio === '16:9' ||
      detectedRatio === '1:1' ||
      detectedRatio === '4:5';
    const effectiveRatio = !aspectRatioLocked && isValidDetectedRatio ? detectedRatio : aspectRatio;
    if (!aspectRatioLocked && isValidDetectedRatio) {
      setAspectRatio(detectedRatio);
      saveRenderOutputPrefs({ aspectRatio: detectedRatio, resolution, fps, aspectRatioLocked });
    }
    const sanitized = sanitizeAndNormalizeBlueprint(verified.normalized, {
      aspectRatio: effectiveRatio,
      hasLockedExternalAudio: Boolean(uploadedAudio?.blob || (isGeneratedAudioFresh && generatedAudio?.blob)),
      forceRun: true,
    });
    clearStaticBackgroundCache();
    generatedShotBlobsRef.current = [];
    setExportResult(null);
    setActivePreviewShotIndex(0);
    setJsonText(JSON.stringify(sanitized.normalized, null, 2));
    setElevenLabsSsmlScript(sanitized.normalized.elevenlabs_script);
    if (!isGeneratedAudioFresh && !uploadedAudio?.blob) {
      setLastSyncedAudioDurSec(null);
    }
    const schemaFixMsgs = schemaPass.autoFixes.map((d) => d.message);
    const allFixes = [...schemaFixMsgs, ...verified.repairs, ...sanitized.repairs];
    const remainingErrors = schemaPass.errors.length;
    setStoryboardNotice(
      !verified.ok
        ? 'Applied safe fallback storyboard JSON so you can continue editing.'
        : allFixes.length > 0
          ? `Auto-Fix Blueprint applied ${allFixes.length} fix(es)${remainingErrors > 0 ? ` (${remainingErrors} manual error(s) still need review)` : ''}: ${allFixes.slice(0, 3).join(' · ')}${allFixes.length > 3 ? ` (+${allFixes.length - 3} more)` : ''}.`
          : remainingErrors > 0
            ? `Auto-Fix Blueprint checked ${sanitized.normalized.scenes.length} shots — ${remainingErrors} error(s) require manual review (see red diagnostics below).`
            : `Auto-Fix Blueprint verified ${sanitized.normalized.scenes.length} shots (${schemaPass.stats.estimatedJsonKB} KB) — compact _aiBuilderContract active, 0 errors.`,
    );
  };

  const handleOptimizeFrameBudget = useCallback(() => {
    const res = optimizeBlueprintFrameBudget(jsonText);
    if (!res.changed) {
      setStoryboardNotice(res.summary);
      return;
    }
    pushJsonUndoSnapshot('Optimize Render Budget');
    setJsonText(res.fixedJsonText);
    setStoryboardNotice(res.summary);
  }, [jsonText, pushJsonUndoSnapshot]);

  const handleSyncDetectedAspectRatio = useCallback(
    (ratio: RenderAspectRatio) => {
      setAspectRatio(ratio);
      setAspectRatioLocked(false);
      saveRenderOutputPrefs({ aspectRatio: ratio, resolution, fps, aspectRatioLocked: false });
      setStoryboardNotice(`Synced Studio aspect ratio to ${ratio} from Blueprint JSON.`);
    },
    [fps, resolution],
  );

  const handleApplyRawJsonToStudio = () => {
    pushJsonUndoSnapshot('Apply Raw JSON');
    let rawJsonBrand = brand;
    let rawRich2dOverride: boolean | undefined;
    let rawGlowIntensityOverride: number | undefined;
    let rawPillStyleOverride: BrandCaptionPillStyle | undefined;
    let rawHasExplicitStyleBlock = false;
    let rawExplicitVisualPreset: VisualPresetId | undefined;
    let rawJsonParsedBrandOk = false;
    try {
      const parsedRaw = JSON.parse(jsonText) as Record<string, unknown>;
      if (parsedRaw && typeof parsedRaw === 'object' && !Array.isArray(parsedRaw)) {
        if (typeof parsedRaw.rich2dSceneEngineEnabled === 'boolean') {
          rawRich2dOverride = parsedRaw.rich2dSceneEngineEnabled;
        }
        const rawLightingObj =
          parsedRaw.lighting && typeof parsedRaw.lighting === 'object' && !Array.isArray(parsedRaw.lighting)
            ? (parsedRaw.lighting as Record<string, unknown>)
            : null;
        if (
          typeof rawLightingObj?.glowIntensity === 'number' &&
          Number.isFinite(rawLightingObj.glowIntensity)
        ) {
          rawGlowIntensityOverride = rawLightingObj.glowIntensity;
        }
        const rawCaptionStyleObj =
          parsedRaw.captionStyle &&
          typeof parsedRaw.captionStyle === 'object' &&
          !Array.isArray(parsedRaw.captionStyle)
            ? (parsedRaw.captionStyle as Record<string, unknown>)
            : null;
        if (
          rawCaptionStyleObj?.pillStyle === 'glass_cinema' ||
          rawCaptionStyleObj?.pillStyle === 'minimal_dark' ||
          rawCaptionStyleObj?.pillStyle === 'gold_outline'
        ) {
          rawPillStyleOverride = rawCaptionStyleObj.pillStyle;
        }
        if (rawCaptionStyleObj) {
          const candDesign = String(
            rawCaptionStyleObj.pillDesign ??
              rawCaptionStyleObj.variant ??
              rawCaptionStyleObj.pillStyle ??
              '',
          )
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, '_');
          const nextDesign =
            candDesign === 'glass_cinema'
              ? 'glass_cinema'
              : candDesign === 'solid_dark' || candDesign === 'minimal_dark'
                ? 'solid_dark'
                : candDesign === 'outline_gold' || candDesign === 'gold_outline'
                  ? 'outline_gold'
                  : candDesign === 'minimal_text' ||
                      candDesign === 'no_box' ||
                      candDesign === 'text_only'
                    ? 'minimal_text'
                    : undefined;
          const rawSc =
            rawCaptionStyleObj.scale ??
            rawCaptionStyleObj.sizeScale ??
            rawCaptionStyleObj.fontScale;
          const nextScale =
            typeof rawSc === 'number' && Number.isFinite(rawSc)
              ? Number(Math.max(0.75, Math.min(1.35, rawSc)).toFixed(2))
              : undefined;
          const candPos = String(
            rawCaptionStyleObj.position ?? rawCaptionStyleObj.placement ?? '',
          )
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, '_');
          const nextPos =
            candPos === 'bottom' || candPos === 'lower_third' || candPos === 'top_safe'
              ? candPos
              : undefined;
          const rawOff =
            rawCaptionStyleObj.yOffsetPercent ?? rawCaptionStyleObj.y_offset_percent;
          const nextOff =
            typeof rawOff === 'number' && Number.isFinite(rawOff)
              ? Number(Math.max(-12, Math.min(12, rawOff)).toFixed(1))
              : undefined;
          if (nextDesign || nextScale !== undefined || nextPos || nextOff !== undefined) {
            rawJsonBrand = {
              ...rawJsonBrand,
              ...(nextDesign ? { captionPillDesign: nextDesign } : {}),
              ...(nextScale !== undefined ? { captionScale: nextScale } : {}),
              ...(nextPos ? { captionPosition: nextPos } : {}),
              ...(nextOff !== undefined ? { captionYOffsetPercent: nextOff } : {}),
            };
          }
        }
        rawHasExplicitStyleBlock = Boolean(
          (parsedRaw.style && typeof parsedRaw.style === 'object' && !Array.isArray(parsedRaw.style)) ||
            (parsedRaw.visualStyle &&
              typeof parsedRaw.visualStyle === 'object' &&
              !Array.isArray(parsedRaw.visualStyle)),
        );
        const rawPresetId =
          typeof parsedRaw.visualPreset === 'string' && parsedRaw.visualPreset.trim()
            ? parsedRaw.visualPreset.trim()
            : typeof parsedRaw.preset === 'string' && parsedRaw.preset.trim()
              ? parsedRaw.preset.trim()
              : undefined;
        if (rawPresetId) {
          rawExplicitVisualPreset = rawPresetId as VisualPresetId;
        }
        const rawBrandObj =
          parsedRaw.brand && typeof parsedRaw.brand === 'object' && !Array.isArray(parsedRaw.brand)
            ? (parsedRaw.brand as Record<string, unknown>)
            : null;
        const extractedBrandName =
          typeof parsedRaw.brandName === 'string'
            ? parsedRaw.brandName.trim()
            : typeof rawBrandObj?.channelName === 'string'
              ? rawBrandObj.channelName.trim()
              : typeof rawBrandObj?.name === 'string'
                ? rawBrandObj.name.trim()
                : typeof rawBrandObj?.brandName === 'string'
                  ? rawBrandObj.brandName.trim()
                  : undefined;
        const extractedFooter =
          typeof parsedRaw.footerHandle === 'string'
            ? parsedRaw.footerHandle
            : typeof parsedRaw.websiteCta === 'string'
              ? parsedRaw.websiteCta
              : typeof rawBrandObj?.footerHandle === 'string'
                ? rawBrandObj.footerHandle
                : typeof rawBrandObj?.footerUrl === 'string'
                  ? rawBrandObj.footerUrl
                  : typeof rawBrandObj?.cta === 'string'
                    ? rawBrandObj.cta
                    : typeof rawBrandObj?.websiteCta === 'string'
                      ? rawBrandObj.websiteCta
                      : undefined;
        const resolved = resolveBrandProfileOnBlueprintImport(
          rawJsonBrand,
          {
            ...(extractedBrandName !== undefined ? { brandName: extractedBrandName } : {}),
            ...(extractedFooter !== undefined ? { footerHandle: extractedFooter } : {}),
            ...(rawBrandObj
              ? {
                  brand: {
                    ...(extractedBrandName !== undefined ? { name: extractedBrandName } : {}),
                    ...(typeof rawBrandObj.logo === 'string'
                      ? { logo: rawBrandObj.logo }
                      : typeof rawBrandObj.logoUrl === 'string'
                        ? { logo: rawBrandObj.logoUrl }
                        : {}),
                    ...(extractedFooter !== undefined ? { footerUrl: extractedFooter } : {}),
                  },
                }
              : {}),
          },
          brand.visualPreset,
          false,
          { preserveBrandWhenOmitted: preserveBrandOnImport },
        );
        rawJsonBrand = {
          ...resolved,
          brandName: resolved.brandName.trim(),
          websiteCta: resolved.websiteCta.trim(),
        };
        rawJsonParsedBrandOk = true;
      }
    } catch {
      // Fallback cleanly to validator below
    }
    const verified = validateAndRepairStoryboardJson(jsonText, rawJsonBrand, {
      aspectRatio,
      hasLockedExternalAudio: Boolean(uploadedAudio?.blob || (isGeneratedAudioFresh && generatedAudio?.blob)),
      autoFixEnabled: autoFixSanitizeJson,
    });
    const blockBrandByOptOut =
      rawJsonBrand.hideBrandBadge === true ||
      verified.normalized.brand?.explicitEmptyBrand === true;
    const blockFooterByOptOut =
      rawJsonBrand.hideBrandBadge === true ||
      verified.normalized.brand?.explicitEmptyFooter === true;
    const nextBrand: CreatorBrandProfile = {
      ...rawJsonBrand,
      ...(verified.normalized.language ? { language: verified.normalized.language } : {}),
      ...(rawExplicitVisualPreset ? { visualPreset: rawExplicitVisualPreset } : {}),
      ...(rawJsonBrand.hideBrandBadge === true ? { hideBrandBadge: true } : {}),
      ...(rawJsonBrand.hideCaptions === true ? { hideCaptions: true } : {}),
      brandName: blockBrandByOptOut
        ? ''
        : rawJsonParsedBrandOk
          ? rawJsonBrand.brandName.trim()
          : (rawJsonBrand.brandName || verified.normalized.brand?.name || '').trim(),
      websiteCta: blockFooterByOptOut
        ? ''
        : rawJsonParsedBrandOk
          ? rawJsonBrand.websiteCta.trim()
          : (
              rawJsonBrand.websiteCta ||
              verified.normalized.brand?.footerUrl ||
              verified.normalized.brand?.cta ||
              ''
            ).trim(),
    };
    setBrand(nextBrand);
    saveBrandProfile(nextBrand);
    const detectedRatio = verified.normalized.format?.aspectRatio;
    const isValidDetectedRatio =
      detectedRatio === '9:16' ||
      detectedRatio === '16:9' ||
      detectedRatio === '1:1' ||
      detectedRatio === '4:5';
    const effectiveRatio = !aspectRatioLocked && isValidDetectedRatio ? detectedRatio : aspectRatio;
    const detectedRes = verified.normalized.format?.resolution;
    const effectiveResolution: BrowserExportResolution =
      detectedRes === '480p' || detectedRes === '720p' || detectedRes === '1080p'
        ? detectedRes
        : resolution;
    const detectedFps = verified.normalized.format?.fps;
    const effectiveFps: BrowserExportFps =
      detectedFps === 24 || detectedFps === 30 || detectedFps === 60 ? detectedFps : fps;
    if (!aspectRatioLocked && isValidDetectedRatio) {
      setAspectRatio(detectedRatio);
    }
    if (effectiveResolution !== resolution) {
      setResolution(effectiveResolution);
    }
    if (effectiveFps !== fps) {
      setFps(effectiveFps);
    }
    if (
      (!aspectRatioLocked && isValidDetectedRatio) ||
      effectiveResolution !== resolution ||
      effectiveFps !== fps
    ) {
      saveRenderOutputPrefs({
        aspectRatio: effectiveRatio,
        resolution: effectiveResolution,
        fps: effectiveFps,
        aspectRatioLocked,
      });
    }
    if (rawGlowIntensityOverride !== undefined) {
      setBrandGlowIntensity(rawGlowIntensityOverride);
    }
    if (rawPillStyleOverride) {
      setBrandCaptionPillStyle(rawPillStyleOverride);
    }
    if (rawHasExplicitStyleBlock) {
      const parsedPreset = parseAndValidatePresetJson(jsonText);
      if (parsedPreset.ok) {
        const savedRawStyle = upsertCustomStyleFromPresetFile(parsedPreset.preset, {
          preferredExistingCustomId: cinemaStyleSel.activeStyleId.startsWith('custom_')
            ? cinemaStyleSel.activeStyleId
            : undefined,
        });
        const nextRawAnimConfig: StyleAnimationConfigBlock = {
          defaultLayout: savedRawStyle.defaultLayout || 'auto',
          defaultMotionDirection: savedRawStyle.defaultMotionDirection || 'auto',
          captionMode:
            parsedPreset.preset.animation?.captionMode ||
            (rawRich2dOverride === false ? 'standard_short' : 'rich_phrases'),
          sceneDirectives: savedRawStyle.sceneDirectives || [],
        };
        setActiveJsonAnimConfig(nextRawAnimConfig);
        const nextRawStyleSel: CinemaStyleSelectionState = {
          activeStyleId: savedRawStyle.id,
          isLocked: parsedPreset.preset.style.lockStyle === true,
        };
        setCinemaStyleSel(nextRawStyleSel);
        saveCinemaStyleSelection(nextRawStyleSel);
      }
    }
    const sanitized = sanitizeAndNormalizeBlueprint(verified.normalized, {
      aspectRatio: effectiveRatio,
      hasLockedExternalAudio: Boolean(uploadedAudio?.blob || (isGeneratedAudioFresh && generatedAudio?.blob)),
      enabled: autoFixSanitizeJson,
    });
    const isRawStructuredBlueprint = isStructuredBlueprintStoryboard(sanitized.normalized);
    let nextNormalizedDoc = sanitized.normalized;
    const nextTopicForRaw = (nextNormalizedDoc.title || '').trim();
    if (isRawStructuredBlueprint && nextTopicForRaw) {
      setTopicInput(nextTopicForRaw);
    }
    let nextUploadedAudioMeta: ActiveMp4WorkspaceSnapshot['uploadedAudioMeta'] = null;
    if (uploadedAudio?.blob) {
      if (isRawStructuredBlueprint && uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2) {
        const synced = syncStoryboardAudioDurationsPreservingBlueprint({
          storyboard: nextNormalizedDoc,
          audioDurationSec: uploadedAudioDurationSec,
          brand: nextBrand,
          topicHint: nextTopicForRaw || topicInput,
        });
        nextNormalizedDoc = synced.syncedDoc;
        setUploadedAudio((prev) =>
          prev ? { ...prev, shotAudioDurationsSec: synced.shotDurationsSec } : prev,
        );
        setLastSyncedAudioDurSec(uploadedAudioDurationSec);
        nextUploadedAudioMeta = {
          source: 'upload_audio',
          fileName: uploadedAudio.fileName,
          mimeType: uploadedAudio.mimeType,
          sizeBytes: uploadedAudio.sizeBytes,
          label: uploadedAudio.label,
          shotAudioDurationsSec: synced.shotDurationsSec,
        };
      } else {
        nextUploadedAudioMeta = {
          source: 'upload_audio',
          fileName: uploadedAudio.fileName,
          mimeType: uploadedAudio.mimeType,
          sizeBytes: uploadedAudio.sizeBytes,
          label: uploadedAudio.label,
          shotAudioDurationsSec: uploadedAudio.shotAudioDurationsSec,
        };
      }
    }
    const serializedJson = JSON.stringify(nextNormalizedDoc, null, 2);
    const freshSessionId = createNewMp4SessionId();
    if (uploadedAudio?.blob) {
      void saveActiveSessionUploadedAudio(freshSessionId, uploadedAudio.blob);
    }
    clearStaticBackgroundCache();
    generatedShotBlobsRef.current = [];
    lastPreFlightSanitizedRef.current = serializedJson;
    setActiveSessionId(freshSessionId);
    setActivePreviewShotIndex(0);
    setExportResult(null);
    setJsonText(serializedJson);
    setElevenLabsSsmlScript(nextNormalizedDoc.elevenlabs_script);
    const rawDocVoiceMode = nextNormalizedDoc.audio?.voiceMode;
    const syncedFreeVoiceId = rawDocVoiceMode
      ? normalizeFreeVoiceModeId(rawDocVoiceMode, {
          language: nextNormalizedDoc.language,
        })
      : null;
    const nextAudioPrefsForRaw: RenderAudioPrefs =
      syncedFreeVoiceId && syncedFreeVoiceId !== audioPrefs.freeHindiVoice
        ? { ...audioPrefs, freeHindiVoice: syncedFreeVoiceId }
        : audioPrefs;
    if (nextAudioPrefsForRaw !== audioPrefs) {
      setAudioPrefs(nextAudioPrefsForRaw);
      saveAudioPrefs(nextAudioPrefsForRaw);
    }
    const rawDocAudio = nextNormalizedDoc.audio as
      | { bgmEnabled?: boolean; bgmMode?: string; cinemaSfx?: boolean }
      | undefined;
    const nextEnableAutoSfxForRaw =
      typeof rawDocAudio?.cinemaSfx === 'boolean' ? rawDocAudio.cinemaSfx : enableAutoSfx;
    if (typeof rawDocAudio?.cinemaSfx === 'boolean') {
      setEnableAutoSfx(rawDocAudio.cinemaSfx);
    }
    const rawDocMaybeShots = (
      nextNormalizedDoc as NormalizedStoryboardDoc & {
        shots?: ReadonlyArray<{ renderMode?: unknown }>;
      }
    ).shots;
    const rawDocShotModes = Array.isArray(rawDocMaybeShots)
      ? rawDocMaybeShots
          .map((sh) => sh?.renderMode)
          .filter((m): m is BlueprintRenderMode => m === 'volumetric_25d' || m === '2d')
      : [];
    const rawDocInferredShotMode =
      rawDocShotModes.length > 0 && rawDocShotModes.every((m) => m === rawDocShotModes[0])
        ? rawDocShotModes[0]
        : undefined;
    const rawDocRenderMode: BlueprintRenderMode | undefined =
      nextNormalizedDoc.renderMode ?? nextNormalizedDoc.blueprintConfig?.renderMode ?? rawDocInferredShotMode;
    if (rawDocRenderMode === 'volumetric_25d' || rawDocRenderMode === '2d') {
      setVolumetricRenderMode(rawDocRenderMode);
      saveVolumetricRenderMode(rawDocRenderMode);
    }
    let nextBgmModeForRaw: BgmMode | null = null;
    if (
      rawDocAudio &&
      (typeof rawDocAudio.bgmEnabled === 'boolean' ||
        (typeof rawDocAudio.bgmMode === 'string' && rawDocAudio.bgmMode.trim().length > 0))
    ) {
      const validBgmSet = new Set<BgmMode>([
        'none',
        'auto_match',
        'vedic_tanpura',
        'tech_cyber',
        'cinematic_rise',
        'corporate_news',
        'mystery_suspense',
        'upload_bgm',
      ]);
      const rawDocBgmMode =
        typeof rawDocAudio.bgmMode === 'string' && validBgmSet.has(rawDocAudio.bgmMode.trim() as BgmMode)
          ? (rawDocAudio.bgmMode.trim() as BgmMode)
          : undefined;
      const resolvedRawBgmEnabled =
        typeof rawDocAudio.bgmEnabled === 'boolean'
          ? rawDocAudio.bgmEnabled
          : rawDocBgmMode !== 'none';
      const resolvedRawBgmMode: BgmMode = !resolvedRawBgmEnabled
        ? 'none'
        : rawDocBgmMode && rawDocBgmMode !== 'none'
          ? rawDocBgmMode
          : lastActiveBgmModeRef.current !== 'none'
            ? lastActiveBgmModeRef.current
            : 'auto_match';
      nextBgmModeForRaw = resolvedRawBgmMode;
      setBgmMode(resolvedRawBgmMode);
      if (resolvedRawBgmMode !== 'none') {
        lastActiveBgmModeRef.current = resolvedRawBgmMode;
      }
      savePersistedBgmMode(resolvedRawBgmMode);
    }
    if (nextNormalizedDoc.blueprintConfig || nextBgmModeForRaw) {
      const rawBpCfg = nextNormalizedDoc.blueprintConfig;
      const nextProCfgForRaw: ProBlueprintCompilerConfig = {
        ...proBlueprintConfig,
        ...(rawBpCfg
          ? {
              depthMode: rawBpCfg.depthMode,
              wpm: rawBpCfg.wpm,
              segmentationMode: rawBpCfg.segmentationMode,
              safeZoneLock1080x1920: rawBpCfg.safeZoneLock1080x1920,
              devanagariAutoShrink: rawBpCfg.devanagariAutoShrink,
            }
          : {}),
        ...(nextBgmModeForRaw
          ? { bgmEnabled: nextBgmModeForRaw !== 'none', bgmMode: nextBgmModeForRaw }
          : {}),
      };
      setProBlueprintConfig(nextProCfgForRaw);
      saveProBlueprintConfig(nextProCfgForRaw);
    }
    if (isRawStructuredBlueprint) {
      setActiveStyleOnlyDna(null);
      setLockedMasterBlueprintMeta({
        presetName: nextTopicForRaw || 'Custom Blueprint JSON',
        shotCount: nextNormalizedDoc.scenes.length,
        lockedTopic: nextTopicForRaw || topicInput,
      });
    }
    if (!isGeneratedAudioFresh) {
      setGeneratedAudio(null);
      setGeneratedAudioSignature('');
      if (!uploadedAudio?.blob) {
        setLastSyncedAudioDurSec(null);
      }
    }
    const nextRich2dForRaw =
      typeof rawRich2dOverride === 'boolean' ? rawRich2dOverride : true;
    setRich2dSceneEngineEnabled(nextRich2dForRaw);
    saveRich2dSceneEngineEnabled(nextRich2dForRaw);
    saveActiveMp4WorkspaceSnapshot({
      ...buildCurrentWorkspaceSnapshot(),
      sessionId: freshSessionId,
      updatedAt: Date.now(),
      brand: nextBrand,
      audioPrefs: nextAudioPrefsForRaw,
      enableAutoSfx: nextEnableAutoSfxForRaw,
      ...(nextBgmModeForRaw ? { bgmMode: nextBgmModeForRaw } : {}),
      ...(isRawStructuredBlueprint && nextTopicForRaw ? { topicInput: nextTopicForRaw } : {}),
      aspectRatio: effectiveRatio,
      resolution: effectiveResolution,
      fps: effectiveFps,
      storyboardJson: serializedJson,
      elevenLabsSsmlScript: nextNormalizedDoc.elevenlabs_script,
      ...(uploadedAudio?.blob
        ? {
            uploadedAudioMeta: nextUploadedAudioMeta,
            lastSyncedAudioDurSec: uploadedAudioDurationSec ?? lastSyncedAudioDurSec,
          }
        : {}),
      ...(isRawStructuredBlueprint
        ? {
            lockedMasterBlueprintMeta: {
              presetName: nextTopicForRaw || 'Custom Blueprint JSON',
              shotCount: nextNormalizedDoc.scenes.length,
              lockedTopic: nextTopicForRaw || topicInput,
            },
          }
        : {}),
      ...(!isGeneratedAudioFresh
        ? {
            ...(!uploadedAudio?.blob ? { lastSyncedAudioDurSec: null } : {}),
            generatedAudioMeta: null,
          }
        : {}),
      renderedMp4Meta: null,
      rich2dSceneEngineEnabled: nextRich2dForRaw,
    });
    if (uploadedAudio?.blob && isRawStructuredBlueprint) {
      void syncStoryboardToAudioBlob(uploadedAudio.blob, {
        sourceLabel: uploadedAudio.fileName,
        snapSilenceOnUpload: true,
        storyboardOverride: nextNormalizedDoc,
        isUploadAudioActive: true,
      });
    }
    const totalRepairs = verified.repairs.length + sanitized.repairs.length;
    const lockedSuffix = isRawStructuredBlueprint
      ? ` · Locked${uploadedAudio?.blob ? ' & synced to uploaded audio' : ''}`
      : '';
    setStoryboardNotice(
      autoFixSanitizeJson
        ? `Applied Auto-Fixed Blueprint JSON to Studio (${nextNormalizedDoc.scenes.length} shots · 2D/2.5D Engine ON${lockedSuffix}${totalRepairs > 0 ? ` · ${totalRepairs} guardrail fix(es)` : ''}).`
        : `Applied Strict Untouched Blueprint JSON to Studio (${nextNormalizedDoc.scenes.length} shots · authored x/y, scale, layers & durations preserved${lockedSuffix}).`,
    );
  };

  const applyScriptAutoPilot = useCallback(
    (
      doc: NormalizedStoryboardDoc,
      topicOverride?: string,
      brandOverride?: CreatorBrandProfile,
      options?: { respectDialogueMode?: boolean; silent?: boolean },
    ): { analysis: AutoPilotAnalysisResult; nextBrand: CreatorBrandProfile } => {
      const baseBrand = brandOverride ?? brandLatestRef.current;
      const analysis = runScriptAutoPilot({
        storyboard: doc,
        brand: baseBrand,
        topicHint: topicOverride ?? topicInput,
      });

      const nextBrand: CreatorBrandProfile = {
        ...baseBrand,
        visualPreset: analysis.visualPreset,
        tone: analysis.tone,
        language: analysis.language,
      };
      setBrand(nextBrand);
      saveBrandProfile(nextBrand);

      if (!options?.respectDialogueMode) {
        setEnable3dCharacter(analysis.enable3dCharacter);
        savePersistedEnable3dCharacter(analysis.enable3dCharacter);
        setVisualStyleMode(analysis.visualStyleMode);
        savePersistedCinemaVisualStyle(analysis.visualStyleMode);
      }

      setMotionTheme(analysis.recommendedMotionTheme);

      const docDisablesBgm = doc.audio?.bgmEnabled === false || doc.audio?.bgmMode === 'none';
      if (docDisablesBgm) {
        setBgmMode('none');
        savePersistedBgmMode('none');
      } else if (bgmModeLatestRef.current !== 'upload_bgm' && bgmModeLatestRef.current !== 'none') {
        setBgmMode(analysis.recommendedBgm);
        savePersistedBgmMode(analysis.recommendedBgm);
      }

      setAudioPrefs((prev) => ({
        ...prev,
        geminiStylePrompt: buildDirectorStylePrompt(nextBrand),
      }));

      setJsonText(JSON.stringify(analysis.enrichedStoryboard, null, 2));
      setElevenLabsSsmlScript(analysis.enrichedStoryboard.elevenlabs_script);

      if (!options?.silent) {
        setAutoPilotNotice(analysis.summaryLine);
      }

      return { analysis, nextBrand };
    },
    [topicInput],
  );

  const liveAutoPilotSummary = useMemo(
    () =>
      runScriptAutoPilot({
        storyboard: jsonReport.normalized,
        brand,
        topicHint: topicInput,
      }),
    [jsonReport.normalized, brand, topicInput],
  );

  const handleToggleAutoPilot = useCallback(() => {
    setAutoPilotEnabled((prev) => {
      const next = !prev;
      savePersistedAutoPilotEnabled(next);
      if (next) {
        setManualOverrideOpen(false);
        applyScriptAutoPilot(jsonReport.normalized, topicInput, brandLatestRef.current);
      } else {
        setManualOverrideOpen(true);
        setAutoPilotNotice(null);
      }
      return next;
    });
  }, [applyScriptAutoPilot, jsonReport.normalized, topicInput]);

  const handleOpenManualOverrideDrawer = useCallback(() => {
    setManualOverrideOpen(true);
    window.setTimeout(() => {
      manualOverrideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const handleUpdateNarration = (nextNarration: string) => {
    const doc = jsonReport.normalized;
    const cleanNext = stripSsmlBreakTags(nextNarration);
    const updatedDoc: NormalizedStoryboardDoc = { ...doc, narration: cleanNext };
    setJsonText(JSON.stringify(updatedDoc, null, 2));

    if (autoPilotEnabled && cleanNext.trim().length >= 24) {
      if (narrationAutoPilotTimerRef.current !== null) {
        window.clearTimeout(narrationAutoPilotTimerRef.current);
      }
      narrationAutoPilotTimerRef.current = window.setTimeout(() => {
        narrationAutoPilotTimerRef.current = null;
        if (!isMountedRef.current) return;
        const wordCount = cleanNext.split(/\s+/).filter(Boolean).length;
        const estimatedSec = Math.max(12, Math.min(180, Math.round(wordCount / 2.2)));
        const syncedFromScript = buildAutoSyncedStoryboardFromNarration({
          narration: cleanNext,
          audioDurationSec: estimatedSec,
          brand: brandLatestRef.current,
          topicHint: topicInput,
          existingDoc: updatedDoc,
        });
        applyScriptAutoPilot(syncedFromScript, topicInput, brandLatestRef.current);
      }, 650);
    }
  };

  // Two-way live sync from Manual Visual Scene Director -> JSON Editor + Narration Script + ElevenLabs SSML
  const handleManualScenesChange = useCallback(
    (nextScenes: StoryboardSceneItem[]) => {
      const doc = jsonReport.normalized;
      const baseScenes = nextScenes.length > 0 ? nextScenes : doc.scenes;
      const safeScenes = baseScenes.map((sc) => {
        if (!sc.customAnim?.blueprintShot) return sc;
        return {
          ...sc,
          customAnim: {
            ...sc.customAnim,
            blueprintShot: {
              ...sc.customAnim.blueprintShot,
              narration: stripSsmlBreakTags(sc.narration || sc.caption),
              captionText: stripSsmlBreakTags(sc.caption || sc.narration),
              durationSec: Number.isFinite(sc.durationSec) && sc.durationSec > 0 ? sc.durationSec : sc.duration_sec,
            },
          },
        };
      });
      const joinedNarration = safeScenes
        .map((s) => stripSsmlBreakTags(s.narration || s.caption))
        .filter(Boolean)
        .join(' ')
        .trim();
      const joinedSsml = safeScenes
        .map((s) => (s.elevenlabs_script || '').trim() || stripSsmlBreakTags(s.narration || s.caption))
        .filter(Boolean)
        .join(' ')
        .trim();
      const firstHouses = safeScenes.find((s) => s.houses.length > 0)?.houses || [];
      const updatedDoc: NormalizedStoryboardDoc = {
        ...doc,
        caption: safeScenes[0]?.caption || doc.caption,
        visual: safeScenes[0]?.scene_type || doc.visual,
        narration: joinedNarration,
        elevenlabs_script: joinedSsml || joinedNarration,
        houses: firstHouses.length > 0 ? firstHouses : doc.houses,
        scenes: safeScenes,
      };
      setJsonText(JSON.stringify(updatedDoc, null, 2));
      setElevenLabsSsmlScript(updatedDoc.elevenlabs_script);
    },
    [jsonReport.normalized],
  );

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard?.writeText(jsonText);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleUpdateSceneFromFilmstrip = useCallback(
    (
      sceneIndex: number,
      patch: Partial<
        Pick<
          StoryboardSceneItem,
          'imageUrl' | 'imagePrompt' | 'visualModeOverride' | 'avatarRig' | 'directorSpec' | 'cast'
        >
      >,
    ) => {
      setJsonText((prevText) => {
        const parsed = validateAndRepairStoryboardJson(prevText, brand).normalized;
        if (sceneIndex < 0 || sceneIndex >= parsed.scenes.length) return prevText;
        const nextScenes = parsed.scenes.map((sc, idx) =>
          idx === sceneIndex ? { ...sc, ...patch } : sc,
        );
        return JSON.stringify({ ...parsed, scenes: nextScenes }, null, 2);
      });
    },
    [brand],
  );

  const handleApplyAuditRepair = useCallback((repairedDoc: NormalizedStoryboardDoc) => {
    setJsonText(JSON.stringify(repairedDoc, null, 2));
    setElevenLabsSsmlScript(repairedDoc.elevenlabs_script);
    setStoryboardNotice(
      '✅ Pre-Render Broadcast Audit auto-repaired all Hindi endings & verified audio-visual sync.',
    );
  }, []);

  const runBrowserMp4Export = useCallback(
    async (overrides?: {
      storyboard?: NormalizedStoryboardDoc;
      brand?: CreatorBrandProfile;
      aspectRatio?: RenderAspectRatio;
      resolution?: BrowserExportResolution;
      fps?: BrowserExportFps;
      customPreset?: CustomExportPreset;
    }) => {
      const activeBrand = overrides?.brand ?? brand;
      const activeRatio = overrides?.aspectRatio ?? aspectRatio;
      const activeRes = overrides?.resolution ?? resolution;
      const activePreset = overrides?.customPreset;
      const activeFps = activePreset?.mode === 'mp4' ? activePreset.fps : (overrides?.fps ?? fps);
      const verified = overrides?.storyboard
        ? {
            normalized: sanitizeAndNormalizeBlueprint(overrides.storyboard, {
              aspectRatio: activeRatio,
              hasLockedExternalAudio: Boolean(uploadedAudio?.blob || generatedAudio?.blob),
              enabled: autoFixSanitizeJson,
            }).normalized,
            repaired: false,
            formattedJson: '',
          }
        : validateAndRepairStoryboardJson(jsonText, activeBrand, {
            aspectRatio: activeRatio,
            hasLockedExternalAudio: Boolean(uploadedAudio?.blob || generatedAudio?.blob),
            autoFixEnabled: autoFixSanitizeJson,
          });
      const preAudit = runBroadcastPreRenderAudit({
        storyboard: verified.normalized,
        brand: activeBrand,
        visualStyleMode,
        shotAudioDurationsSec:
          audioPrefs.mode === 'upload_audio'
            ? uploadedAudio?.shotAudioDurationsSec
            : audioPrefs.mode !== 'silent' && isGeneratedAudioFresh
              ? generatedAudio?.shotAudioDurationsSec
              : null,
        hasVoiceAudio: audioPrefs.mode !== 'silent' && !isEffectiveOffline,
      });
      const auditedStoryboard = preAudit.repairedStoryboard;
      if (verified.repaired || preAudit.issuesFixedCount > 0) {
        setJsonText(JSON.stringify(auditedStoryboard, null, 2));
      }

      cancelActiveExport();
      setAudioActionError(null);
      setExportResult(null);

      const controller = new AbortController();
      activeAbortRef.current = controller;

      setExportProgress({
        state: 'rendering',
        percent: 2,
        frameIndex: 0,
        totalFrames: 0,
        message: isEffectiveOffline
          ? 'Offline Local Engine ready — encoding 100% locally with Canvas + WebCodecs...'
          : '✅ Broadcast Ready Audit passed — preparing 4-Mode Cinema Mix pipeline...',
      });

      try {
        let audioBlobToMux: Blob | null = null;
        let shotDurationsToLock: number[] | undefined;
        let shotTurnTimingsToLock: ShotDialogueTurnTiming[][] | undefined;
        const blueprintHasSpokenLines =
          Boolean(auditedStoryboard.narration && auditedStoryboard.narration.trim().length > 0) ||
          (auditedStoryboard.scenes || []).some(
            (s) =>
              Boolean(s.narration && s.narration.trim().length > 0) ||
              Boolean(
                Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns) &&
                  s.customAnim!.blueprintShot!.dialogueTurns!.some(
                    (t) => t && typeof t.text === 'string' && t.text.trim().length > 0,
                  ),
              ),
          );

        const tryAutoSynthesizeFreeVoice = async (statusMsg: string) => {
          setExportProgress({
            state: 'rendering',
            percent: 4,
            frameIndex: 0,
            totalFrames: 0,
            message: statusMsg,
          });
          try {
            const created = await handleGenerateFreeHindiVoice(auditedStoryboard.narration, {
              rethrow: true,
              storyboardOverride: auditedStoryboard,
            });
            if (created && created.sizeBytes > 0) {
              audioBlobToMux = created.blob;
              shotDurationsToLock = created.shotAudioDurationsSec;
              shotTurnTimingsToLock = created.shotTurnTimingsSec;
              setAudioActionNotice('Free Voice Track Ready');
              return true;
            }
          } catch (err) {
            const ttsErrMsg = err instanceof Error ? err.message : 'Free TTS unavailable';
            console.warn('[CreatorRenderStudio] Auto Free Voice fallback notice:', ttsErrMsg);
            setAudioActionNotice(
              `Offline Vocal Fallback Active (${ttsErrMsg}) — synthesizing playable local vocal track for MP4 muxing.`,
            );
          }
          return false;
        };

        if (audioPrefs.mode === 'upload_audio') {
          if (uploadedAudio && uploadedAudio.sizeBytes > 0) {
            audioBlobToMux = uploadedAudio.blob;
            shotDurationsToLock = uploadedAudio.shotAudioDurationsSec;
            shotTurnTimingsToLock = uploadedAudio.shotTurnTimingsSec;
          } else if (blueprintHasSpokenLines) {
            setAudioActionNotice(
              'Upload Audio mode selected without an audio file — using Free Unlimited Voice so your video is not silent.',
            );
            setStoryboardNotice(
              'No audio file attached in Upload Audio mode; switched this export to Free Unlimited Voice automatically.',
            );
            // Uploaded blueprint exported directly without uploading an audio file -> auto-run zero-API-key Free Voice
            await tryAutoSynthesizeFreeVoice(
              'No uploaded audio attached — using Free Unlimited Voice per shot...',
            );
          } else {
            audioBlobToMux = null;
            setAudioActionNotice('No audio file attached — exporting silent visual-only video.');
          }
        } else if (audioPrefs.mode === 'free_hindi_voice') {
          if (isGeneratedAudioFresh && generatedAudio && generatedAudio.sizeBytes > 0) {
            audioBlobToMux = generatedAudio.blob;
            shotDurationsToLock = generatedAudio.shotAudioDurationsSec;
            shotTurnTimingsToLock = generatedAudio.shotTurnTimingsSec;
          } else if (isEffectiveOffline) {
            audioBlobToMux = uploadedAudio?.blob || null;
            shotDurationsToLock = uploadedAudio?.shotAudioDurationsSec;
            shotTurnTimingsToLock = uploadedAudio?.shotTurnTimingsSec;
            setAudioActionNotice(
              'Offline Local Export: using playable local vocal fallback + BGM for MP4 muxing.',
            );
          } else if (blueprintHasSpokenLines) {
            await tryAutoSynthesizeFreeVoice(
              'Auto-synthesizing Free Unlimited Hindi Neural Voice for 60fps MP4 sync...',
            );
          }
        } else if (audioPrefs.mode === 'gemini_voice') {
          if (isGeneratedAudioFresh && generatedAudio && generatedAudio.sizeBytes > 0) {
            audioBlobToMux = generatedAudio.blob;
            shotDurationsToLock = generatedAudio.shotAudioDurationsSec;
            shotTurnTimingsToLock = generatedAudio.shotTurnTimingsSec;
          } else if (isEffectiveOffline) {
            audioBlobToMux = uploadedAudio?.blob || null;
            shotDurationsToLock = uploadedAudio?.shotAudioDurationsSec;
            shotTurnTimingsToLock = uploadedAudio?.shotTurnTimingsSec;
          } else {
            setExportProgress({
              state: 'rendering',
              percent: 4,
              frameIndex: 0,
              totalFrames: 0,
              message: `Generating Gemini Voice (${audioPrefs.geminiVoice}) for strict audio-visual sync...`,
            });
            const created = await handleGenerateGeminiVoice(auditedStoryboard.narration, {
              storyboardOverride: auditedStoryboard,
            }).catch(() => null);
            if (created && created.sizeBytes > 0) {
              audioBlobToMux = created.blob;
              shotDurationsToLock = created.shotAudioDurationsSec;
              shotTurnTimingsToLock = created.shotTurnTimingsSec;
            } else if (blueprintHasSpokenLines) {
              // Zero-API-key / quota-safe fallback to built-in Free Voice
              await tryAutoSynthesizeFreeVoice(
                'Gemini Voice unavailable — auto-falling back to Free Unlimited Voice...',
              );
            }
          }
        } else if (audioPrefs.mode === 'elevenlabs') {
          if (isGeneratedAudioFresh && generatedAudio && generatedAudio.sizeBytes > 0) {
            audioBlobToMux = generatedAudio.blob;
            shotDurationsToLock = generatedAudio.shotAudioDurationsSec;
            shotTurnTimingsToLock = generatedAudio.shotTurnTimingsSec;
          } else if (isEffectiveOffline) {
            audioBlobToMux = uploadedAudio?.blob || null;
            shotDurationsToLock = uploadedAudio?.shotAudioDurationsSec;
            shotTurnTimingsToLock = uploadedAudio?.shotTurnTimingsSec;
          } else {
            setExportProgress({
              state: 'rendering',
              percent: 4,
              frameIndex: 0,
              totalFrames: 0,
              message: 'Synthesizing ElevenLabs Auto Voice before encoding MP4...',
            });
            const synth = await handleGenerateElevenLabsVoice(
              auditedStoryboard.elevenlabs_script || auditedStoryboard.narration,
              { storyboardOverride: auditedStoryboard },
            ).catch(() => null);
            if (synth) {
              audioBlobToMux = synth.clip.blob;
              shotDurationsToLock = synth.clip.shotAudioDurationsSec;
              shotTurnTimingsToLock = synth.clip.shotTurnTimingsSec;
            } else if (blueprintHasSpokenLines) {
              // Zero-API-key fallback to built-in Free Voice
              await tryAutoSynthesizeFreeVoice(
                'ElevenLabs key/quota unavailable — auto-falling back to Free Unlimited Voice...',
              );
            }
          }
        } else {
          // 'silent' mode: honor silent visuals if user explicitly chose silent
          audioBlobToMux = null;
        }

        if (!isMountedRef.current || controller.signal.aborted) return;

        // Resolve Smart Auto-Select BGM from IndexedDB library (skips vocal-flagged tracks, respects Voice Only / bgmEnabled:false)
        const docDisablesBgm =
          verified.normalized.audio?.bgmEnabled === false ||
          verified.normalized.audio?.bgmMode === 'none';
        let exportBgmMode: BgmMode = docDisablesBgm ? 'none' : bgmMode;
        let exportBgmBlob: Blob | null = docDisablesBgm ? null : bgmBlob;
        if (exportBgmMode !== 'none') {
          if (smartAutoSelectBgm && bgmLibraryTracks.length > 0) {
            const autoPick = pickSmartLibraryTrackForContext(bgmLibraryTracks, {
              visualPreset: activeBrand.visualPreset,
              motionTheme,
              narrationText: verified.normalized.narration,
              topic: topicInput || verified.normalized.title,
            });
            if (autoPick) {
              exportBgmMode = 'upload_bgm';
              exportBgmBlob = autoPick.track.blob;
            }
          } else if (bgmMode === 'upload_bgm' && selectedLibraryTrackId) {
            const pinned = bgmLibraryTracks.find((t) => t.id === selectedLibraryTrackId);
            if (pinned) {
              exportBgmBlob = pinned.blob;
            }
          }
        }

        // Pure 3D & Procedural Pipeline: 0 external AI image calls; strip any legacy external AI image URLs
        const exportStoryboard = {
          ...auditedStoryboard,
          scenes: (auditedStoryboard.scenes || []).map((sc) => {
            const next = { ...sc };
            if (
              next.imageUrl &&
              /pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(next.imageUrl)
            ) {
              delete next.imageUrl;
            }
            delete next.useAiImage;
            return next;
          }),
        };

        if (!isMountedRef.current || controller.signal.aborted) return;

        const audioSourceLabel =
          audioPrefs.mode === 'free_hindi_voice'
            ? 'Free Unlimited Hindi Voice'
            : audioPrefs.mode === 'gemini_voice'
              ? `Gemini TTS (${audioPrefs.geminiVoice})`
              : audioPrefs.mode === 'elevenlabs'
                ? 'ElevenLabs'
                : audioPrefs.mode === 'upload_audio'
                  ? 'Uploaded Audio'
                  : exportBgmMode !== 'none'
                    ? 'Silent Voice + BGM'
                    : 'Silent Mode';

        trackEvent('video_generate_started', {
          studio: 'creator_render_studio',
          aspect_ratio: activeRatio,
          fps: activeFps,
          resolution: activeRes,
          shots: exportStoryboard.scenes?.length ?? 0,
        });
        let exportVoiceFallbackMsg: string | null = null;
        const result = await exportBrowserNativeMp4({
          storyboard: exportStoryboard,
          brand: activeBrand,
          theme: motionTheme,
          aspectRatio: activeRatio,
          resolution: activeRes,
          fps: activeFps,
          customWidth: activePreset?.mode === 'mp4' ? activePreset.width : undefined,
          customHeight: activePreset?.mode === 'mp4' ? activePreset.height : undefined,
          customBitrateBps:
            activePreset?.mode === 'mp4'
              ? Math.round(activePreset.bitrateMbps * 1_000_000)
              : undefined,
          audioBlob: audioBlobToMux,
          autoSynthesizeVoice: audioPrefs.mode !== 'silent',
          voiceMode:
            (exportStoryboard.audio as { voiceMode?: string } | undefined)?.voiceMode ||
            audioPrefs.freeHindiVoice ||
            'hi_madhur_male',
          allowOfflineVocalFallback: true,
          onVoiceStatus: (voiceStatus) => {
            if (!isMountedRef.current) return;
            if (voiceStatus.state === 'failed' || voiceStatus.state === 'fallback') {
              exportVoiceFallbackMsg = voiceStatus.badge;
              setAudioActionError(
                voiceStatus.state === 'fallback'
                  ? `⚠️ Free Voice Fallback: ${voiceStatus.badge}`
                  : voiceStatus.badge,
              );
            } else if (voiceStatus.state === 'ready') {
              setAudioActionNotice(voiceStatus.badge);
            }
          },
          requireVoiceAudio:
            audioPrefs.mode !== 'silent' &&
            blueprintHasSpokenLines &&
            !isEffectiveOffline &&
            (typeof navigator === 'undefined' || navigator.onLine !== false),
          audioSourceLabel,
          shotAudioDurationsSec: shotDurationsToLock,
          shotTurnTimingsSec: shotTurnTimingsToLock,
          bgmMode: exportBgmMode,
          bgmBlob: exportBgmBlob,
          enableAutoSfx,
          enableOutro,
          tickerText,
          enableLowerThird,
          styleVariant: styleLockState.activeVariant,
          visualStyleMode,
          enable3dCharacter,
          rich2dSceneEngineEnabled,
          renderMode: volumetricRenderMode,
          activeVisualSkill,
          customGraphics,
          backgroundImageUrl,
          previewCanvas: previewCanvasRef.current,
          exportFullRes3d,
          signal: controller.signal,
          onProgress: (info) => {
            if (!isMountedRef.current) return;
            setExportProgress((prev) =>
              prev.state === 'rendering' &&
              prev.percent === info.percent &&
              prev.message === info.message
                ? prev
                : {
                    state: 'rendering',
                    percent: info.percent,
                    frameIndex: info.frameIndex,
                    totalFrames: info.totalFrames,
                    message: info.message,
                  },
            );
          },
        });

        if (!isMountedRef.current) return;
        trackEvent('video_generate_completed', {
          studio: 'creator_render_studio',
          aspect_ratio: activeRatio,
          fps: result.fps,
          extension: result.extension,
          duration_sec: Math.round(result.durationSec),
        });
        setExportResult(result);
        const audioWarning = [result.audioDiagnostic, exportVoiceFallbackMsg]
          .filter((part): part is string => Boolean(part && part.trim()))
          .filter((part, idx, arr) => arr.indexOf(part) === idx)
          .join(' — ');
        if (audioWarning) {
          console.warn('[CreatorRenderStudio] Export audio warning:', audioWarning);
          setAudioActionError(
            result.audioDiagnostic
              ? audioWarning
              : `⚠️ Free Voice Fallback: ${audioWarning}`,
          );
        }
        setExportProgress({
          state: 'done',
          percent: 100,
          frameIndex: Math.round(result.durationSec * result.fps),
          totalFrames: Math.round(result.durationSec * result.fps),
          message: `Exported ${(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB ${result.extension.toUpperCase()} (${result.width}×${result.height} @ ${result.fps}fps) directly in browser!${audioWarning ? ` — ⚠️ ${audioWarning}` : ''}`,
        });
        void saveActiveSessionRenderedMp4(activeSessionId, result.blob);
        void persistCurrentProjectToHistory({
          overrideStoryboard: exportStoryboard,
          overrideBrand: activeBrand,
          renderedResult: result,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (isMountedRef.current) {
            setExportProgress({
              state: 'idle',
              percent: 0,
              frameIndex: 0,
              totalFrames: 0,
              message: 'Export cancelled. Ready to render again.',
            });
          }
          return;
        }
        if (!isMountedRef.current) return;
        const msg = err instanceof Error ? err.message : 'Browser MP4 export failed.';
        setExportProgress({
          state: 'error',
          percent: 0,
          frameIndex: 0,
          totalFrames: 0,
          message: msg,
        });
      } finally {
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
        }
      }
    },
    [
      aspectRatio,
      audioPrefs.geminiVoice,
      audioPrefs.mode,
      autoFixSanitizeJson,
      backgroundImageUrl,
      bgmBlob,
      bgmLibraryTracks,
      bgmMode,
      brand,
      cancelActiveExport,
      enableAutoSfx,
      enableLowerThird,
      enableOutro,
      fps,
      generatedAudio,
      handleGenerateElevenLabsVoice,
      handleGenerateFreeHindiVoice,
      handleGenerateGeminiVoice,
      isEffectiveOffline,
      isGeneratedAudioFresh,
      jsonText,
      motionTheme,
      visualStyleMode,
      resolution,
      selectedLibraryTrackId,
      smartAutoSelectBgm,
      styleLockState.activeVariant,
      activeSessionId,
      apiKeys,
      onKeyHealthUpdate,
      persistCurrentProjectToHistory,
      tickerText,
      topicInput,
      uploadedAudio,
      volumetricRenderMode,
    ],
  );

  // ---------- Style Consistency, Auto-Rotate Variant & Viral Format Lock Handlers ----------

  const handleToggleStyleLock = () => {
    setStyleLockState((prev) => ({
      ...prev,
      locked: !prev.locked,
      lockedTemplateId: prev.locked ? null : prev.lockedTemplateId,
      lockedTemplateName: prev.locked ? null : prev.lockedTemplateName,
    }));
  };

  const handleRotateStyleVariant = () => {
    setStyleLockState((prev) => {
      if (prev.locked) return prev;
      return {
        ...prev,
        activeVariant: rotateToNextVideoStyleVariant(prev.activeVariant, brand.visualPreset),
      };
    });
  };

  const handleChangeStyleVariant = (patch: Partial<VideoStyleVariant>) => {
    setStyleLockState((prev) => ({
      ...prev,
      activeVariant: { ...prev.activeVariant, ...patch },
      lockedTemplateId: null,
      lockedTemplateName: null,
    }));
  };

  const handleSaveViralTemplate = (templateName: string) => {
    const primaryLayout = jsonReport.normalized.scenes[0]?.layoutMode || 'standard_emblem';
    const { templates, created } = saveViralFormatTemplate({
      name: templateName,
      theme: motionTheme,
      paletteId: styleLockState.activeVariant.paletteId,
      transitionFamily: styleLockState.activeVariant.transitionFamily,
      framingVariant: styleLockState.activeVariant.framingVariant,
      artStyleSeed: styleLockState.activeVariant.artStyleSeed,
      aspectRatio,
      defaultLayoutMode: primaryLayout,
      bgmMode,
      enableOutro,
      enableLowerThird,
      enableAutoSfx,
    });
    setViralTemplates(templates);
    setStyleLockState((prev) => ({
      ...prev,
      locked: true,
      lockedTemplateId: created.id,
      lockedTemplateName: created.name,
    }));
  };

  const handleApplyViralTemplate = (tpl: ViralFormatTemplate) => {
    setMotionTheme(tpl.theme);
    handleSelectAspectRatio(tpl.aspectRatio);
    setBgmMode(tpl.bgmMode);
    setEnableOutro(tpl.enableOutro);
    setEnableLowerThird(tpl.enableLowerThird);
    setEnableAutoSfx(tpl.enableAutoSfx);
    setStyleLockState({
      locked: true,
      activeVariant: {
        paletteId: tpl.paletteId,
        transitionFamily: tpl.transitionFamily,
        framingVariant: tpl.framingVariant,
        artStyleSeed: tpl.artStyleSeed,
      },
      lockedTemplateId: tpl.id,
      lockedTemplateName: tpl.name,
    });
  };

  const handleDeleteViralTemplate = (templateId: string) => {
    const next = deleteViralFormatTemplate(templateId);
    setViralTemplates(next);
    setStyleLockState((prev) =>
      prev.lockedTemplateId === templateId
        ? { ...prev, lockedTemplateId: null, lockedTemplateName: null }
        : prev,
    );
  };

  // ---------- Pro Studio Drawer Handlers (Panchang Insert, Drafts, Vault, Batch Video Factory) ----------

  const handleInsertStoryboardShot = (shot: StoryboardSceneItem) => {
    const nextScenes = [shot, ...jsonReport.normalized.scenes];
    const joinedNarration = nextScenes
      .map((s) => stripSsmlBreakTags(s.narration || s.caption))
      .filter(Boolean)
      .join(' ');
    const joinedSsml = nextScenes
      .map((s) => s.elevenlabs_script || s.narration)
      .filter(Boolean)
      .join(' <break time="0.5s" /> ');
    const updatedDoc: NormalizedStoryboardDoc = {
      ...jsonReport.normalized,
      narration: joinedNarration,
      elevenlabs_script: joinedSsml,
      scenes: nextScenes,
    };
    setJsonText(JSON.stringify(updatedDoc, null, 2));
    setElevenLabsSsmlScript(joinedSsml);
    setStoryboardNotice(`Inserted Shot #1 ("${shot.kicker}") into storyboard.`);
  };

  const handleLoadProjectDraft = (draft: StudioProjectDraft) => {
    setTopicInput(draft.topic);
    setJsonText(draft.storyboardJson);
    setElevenLabsSsmlScript(draft.narration);
    setAspectRatio(draft.aspectRatio);
    setMotionTheme(draft.motionTheme);
    setBgmMode(draft.bgmMode);
    setEnableOutro(draft.enableOutro);
    setEnableAutoSfx(draft.enableAutoSfx);
    setTickerText(draft.tickerText);
    setEnableLowerThird(draft.enableLowerThird);
    setStoryboardNotice(`Loaded draft "${draft.name}".`);
  };

  const handleVaultRestored = () => {
    const nextBrand = loadSavedBrandProfile();
    const nextAudio = loadSavedAudioPrefs();
    const nextOut = loadSavedRenderOutputPrefs();
    setBrand(nextBrand);
    setAudioPrefs(nextAudio);
    setAspectRatio(nextOut.aspectRatio);
    setAspectRatioLocked(nextOut.aspectRatioLocked);
    setResolution(
      nextOut.resolution === '480p' || nextOut.resolution === '720p'
        ? nextOut.resolution
        : '1080p',
    );
    setFps(nextOut.fps);
    setStyleLockState(loadVideoStyleLockState(nextBrand.visualPreset));
    setViralTemplates(loadViralFormatTemplates());
    setStoryboardNotice('Studio Backup Vault restored successfully (including Viral Format Templates).');
  };

  const handleCancelBatchQueue = () => {
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
  };

  const handleStartBatchQueue = async (topics: string[]) => {
    if (batchStatus.running || topics.length === 0) return;
    const controller = new AbortController();
    batchAbortRef.current = controller;

    let completed = 0;
    let activeBatchVariant: VideoStyleVariant = styleLockState.activeVariant;
    setBatchStatus({
      running: true,
      currentIndex: 0,
      total: topics.length,
      currentTopic: topics[0],
      percent: 4,
      message: `Starting Batch Factory (${topics.length} videos · ${styleLockState.locked ? 'Locked Viral Format' : 'Auto-Rotate Variant'})...`,
      completedCount: 0,
    });

    try {
      for (let i = 0; i < topics.length; i++) {
        if (controller.signal.aborted) throw new DOMException('Batch stopped', 'AbortError');
        if (i > 0 && !styleLockState.locked) {
          activeBatchVariant = rotateToNextVideoStyleVariant(
            activeBatchVariant,
            brand.visualPreset,
          );
        }
        const currentTopic = topics[i];
        const basePct = Math.round((i / topics.length) * 100);

        setBatchStatus({
          running: true,
          currentIndex: i,
          total: topics.length,
          currentTopic,
          percent: Math.max(4, basePct),
          message: `[${i + 1}/${topics.length}] Generating script for "${currentTopic.slice(0, 38)}"...`,
          completedCount: completed,
        });

        let doc: NormalizedStoryboardDoc;
        const presetMeta = getVisualPresetById(brand.visualPreset);
        const isVedic = brand.visualPreset === 'vedic_astrology';
        try {
          const langMeta = SCRIPT_LANGUAGE_OPTIONS.find((l) => l.id === brand.language);
          const batchPrompt = [
            `Topic: ${currentTopic}`,
            `Brand Name: ${brand.brandName || 'My Creator Studio'}`,
            `Language/Script: ${langMeta?.label || brand.language}`,
            `Tone: ${resolveEffectiveToneLabel(brand)}`,
            `Video Format / Preset: ${presetMeta.name}`,
            `Target Aspect Ratio: ${aspectRatio}`,
          ].join('\n');

          const gen = await generateVideoStoryboardWithFallback(
            batchPrompt,
            apiKeys,
            onKeyHealthUpdate,
            { lengthMode: scriptLength, visualPreset: brand.visualPreset },
          );
          const defaultShotDur =
            scriptLength === 'long_3m' ? 4.5 : scriptLength === 'short_30s' ? 3.8 : 4.0;
          const rawBatchScenes = gen.scenes.map((s, idx) => {
            const cleanCap = stripSsmlBreakTags(s.subtitle || s.title);
            const cleanNarr = stripSsmlBreakTags(s.narration || cleanCap);
            const cleanKicker = stripSsmlBreakTags(s.kicker || s.title);
            const durSec = s.durationSec || defaultShotDur;
            return {
              scene_type: s.scene_type,
              camera_move: s.camera_move,
              duration_sec: durSec,
              kicker: cleanKicker,
              title: cleanKicker,
              caption: cleanCap,
              narration: cleanNarr,
              elevenlabs_script: (s.elevenlabs_script || '').trim() || cleanNarr,
              visual: s.scene_type || s.imagePrompt || '',
              durationSec: durSec,
              houses: isVedic && Array.isArray(s.houses) ? s.houses : [],
              accent_keyword: isVedic
                ? s.accent_keyword
                : s.accent_keyword === 'wealth'
                  ? 'wealth'
                  : 'budh',
              slices: idx === 0 ? presetMeta.defaultSlices.map((sl) => ({ ...sl })) : [],
              ...(s.speaker ? { speaker: s.speaker } : {}),
              ...(s.speakerCharacterId ? { speakerCharacterId: s.speakerCharacterId } : {}),
              ...(s.blueprint
                ? {
                    customAnim: {
                      mode: 'blueprint_2d' as const,
                      blueprintShot: s.blueprint,
                    },
                  }
                : {}),
            };
          });
          const diverse = enforceDiverseSceneVisuals(
            rawBatchScenes,
            currentTopic,
            brand.visualPreset,
          );
          const budgeted = enforceDurationAndWordBudget(diverse, scriptLength);
          const joinedNar = budgeted.map((s) => s.narration).filter(Boolean).join(' ').trim();
          const joinedSsml = budgeted
            .map((s) => s.elevenlabs_script || s.narration)
            .filter(Boolean)
            .join(' ')
            .trim();
          const baseDoc = createStarterStoryboard(brand, currentTopic);
          doc = {
            ...baseDoc,
            title: currentTopic,
            narration: joinedNar || baseDoc.narration,
            elevenlabs_script: joinedSsml || joinedNar || baseDoc.elevenlabs_script,
            scenes: budgeted,
          };
        } catch {
          const fallbackDoc = createStarterStoryboard(brand, currentTopic);
          doc = buildAutoSyncedStoryboardFromNarration({
            narration: `${currentTopic}। इस विषय के सबसे महत्वपूर्ण संकेत और सही मार्गदर्शन यहाँ विस्तार से समझें।`,
            audioDurationSec: scriptLength === 'short_30s' ? 30 : 45,
            brand,
            topicHint: currentTopic,
            existingDoc: fallbackDoc,
          });
          doc = { ...doc, title: currentTopic };
        }

        if (controller.signal.aborted) throw new DOMException('Batch stopped', 'AbortError');

        // Optional Per-Shot Synced Voiceover (Free Unlimited Hindi Neural Voice OR Gemini)
        let batchAudioBlob: Blob | null = null;
        let batchShotDurations: number[] | undefined;
        let batchShotTurnTimings: ShotDialogueTurnTiming[][] | undefined;
        if (audioPrefs.mode === 'free_hindi_voice') {
          setBatchStatus((prev) => ({
            ...prev,
            message: `[${i + 1}/${topics.length}] Synthesizing Free Unlimited Hindi Neural Voice...`,
          }));
          try {
            const shotTexts = doc.scenes.map((s) =>
              sanitizeScriptForTts(s.narration || s.caption || ''),
            );
            const shotVoiceSpecs = buildStoryboardVoiceSpecs(doc);
            const shotHoldEndSecs = doc.scenes.map((s) =>
              Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
            );
            const freeRes = await generateFreeUnlimitedHindiVoice({
              text: buildProsodyNarrationForVoice(doc),
              shotTexts,
              shotVoiceSpecs,
              shotHoldEndSecs,
              voiceId: audioPrefs.freeHindiVoice || 'hi_madhur_male',
              apiKeys,
              signal: controller.signal,
            });
            batchAudioBlob = freeRes.blob;
            if (freeRes.shotAudioDurationsSec.length === doc.scenes.length) {
              batchShotDurations = freeRes.shotAudioDurationsSec;
            }
            if (freeRes.shotTurnTimingsSec && freeRes.shotTurnTimingsSec.length === doc.scenes.length) {
              batchShotTurnTimings = freeRes.shotTurnTimingsSec;
            }
          } catch {
            batchAudioBlob = null;
            batchShotDurations = undefined;
            batchShotTurnTimings = undefined;
          }
        } else if (audioPrefs.mode === 'gemini_voice' && activeGeminiKeys.length > 0) {
          setBatchStatus((prev) => ({
            ...prev,
            message: `[${i + 1}/${topics.length}] Synthesizing per-shot Gemini Voice...`,
          }));
          try {
            const shotTexts = doc.scenes.map((s) =>
              sanitizeScriptForTts(s.narration || s.caption || ''),
            );
            const shotVoiceSpecs = buildStoryboardVoiceSpecs(doc);
            const shotHoldEndSecs = doc.scenes.map((s) =>
              Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
            );
            const batchHasTurns = shotVoiceSpecs.some(
              (s) => Array.isArray(s.dialogueTurns) && s.dialogueTurns.length > 0,
            );
            if (shotTexts.length > 1 || batchHasTurns) {
              const tts = await generatePerShotVoiceoverWithFallback({
                shotTexts,
                shotVoiceSpecs,
                shotHoldEndSecs,
                preferMode: 'gemini',
                apiKeys,
                elevenLabsKeys: [],
                elevenVoiceId: '',
                elevenVoiceName: '',
                elevenModelId: 'eleven_multilingual_v2',
                geminiVoice: audioPrefs.geminiVoice,
                geminiStylePrompt:
                  audioPrefs.geminiStylePrompt.trim() || buildDirectorStylePrompt(brand),
                freeVoiceId: 'nova',
                onKeyHealthUpdate,
                signal: controller.signal,
              });
              batchAudioBlob = tts.blob;
              if (tts.shotAudioDurationsSec.length === doc.scenes.length) {
                batchShotDurations = tts.shotAudioDurationsSec;
              }
              if (tts.shotTurnTimingsSec && tts.shotTurnTimingsSec.length === doc.scenes.length) {
                batchShotTurnTimings = tts.shotTurnTimingsSec;
              }
            } else {
              const tts = await generateVoiceoverWithFallback({
                text: doc.narration,
                preferMode: 'gemini',
                apiKeys,
                elevenLabsKeys: [],
                elevenVoiceId: '',
                elevenVoiceName: '',
                elevenModelId: 'eleven_multilingual_v2',
                geminiVoice: audioPrefs.geminiVoice,
                geminiStylePrompt:
                  audioPrefs.geminiStylePrompt.trim() || buildDirectorStylePrompt(brand),
                freeVoiceId: 'nova',
                onKeyHealthUpdate,
                signal: controller.signal,
              });
              batchAudioBlob = tts.blob;
            }
          } catch {
            batchAudioBlob = null;
            batchShotDurations = undefined;
            batchShotTurnTimings = undefined;
          }
        }

        if (controller.signal.aborted) throw new DOMException('Batch stopped', 'AbortError');

        // Per-video Smart Auto-Select BGM resolution for Batch Factory
        const batchDocDisablesBgm =
          doc.audio?.bgmEnabled === false || doc.audio?.bgmMode === 'none';
        let batchBgmMode: BgmMode = batchDocDisablesBgm ? 'none' : bgmMode;
        let batchBgmBlob: Blob | null = batchDocDisablesBgm ? null : bgmBlob;
        if (batchBgmMode !== 'none') {
          if (smartAutoSelectBgm && bgmLibraryTracks.length > 0) {
            const autoPick = pickSmartLibraryTrackForContext(bgmLibraryTracks, {
              visualPreset: brand.visualPreset,
              motionTheme,
              narrationText: doc.narration,
              topic: currentTopic,
              seedIndex: i,
            });
            if (autoPick) {
              batchBgmMode = 'upload_bgm';
              batchBgmBlob = autoPick.track.blob;
            }
          } else if (bgmMode === 'upload_bgm' && selectedLibraryTrackId) {
            const pinned = bgmLibraryTracks.find((t) => t.id === selectedLibraryTrackId);
            if (pinned) {
              batchBgmBlob = pinned.blob;
            }
          }
        }

        const result = await exportBrowserNativeMp4({
          storyboard: doc,
          brand,
          theme: motionTheme,
          aspectRatio,
          resolution,
          fps,
          audioBlob: batchAudioBlob,
          autoSynthesizeVoice: audioPrefs.mode !== 'silent',
          allowOfflineVocalFallback: true,
          voiceMode:
            (doc.audio as { voiceMode?: string } | undefined)?.voiceMode ||
            audioPrefs.freeHindiVoice ||
            'hi_madhur_male',
          requireVoiceAudio: Boolean(batchAudioBlob),
          audioSourceLabel:
            audioPrefs.mode === 'free_hindi_voice' && batchAudioBlob
              ? 'Free Unlimited Hindi Voice'
              : audioPrefs.mode === 'gemini_voice' && batchAudioBlob
                ? `Gemini TTS (${audioPrefs.geminiVoice})`
                : audioPrefs.mode === 'elevenlabs' && batchAudioBlob
                  ? 'ElevenLabs'
                  : batchAudioBlob
                    ? 'Uploaded Audio'
                    : 'Free Unlimited Hindi Voice',
          shotAudioDurationsSec: batchShotDurations,
          shotTurnTimingsSec: batchShotTurnTimings,
          bgmMode: batchBgmMode,
          bgmBlob: batchBgmBlob,
          enableAutoSfx,
          enableOutro,
          tickerText,
          enableLowerThird,
          styleVariant: activeBatchVariant,
          visualStyleMode,
          enable3dCharacter,
          rich2dSceneEngineEnabled,
          renderMode: volumetricRenderMode,
          activeVisualSkill,
          customGraphics,
          backgroundImageUrl,
          previewCanvas: previewCanvasRef.current,
          exportFullRes3d,
          signal: controller.signal,
          onProgress: (info) => {
            const overallPct = Math.round(((i + info.percent / 100) / topics.length) * 100);
            setBatchStatus({
              running: true,
              currentIndex: i,
              total: topics.length,
              currentTopic,
              percent: Math.min(99, overallPct),
              message: `[${i + 1}/${topics.length}] ${info.message}`,
              completedCount: completed,
            });
          },
        });

        // Auto-download rendered MP4 & immediately release Blob URL memory
        const slug =
          currentTopic
            .toLowerCase()
            .replace(/[^a-z0-9\u0900-\u097f]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 32) || `video-${i + 1}`;
        if (result.blob && result.blob.size > 0) {
          const url = URL.createObjectURL(result.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `batch-${i + 1}-${slug}-${result.width}x${result.height}.${result.extension}`;
          document.body.appendChild(a);
          try {
            a.click();
          } finally {
            if (a.parentNode) a.parentNode.removeChild(a);
            // Keep Blob URL alive long enough for large 1080x1920@60fps downloads on mobile/slow storage
            window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
          }
        }

        completed += 1;

        // 2-second memory cooldown between sequential videos on mobile browsers
        if (i < topics.length - 1 && !controller.signal.aborted) {
          setBatchStatus({
            running: true,
            currentIndex: i,
            total: topics.length,
            currentTopic,
            percent: Math.round((completed / topics.length) * 100),
            message: `Downloaded #${i + 1}! Cooling down RAM for 2s before video #${i + 2}...`,
            completedCount: completed,
          });
          await new Promise<void>((r) => window.setTimeout(r, 2000));
        }
      }

      if (isMountedRef.current) {
        setBatchStatus({
          running: false,
          currentIndex: topics.length - 1,
          total: topics.length,
          currentTopic: '',
          percent: 100,
          message: `Batch Factory complete! Exported & downloaded ${completed}/${topics.length} MP4 videos.`,
          completedCount: completed,
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        const cancelled = err instanceof DOMException && err.name === 'AbortError';
        setBatchStatus({
          running: false,
          currentIndex: completed,
          total: topics.length,
          currentTopic: '',
          percent: 0,
          message: cancelled
            ? `Batch stopped after ${completed}/${topics.length} completed video(s).`
            : `Batch paused after ${completed}/${topics.length}: ${err instanceof Error ? err.message : 'render error'}`,
          completedCount: completed,
        });
      }
    } finally {
      if (batchAbortRef.current === controller) {
        batchAbortRef.current = null;
      }
    }
  };

  const [exportingAudioWav, setExportingAudioWav] = useState(false);

  const handleDownloadMasterAudioWav = useCallback(async () => {
    if (exportingAudioWav) return;
    setExportingAudioWav(true);
    setAudioActionError(null);
    setAudioActionNotice('Mixing studio voiceover + BGM + SFX into 16-bit PCM WAV...');
    try {
      const verified = validateAndRepairStoryboardJson(jsonText, brand);
      let audioBlobToMix: Blob | null = null;
      let shotDurationsToMix: number[] | undefined;

      if (audioPrefs.mode === 'upload_audio' && uploadedAudio && uploadedAudio.sizeBytes > 0) {
        audioBlobToMix = uploadedAudio.blob;
        shotDurationsToMix = uploadedAudio.shotAudioDurationsSec;
      } else if (
        audioPrefs.mode !== 'silent' &&
        generatedAudio &&
        generatedAudio.sizeBytes > 0
      ) {
        audioBlobToMix = generatedAudio.blob;
        shotDurationsToMix = generatedAudio.shotAudioDurationsSec;
      } else if (audioPrefs.mode !== 'silent') {
        setAudioActionError(
          'No generated voiceover audio was attached yet — WAV export will contain BGM/SFX only. Generate Voice first to include narration.',
        );
      }

      const wavDocDisablesBgm =
        verified.normalized.audio?.bgmEnabled === false ||
        verified.normalized.audio?.bgmMode === 'none';
      let exportBgmMode: BgmMode = wavDocDisablesBgm ? 'none' : bgmMode;
      let exportBgmBlob: Blob | null = wavDocDisablesBgm ? null : bgmBlob;
      if (exportBgmMode !== 'none') {
        if (smartAutoSelectBgm && bgmLibraryTracks.length > 0) {
          const autoPick = pickSmartLibraryTrackForContext(bgmLibraryTracks, {
            visualPreset: brand.visualPreset,
            motionTheme,
            narrationText: verified.normalized.narration,
            topic: topicInput || verified.normalized.title,
          });
          if (autoPick) {
            exportBgmMode = 'upload_bgm';
            exportBgmBlob = autoPick.track.blob;
          }
        } else if (bgmMode === 'upload_bgm' && selectedLibraryTrackId) {
          const pinned = bgmLibraryTracks.find((t) => t.id === selectedLibraryTrackId);
          if (pinned) {
            exportBgmBlob = pinned.blob;
          }
        }
      }

      const wav = await exportMasterAudioWav({
        storyboard: verified.normalized,
        brand,
        audioBlob: audioBlobToMix,
        shotAudioDurationsSec: shotDurationsToMix,
        bgmMode: exportBgmMode,
        bgmBlob: exportBgmBlob,
        enableAutoSfx,
        enableOutro,
      });

      const slug =
        (verified.normalized.title || brand.brandName || 'omniflow-audio')
          .toLowerCase()
          .replace(/[^a-z0-9\u0900-\u097f]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 36) || 'omniflow-audio';

      const url = URL.createObjectURL(wav.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-master-audio.wav`;
      document.body.appendChild(a);
      try {
        a.click();
      } finally {
        if (a.parentNode) a.parentNode.removeChild(a);
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

      setAudioActionNotice(
        `Downloaded ${slug}-master-audio.wav (${(wav.sizeBytes / (1024 * 1024)).toFixed(2)} MB · ${wav.durationSec.toFixed(1)}s · 16-bit PCM WAV).`,
      );
    } catch (err) {
      setAudioActionError(
        err instanceof Error ? err.message : 'Failed to export Master Audio (.wav).',
      );
    } finally {
      if (isMountedRef.current) {
        setExportingAudioWav(false);
      }
    }
  }, [
    audioPrefs.mode,
    bgmBlob,
    bgmLibraryTracks,
    bgmMode,
    brand,
    enableAutoSfx,
    enableOutro,
    exportingAudioWav,
    generatedAudio,
    jsonText,
    motionTheme,
    selectedLibraryTrackId,
    smartAutoSelectBgm,
    topicInput,
    uploadedAudio,
  ]);

  const handleStartRender = async (
    resolutionOverride?: BrowserExportResolution,
    fpsOverride?: BrowserExportFps,
    customPreset?: CustomExportPreset,
  ) => {
    if (customPreset?.mode === 'audio_wav') {
      await handleDownloadMasterAudioWav();
      return;
    }
    if (!audioSafety.canRender) return;
    if (resolutionOverride && resolutionOverride !== resolution) {
      setResolution(resolutionOverride);
      saveRenderOutputPrefs({
        aspectRatio,
        resolution: resolutionOverride,
        fps: fpsOverride ?? fps,
        aspectRatioLocked,
      });
    }
    if (fpsOverride && fpsOverride !== fps) {
      setFps(fpsOverride);
      saveRenderOutputPrefs({
        aspectRatio,
        resolution: resolutionOverride ?? resolution,
        fps: fpsOverride,
        aspectRatioLocked,
      });
    }
    await runBrowserMp4Export({
      resolution: resolutionOverride ?? resolution,
      fps: fpsOverride ?? fps,
      customPreset,
    });
  };

  // Upgrade 1: Strictly preserve active Brand Preset, Logo, CTA, Visual Theme, Motion Theme & Language
  // whenever the user already has a Brand Profile active — only auto-detect if no brand is active.
  const applyAutoSetupConfig = useCallback(
    (
      config: Mp4DirectorAutoConfig,
      sourceLabel: string,
      options?: { preserveActiveBrand?: boolean },
    ): {
      nextBrand: CreatorBrandProfile;
      nextStoryboard: NormalizedStoryboardDoc;
      nextAspectRatio: RenderAspectRatio;
    } => {
      const preservedLogo = brand.logoUrl || loadSavedBrandProfile().logoUrl || '';
      const hasCustomActiveBrand = !isDefaultGenericBrand(brand);
      const isRecognizedIncomingBrand =
        config.brandPresetId === 'pandit_ji_online' ||
        (Boolean(config.brandName?.trim()) &&
          config.brandName.trim().toLowerCase() !== 'my creator studio' &&
          config.brandName.trim().toLowerCase() !== brand.brandName.trim().toLowerCase());
      const shouldLockBrand =
        options?.preserveActiveBrand !== false &&
        hasCustomActiveBrand &&
        !isRecognizedIncomingBrand;

      const nextBrand: CreatorBrandProfile = shouldLockBrand
        ? {
            ...brand,
            logoUrl: preservedLogo,
            language: config.language || brand.language,
          }
        : {
            brandName: config.brandName,
            logoUrl: preservedLogo,
            websiteCta: config.websiteCta,
            language: config.language,
            visualPreset: config.visualPreset,
            tone: config.tone,
            customTone: config.customTone || '',
          };

      const repaired = validateAndRepairStoryboardJson(config.storyboardJson, nextBrand);
      const diverseScenes = enforceDiverseSceneVisuals(
        repaired.normalized.scenes,
        config.topic,
        nextBrand.visualPreset,
      );
      const budgetedScenes = enforceDurationAndWordBudget(diverseScenes, config.scriptLength);
      const nextStoryboard: NormalizedStoryboardDoc = {
        ...repaired.normalized,
        language: nextBrand.language,
        preset: nextBrand.visualPreset,
        brand: {
          ...repaired.normalized.brand,
          name: nextBrand.brandName,
          logoUrl: preservedLogo,
          cta: nextBrand.websiteCta,
        },
        scenes: budgetedScenes,
      };
      nextStoryboard.narration =
        nextStoryboard.scenes.map((s) => s.narration).filter(Boolean).join(' ').trim() ||
        nextStoryboard.narration;
      nextStoryboard.elevenlabs_script =
        nextStoryboard.scenes.map((s) => s.elevenlabs_script).filter(Boolean).join(' ').trim() ||
        nextStoryboard.elevenlabs_script;

      const nextStylePrompt = shouldLockBrand
        ? buildDirectorStylePrompt(nextBrand)
        : config.directorStylePrompt.trim() || buildDirectorStylePrompt(nextBrand);

      // Only auto-switch browser motion theme if no active brand profile was locked
      const incomingTemplateId = nextStoryboard.scenes[0]?.customAnim?.sceneTemplateId;
      if (incomingTemplateId === 'anime_dramatic_2d') {
        setMotionTheme('anime-dramatic');
      } else if (!shouldLockBrand) {
        if (config.visualPreset === 'vedic_astrology' || config.visualPreset === 'storytelling') {
          setMotionTheme('paper-atlas');
        } else if (
          config.visualPreset === 'educational' ||
          config.visualPreset === 'motivation' ||
          config.visualPreset === 'general_shorts'
        ) {
          setMotionTheme('stick-story');
        } else {
          setMotionTheme('inside-out');
        }
      }

      setBrand(nextBrand);
      saveBrandProfile(nextBrand);
      setTopicInput(config.topic);
      setScriptLength(config.scriptLength);
      setAspectRatio(config.aspectRatio);
      saveRenderOutputPrefs({ aspectRatio: config.aspectRatio, resolution });
      if (
        config.recommendedBgmMode &&
        bgmMode !== 'none' &&
        !(bgmMode === 'upload_bgm' && bgmBlob)
      ) {
        const nextRecBgm = config.recommendedBgmMode as BgmMode;
        setBgmMode(nextRecBgm);
        savePersistedBgmMode(nextRecBgm);
      }
      const detectedPersona = config.voicePersona
        ? {
            voicePersona: config.voicePersona as FreeHindiVoiceId,
            voicePersonaLabel: config.voicePersonaLabel || '',
          }
        : detectVoicePersonaFromScript(
            config.elevenlabsScript || nextStoryboard.elevenlabs_script || nextStoryboard.narration,
          );
      const sessionLockedVoice = userLockedVoiceInSessionRef.current;
      const shouldPreserveLockedMale =
        Boolean(sessionLockedVoice && isExplicitMaleFreeVoiceId(sessionLockedVoice)) ||
        (isExplicitMaleFreeVoiceId(audioPrefs.freeHindiVoice) &&
          audioPrefs.freeHindiVoice !== 'hi_madhur_male');
      const resolvedSetupVoice = shouldPreserveLockedMale
        ? sessionLockedVoice || audioPrefs.freeHindiVoice || 'hi_madhur_male'
        : detectedPersona.voicePersona;
      const nextPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: audioPrefs.mode === 'upload_audio' ? audioPrefs.mode : 'free_hindi_voice',
        freeHindiVoice: resolvedSetupVoice,
        geminiStylePrompt: nextStylePrompt,
      };
      setAudioPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);
      const styledStoryboardBase = applyCinemaStyleToStoryboard({
        storyboard: nextStoryboard,
        globalStyleId: cinemaStyleSel.activeStyleId,
        topicHint: config.topic,
        preserveShotOverrides: true,
      });
      const blueprintDisablesBgm =
        styledStoryboardBase.audio?.bgmEnabled === false ||
        styledStoryboardBase.audio?.bgmMode === 'none' ||
        bgmMode === 'none';
      const styledStoryboard: NormalizedStoryboardDoc = {
        ...styledStoryboardBase,
        audio: {
          ...(styledStoryboardBase.audio || { bgmEnabled: !blueprintDisablesBgm }),
          ...(blueprintDisablesBgm ? { bgmEnabled: false, bgmMode: 'none' } : {}),
          voiceMode: resolvedSetupVoice,
        },
      };

      setJsonText(JSON.stringify(styledStoryboard, null, 2));
      setElevenLabsSsmlScript(styledStoryboard.elevenlabs_script);
      const totalWords = styledStoryboard.narration.split(/\s+/).filter(Boolean).length;
      setStoryboardNotice(
        `Applied ${sourceLabel}: ${config.formatLabel} · ${config.scriptLengthLabel} · ${styledStoryboard.scenes.length} shots (~${totalWords} words)${detectedPersona.voicePersonaLabel ? ` · ${detectedPersona.voicePersonaLabel}` : ''}.`,
      );

      return { nextBrand, nextStoryboard: styledStoryboard, nextAspectRatio: config.aspectRatio };
    },
    [audioPrefs, brand, resolution, bgmMode, bgmBlob, cinemaStyleSel.activeStyleId],
  );

  // Sync cinemaStyleSel if changed from another panel/modal
  useEffect(() => {
    const syncStyle = () => setCinemaStyleSel(loadCinemaStyleSelection());
    window.addEventListener(CINEMA_STYLES_CHANGED_EVENT, syncStyle);
    return () => {
      window.removeEventListener(CINEMA_STYLES_CHANGED_EVENT, syncStyle);
      simpleAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setBlueprint2dContractTier(studioUiMode);
  }, [studioUiMode]);

  const handleToggleStudioUiMode = useCallback((mode: StudioUiMode) => {
    setStudioUiMode(mode);
    setBlueprint2dContractTier(mode);
    saveStudioUiMode(mode);
  }, []);

  // Global Visual Style Switch: instantly re-themes all custom Canvas shots WITHOUT regenerating voiceover or captions!
  const handleSelectGlobalCinemaStyle = useCallback(
    (styleId: string) => {
      const nextSel: CinemaStyleSelectionState = {
        activeStyleId: styleId,
        isLocked: cinemaStyleSel.isLocked,
      };
      setCinemaStyleSel(nextSel);
      saveCinemaStyleSelection(nextSel);

      const mappedPreset = mapCinemaStyleIdToVisualPreset(styleId);
      const effectivePreset: VisualPresetId = mappedPreset || brand.visualPreset;
      if (mappedPreset && mappedPreset !== brand.visualPreset) {
        setBrand((prev) => ({ ...prev, visualPreset: mappedPreset }));
      }

      if (jsonReport.syntaxError) {
        const warn =
          '⚠️ Saved visual style preference, but skipped re-theming JSON because your BYOK JSON currently has a syntax error. Fix or repair JSON first.';
        setStyleRethemeNotice(warn);
        setStoryboardNotice(warn);
        return;
      }

      const selectedStyleObj = getCinemaStyleById(styleId);
      let nextAnimCfg: StyleAnimationConfigBlock | null = null;
      if (selectedStyleObj && !selectedStyleObj.isBuiltIn) {
        const parsedCustom = parseCustomArtDirectionNote(
          selectedStyleObj.artDirectionNote,
          selectedStyleObj.atmosphere,
          selectedStyleObj.cameraMotion,
        );
        const resolvedPill = selectedStyleObj.captionPillStyle || parsedCustom.captionPillStyle;
        if (resolvedPill) {
          setBrandCaptionPillStyle(resolvedPill);
        }
        if (typeof selectedStyleObj.glowIntensity === 'number') {
          setBrandGlowIntensity(selectedStyleObj.glowIntensity);
        }
        if (
          selectedStyleObj.defaultLayout ||
          selectedStyleObj.defaultMotionDirection ||
          (selectedStyleObj.sceneDirectives && selectedStyleObj.sceneDirectives.length > 0)
        ) {
          nextAnimCfg = {
            defaultLayout: selectedStyleObj.defaultLayout || 'auto',
            defaultMotionDirection: selectedStyleObj.defaultMotionDirection || 'auto',
            sceneDirectives: selectedStyleObj.sceneDirectives || [],
          };
        }
      }
      setActiveJsonAnimConfig(nextAnimCfg);

      const currentDoc = jsonReport.normalized;
      if (currentDoc.scenes && currentDoc.scenes.length > 0) {
        let docWithPreset: NormalizedStoryboardDoc =
          mappedPreset && currentDoc.preset !== mappedPreset
            ? { ...currentDoc, preset: mappedPreset }
            : currentDoc;
        if (nextAnimCfg) {
          const dirMap = new Map(
            (nextAnimCfg.sceneDirectives || []).map((entry) => [entry.sceneIndex, entry.directive]),
          );
          const hasGlobalDefault = Boolean(
            (nextAnimCfg.defaultLayout && nextAnimCfg.defaultLayout !== 'auto') ||
              (nextAnimCfg.defaultMotionDirection && nextAnimCfg.defaultMotionDirection !== 'auto'),
          );
          docWithPreset = {
            ...docWithPreset,
            scenes: docWithPreset.scenes.map((sc, idx) => {
              const overrideDir = dirMap.get(idx);
              const nextDir =
                overrideDir || hasGlobalDefault
                  ? {
                      ...(nextAnimCfg!.defaultLayout && nextAnimCfg!.defaultLayout !== 'auto'
                        ? { layout: nextAnimCfg!.defaultLayout }
                        : {}),
                      ...(nextAnimCfg!.defaultMotionDirection &&
                      nextAnimCfg!.defaultMotionDirection !== 'auto'
                        ? { motionDirection: nextAnimCfg!.defaultMotionDirection }
                        : {}),
                      ...(overrideDir || {}),
                    }
                  : undefined;
              return {
                ...sc,
                customAnim: {
                  ...(sc.customAnim || {}),
                  customDirective: nextDir,
                },
              };
            }),
          };
        }
        const rethemed = applyCinemaStyleToStoryboard({
          storyboard: docWithPreset,
          globalStyleId: styleId,
          topicHint: topicInput || docWithPreset.title,
          preserveShotOverrides: false,
        });
        setJsonText(JSON.stringify(rethemed, null, 2));
        const resolvedStyle = resolveEffectiveCinemaStyle(
          styleId,
          topicInput || docWithPreset.title,
          effectivePreset,
        );
        const msg = `✨ Re-themed all ${rethemed.scenes.length} shots to "${resolvedStyle.name}" — existing voiceover & captions preserved!`;
        setStyleRethemeNotice(msg);
        setStoryboardNotice(msg);
      }
    },
    [
      cinemaStyleSel.isLocked,
      jsonReport.syntaxError,
      jsonReport.normalized,
      topicInput,
      brand.visualPreset,
    ],
  );

  const handleToggleLockCinemaStyle = useCallback(() => {
    const nextSel: CinemaStyleSelectionState = {
      activeStyleId: cinemaStyleSel.activeStyleId,
      isLocked: !cinemaStyleSel.isLocked,
    };
    setCinemaStyleSel(nextSel);
    saveCinemaStyleSelection(nextSel);
    const activeStyle = getCinemaStyleById(nextSel.activeStyleId);
    setStyleRethemeNotice(
      nextSel.isLocked
        ? `🔒 Locked "${activeStyle?.name || 'Active Style'}" + main character DNA for all future videos.`
        : '🔓 Visual Style unlocked.',
    );
  }, [cinemaStyleSel]);

  const resolveLockedSeriesCharacters = useCallback(
    (styleIdOverride?: string): BlueprintCharacterSpec[] | undefined => {
      const targetStyleId = styleIdOverride || cinemaStyleSel.activeStyleId;
      const activeStyle = getCinemaStyleById(targetStyleId);
      if (activeStyle?.lockedCharacters && activeStyle.lockedCharacters.length > 0) {
        return activeStyle.lockedCharacters;
      }
      if (cinemaStyleSel.isLocked || lockedMasterBlueprintMeta !== null) {
        const currentChars = extractPrimaryBlueprintCharacters(jsonReport.normalized.scenes);
        if (currentChars.length > 0) return currentChars;
      }
      return undefined;
    },
    [cinemaStyleSel.activeStyleId, cinemaStyleSel.isLocked, lockedMasterBlueprintMeta, jsonReport.normalized.scenes],
  );

  const handleDownloadCoverPng = useCallback(async () => {
    if (exportingCoverPng) return;
    setExportingCoverPng(true);
    try {
      const result = await exportHighContrastCoverPng({
        storyboard: jsonReport.normalized,
        brand,
        theme: motionTheme,
        aspectRatio,
        topicHint: topicInput,
        globalBgUrl: backgroundImageUrl,
        styleVariant: styleLockState.activeVariant,
        renderMode: volumetricRenderMode,
      });
      const slug = (jsonReport.normalized.title || topicInput || brand.brandName || 'omniflow-cover')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug || 'omniflow-cover'}-${result.width}x${result.height}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setStyleRethemeNotice(
        err instanceof Error ? `Cover PNG error: ${err.message}` : 'Could not export Cover PNG.',
      );
    } finally {
      setExportingCoverPng(false);
    }
  }, [
    exportingCoverPng,
    jsonReport.normalized,
    brand,
    motionTheme,
    aspectRatio,
    topicInput,
    backgroundImageUrl,
    styleLockState.activeVariant,
    volumetricRenderMode,
  ]);

  const handleOverrideShotStyle = useCallback(
    (shotIndex: number, styleOverrideId: string | null) => {
      const updated = regenerateSingleShotCinemaVisual({
        storyboard: jsonReport.normalized,
        shotIndex,
        globalStyleId: cinemaStyleSel.activeStyleId,
        overrideStyleId: styleOverrideId,
        forceNewArchetype: false,
      });
      setJsonText(JSON.stringify(updated, null, 2));
      setStoryboardNotice(
        styleOverrideId
          ? `Shot #${shotIndex + 1} switched to custom style override (voiceover preserved).`
          : `Shot #${shotIndex + 1} reset to Global Visual Style.`,
      );
    },
    [jsonReport.normalized, cinemaStyleSel.activeStyleId],
  );

  // Auto-persist ONLY Reusable Brand Format DNA (Visual Style, Lighting, Captions, Channel Name, Footer Handle, Aspect Ratio & Audio Curve) — NEVER old script or shots
  useEffect(() => {
    const resolvedStyle = resolveEffectiveCinemaStyle(
      cinemaStyleSel.activeStyleId,
      '',
      brand.visualPreset,
    );
    const dna = buildBrandFormatDnaFromStudioState({
      brandName: brand.brandName,
      footerHandle: brand.websiteCta,
      aspectRatio,
      style: resolvedStyle,
      isStyleLocked: cinemaStyleSel.isLocked,
      voiceMode: audioPrefs.freeHindiVoice || 'hi_madhur_male',
      bgmMode,
      cinemaSfx: enableAutoSfx,
      glowIntensity: brandGlowIntensity,
      captionPillStyle: brandCaptionPillStyle,
    });
    saveReusableBrandFormat(dna);
  }, [
    brand.brandName,
    brand.websiteCta,
    brand.visualPreset,
    aspectRatio,
    cinemaStyleSel,
    audioPrefs.freeHindiVoice,
    bgmMode,
    enableAutoSfx,
    brandGlowIntensity,
    brandCaptionPillStyle,
  ]);

  const handleRegenerateShotVisual = useCallback(
    (shotIndex: number) => {
      const updated = regenerateSingleShotCinemaVisual({
        storyboard: jsonReport.normalized,
        shotIndex,
        globalStyleId: cinemaStyleSel.activeStyleId,
        forceNewArchetype: true,
      });
      const label = updated.scenes[shotIndex]?.customAnim?.customShotLabel || 'New Cinema Scene';
      setJsonText(JSON.stringify(updated, null, 2));

      if (activeGeminiKeys.length > 0) {
        setStoryboardNotice(
          `✨ Coding bespoke Gemini 60fps Canvas visual for Shot #${shotIndex + 1}... (fallback ready: ${label})`,
        );
        const resolvedStyle = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          updated.scenes[shotIndex]?.narration || topicInput || updated.title,
          brand.visualPreset,
        );
        void generateAiScriptDrivenCanvasShots({
          storyboard: updated,
          style: resolvedStyle,
          glowIntensity: brandGlowIntensity,
          aspectRatio,
          apiKeys,
          shotIndices: [shotIndex],
          bypassCache: true,
        }).then((aiRes) => {
          if (!isMountedRef.current) return;
          if (aiRes.aiGeneratedCount > 0) {
            setJsonText(JSON.stringify(aiRes.storyboard, null, 2));
            const aiLabel =
              aiRes.storyboard.scenes[shotIndex]?.customAnim?.customShotLabel || '✨ AI 60fps Scene';
            setStoryboardNotice(
              `✨ Shot #${shotIndex + 1} upgraded with bespoke Gemini 60fps Canvas: ${aiLabel} (voiceover & captions untouched).`,
            );
          } else {
            setStoryboardNotice(
              `↻ Shot #${shotIndex + 1} visual regenerated: ${label} (voiceover & captions untouched).`,
            );
          }
        });
      } else {
        setStoryboardNotice(
          `↻ Shot #${shotIndex + 1} visual regenerated: ${label} (voiceover & captions untouched).`,
        );
      }
    },
    [
      jsonReport.normalized,
      cinemaStyleSel.activeStyleId,
      activeGeminiKeys.length,
      topicInput,
      brand.visualPreset,
      brandGlowIntensity,
      aspectRatio,
      apiKeys,
    ],
  );

  // Helper to cleanly apply (and replace stale) animation defaults & per-scene directives from Style JSON
  const applyCleanJsonAnimationDirectives = useCallback(
    (
      doc: NormalizedStoryboardDoc,
      animCfg: StyleAnimationConfigBlock | null | undefined,
      overrideVisualPreset?: VisualPresetId,
    ): NormalizedStoryboardDoc => {
      const dirMap = new Map<number, NonNullable<NormalizedStoryboardDoc['scenes'][number]['customAnim']>['customDirective']>();
      if (animCfg?.sceneDirectives) {
        for (const entry of animCfg.sceneDirectives) {
          dirMap.set(entry.sceneIndex, { ...entry.directive });
        }
      }
      const hasGlobalDefault = Boolean(
        (animCfg?.defaultLayout && animCfg.defaultLayout !== 'auto') ||
          (animCfg?.defaultMotionDirection && animCfg.defaultMotionDirection !== 'auto'),
      );
      return {
        ...doc,
        ...(overrideVisualPreset ? { preset: overrideVisualPreset } : {}),
        scenes: doc.scenes.map((sc, idx) => {
          const overrideDir = dirMap.get(idx);
          // Clean replacement: never let stale previous customDirective fields overwrite newly uploaded JSON values!
          const nextDir =
            overrideDir || hasGlobalDefault
              ? {
                  ...(animCfg?.defaultLayout && animCfg.defaultLayout !== 'auto'
                    ? { layout: animCfg.defaultLayout }
                    : {}),
                  ...(animCfg?.defaultMotionDirection && animCfg.defaultMotionDirection !== 'auto'
                    ? { motionDirection: animCfg.defaultMotionDirection }
                    : {}),
                  ...(overrideDir || {}),
                }
              : undefined;
          return {
            ...sc,
            customAnim: {
              ...(sc.customAnim || {}),
              ...(animCfg?.captionMode === 'off' ? { captionMode: 'off', hideCaption: true } : {}),
              customDirective: nextDir,
            },
          };
        }),
      };
    },
    [],
  );

  // 1-Click Unified Style & Animation JSON Upload / Re-Upload Handler (Single Source of Truth)
  // Parses and applies EVERY field directly to an editable Custom Style in place (replacing prior
  // custom values cleanly on re-upload), hydrates "Create Custom Visual Style", and updates preview + MP4 export!
  // Supports both Full Blueprint JSON import AND Style-Only JSON DNA import (strips old topic/script/shots).
  const handleApplySmartPresetFile = useCallback(
    (rawPreset: OmniFlowSmartPresetFile, options?: { mode?: 'full' | 'style_only' }) => {
      setHighlightedShotIndices([]);
      setAiBlueprintEditNotice(null);
      setAiBlueprintEditError(null);
      setPresetImportWarnings(rawPreset.importWarnings || []);

      const rawHasShots =
        (rawPreset.shots && rawPreset.shots.length > 0) ||
        (rawPreset.content?.shots && rawPreset.content.shots.length > 0);
      const isStyleOnlyImport = options?.mode === 'style_only' || !rawHasShots;
      const preset = isStyleOnlyImport ? stripBlueprintToStyleOnlyPreset(rawPreset) : rawPreset;

      // 1. Apply Voice & Audio settings (preserve upload_audio mode if creator already uploaded an audio file)
      const keepUploadedAudioMode =
        audioPrefs.mode === 'upload_audio' && Boolean(uploadedAudio?.blob);
      const nextAudioPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: keepUploadedAudioMode ? 'upload_audio' : 'free_hindi_voice',
        freeHindiVoice: preset.audio.voiceMode,
      };
      setAudioPrefs(nextAudioPrefs);
      saveAudioPrefs(nextAudioPrefs);

      const resolvedBgmEnabled =
        typeof preset.audio.bgmEnabled === 'boolean'
          ? preset.audio.bgmEnabled
          : preset.audio.bgmMode !== 'none';
      const resolvedBgmMode: BgmMode = !resolvedBgmEnabled
        ? 'none'
        : preset.audio.bgmMode && preset.audio.bgmMode !== 'none'
          ? preset.audio.bgmMode
          : lastActiveBgmModeRef.current !== 'none'
            ? lastActiveBgmModeRef.current
            : 'auto_match';

      setBgmMode(resolvedBgmMode);
      if (resolvedBgmMode !== 'none') {
        lastActiveBgmModeRef.current = resolvedBgmMode;
      }
      savePersistedBgmMode(resolvedBgmMode);
      if (typeof preset.audio.cinemaSfx === 'boolean') {
        setEnableAutoSfx(preset.audio.cinemaSfx);
      }

      // 1b. Apply Lighting Glow Intensity & Caption Pill Style DNA
      const nextGlowIntensity =
        typeof preset.lighting?.glowIntensity === 'number' ? preset.lighting.glowIntensity : 0.88;
      setBrandGlowIntensity(nextGlowIntensity);
      const nextPillStyle: BrandCaptionPillStyle = preset.captionStyle?.pillStyle || 'glass_cinema';
      setBrandCaptionPillStyle(nextPillStyle);

      // 1c. Apply Rich 2D Scene Engine & Volumetric 3D-Look switches (defaulting volumetric OFF for old blueprints)
      const nextRich2d = preset.rich2dSceneEngineEnabled !== false;
      setRich2dSceneEngineEnabled(nextRich2d);
      saveRich2dSceneEngineEnabled(nextRich2d);

      const importedShotModes = Array.isArray(preset.shots)
        ? preset.shots
            .map((sh) => sh.renderMode)
            .filter((m): m is BlueprintRenderMode => m === 'volumetric_25d' || m === '2d')
        : [];
      const importedInferredShotMode =
        importedShotModes.length > 0 && importedShotModes.every((m) => m === importedShotModes[0])
          ? importedShotModes[0]
          : undefined;
      const importedRenderMode: BlueprintRenderMode | undefined =
        preset.renderMode ?? preset.blueprintConfig?.renderMode ?? importedInferredShotMode;
      if (importedRenderMode === 'volumetric_25d' || importedRenderMode === '2d') {
        setVolumetricRenderMode(importedRenderMode);
        saveVolumetricRenderMode(importedRenderMode);
      }

      // 1d. Sync 2.5D Depth Preset, Typography & 1080x1920 Safe-Zone Blueprint Config
      const importedDepthPreset: BlueprintDepthPreset =
        preset.assets?.defaultDepthPreset ||
        preset.shots?.find((s) => s.depthPreset)?.depthPreset ||
        'cinema_25d';
      const importedEasing: BlueprintMotionEasing =
        preset.assets?.defaultEasing ||
        preset.shots?.find((s) => s.easing)?.easing ||
        'ease_in_out_cubic';
      const importedSafeZoneLock =
        preset.blueprintConfig?.safeZoneLock1080x1920 ??
        preset.assets?.safeZoneLock1080x1920 ??
        proBlueprintConfig.safeZoneLock1080x1920;
      const importedAutoShrink =
        preset.blueprintConfig?.devanagariAutoShrink ??
        preset.assets?.devanagariAutoShrink ??
        proBlueprintConfig.devanagariAutoShrink;
      const inferredDepthMode: ProBlueprintCompilerConfig['depthMode'] =
        preset.blueprintConfig?.depthMode ||
        (importedDepthPreset === 'deep_diorama'
          ? 'storybook_zoom'
          : importedDepthPreset === 'subtle_parallax' || importedDepthPreset === 'flat_2d'
            ? 'minimalist_focus'
            : 'cinematic_parallax');

      const nextProCfg: ProBlueprintCompilerConfig = {
        autoTriggerJsonBlueprint: proBlueprintConfig.autoTriggerJsonBlueprint,
        depthMode: inferredDepthMode,
        wpm: preset.blueprintConfig?.wpm ?? proBlueprintConfig.wpm,
        segmentationMode:
          preset.blueprintConfig?.segmentationMode ?? proBlueprintConfig.segmentationMode,
        safeZoneLock1080x1920: importedSafeZoneLock,
        devanagariAutoShrink: importedAutoShrink,
        bgmEnabled: resolvedBgmEnabled,
        bgmMode: resolvedBgmMode,
      };
      setProBlueprintConfig(nextProCfg);
      saveProBlueprintConfig(nextProCfg);

      // 1e. Apply Channel / Brand Name, Logo, Footer Handle, Brand Placement & Visual Theme Preset
      // On new blueprint import (`!isStyleOnlyImport`), omitted brandName/footerHandle cleanly reset stale brand text.
      const inferredPresetId =
        preset.visualPreset ||
        (preset.style.id ? mapCinemaStyleIdToVisualPreset(preset.style.id) || undefined : undefined) ||
        'custom_topic';
      const resolvedImportBrand = resolveBrandProfileOnBlueprintImport(
        brand,
        preset,
        inferredPresetId,
        isStyleOnlyImport,
        { preserveBrandWhenOmitted: preserveBrandOnImport },
      );
      const effectiveBrand: CreatorBrandProfile = !isStyleOnlyImport
        ? {
            ...resolvedImportBrand,
            brandName: resolvedImportBrand.brandName.trim(),
            websiteCta: resolvedImportBrand.websiteCta.trim(),
          }
        : resolvedImportBrand;
      setBrand(effectiveBrand);
      saveBrandProfile(effectiveBrand);

      // 2. Upsert a unified editable Custom Style in place from uploaded JSON (zero duplicates & zero stale overrides!)
      const savedStyle = upsertCustomStyleFromPresetFile(preset, {
        preferredExistingCustomId: cinemaStyleSel.activeStyleId.startsWith('custom_')
          ? cinemaStyleSel.activeStyleId
          : undefined,
      });
      const nextAnimConfig: StyleAnimationConfigBlock = {
        defaultLayout: savedStyle.defaultLayout || 'auto',
        defaultMotionDirection: savedStyle.defaultMotionDirection || 'auto',
        captionMode:
          preset.animation?.captionMode || (nextRich2d ? 'rich_phrases' : 'standard_short'),
        sceneDirectives: isStyleOnlyImport ? [] : savedStyle.sceneDirectives || [],
      };
      setActiveJsonAnimConfig(nextAnimConfig);

      const nextStyleSel: CinemaStyleSelectionState = {
        activeStyleId: savedStyle.id,
        isLocked: isStyleOnlyImport ? true : preset.style.lockStyle === true,
      };
      setCinemaStyleSel(nextStyleSel);
      saveCinemaStyleSelection(nextStyleSel);

      // 3. Apply Format Aspect Ratio, Resolution & FPS safely (respecting explicit Aspect Lock)
      const nextAspectRatio =
        !aspectRatioLocked && (preset.format?.aspectRatio || preset.content?.aspectRatio)
          ? preset.format?.aspectRatio || preset.content?.aspectRatio || aspectRatio
          : aspectRatio;
      const nextResolution = preset.format?.resolution || resolution;
      const nextFps = preset.format?.fps || fps;
      if (!aspectRatioLocked && (preset.format?.aspectRatio || preset.content?.aspectRatio)) {
        setAspectRatio(nextAspectRatio);
      }
      if (preset.format?.resolution) {
        setResolution(nextResolution);
      }
      if (preset.format?.fps) {
        setFps(nextFps);
      }
      if (
        (!aspectRatioLocked && (preset.format?.aspectRatio || preset.content?.aspectRatio)) ||
        preset.format?.resolution ||
        preset.format?.fps
      ) {
        saveRenderOutputPrefs({
          aspectRatio: nextAspectRatio,
          resolution: nextResolution,
          fps: nextFps,
          aspectRatioLocked,
        });
      }

      // 4. Unified Master Blueprint JSON (with `shots`) immediately populates storyboard, 2D scenes, preview & MP4 export;
      //    Style-Only JSON strips old topic/script/shots and applies ONLY visual & audio DNA onto user's new script!
      const masterShots = !isStyleOnlyImport
        ? preset.shots && preset.shots.length > 0
          ? preset.shots
          : preset.content?.shots && preset.content.shots.length > 0
            ? preset.content.shots
            : []
        : [];

      const mapCameraMoveToV3 = (
        rawMove: string | undefined,
        idx: number,
      ): 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'beat_pulse' => {
        const m = (rawMove || '').toLowerCase();
        if (m === 'zoom_out' || m === 'zoom_out_reveal') return 'zoom_out';
        if (m === 'pan_left') return 'pan_left';
        if (m === 'pan_right' || m === 'executive_pan') return 'pan_right';
        if (m === 'beat_pulse' || m === 'kinetic_push') return 'beat_pulse';
        if (m === 'zoom_in' || m === 'slow_dolly') return 'zoom_in';
        return idx % 2 === 0 ? 'zoom_in' : 'pan_right';
      };

      if (masterShots.length > 0) {
        setActiveStyleOnlyDna(null);
        const nextTopic = preset.topic || preset.content?.topic || preset.presetName;
        setTopicInput(nextTopic);

        const getUploadedShotSpokenText = (s: BlueprintShotSpec): string => {
          const direct = (s.narration || '').trim();
          if (direct) return direct;
          if (Array.isArray(s.dialogueTurns) && s.dialogueTurns.length > 0) {
            return s.dialogueTurns
              .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
              .filter(Boolean)
              .join(' ')
              .trim();
          }
          return '';
        };
        const normalizedUploadedBlueprintShots = masterShots.map((s) => {
          const spoken = getUploadedShotSpokenText(s);
          return {
            ...s,
            sceneType: s.sceneType || 'cartoon_story',
            background: s.background || 'minimal_studio',
            captionText: s.captionText || spoken,
            depthPreset: s.depthPreset || importedDepthPreset,
            easing: s.easing || importedEasing,
            captionAutoShrink:
              typeof s.captionAutoShrink === 'boolean' ? s.captionAutoShrink : importedAutoShrink,
          };
        });

        const importedFormatBlock = {
          aspectRatio: nextAspectRatio,
          ...(preset.format?.resolution ? { resolution: preset.format.resolution } : {}),
          ...(preset.format?.fps ? { fps: preset.format.fps } : {}),
        };

        const rawDoc = {
          schemaVersion: 'omniflow-master-blueprint-v5',
          title: nextTopic,
          caption: nextTopic,
          visual:
            normalizedUploadedBlueprintShots[0].visual ||
            normalizedUploadedBlueprintShots[0].background ||
            nextTopic,
          language:
            (preset as OmniFlowSmartPresetFile & { language?: string }).language ||
            effectiveBrand.language,
          preset: effectiveBrand.visualPreset,
          tone: effectiveBrand.tone,
          brandName: effectiveBrand.brandName,
          footerHandle: effectiveBrand.websiteCta,
          ...(preset.brandBadge ? { brandBadge: preset.brandBadge } : {}),
          ...(preset.footerHandleConfig ? { footerHandleConfig: preset.footerHandleConfig } : {}),
          brand: {
            name: effectiveBrand.brandName,
            ...(effectiveBrand.logoUrl ? { logo: effectiveBrand.logoUrl, logoUrl: effectiveBrand.logoUrl } : {}),
            cta: effectiveBrand.websiteCta,
            footerUrl: effectiveBrand.websiteCta,
            placementMode: effectiveBrand.placementMode || 'always_on',
            ...(effectiveBrand.customBrandShots ? { customBrandShots: effectiveBrand.customBrandShots } : {}),
          },
          format: importedFormatBlock,
          ...(importedRenderMode ? { renderMode: importedRenderMode } : {}),
          blueprintConfig: {
            depthMode: nextProCfg.depthMode,
            wpm: nextProCfg.wpm,
            segmentationMode: nextProCfg.segmentationMode,
            safeZoneLock1080x1920: nextProCfg.safeZoneLock1080x1920,
            devanagariAutoShrink: nextProCfg.devanagariAutoShrink,
            ...(importedRenderMode ? { renderMode: importedRenderMode } : {}),
          },
          audio: {
            ...(preset.audio && typeof preset.audio === 'object' ? preset.audio : {}),
            bgmEnabled: resolvedBgmEnabled,
            bgmMode: resolvedBgmMode,
          },
          ...(preset.assetLibrary ? { assetLibrary: preset.assetLibrary } : {}),
          narration: normalizedUploadedBlueprintShots
            .map((s) => getUploadedShotSpokenText(s))
            .filter(Boolean)
            .join(' '),
          elevenlabs_script: normalizedUploadedBlueprintShots
            .map((s) => {
              const spoken = getUploadedShotSpokenText(s);
              if (!spoken) return '';
              return s.speaker ? `[${s.speaker}] ${spoken}` : spoken;
            })
            .filter(Boolean)
            .join(' [pause] '),
          scenes: normalizedUploadedBlueprintShots.map((s, idx) => {
            const spoken = getUploadedShotSpokenText(s);
            const displayCaption = s.captionText || spoken;
            const phrase = (s.title || displayCaption || nextTopic)
              .replace(/[*`~।?!.,:;—–\-]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .split(' ')
              .filter((w) => w.length > 1)
              .slice(0, 4)
              .join(' ')
              .slice(0, 32);
            const wordCount = spoken ? spoken.split(/\s+/).filter(Boolean).length : 0;
            const exactDuration =
              s.durationSec ||
              Math.max(3.5, Math.min(12, Number((wordCount * 0.42 + 1.4).toFixed(1))));
            return {
              scene_type: s.sceneType === 'vedic_frame' ? 'kundali' : 'concept',
              camera_move: mapCameraMoveToV3(s.cameraMove, idx),
              duration_sec: exactDuration,
              kicker: typeof s.badge === 'string' ? s.badge : phrase || nextTopic.slice(0, 26),
              caption: displayCaption,
              narration: spoken,
              elevenlabs_script: s.speaker && spoken ? `[${s.speaker}] ${spoken}` : spoken,
              houses: s.houses && s.houses.length > 0 ? s.houses : [],
              accent_keyword: 'gold',
              title: s.hideTitle === true ? '' : typeof s.title === 'string' ? s.title : phrase || nextTopic.slice(0, 26),
              visual:
                s.visual ||
                `${s.sceneType || 'cartoon_story'} ${s.background || ''}`.trim() ||
                s.narration,
              speaker: s.speaker,
              ...(s.speakerCharacterId ? { speakerCharacterId: s.speakerCharacterId } : {}),
              customAnim: {
                ...(s.styleOverrideId ? { styleOverrideId: s.styleOverrideId } : {}),
                blueprintShot: s,
                summaryLabel: `Blueprint 2D · ${s.sceneType || 'cartoon_story'}`,
              },
            };
          }),
        };

        const repaired = validateAndRepairStoryboardJson(JSON.stringify(rawDoc), effectiveBrand, {
          aspectRatio: nextAspectRatio,
          autoFixEnabled: false,
          hasLockedExternalAudio: true,
        });
        const verbatimBlueprintDoc: NormalizedStoryboardDoc = {
          ...repaired.normalized,
          schemaVersion: 'omniflow-master-blueprint-v5',
          title: nextTopic,
          ...(preset.brandBadge ? { brandBadge: preset.brandBadge } : {}),
          ...(preset.footerHandleConfig ? { footerHandleConfig: preset.footerHandleConfig } : {}),
          brand: {
            ...repaired.normalized.brand,
            name: effectiveBrand.brandName,
            cta: effectiveBrand.websiteCta,
            footerUrl: effectiveBrand.websiteCta,
            ...(effectiveBrand.logoUrl ? { logo: effectiveBrand.logoUrl, logoUrl: effectiveBrand.logoUrl } : {}),
            placementMode: effectiveBrand.placementMode || 'always_on',
            ...(effectiveBrand.customBrandShots ? { customBrandShots: effectiveBrand.customBrandShots } : {}),
          },
          format: importedFormatBlock,
          blueprintConfig: {
            depthMode: nextProCfg.depthMode,
            wpm: nextProCfg.wpm,
            segmentationMode: nextProCfg.segmentationMode,
            safeZoneLock1080x1920: nextProCfg.safeZoneLock1080x1920,
            devanagariAutoShrink: nextProCfg.devanagariAutoShrink,
            ...(importedRenderMode ? { renderMode: importedRenderMode } : {}),
          },
          audio: {
            ...(preset.audio && typeof preset.audio === 'object' ? preset.audio : {}),
            bgmEnabled: resolvedBgmEnabled,
            bgmMode: resolvedBgmMode,
          },
          ...(preset.assetLibrary ? { assetLibrary: preset.assetLibrary } : {}),
          scenes: repaired.normalized.scenes.map((sc, idx) => {
            const orig = normalizedUploadedBlueprintShots[idx];
            if (!orig) return sc;
            const spokenText = getUploadedShotSpokenText(orig);
            const exactDur =
              orig.durationSec ||
              Math.max(
                3.5,
                Math.min(12, Number((spokenText.split(/\s+/).filter(Boolean).length * 0.42 + 1.4).toFixed(1))),
              );
            return {
              ...sc,
              narration: spokenText,
              caption: orig.captionText || spokenText,
              duration_sec: exactDur,
              durationSec: exactDur,
              houses: orig.houses && orig.houses.length > 0 ? orig.houses : sc.houses,
              camera_move: mapCameraMoveToV3(orig.cameraMove, idx),
              title: orig.hideTitle === true ? '' : typeof orig.title === 'string' ? orig.title : sc.title,
              kicker: typeof orig.badge === 'string' ? orig.badge : sc.kicker,
              ...(orig.speaker ? { speaker: orig.speaker } : {}),
              ...(orig.speakerCharacterId ? { speakerCharacterId: orig.speakerCharacterId } : {}),
              customAnim: {
                ...(sc.customAnim || {}),
                ...(orig.styleOverrideId ? { styleOverrideId: orig.styleOverrideId } : {}),
                blueprintShot: orig,
                customShotCode: undefined,
                summaryLabel: `Blueprint 2D · ${orig.sceneType || 'cartoon_story'}`,
              },
            };
          }),
        };

        let finalStyled = applyCinemaStyleToStoryboard({
          storyboard: verbatimBlueprintDoc,
          globalStyleId: nextStyleSel.activeStyleId,
          topicHint: nextTopic,
          preserveShotOverrides: true,
        });
        const freshSessionId = createNewMp4SessionId();
        let nextUploadedMeta: ActiveMp4WorkspaceSnapshot['uploadedAudioMeta'] = null;
        if (keepUploadedAudioMode && uploadedAudio?.blob) {
          if (uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2) {
            const preSync = syncStoryboardAudioDurationsPreservingBlueprint({
              storyboard: finalStyled,
              audioDurationSec: uploadedAudioDurationSec,
              brand: effectiveBrand,
              topicHint: nextTopic,
            });
            finalStyled = preSync.syncedDoc;
            setUploadedAudio((prev) =>
              prev ? { ...prev, shotAudioDurationsSec: preSync.shotDurationsSec } : prev,
            );
            nextUploadedMeta = {
              source: 'upload_audio',
              fileName: uploadedAudio.fileName,
              mimeType: uploadedAudio.mimeType,
              sizeBytes: uploadedAudio.sizeBytes,
              label: uploadedAudio.label,
              shotAudioDurationsSec: preSync.shotDurationsSec,
            };
          } else {
            nextUploadedMeta = {
              source: 'upload_audio',
              fileName: uploadedAudio.fileName,
              mimeType: uploadedAudio.mimeType,
              sizeBytes: uploadedAudio.sizeBytes,
              label: uploadedAudio.label,
              shotAudioDurationsSec: uploadedAudio.shotAudioDurationsSec,
            };
          }
          void saveActiveSessionUploadedAudio(freshSessionId, uploadedAudio.blob);
        }
        const serializedJson = JSON.stringify(finalStyled, null, 2);
        const nextLockedMeta = {
          presetName: savedStyle.name,
          shotCount: normalizedUploadedBlueprintShots.length,
          lockedTopic: nextTopic,
        };
        clearStaticBackgroundCache();
        generatedShotBlobsRef.current = [];
        lastPreFlightSanitizedRef.current = serializedJson;
        setActiveSessionId(freshSessionId);
        setActivePreviewShotIndex(0);
        setExportResult(null);
        setJsonText(serializedJson);
        setElevenLabsSsmlScript(finalStyled.elevenlabs_script);
        setGeneratedAudio(null);
        setGeneratedAudioSignature('');
        let effectiveSnapshotAudioPrefs = nextAudioPrefs;
        if (!keepUploadedAudioMode) {
          setUploadedAudio(null);
          setUploadedAudioDurationSec(null);
          setLastSyncedAudioDurSec(null);
          if (audioPrefs.mode === 'upload_audio') {
            const resetAudioPrefs: RenderAudioPrefs = { ...nextAudioPrefs, mode: 'free_hindi_voice' };
            effectiveSnapshotAudioPrefs = resetAudioPrefs;
            setAudioPrefs(resetAudioPrefs);
            saveAudioPrefs(resetAudioPrefs);
          }
        }
        const nextEnableAutoSfxForUpload =
          typeof preset.audio.cinemaSfx === 'boolean' ? preset.audio.cinemaSfx : enableAutoSfx;
        lastAutoCompiledSigRef.current = `${nextTopic.trim()}|${nextAspectRatio}|${nextProCfg.depthMode}|${nextProCfg.wpm}|${nextProCfg.segmentationMode}|${nextProCfg.safeZoneLock1080x1920}|${nextProCfg.devanagariAutoShrink}`;
        setLockedMasterBlueprintMeta(nextLockedMeta);
        saveActiveMp4WorkspaceSnapshot({
          ...buildCurrentWorkspaceSnapshot(),
          sessionId: freshSessionId,
          updatedAt: Date.now(),
          brand: effectiveBrand,
          topicInput: nextTopic,
          aspectRatio: nextAspectRatio,
          resolution: nextResolution,
          fps: nextFps,
          audioPrefs: effectiveSnapshotAudioPrefs,
          bgmMode: resolvedBgmMode,
          enableAutoSfx: nextEnableAutoSfxForUpload,
          storyboardJson: serializedJson,
          elevenLabsSsmlScript: finalStyled.elevenlabs_script,
          lastSyncedAudioDurSec: keepUploadedAudioMode
            ? uploadedAudioDurationSec ?? lastSyncedAudioDurSec
            : null,
          generatedAudioMeta: null,
          uploadedAudioMeta: nextUploadedMeta,
          renderedMp4Meta: null,
          lockedMasterBlueprintMeta: nextLockedMeta,
          rich2dSceneEngineEnabled: nextRich2d,
        });

        if (keepUploadedAudioMode && uploadedAudio?.blob) {
          void syncStoryboardToAudioBlob(uploadedAudio.blob, {
            sourceLabel: uploadedAudio.fileName,
            snapSilenceOnUpload: true,
            storyboardOverride: finalStyled,
            isUploadAudioActive: true,
          });
        }

        const totalChars = normalizedUploadedBlueprintShots.reduce(
          (sum, sh) => sum + (sh.characters?.length || 0),
          0,
        );
        const totalProps = normalizedUploadedBlueprintShots.reduce(
          (sum, sh) => sum + (sh.props?.length || 0),
          0,
        );
        setStyleRethemeNotice(
          `Locked Master Blueprint JSON "${savedStyle.name}" — ${normalizedUploadedBlueprintShots.length} shot${
            normalizedUploadedBlueprintShots.length > 1 ? 's' : ''
          }${totalChars > 0 ? `, ${totalChars} 2D character${totalChars > 1 ? 's' : ''}` : ''}${
            totalProps > 0 ? `, ${totalProps} prop${totalProps > 1 ? 's' : ''}` : ''
          }${keepUploadedAudioMode ? ' (synced with your uploaded audio)' : ''} ready in storyboard, live preview & MP4 export.`,
        );
        return;
      }

      // STYLE-ONLY JSON MODE:
      // Never overwrite user's topicInput, script dialogue, or uploaded audio.
      // Clear any previous full-blueprint shot lock so the user's new script renders freely with this DNA.
      setLockedMasterBlueprintMeta(null);
      const importedCharacters = preset.assets?.characters || [];
      setActiveStyleOnlyDna({
        presetName: savedStyle.name,
        characters: importedCharacters,
        ...(preset.assetLibrary ? { assetLibrary: preset.assetLibrary } : {}),
        defaultDepthPreset: importedDepthPreset,
        defaultEasing: importedEasing,
        safeZoneLock1080x1920: importedSafeZoneLock,
        devanagariAutoShrink: importedAutoShrink,
        bgmEnabled: resolvedBgmEnabled,
      });

      if (jsonReport.normalized.scenes.length > 0) {
        const withDirs = applyCleanJsonAnimationDirectives(
          jsonReport.normalized,
          nextAnimConfig,
          inferredPresetId,
        );
        const withStyleDna = applyDirectBlueprintControlsToStoryboard({
          storyboard: withDirs,
          config: nextProCfg,
          recalculateTiming: false,
          resegmentFromScript: false,
          brand: effectiveBrand,
          activeStyle: savedStyle,
        });
        const withCharactersAndDepth: NormalizedStoryboardDoc = {
          ...withStyleDna,
          scenes: withStyleDna.scenes.map((sc) => {
            const existingBp = sc.customAnim?.blueprintShot;
            if (!existingBp) return sc;
            return {
              ...sc,
              customAnim: {
                ...(sc.customAnim || {}),
                blueprintShot: {
                  ...existingBp,
                  depthPreset: importedDepthPreset,
                  easing: importedEasing,
                  captionAutoShrink: importedAutoShrink,
                  ...(importedCharacters.length > 0 &&
                  (!existingBp.characters || existingBp.characters.length === 0)
                    ? { characters: [importedCharacters[0]] }
                    : {}),
                },
              },
            };
          }),
        };
        const styled = applyCinemaStyleToStoryboard({
          storyboard: withCharactersAndDepth,
          globalStyleId: nextStyleSel.activeStyleId,
          topicHint: topicInput || jsonReport.normalized.title,
          preserveShotOverrides: false,
        });
        setJsonText(JSON.stringify(styled, null, 2));
      }

      setStyleRethemeNotice(
        `Style-Only JSON Active: "${savedStyle.name}" — old topic & dialogue stripped; locked palette, ${
          importedCharacters.length > 0
            ? `${importedCharacters.length} character asset${importedCharacters.length > 1 ? 's' : ''}, `
            : ''
        }2.5D depth (${importedDepthPreset}), safe-zone & audio (BGM: ${
          resolvedBgmEnabled ? 'ON' : 'OFF'
        }) for your new script.`,
      );
    },
    [
      applyCleanJsonAnimationDirectives,
      audioPrefs,
      aspectRatio,
      brand,
      buildCurrentWorkspaceSnapshot,
      cinemaStyleSel.activeStyleId,
      jsonReport.normalized,
      lastSyncedAudioDurSec,
      proBlueprintConfig,
      resolution,
      syncStoryboardToAudioBlob,
      topicInput,
      uploadedAudio,
      uploadedAudioDurationSec,
    ],
  );

  const handleImportUniversalVisualAsset = useCallback(
    async (
      asset: UniversalVisualAssetImportSuccess,
      placement: VisualAssetImportPlacement,
    ): Promise<{ ok: boolean; message: string; warnings?: string[] }> => {
      const shouldSaveToVault = placement.saveToVault !== false;
      if (shouldSaveToVault) {
        await upsertCustomAssetVaultItems([asset.vaultItem]);
      }

      const injected = injectVisualAssetIntoBlueprintJson({
        currentJsonText: jsonText,
        normalizedDoc: jsonReport.normalized,
        asset,
        placement,
        activeShotIndex: activePreviewShotIndex,
      });

      if (!injected.ok) {
        return {
          ok: shouldSaveToVault,
          message: shouldSaveToVault
            ? `Saved "${asset.label}" to Custom Asset Vault. ${injected.error}`
            : injected.error,
          warnings: asset.warnings,
        };
      }

      pushJsonUndoSnapshot(`Import ${asset.format.toUpperCase()} (${asset.label})`);
      clearStaticBackgroundCache();
      generatedShotBlobsRef.current = [];
      setExportResult(null);
      setJsonText(injected.nextJsonText);

      const targetLabel =
        injected.targetShotIndices.length === 1
          ? `Shot #${injected.targetShotIndices[0] + 1}`
          : `${injected.targetShotIndices.length} shots`;
      const roleLabel =
        (placement.role || asset.role) === 'background'
          ? 'background layer'
          : (placement.role || asset.role) === 'prop'
            ? 'vector/stage prop'
            : 'overlay cutout layer';
      const vaultNote = shouldSaveToVault ? ' & saved to Custom Asset Vault' : '';
      const msg = `Imported ${asset.format.toUpperCase()} "${asset.label}" (${asset.width}×${asset.height}) as ${roleLabel} on ${targetLabel}${vaultNote}.`;
      setStyleRethemeNotice(msg);

      return {
        ok: true,
        message: msg,
        warnings: injected.warnings,
      };
    },
    [activePreviewShotIndex, jsonReport.normalized, jsonText, pushJsonUndoSnapshot],
  );

  const handleInsertVaultRigIntoShot = useCallback(
    (compositeKeyOverride?: string) => {
      const targetKey = compositeKeyOverride || selectedVaultRigKey || vaultRigItems[0]?.compositeKey;
      const item = vaultRigItems.find((it) => it.compositeKey === targetKey);
      if (!item) {
        setStoryboardNotice('Select a rigged asset from Rig Studio Vault first.');
        return;
      }

      setCustomAssetVaultEnabled(true);
      let rootObj: Record<string, unknown> | null = null;
      if (jsonText && jsonText.trim()) {
        const checked = validateAndAutoFixBlueprint(jsonText);
        if (checked.fixedObject) rootObj = checked.fixedObject;
      }
      if (!rootObj && jsonReport.normalized.scenes.length > 0) {
        rootObj = JSON.parse(JSON.stringify(jsonReport.normalized)) as Record<string, unknown>;
      }
      if (!rootObj) {
        setStoryboardNotice('Vault enabled — generate or load a storyboard first to insert into a shot.');
        return;
      }

      const injectIntoShot = (shot: BlueprintShotSpec): BlueprintShotSpec => {
        const next: BlueprintShotSpec = { ...shot, sceneType: shot.sceneType || 'custom' };
        if (item.category === 'backgrounds') {
          next.background = 'blank_canvas';
          next.backgroundAssetRef = item.id;
        } else if (item.category === 'props') {
          const prevProps = Array.isArray(next.props) ? [...next.props] : [];
          const filtered = prevProps.filter((p) => (p.id || p.propId || p.assetRef) !== item.id);
          filtered.push({
            type: 'custom',
            id: item.id,
            propId: item.id,
            assetRef: item.id,
            position: filtered.length % 2 === 0 ? 'right' : 'left',
            scale: 1,
          });
          next.props = filtered;
        } else {
          const prevChars = Array.isArray(next.characters) ? [...next.characters] : [];
          const filtered = prevChars.filter((c) => (c.id || c.characterId || c.assetRef) !== item.id);
          filtered.push({
            id: item.id,
            characterId: item.id,
            assetRef: item.id,
            name: item.label,
            style: 'custom',
            position: filtered.length === 0 ? 'center' : filtered.length === 1 ? 'right' : 'left',
            action: 'speaking',
            autoLimbs: false,
            autoTalkSwap: false,
            lockFeetToGround: true,
          });
          next.characters = filtered;
        }
        return next;
      };

      const targetIdx = activePreviewShotIndex;
      if (Array.isArray(rootObj.scenes) && rootObj.scenes.length > 0) {
        const safeIdx = Math.max(0, Math.min(rootObj.scenes.length - 1, targetIdx));
        rootObj.scenes = rootObj.scenes.map((sc, i) => {
          if (i !== safeIdx || !sc || typeof sc !== 'object') return sc;
          const scRec = { ...(sc as Record<string, unknown>) };
          const ca =
            scRec.customAnim && typeof scRec.customAnim === 'object'
              ? { ...(scRec.customAnim as Record<string, unknown>) }
              : {};
          const bpShot =
            ca.blueprintShot && typeof ca.blueprintShot === 'object'
              ? (ca.blueprintShot as BlueprintShotSpec)
              : ({ narration: String(scRec.narration || ''), characters: [] } as BlueprintShotSpec);
          ca.blueprintShot = injectIntoShot(bpShot);
          scRec.customAnim = ca;
          return scRec;
        });
      } else if (Array.isArray(rootObj.shots) && rootObj.shots.length > 0) {
        const safeIdx = Math.max(0, Math.min(rootObj.shots.length - 1, targetIdx));
        rootObj.shots = rootObj.shots.map((sh, i) =>
          i === safeIdx && sh && typeof sh === 'object'
            ? injectIntoShot(sh as BlueprintShotSpec)
            : sh,
        );
      }

      pushJsonUndoSnapshot(`Insert Rig (${item.label})`);
      clearStaticBackgroundCache();
      generatedShotBlobsRef.current = [];
      setExportResult(null);
      setJsonText(JSON.stringify(rootObj, null, 2));
      setStoryboardNotice(`Inserted "${item.label}" (${item.category}) into Shot #${targetIdx + 1} with Vault ON.`);
    },
    [activePreviewShotIndex, jsonReport.normalized, jsonText, pushJsonUndoSnapshot, selectedVaultRigKey, vaultRigItems],
  );

  const handleBuildSavePresetFile = useCallback(
    (options?: { includeShots?: boolean }): OmniFlowSmartPresetFile => {
      const resolvedStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        '',
        brand.visualPreset,
      );
      const shouldIncludeShots = options?.includeShots ?? true;
      return buildCurrentStudioPresetFile({
        presetName: resolvedStyle.name,
        topic: shouldIncludeShots ? topicInput || jsonReport.normalized.title : undefined,
        brandName: brand.brandName,
        brandLogo: brand.logoUrl,
        footerHandle: brand.websiteCta,
        brandPlacementMode: brand.placementMode || 'always_on',
        customBrandShots: brand.customBrandShots || '',
        voiceMode: audioPrefs.freeHindiVoice || 'hi_madhur_male',
        bgmMode,
        bgmEnabled: bgmMode !== 'none',
        cinemaSfx: enableAutoSfx,
        style: resolvedStyle,
        isStyleLocked: cinemaStyleSel.isLocked,
        visualPreset: brand.visualPreset,
        rich2dSceneEngineEnabled,
        renderMode: volumetricRenderMode,
        aspectRatio,
        resolution,
        fps,
        glowIntensity: brandGlowIntensity,
        captionPillStyle: brandCaptionPillStyle,
        defaultLayout: activeJsonAnimConfig?.defaultLayout || resolvedStyle.defaultLayout || 'auto',
        defaultMotionDirection:
          activeJsonAnimConfig?.defaultMotionDirection ||
          resolvedStyle.defaultMotionDirection ||
          'auto',
        sceneDirectives: shouldIncludeShots
          ? activeJsonAnimConfig?.sceneDirectives !== undefined
            ? activeJsonAnimConfig.sceneDirectives
            : resolvedStyle.sceneDirectives
          : [],
        blueprintConfig: {
          depthMode: proBlueprintConfig.depthMode,
          wpm: proBlueprintConfig.wpm,
          segmentationMode: proBlueprintConfig.segmentationMode,
          safeZoneLock1080x1920: proBlueprintConfig.safeZoneLock1080x1920,
          devanagariAutoShrink: proBlueprintConfig.devanagariAutoShrink,
          ...(volumetricRenderMode === 'volumetric_25d' ? { renderMode: 'volumetric_25d' } : {}),
        },
        storyboard: shouldIncludeShots ? jsonReport.normalized : undefined,
        includeShots: shouldIncludeShots,
      });
    },
    [
      cinemaStyleSel,
      topicInput,
      brand.brandName,
      brand.logoUrl,
      brand.websiteCta,
      brand.placementMode,
      brand.customBrandShots,
      brand.visualPreset,
      audioPrefs.freeHindiVoice,
      bgmMode,
      enableAutoSfx,
      rich2dSceneEngineEnabled,
      volumetricRenderMode,
      aspectRatio,
      resolution,
      fps,
      brandGlowIntensity,
      brandCaptionPillStyle,
      activeJsonAnimConfig,
      proBlueprintConfig,
      jsonReport.normalized,
    ],
  );

  // Apply global Master Blueprint patches (style/colors, lighting, captionStyle, format, audio)
  // cleanly without breaking Style Lock, saved custom styles, or existing controls
  const applyGlobalMasterPatches = useCallback(
    (globalPatches: MasterBlueprintGlobalPatch) => {
      if (globalPatches.format) {
        const nextRatio =
          !aspectRatioLocked && globalPatches.format.aspectRatio
            ? globalPatches.format.aspectRatio
            : aspectRatio;
        const nextRes = globalPatches.format.resolution ?? resolution;
        const nextFps = globalPatches.format.fps ?? fps;
        if (!aspectRatioLocked && globalPatches.format.aspectRatio) setAspectRatio(nextRatio);
        if (globalPatches.format.resolution) setResolution(nextRes);
        if (globalPatches.format.fps) setFps(nextFps);
        if (
          (!aspectRatioLocked && globalPatches.format.aspectRatio) ||
          globalPatches.format.resolution ||
          globalPatches.format.fps
        ) {
          saveRenderOutputPrefs({
            aspectRatio: nextRatio,
            resolution: nextRes,
            fps: nextFps,
            aspectRatioLocked,
          });
        }
      }

      if (typeof globalPatches.lighting?.glowIntensity === 'number') {
        setBrandGlowIntensity(globalPatches.lighting.glowIntensity);
      }

      if (globalPatches.captionStyle?.pillStyle) {
        setBrandCaptionPillStyle(globalPatches.captionStyle.pillStyle);
      }

      if (globalPatches.audio) {
        if (globalPatches.audio.voiceMode) {
          const keepUpload = audioPrefs.mode === 'upload_audio' && Boolean(uploadedAudio?.blob);
          const nextAudio: RenderAudioPrefs = {
            ...audioPrefs,
            mode: keepUpload ? 'upload_audio' : 'free_hindi_voice',
            freeHindiVoice: globalPatches.audio.voiceMode,
          };
          setAudioPrefs(nextAudio);
          saveAudioPrefs(nextAudio);
        }
        if (globalPatches.audio.bgmMode) {
          setBgmMode(globalPatches.audio.bgmMode);
          savePersistedBgmMode(globalPatches.audio.bgmMode);
        }
        if (typeof globalPatches.audio.cinemaSfx === 'boolean') {
          setEnableAutoSfx(globalPatches.audio.cinemaSfx);
        }
      }

      if (globalPatches.style) {
        const currentPresetFile = handleBuildSavePresetFile({ includeShots: false });
        const patchedPresetFile: OmniFlowSmartPresetFile = {
          ...currentPresetFile,
          presetName: globalPatches.style.name || `${currentPresetFile.presetName} (AI Edited)`,
          style: {
            ...currentPresetFile.style,
            ...(globalPatches.style.name ? { name: globalPatches.style.name } : {}),
            ...(globalPatches.style.primaryBg ? { primaryBg: globalPatches.style.primaryBg } : {}),
            ...(globalPatches.style.secondaryBg
              ? { secondaryBg: globalPatches.style.secondaryBg }
              : {}),
            ...(globalPatches.style.accentGlow ? { accentGlow: globalPatches.style.accentGlow } : {}),
            ...(globalPatches.style.atmosphere ? { atmosphere: globalPatches.style.atmosphere } : {}),
            ...(globalPatches.style.cameraMotion
              ? { cameraMotion: globalPatches.style.cameraMotion }
              : {}),
            ...(globalPatches.style.artDirectionNote
              ? { artDirectionNote: globalPatches.style.artDirectionNote }
              : {}),
          },
        };
        const updatedCustomStyle = upsertCustomStyleFromPresetFile(patchedPresetFile, {
          preferredExistingCustomId: cinemaStyleSel.activeStyleId.startsWith('custom_')
            ? cinemaStyleSel.activeStyleId
            : undefined,
        });
        const nextStyleSel: CinemaStyleSelectionState = {
          activeStyleId: updatedCustomStyle.id,
          isLocked: cinemaStyleSel.isLocked,
        };
        setCinemaStyleSel(nextStyleSel);
        saveCinemaStyleSelection(nextStyleSel);
      }
    },
    [
      aspectRatio,
      audioPrefs,
      cinemaStyleSel.activeStyleId,
      cinemaStyleSel.isLocked,
      handleBuildSavePresetFile,
      resolution,
      uploadedAudio?.blob,
    ],
  );

  // Check IndexedDB on mount for any interrupted crash-safe chunked long-video build
  useEffect(() => {
    let active = true;
    void loadLatestIncompleteChunkedJob().then((pending) => {
      if (active && pending) {
        setChunkedJob(pending);
      }
    });
    return () => {
      active = false;
      chunkedQueueAbortRef.current?.abort();
    };
  }, []);

  const handleSelectAiEditScreenshot = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAiBlueprintEditError('Please select a PNG, JPEG, or WebP screenshot image.');
      return;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      setAiBlueprintEditError('Screenshot must be under 4.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (!dataUrl || commaIdx === -1) return;
      const base64Data = dataUrl.slice(commaIdx + 1);
      setAiEditReferenceImage({
        mimeType: file.type || 'image/png',
        base64Data,
        name: file.name,
        previewUrl: dataUrl,
      });
      setAiBlueprintEditError(null);
    };
    reader.readAsDataURL(file);
  }, []);

  const handleStartOrResumeChunkedQueue = useCallback(
    async (resumeExisting?: ChunkedBlueprintJobRecord | null) => {
      if (chunkedQueueRunning) return;
      const sourceScript =
        resumeExisting?.sourceScript ||
        topicInput.trim() ||
        jsonReport.normalized.narration?.trim() ||
        '';
      if (!sourceScript) {
        setStoryboardError(
          'Paste a long script (or multi-paragraph narration) in the topic/script box before running Uncapped Chunked Build.',
        );
        return;
      }

      const controller = new AbortController();
      chunkedQueueAbortRef.current = controller;
      setChunkedQueueRunning(true);
      setStoryboardError(null);
      setStoryboardNotice(null);

      try {
        const resolvedStyle = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          topicInput,
          brand.visualPreset,
        );
        const lockedChars = extractPrimaryBlueprintCharacters(jsonReport.normalized.scenes);
        const effectiveChunkStyleLocked =
          cinemaStyleSel.isLocked || Boolean(activeStyleOnlyDna);
        const activeJob =
          resumeExisting ||
          (await createChunkedBlueprintJob({
            title: topicInput.trim().split(/[\n।.!?]/)[0]?.slice(0, 68) || 'Long-Form Blueprint Video',
            script: sourceScript,
            topicHint: topicInput.trim().slice(0, 120),
            brand,
            aspectRatio,
            activeStyle: resolvedStyle,
            isStyleLocked: effectiveChunkStyleLocked,
            assetLibrary: activeStyleOnlyDna?.assetLibrary,
            lockedCharacters: lockedChars,
            batchSize: 6,
          }));

        if (!isMountedRef.current) return;
        setChunkedJob(activeJob);
        setChunkedQueueProgressMsg(
          `Queued ${activeJob.totalShots} shots across ${activeJob.totalBatches} batches (IndexedDB crash-safe)...`,
        );

        const completed = await runChunkedBlueprintQueueJob({
          job: activeJob,
          brand,
          activeStyle: resolvedStyle,
          isStyleLocked: effectiveChunkStyleLocked,
          keys: apiKeys,
          signal: controller.signal,
          onKeyHealthUpdate,
          onProgress: (ev) => {
            if (!isMountedRef.current) return;
            setChunkedJob(ev.job);
            setChunkedQueueProgressMsg(ev.message);
          },
        });

        if (!isMountedRef.current) return;
        setChunkedJob(null);
        setChunkedQueueProgressMsg(null);
        setJsonText(JSON.stringify(completed.storyboard, null, 2));
        setElevenLabsSsmlScript(completed.storyboard.elevenlabs_script);
        setDirectorPanelOpen(true);
        setStoryboardNotice(
          `Uncapped Chunked Build complete: ${completed.storyboard.scenes.length} shots generated in ${completed.job.totalBatches} batches via ${completed.job.lastProviderLabel || 'Multi-Key Pool'}.`,
        );
        void deleteChunkedBlueprintJob(completed.job.id);
      } catch (err) {
        if (!isMountedRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          setChunkedQueueProgressMsg('Paused & saved safely in IndexedDB — click Resume anytime.');
        } else {
          setStoryboardError(
            err instanceof Error ? err.message : 'Chunked long-video build paused due to an error.',
          );
        }
      } finally {
        if (isMountedRef.current) {
          setChunkedQueueRunning(false);
        }
      }
    },
    [
      activeStyleOnlyDna,
      apiKeys,
      aspectRatio,
      brand,
      chunkedQueueRunning,
      cinemaStyleSel.activeStyleId,
      cinemaStyleSel.isLocked,
      jsonReport.normalized.narration,
      jsonReport.normalized.scenes,
      onKeyHealthUpdate,
      topicInput,
    ],
  );

  // Built-in AI Master Blueprint & Surgical Single-Shot Editor Handler (Pro Mode + Simple Mode + Per-Shot)
  const handleRunAiMasterBlueprintEdit = useCallback(
    async (overrideInstruction?: string, forceShotIndex?: number) => {
      const instruction = (overrideInstruction ?? aiBlueprintEditPrompt).trim();
      if (!instruction || aiBlueprintEditBusy) return;

      setAiBlueprintEditBusy(true);
      if (typeof forceShotIndex === 'number') {
        setAiPatchBusyShotIndex(forceShotIndex);
      }
      setAiBlueprintEditError(null);

      try {
        const resolvedStyle = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          topicInput,
          brand.visualPreset,
        );
        const activeRefImage = !overrideInstruction ? aiEditReferenceImage : null;
        const effectiveForceShot =
          typeof forceShotIndex === 'number'
            ? forceShotIndex
            : !overrideInstruction && lockedEditShotIndex !== null
              ? lockedEditShotIndex
              : undefined;
        const res = await applyAiMasterBlueprintEdit({
          instruction,
          storyboard: jsonReport.normalized,
          brand,
          activeStyle: resolvedStyle,
          keys: apiKeys,
          forceShotIndex: effectiveForceShot,
          activeShotIndex: activePreviewShotIndex,
          referenceImage: activeRefImage
            ? {
                mimeType: activeRefImage.mimeType,
                base64Data: activeRefImage.base64Data,
                name: activeRefImage.name,
              }
            : null,
          onKeyHealthUpdate,
        });

        if (!isMountedRef.current) return;

        if (res.hasGlobalPatch) {
          applyGlobalMasterPatches(res.globalPatches);
        }

        // Push previous JSON onto Undo stack before committing the surgical AI patch
        pushJsonUndoSnapshot(
          typeof effectiveForceShot === 'number'
            ? `AI Edit Scene #${effectiveForceShot + 1}`
            : `AI Patch (${res.matchedRangeLabel || 'Blueprint'})`,
        );

        // Strict surgical update: commit ONLY patched storyboard without wiping existing voiceover
        // unless narration text itself was explicitly changed by the user
        setJsonText(JSON.stringify(res.storyboard, null, 2));
        if (res.narrationChanged) {
          setElevenLabsSsmlScript(res.storyboard.elevenlabs_script);
        }
        setHighlightedShotIndices(res.patchedShotIndices);
        if (res.patchedShotIndices.length > 0) {
          setDirectorPanelOpen(true);
        }
        if (!overrideInstruction) {
          setAiBlueprintEditPrompt('');
          setAiEditReferenceImage(null);
        }

        const extraTags: string[] = [];
        if (res.assetLibraryUpdated) extraTags.push('Asset Library synced');
        if (res.repairedFromTruncation) extraTags.push('Auto-repaired long JSON');
        const extraHint = extraTags.length > 0 ? ` [${extraTags.join(' · ')}]` : '';

        const hasReadyVoice =
          (audioPrefs.mode === 'upload_audio' && Boolean(uploadedAudio?.blob)) ||
          Boolean(generatedAudio?.blob && generatedAudio.blob.size > 0);
        const voiceHint =
          !res.narrationChanged && hasReadyVoice
            ? ' Preserved voiceover is ready — click Export MP4 to re-render with untouched shots.'
            : '';

        setAiBlueprintEditNotice(`${res.summary}${extraHint}${voiceHint}`);
        setStoryboardNotice(`🎯 ${res.summary}${extraHint}`);
      } catch (err) {
        if (!isMountedRef.current) return;
        setAiBlueprintEditError(
          err instanceof Error ? err.message : 'Failed to apply AI Master Blueprint edit.',
        );
      } finally {
        if (isMountedRef.current) {
          setAiBlueprintEditBusy(false);
          setAiPatchBusyShotIndex(null);
        }
      }
    },
    [
      activePreviewShotIndex,
      aiBlueprintEditBusy,
      aiBlueprintEditPrompt,
      aiEditReferenceImage,
      apiKeys,
      applyGlobalMasterPatches,
      audioPrefs.mode,
      brand,
      cinemaStyleSel.activeStyleId,
      generatedAudio?.blob,
      jsonReport.normalized,
      lockedEditShotIndex,
      pushJsonUndoSnapshot,
      onKeyHealthUpdate,
      topicInput,
      uploadedAudio?.blob,
    ],
  );

  // Pro Mode One-Click "Quick Script & Audio Auto-Fill" Handler (Synced with Simple Mode)
  const handleProQuickBuildStoryboardAndSyncAudio = useCallback(async () => {
    const cleanScript = topicInput.trim();
    if (!cleanScript || proQuickBuilding) return;

    setProQuickBuilding(true);
    setSimpleUploadAudioError(null);
    setStoryboardNotice(null);
    setProQuickProgressText('Splitting script verbatim into shots...');

    try {
      const hasUploadedBlob = Boolean(uploadedAudio?.blob && uploadedAudio.blob.size > 0);
      let resolvedAudioDurSec: number | undefined;

      if (hasUploadedBlob && uploadedAudio?.blob) {
        const dur =
          uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2
            ? uploadedAudioDurationSec
            : await resolveAudioBlobDurationSec(uploadedAudio.blob);
        if (dur && dur > 0.2) {
          resolvedAudioDurSec = dur;
          setUploadedAudioDurationSec(dur);
        }
      }

      const activeVoiceId: FreeHindiVoiceId = audioPrefs.freeHindiVoice || 'hi_madhur_male';
      const lockedCharsForPro = resolveLockedSeriesCharacters(cinemaStyleSel.activeStyleId);
      let workingDoc = buildVerbatimScriptStoryboard({
        scriptText: cleanScript,
        targetAudioDurationSec: resolvedAudioDurSec,
        voiceMode: activeVoiceId,
        styleId: cinemaStyleSel.activeStyleId,
        brand,
        preferredCharacters: lockedCharsForPro,
      });

      if (resolvedAudioDurSec && hasUploadedBlob && uploadedAudio?.blob) {
        const decodedUploaded =
          workingDoc.scenes.length > 1
            ? await decodeAudioBlobSafe(uploadedAudio.blob).catch(() => null)
            : null;
        const silenceSnapped = decodedUploaded
          ? detectSilenceSnappedShotDurations(decodedUploaded, workingDoc)
          : undefined;
        const syncedDurs =
          silenceSnapped && silenceSnapped.length === workingDoc.scenes.length
            ? silenceSnapped
            : distributeShotDurationsToAudioSec(workingDoc.scenes, resolvedAudioDurSec);
        workingDoc = {
          ...workingDoc,
          scenes: workingDoc.scenes.map((sc, idx) => {
            const d = syncedDurs[idx] ?? sc.duration_sec;
            return { ...sc, duration_sec: d, durationSec: d };
          }),
        };
        setUploadedAudio((prev) =>
          prev ? { ...prev, shotAudioDurationsSec: syncedDurs } : prev,
        );
        setLastSyncedAudioDurSec(resolvedAudioDurSec);
        if (audioPrefs.mode !== 'upload_audio') {
          const nextAudioPrefs: RenderAudioPrefs = { ...audioPrefs, mode: 'upload_audio' };
          setAudioPrefs(nextAudioPrefs);
          saveAudioPrefs(nextAudioPrefs);
        }
      }

      // Apply active uploaded Style JSON animation rules (defaultLayout, defaultMotionDirection, sceneDirectives)
      if (activeJsonAnimConfig) {
        workingDoc = applyCleanJsonAnimationDirectives(workingDoc, activeJsonAnimConfig);
        workingDoc = applyCinemaStyleToStoryboard({
          storyboard: workingDoc,
          globalStyleId: cinemaStyleSel.activeStyleId,
          topicHint: cleanScript,
          preserveShotOverrides: true,
        });
      }

      const resolvedStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        cleanScript,
        brand.visualPreset,
      );

      const isExplicitLegacyMode = !rich2dSceneEngineEnabled;
      if (!isExplicitLegacyMode) {
        workingDoc = enrichStoryboardWithMasterBlueprint({
          storyboard: workingDoc,
          visualPreset: brand.visualPreset,
          style: resolvedStyle,
          topicHint: cleanScript,
          preferredCharacters: lockedCharsForPro,
        });
      }

      // Immediately commit verbatim storyboard with Master Blueprint 2D scenes
      setJsonText(JSON.stringify(workingDoc, null, 2));
      setElevenLabsSsmlScript(workingDoc.elevenlabs_script);
      setHighlightedShotIndices([]);

      // When Rich 2D / Master Blueprint Engine is ON, keep v5 `blueprintShot` scenes primary —
      // skip legacy `generateAiScriptDrivenCanvasShots` so custom 2D characters & props are never overwritten.
      if (!rich2dSceneEngineEnabled && activeGeminiKeys.length > 0 && resolvedStyle.isBuiltIn) {
        setProQuickProgressText(
          `Generating AI 60fps Canvas (0/${workingDoc.scenes.length})...`,
        );
        const aiRes = await generateAiScriptDrivenCanvasShots({
          storyboard: workingDoc,
          style: resolvedStyle,
          glowIntensity: brandGlowIntensity,
          aspectRatio,
          apiKeys,
          onShotProgress: ({ completed, total }) => {
            if (!isMountedRef.current) return;
            setProQuickProgressText(`Generating AI 60fps Canvas (${completed}/${total})...`);
          },
        });
        if (!isMountedRef.current) return;
        workingDoc = aiRes.storyboard;
        setJsonText(JSON.stringify(workingDoc, null, 2));
        setStoryboardNotice(
          `⚡ Built ${workingDoc.scenes.length} verbatim shots${
            resolvedAudioDurSec ? ` synced to ${resolvedAudioDurSec.toFixed(1)}s audio` : ''
          } · ${aiRes.aiGeneratedCount} bespoke Gemini AI 60fps scenes${
            aiRes.fallbackCount > 0 ? ` + ${aiRes.fallbackCount} 4-layer preset scenes` : ''
          } inside "${resolvedStyle.name}".`,
        );
      } else {
        setStoryboardNotice(
          `⚡ Built ${workingDoc.scenes.length} verbatim shots${
            resolvedAudioDurSec ? ` synced to ${resolvedAudioDurSec.toFixed(1)}s audio` : ''
          } with v5 2D Master Blueprint scenes inside "${resolvedStyle.name}".`,
        );
      }
    } catch (err) {
      setSimpleUploadAudioError(
        err instanceof Error ? err.message : 'Failed to build storyboard from script.',
      );
    } finally {
      if (isMountedRef.current) {
        setProQuickBuilding(false);
        setProQuickProgressText(null);
      }
    }
  }, [
    topicInput,
    proQuickBuilding,
    uploadedAudio,
    uploadedAudioDurationSec,
    audioPrefs,
    cinemaStyleSel.activeStyleId,
    brand,
    activeGeminiKeys.length,
    brandGlowIntensity,
    aspectRatio,
    apiKeys,
    activeJsonAnimConfig,
    applyCleanJsonAnimationDirectives,
  ]);

  // Simple Mode: Upload My Audio (.mp3 / .wav) handlers
  const handleSimpleUploadAudioFile = useCallback(
    async (file: File) => {
      setSimpleUploadAudioError(null);
      setAudioActionError(null);
      setAudioActionNotice(null);

      if (file.size <= 0) {
        setSimpleUploadAudioError(
          `The selected file "${file.name}" is empty. Please choose a valid .mp3 or .wav audio file.`,
        );
        return;
      }
      const sizeMb = file.size / (1024 * 1024);
      if (sizeMb > MAX_UPLOAD_AUDIO_MB) {
        setSimpleUploadAudioError(
          `"${file.name}" is ${sizeMb.toFixed(1)} MB (max ${MAX_UPLOAD_AUDIO_MB} MB). Please choose a smaller audio file.`,
        );
        return;
      }

      stopVoicePersonaSample();
      stopUploadedAudioPreview();

      const dur = await resolveAudioBlobDurationSec(file);
      if (!isMountedRef.current) return;
      if (!dur || dur <= 0.2) {
        setSimpleUploadAudioError(
          `Could not read audio duration from "${file.name}". Please pick a valid .mp3, .wav, or .m4a file.`,
        );
        return;
      }

      const mimeType =
        file.type ||
        (file.name.toLowerCase().endsWith('.wav')
          ? 'audio/wav'
          : file.name.toLowerCase().endsWith('.ogg')
            ? 'audio/ogg'
            : file.name.toLowerCase().endsWith('.m4a')
              ? 'audio/mp4'
              : 'audio/mpeg');

      const uploadedClip: AttachedRenderAudio = {
        source: 'upload_audio',
        blob: file,
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
        label: `${file.name} (${sizeMb >= 1 ? `${sizeMb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`})`,
      };

      setUploadedAudio(uploadedClip);
      setUploadedAudioDurationSec(dur);
      trackEvent('audio_uploaded', {
        mime_type: mimeType,
        duration_sec: Math.round(dur),
        size_kb: Math.max(1, Math.round(file.size / 1024)),
      });
      const nextPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: 'upload_audio',
      };
      setAudioPrefs(nextPrefs);
      saveAudioPrefs(nextPrefs);
      void saveActiveSessionUploadedAudio(activeSessionId, file);
      void persistCurrentProjectToHistory({ overrideUploadedAudio: uploadedClip });
      void syncStoryboardToAudioBlob(file, {
        sourceLabel: file.name,
        snapSilenceOnUpload: true,
        isUploadAudioActive: true,
      });
    },
    [
      activeSessionId,
      audioPrefs,
      persistCurrentProjectToHistory,
      resolveAudioBlobDurationSec,
      stopUploadedAudioPreview,
      stopVoicePersonaSample,
      syncStoryboardToAudioBlob,
    ],
  );

  const handleActivateUploadAudioMode = useCallback(() => {
    setSimpleUploadAudioError(null);
    stopVoicePersonaSample();
    const nextPrefs: RenderAudioPrefs = {
      ...audioPrefs,
      mode: 'upload_audio',
    };
    setAudioPrefs(nextPrefs);
    saveAudioPrefs(nextPrefs);
  }, [audioPrefs, stopVoicePersonaSample]);

  const handleTogglePreviewUploadedAudio = useCallback(async () => {
    if (uploadedAudioPlaying) {
      stopUploadedAudioPreview();
      return;
    }
    if (!uploadedAudio?.blob || !uploadedPreviewUrl) return;
    stopVoicePersonaSample();
    stopUploadedAudioPreview();
    setSimpleUploadAudioError(null);
    try {
      const audio = new Audio(uploadedPreviewUrl);
      uploadedAudioPreviewRef.current = audio;
      globalMediaManager.notifyPlay(audio);
      audio.onended = () => {
        if (isMountedRef.current) setUploadedAudioPlaying(false);
      };
      audio.onpause = () => {
        if (isMountedRef.current && audio.ended === false) {
          setUploadedAudioPlaying(false);
        }
      };
      audio.onerror = () => {
        if (isMountedRef.current) {
          setUploadedAudioPlaying(false);
          setSimpleUploadAudioError('Could not play this audio file in your browser.');
        }
      };
      setUploadedAudioPlaying(true);
      await audio.play();
    } catch (err) {
      if (isMountedRef.current) {
        setUploadedAudioPlaying(false);
        setSimpleUploadAudioError(
          err instanceof Error ? err.message : 'Could not play uploaded audio.',
        );
      }
    }
  }, [
    stopUploadedAudioPreview,
    stopVoicePersonaSample,
    uploadedAudio,
    uploadedAudioPlaying,
    uploadedPreviewUrl,
  ]);

  const handleClearSimpleUploadedAudio = useCallback(() => {
    stopUploadedAudioPreview();
    setSimpleUploadAudioError(null);
    setUploadedAudio(null);
    setUploadedAudioDurationSec(null);
    const nextPrefs: RenderAudioPrefs = {
      ...audioPrefs,
      mode: 'free_hindi_voice',
    };
    setAudioPrefs(nextPrefs);
    saveAudioPrefs(nextPrefs);
  }, [audioPrefs, stopUploadedAudioPreview]);

  // Zero-Config 1-Click Simple Mode Pipeline (1. Script -> 2. Voice & Music -> 3. 60fps Cinema Animations)
  const handleCancelSimpleGeneration = useCallback(() => {
    simpleAbortRef.current?.abort();
    simpleAbortRef.current = null;
    setSimplePipeline({ phase: 'idle', percent: 0, message: '', error: null });
  }, []);

  const handleGenerateSimpleOneMinuteVideo = useCallback(async () => {
    if (
      simplePipeline.phase === 'script' ||
      simplePipeline.phase === 'voice' ||
      simplePipeline.phase === 'render'
    ) {
      return;
    }

    stopVoicePersonaSample();
    stopUploadedAudioPreview();
    setSimpleUploadAudioError(null);

    const isUploadAudioSelected = audioPrefs.mode === 'upload_audio';
    const hasUploadedBlob = Boolean(uploadedAudio?.blob && uploadedAudio.blob.size > 0);
    if (isUploadAudioSelected && !hasUploadedBlob) {
      setSimpleUploadAudioError(
        'Please choose an .mp3 or .wav audio file first, or select one of the Hindi voices above.',
      );
      return;
    }

    const useUploadedAudio = isUploadAudioSelected && hasUploadedBlob;

    simpleAbortRef.current?.abort();
    const ctrl = new AbortController();
    simpleAbortRef.current = ctrl;

    const cleanTopic =
      topicInput.trim() ||
      jsonReport.normalized.title?.trim() ||
      'सुबह सूर्य को जल चढ़ाने और शनि देव के 3 अद्भुत वैदिक नियम';
    if (!topicInput.trim()) setTopicInput(cleanTopic);

    const activeVoiceId: FreeHindiVoiceId = audioPrefs.freeHindiVoice || 'en_neerja_india';
    if (!useUploadedAudio) {
      const nextAudioPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: 'free_hindi_voice',
        freeHindiVoice: activeVoiceId,
      };
      setAudioPrefs(nextAudioPrefs);
      saveAudioPrefs(nextAudioPrefs);
    }

    try {
      // Resolve exact uploaded audio duration up front when using custom audio
      let uploadedDurSec: number | undefined;
      if (useUploadedAudio && uploadedAudio?.blob) {
        const resolvedDur =
          uploadedAudioDurationSec && uploadedAudioDurationSec > 0.2
            ? uploadedAudioDurationSec
            : await resolveAudioBlobDurationSec(uploadedAudio.blob);
        if (ctrl.signal.aborted) return;
        if (!resolvedDur || resolvedDur <= 0.2) {
          throw new Error(
            'Could not read duration from the uploaded audio file. Please choose a valid .mp3 or .wav file.',
          );
        }
        uploadedDurSec = resolvedDur;
        setUploadedAudioDurationSec(resolvedDur);
      }

      // STEP 1: Strictly Lock Uploaded Master Blueprint JSON Shots OR Build Topic/Verbatim Storyboard
      const currentNorm = jsonReport.normalized;
      const isUploadedBlueprintLocked = isStructuredBlueprintStoryboard(currentNorm);

      const isVerbatimMode =
        !isUploadedBlueprintLocked &&
        (useUploadedAudio || looksLikeMultiSentenceVerbatimScript(cleanTopic));
      setSimplePipeline({
        phase: 'script',
        percent: 8,
        message: isUploadedBlueprintLocked
          ? `1. Locking Your Uploaded Master Blueprint (${currentNorm.scenes.length} Exact Shots)...`
          : isVerbatimMode
            ? '1. Matching Your Exact Script to 60fps Scenes...'
            : '1. Writing Script...',
        error: null,
      });

      const canReuseCurrentScript =
        !isVerbatimMode &&
        currentNorm.scenes.length >= 1 &&
        currentNorm.title.trim().toLowerCase() === cleanTopic.toLowerCase();

      const lockedCharsForSimple =
        activeStyleOnlyDna && activeStyleOnlyDna.characters.length > 0
          ? activeStyleOnlyDna.characters
          : resolveLockedSeriesCharacters(cinemaStyleSel.activeStyleId);
      let workingDoc: NormalizedStoryboardDoc;
      if (isUploadedBlueprintLocked) {
        // STRICT MASTER BLUEPRINT LOCK:
        // Never overwrite uploaded Master JSON `shots` with auto-generated scripts or basic shape loops.
        workingDoc = applyCinemaStyleToStoryboard({
          storyboard: currentNorm,
          globalStyleId: cinemaStyleSel.activeStyleId,
          topicHint: currentNorm.title || cleanTopic,
          preserveShotOverrides: true,
        });
      } else if (isVerbatimMode) {
        // Verbatim Script Mode: NEVER rewrite user's pasted script — split exact lines & honor explicit Visual Theme Preset!
        workingDoc = buildVerbatimScriptStoryboard({
          scriptText: cleanTopic,
          targetAudioDurationSec: uploadedDurSec,
          voiceMode: activeVoiceId,
          styleId: cinemaStyleSel.activeStyleId,
          brand,
          respectExplicitPreset: cinemaStyleSel.activeStyleId !== 'auto_match',
          preferredCharacters: lockedCharsForSimple,
        });
      } else if (canReuseCurrentScript) {
        const docWithPreset: NormalizedStoryboardDoc =
          cinemaStyleSel.activeStyleId !== 'auto_match'
            ? { ...currentNorm, preset: brand.visualPreset }
            : currentNorm;
        workingDoc = applyCinemaStyleToStoryboard({
          storyboard: docWithPreset,
          globalStyleId: cinemaStyleSel.activeStyleId,
          topicHint: cleanTopic,
          preserveShotOverrides: true,
        });
      } else {
        // Zero-Config Instant 1-Minute Storyboard (no API key needed, respects explicit 7-preset choice!)
        workingDoc = buildZeroConfigOneMinuteStoryboard({
          topic: cleanTopic,
          voiceMode: activeVoiceId,
          styleId: cinemaStyleSel.activeStyleId,
          brand,
          respectExplicitPreset: cinemaStyleSel.activeStyleId !== 'auto_match',
          preferredCharacters: lockedCharsForSimple,
        });
      }

      if (ctrl.signal.aborted) return;

      // Apply active uploaded Style-Only JSON animation rules ONLY when NOT running a locked Master Blueprint JSON
      // (a Master Blueprint JSON already defines its exact shot-by-shot 2D scenes, characters & props).
      if (!isUploadedBlueprintLocked && activeJsonAnimConfig && workingDoc.scenes.length > 0) {
        workingDoc = applyCleanJsonAnimationDirectives(workingDoc, activeJsonAnimConfig);
        workingDoc = applyCinemaStyleToStoryboard({
          storyboard: workingDoc,
          globalStyleId: cinemaStyleSel.activeStyleId,
          topicHint: cleanTopic,
          preserveShotOverrides: true,
        });
      }

      // Enrich non-blueprint generated Simple Mode shots with Master Video & Scene Blueprint 2D scenes
      // (rich 2D characters, backgrounds, props) so default category scenes NEVER fall back to basic
      // repeating wireframe shapes (mountains/prism/compass/stairs).
      // Strictly skip overwriting already-locked uploaded Master Blueprint shots!
      if (!isUploadedBlueprintLocked && rich2dSceneEngineEnabled && workingDoc.scenes.length > 0) {
        const resolvedStyleForBp = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          cleanTopic,
          brand.visualPreset,
        );
        workingDoc = enrichStoryboardWithMasterBlueprint({
          storyboard: workingDoc,
          visualPreset: brand.visualPreset,
          style: resolvedStyleForBp,
          topicHint: cleanTopic,
          preferredCharacters: lockedCharsForSimple,
        });
        // Preserve complete v5 DNA (2.5D depthPreset, easing, 1080x1920 safe-zone & audio.bgmEnabled)
        workingDoc = applyDirectBlueprintControlsToStoryboard({
          storyboard: workingDoc,
          config: {
            ...proBlueprintConfig,
            renderMode: volumetricRenderMode,
            bgmEnabled: bgmMode !== 'none',
            bgmMode,
          },
          recalculateTiming: false,
          resegmentFromScript: false,
          brand,
          activeStyle: resolvedStyleForBp,
        });
        if (activeStyleOnlyDna) {
          workingDoc = {
            ...workingDoc,
            ...(activeStyleOnlyDna.assetLibrary
              ? { assetLibrary: activeStyleOnlyDna.assetLibrary }
              : {}),
            scenes: workingDoc.scenes.map((sc) => {
              const bp = sc.customAnim?.blueprintShot;
              if (!bp) return sc;
              return {
                ...sc,
                customAnim: {
                  ...(sc.customAnim || {}),
                  blueprintShot: {
                    ...bp,
                    depthPreset: activeStyleOnlyDna.defaultDepthPreset,
                    easing: activeStyleOnlyDna.defaultEasing,
                    captionAutoShrink: activeStyleOnlyDna.devanagariAutoShrink,
                  },
                },
              };
            }),
          };
        }
      }

      workingDoc = {
        ...workingDoc,
        audio: {
          ...(workingDoc.audio || { bgmEnabled: bgmMode !== 'none' }),
          voiceMode: activeVoiceId,
        },
      };

      setJsonText(JSON.stringify(workingDoc, null, 2));
      setElevenLabsSsmlScript(workingDoc.elevenlabs_script);
      setHighlightedShotIndices([]);
      setSimplePipeline({
        phase: 'voice',
        percent: 30,
        message: useUploadedAudio
          ? '2. Syncing Your Uploaded Audio & Music...'
          : '2. Creating Voice & Music...',
        error: null,
      });

      // STEP 2: Uploaded Audio Sync OR Creating Voice & Music
      let audioBlobForRender: Blob | null = null;
      let lockedShotDurs: number[] | undefined;
      let lockedShotTurnTimings: ShotDialogueTurnTiming[][] | undefined;

      if (useUploadedAudio && uploadedAudio?.blob && uploadedDurSec) {
        audioBlobForRender = uploadedAudio.blob;
        const decodedUploadedBuf =
          workingDoc.scenes.length > 1
            ? await decodeAudioBlobSafe(uploadedAudio.blob).catch(() => null)
            : null;
        if (ctrl.signal.aborted) return;
        const silenceSnappedDurs = decodedUploadedBuf
          ? detectSilenceSnappedShotDurations(decodedUploadedBuf, workingDoc)
          : undefined;
        const syncResult = syncStoryboardAudioDurationsPreservingBlueprint({
          storyboard: workingDoc,
          audioDurationSec: uploadedDurSec,
          silenceSnappedDurations:
            silenceSnappedDurs && silenceSnappedDurs.length === workingDoc.scenes.length
              ? silenceSnappedDurs
              : undefined,
          brand,
          topicHint: cleanTopic,
        });
        workingDoc = syncResult.syncedDoc;
        lockedShotDurs = syncResult.shotDurationsSec;
        const syncedSimpleJson = JSON.stringify(workingDoc, null, 2);
        lastPreFlightSanitizedRef.current = syncedSimpleJson;
        setLastSyncedAudioDurSec(uploadedDurSec);
        setUploadedAudio((prev) =>
          prev ? { ...prev, shotAudioDurationsSec: lockedShotDurs } : prev,
        );
        setJsonText(syncedSimpleJson);
        setSimplePipeline({
          phase: 'voice',
          percent: 52,
          message:
            silenceSnappedDurs && silenceSnappedDurs.length === workingDoc.scenes.length
              ? '2. Syncing Uploaded Audio (Silence-Snapped)...'
              : '2. Syncing Your Uploaded Audio & Music...',
          error: null,
        });
      } else {
        const prosodyScript = buildProsodyNarrationForVoice(workingDoc);
        const workingVoiceSpecs = buildStoryboardVoiceSpecs(workingDoc);
        const workingVoiceSpecSig = buildVoiceSpecsSignature(workingVoiceSpecs);
        const workingHoldEndSecs = workingDoc.scenes.map((s) =>
          Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0)),
        );
        const holdSig = workingHoldEndSecs.some((h) => h > 0.01)
          ? `|h:${workingHoldEndSecs.map((h) => h.toFixed(2)).join(',')}`
          : '';
        const langSig = workingDoc.language ? `|lang:${workingDoc.language}` : '';
        const expectedSig = `free_hindi|${activeVoiceId}|${workingVoiceSpecSig}${holdSig}${langSig}|${prosodyScript}`;

        if (
          generatedAudio?.blob &&
          generatedAudio.blob.size > 1024 &&
          generatedAudio.source === 'free_hindi_voice' &&
          generatedAudioSignature === expectedSig
        ) {
          audioBlobForRender = generatedAudio.blob;
          lockedShotDurs = generatedAudio.shotAudioDurationsSec;
          lockedShotTurnTimings = generatedAudio.shotTurnTimingsSec;
        } else {
          const shotTexts = workingDoc.scenes.map((s) => {
            const turnText = Array.isArray(s.customAnim?.blueprintShot?.dialogueTurns)
              ? s.customAnim!.blueprintShot!.dialogueTurns!
                  .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
                  .filter(Boolean)
                  .join(' ')
              : '';
            return sanitizeScriptForTts(s.narration || turnText || s.caption || '', {
              preserveSsmlBreaks: false,
            });
          });
          const workingFallbackDurationsSec = workingDoc.scenes.map((s) =>
            Math.max(0.5, Math.min(20, Number(s.duration_sec || s.durationSec || 4) || 4)),
          );
          const voiceMeta =
            FREE_HINDI_VOICES.find((v) => v.id === activeVoiceId) || FREE_HINDI_VOICES[0];

          const attachTtsResult = (
            ttsRes: Awaited<ReturnType<typeof generateFreeUnlimitedHindiVoice>>,
          ) => {
            if (!ttsRes.blob || ttsRes.blob.size <= 1024) {
              throw new Error('Synthesized voiceover audio was empty.');
            }
            audioBlobForRender = ttsRes.blob;
            if (ttsRes.shotAudioDurationsSec.length === workingDoc.scenes.length) {
              lockedShotDurs = ttsRes.shotAudioDurationsSec;
            }
            if (
              ttsRes.shotTurnTimingsSec &&
              ttsRes.shotTurnTimingsSec.length === workingDoc.scenes.length
            ) {
              lockedShotTurnTimings = ttsRes.shotTurnTimingsSec;
            }
            const clip: AttachedRenderAudio = {
              source: 'free_hindi_voice',
              blob: ttsRes.blob,
              fileName: `omniflow_voice_${activeVoiceId}.${ttsRes.extension}`,
              mimeType: ttsRes.mimeType || 'audio/wav',
              sizeBytes: ttsRes.blob.size,
              label: voiceMeta.label,
              voiceName: voiceMeta.label,
              modelId: ttsRes.providerLabel,
              shotAudioDurationsSec: lockedShotDurs,
              ...(lockedShotTurnTimings ? { shotTurnTimingsSec: lockedShotTurnTimings } : {}),
            };
            setGeneratedAudio(clip);
            setGeneratedAudioSignature(expectedSig);
          };

          if (isEffectiveOffline) {
            audioBlobForRender = uploadedAudio?.blob || null;
          } else {
            try {
              const docAutoExtend = Boolean(workingDoc.audio?.autoExtendDuration);
              const workingShotAutoExtendFlags = workingDoc.scenes.map((s) =>
                typeof s.customAnim?.blueprintShot?.autoExtendDuration === 'boolean'
                  ? s.customAnim.blueprintShot.autoExtendDuration
                  : docAutoExtend,
              );
              const ttsRes = await generateFreeUnlimitedHindiVoice({
                text: prosodyScript,
                shotTexts,
                shotVoiceSpecs: workingVoiceSpecs,
                shotHoldEndSecs: workingHoldEndSecs,
                shotFallbackDurationsSec: workingFallbackDurationsSec,
                autoExtendDuration: docAutoExtend,
                shotAutoExtendFlags: workingShotAutoExtendFlags,
                voiceId: activeVoiceId,
                language: workingDoc.language,
                apiKeys,
                signal: ctrl.signal,
                onStatus: () => {
                  if (isMountedRef.current) {
                    setSimplePipeline((prev) => ({
                      ...prev,
                      phase: 'voice',
                      percent: Math.min(54, prev.percent + 4),
                      message: '2. Creating Voice & Music...',
                    }));
                  }
                },
              });
              attachTtsResult(ttsRes);
            } catch (primaryErr) {
              if (ctrl.signal.aborted) return;
              const primaryMsg =
                primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
              let fallbackErrMsg: string | null = null;
              // Guaranteed Tier-3 direct Free Server fallback preserving exact voice gender & regional language
              if (
                activeVoiceId === 'hi_swara_natural' ||
                activeVoiceId === 'hi_dialogue_swara_madhur' ||
                activeVoiceId === 'en_neerja_india' ||
                activeVoiceId === 'mr_marathi' ||
                activeVoiceId === 'gu_gujarati' ||
                activeVoiceId === 'bn_bengali'
              ) {
                const preferredLang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' =
                  activeVoiceId === 'en_neerja_india'
                    ? 'en'
                    : activeVoiceId === 'mr_marathi'
                      ? 'mr'
                      : activeVoiceId === 'gu_gujarati'
                        ? 'gu'
                        : activeVoiceId === 'bn_bengali'
                          ? 'bn'
                          : 'hi';
                try {
                  const fallbackRes = await synthesizeDirectFemaleFallbackWithWarmthEq({
                    text: prosodyScript,
                    shotTexts,
                    preferredLang,
                    signal: ctrl.signal,
                  });
                  attachTtsResult(fallbackRes);
                } catch (fbErr) {
                  fallbackErrMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
                  audioBlobForRender = null;
                }
              } else {
                const preferredMaleLang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' =
                  activeVoiceId === 'en_prabhat_male'
                    ? 'en'
                    : activeVoiceId === 'mr_manohar_male'
                      ? 'mr'
                      : activeVoiceId === 'gu_niranjan_male'
                        ? 'gu'
                        : activeVoiceId === 'bn_bashkar_male'
                          ? 'bn'
                          : 'hi';
                try {
                  const fallbackRes = await synthesizeDirectMaleFallbackWithPitchAndWarmthEq({
                    text: prosodyScript,
                    shotTexts,
                    preferredLang: preferredMaleLang,
                    signal: ctrl.signal,
                  });
                  attachTtsResult(fallbackRes);
                } catch (fbErr) {
                  fallbackErrMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
                  audioBlobForRender = null;
                }
              }

              if (!audioBlobForRender) {
                const is404Failure =
                  isTtsEndpoint404Error(primaryMsg) || isTtsEndpoint404Error(fallbackErrMsg);
                const diagMsg = is404Failure
                  ? `[TTS_ENDPOINT_404] Server TTS endpoint returned HTTP 404 on this host (${primaryMsg}${fallbackErrMsg ? `; fallback: ${fallbackErrMsg}` : ''}).`
                  : `Voiceover synthesis failed (${primaryMsg}${fallbackErrMsg ? `; fallback: ${fallbackErrMsg}` : ''}).`;
                console.warn('[CreatorRenderStudio] Simple Pipeline TTS failure:', diagMsg);
                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                  setAudioActionNotice(
                    'Network offline during voice synthesis — exporting local video without cloud TTS.',
                  );
                } else {
                  setAudioActionError(diagMsg);
                  throw new Error(
                    is404Failure
                      ? `${diagMsg} Upload your own audio file or switch to Offline / Silent Mode to continue rendering.`
                      : `${diagMsg} Please retry, upload audio, or enable Offline/Silent Mode so we never silently export a voiceless video.`,
                  );
                }
              }
            }
          }
        }
      }

      if (ctrl.signal.aborted) return;

      // STEP 3: Rendering Cinema Animations
      setSimplePipeline({
        phase: 'render',
        percent: 58,
        message: '3. Rendering Cinema Animations...',
        error: null,
      });

      const activeSimpleBrand: CreatorBrandProfile = {
        ...brand,
        visualPreset: workingDoc.preset || brand.visualPreset,
      };
      const simpleDocDisablesBgm =
        workingDoc.audio?.bgmEnabled === false || workingDoc.audio?.bgmMode === 'none';
      const effectiveBgmMode: BgmMode = simpleDocDisablesBgm ? 'none' : bgmMode;
      if (effectiveBgmMode === 'upload_bgm' && !bgmBlob) {
        setAudioActionNotice(
          'Custom BGM mode is selected without an uploaded MP3/WAV file — exporting video without background music.',
        );
      }
      const shouldRequireVoiceAudio =
        !isEffectiveOffline &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        Boolean(useUploadedAudio || audioBlobForRender);
      const result = await exportBrowserNativeMp4({
        storyboard: workingDoc,
        brand: activeSimpleBrand,
        theme: motionTheme,
        aspectRatio,
        resolution,
        fps,
        audioBlob: audioBlobForRender,
        autoSynthesizeVoice: audioPrefs.mode !== 'silent',
        allowOfflineVocalFallback: true,
        voiceMode: activeVoiceId,
        onVoiceStatus: (voiceStatus) => {
          if (!isMountedRef.current) return;
          if (voiceStatus.state === 'failed') {
            setAudioActionError(voiceStatus.badge);
          } else if (voiceStatus.state === 'ready' || voiceStatus.state === 'fallback') {
            setAudioActionNotice(voiceStatus.badge);
          }
        },
        requireVoiceAudio: shouldRequireVoiceAudio,
        audioSourceLabel: useUploadedAudio
          ? uploadedAudio!.fileName
          : audioBlobForRender
            ? 'Neural Hindi Voice'
            : 'Free Unlimited Hindi Voice',
        shotAudioDurationsSec: lockedShotDurs,
        shotTurnTimingsSec: lockedShotTurnTimings,
        bgmMode: effectiveBgmMode,
        bgmBlob: effectiveBgmMode === 'upload_bgm' ? bgmBlob : null,
        enableAutoSfx,
        enableOutro: false,
        enableLowerThird: false,
        visualStyleMode,
        enable3dCharacter: false,
        rich2dSceneEngineEnabled,
        renderMode: volumetricRenderMode,
        exportFullRes3d,
        signal: ctrl.signal,
        onProgress: (info) => {
          if (isMountedRef.current) {
            const nextPct = 58 + Math.round((info.percent / 100) * 41);
            const nextMsg = `3. Rendering ${resolution} ${fps}fps (${aspectRatio})...`;
            setSimplePipeline((prev) =>
              prev.phase === 'render' && prev.percent === nextPct && prev.message === nextMsg
                ? prev
                : {
                    phase: 'render',
                    percent: nextPct,
                    message: nextMsg,
                    error: null,
                  },
            );
          }
        },
      });

      if (ctrl.signal.aborted || !isMountedRef.current) return;

      setExportResult(result);
      void saveActiveSessionRenderedMp4(activeSessionId, result.blob);
      void persistCurrentProjectToHistory({
        overrideStoryboard: workingDoc,
        overrideBrand: activeSimpleBrand,
        renderedResult: result,
      });
      setSimplePipeline({
        phase: 'done',
        percent: 100,
        message: useUploadedAudio
          ? `Your audio-synced ${result.width}×${result.height} @ ${result.fps}fps video is ready!`
          : `Your ${result.width}×${result.height} @ ${result.fps}fps cinema video is ready!`,
        error: null,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (isMountedRef.current) {
          setSimplePipeline({ phase: 'idle', percent: 0, message: '', error: null });
        }
        return;
      }
      if (isMountedRef.current) {
        setSimplePipeline({
          phase: 'error',
          percent: 0,
          message: '',
          error:
            err instanceof Error
              ? err.message
              : 'Something went wrong while creating the video. Please try again.',
        });
      }
    } finally {
      simpleAbortRef.current = null;
    }
  }, [
    activeSessionId,
    persistCurrentProjectToHistory,
    simplePipeline.phase,
    stopVoicePersonaSample,
    stopUploadedAudioPreview,
    topicInput,
    jsonReport.normalized,
    audioPrefs,
    uploadedAudio,
    uploadedAudioDurationSec,
    resolveAudioBlobDurationSec,
    cinemaStyleSel.activeStyleId,
    brand,
    buildProsodyNarrationForVoice,
    generatedAudio,
    generatedAudioSignature,
    apiKeys,
    activeGeminiKeys.length,
    brandGlowIntensity,
    bgmMode,
    bgmBlob,
    motionTheme,
    aspectRatio,
    resolution,
    fps,
    enableAutoSfx,
    visualStyleMode,
    activeJsonAnimConfig,
    applyCleanJsonAnimationDirectives,
    activeStyleOnlyDna,
    proBlueprintConfig,
    isEffectiveOffline,
    resolveLockedSeriesCharacters,
    rich2dSceneEngineEnabled,
    volumetricRenderMode,
  ]);

  const handleUpdateShotCustomAnim = useCallback(
    (shotIndex: number, spec: ShotCustomAnimationSpec | undefined) => {
      const current = jsonReport.normalized;
      if (!current.scenes || shotIndex < 0 || shotIndex >= current.scenes.length) return;
      const nextScenes = current.scenes.map((sc, idx) =>
        idx === shotIndex ? { ...sc, customAnim: spec } : sc,
      );
      setJsonText(JSON.stringify({ ...current, scenes: nextScenes }, null, 2));
    },
    [jsonReport.normalized],
  );

  // Hydrate Character DNA store on mount + ensure returning to tab NEVER restarts render/download
  useEffect(() => {
    void initCharacterDnaStore();
    if (!activeAbortRef.current) {
      setExportProgress((prev) =>
        prev.state === 'rendering'
          ? { state: 'idle', percent: 0, frameIndex: 0, totalFrames: 0, message: '' }
          : prev,
      );
    }
    const handleVisibilityReset = () => {
      if (document.visibilityState === 'visible' && !activeAbortRef.current) {
        setExportProgress((prev) =>
          prev.state === 'rendering'
            ? { state: 'idle', percent: 0, frameIndex: 0, totalFrames: 0, message: '' }
            : prev,
        );
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityReset);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityReset);
    };
  }, []);

  const deviceCapabilities = useMemo(() => detectDeviceCapabilities(), []);
  const providerTierStatus = useMemo(
    () => resolveActiveProviderTier(apiKeys, audioPrefs.elevenLabsApiKey),
    [apiKeys, audioPrefs.elevenLabsApiKey],
  );

  // Compact "✨ AI Auto-Setup from Idea" One-Prompt Autonomous Production bar (Real AI Only + 15s per-model failover + Offline Local fallback)
  const handleRunIdeaAutoSetup = async (overrideIdea?: string) => {
    const promptText = (overrideIdea ?? ideaAutoPrompt).trim();
    if (!promptText || aiRequestInFlightRef.current || runningIdeaAutoSetup || generatingStoryboard) {
      return;
    }
    if (overrideIdea) setIdeaAutoPrompt(overrideIdea);

    if (isEffectiveOffline) {
      setTopicInput(promptText);
      const activeStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        promptText,
        brand.visualPreset,
      );
      const compiled = compileScriptToV5BlueprintJson({
        script: promptText,
        title: promptText.slice(0, 48),
        brand,
        activeStyle,
        config: { ...proBlueprintConfig, bgmEnabled: bgmMode !== 'none', bgmMode },
        aspectRatio,
      });
      setJsonText(JSON.stringify(compiled.storyboard, null, 2));
      setRich2dSceneEngineEnabled(true);
      saveRich2dSceneEngineEnabled(true);
      setIdeaAutoError(null);
      setIdeaAutoNotice(
        `Offline Local Engine built ${compiled.shotCount} sanitized 2D/2.5D shots (${compiled.totalDurationSec.toFixed(1)}s) with zero internet/API calls.`,
      );
      return;
    }

    aiRequestInFlightRef.current = 'auto_setup';
    const controller = new AbortController();
    aiRequestAbortRef.current = controller;

    setRunningIdeaAutoSetup(true);
    setIdeaAutoError(null);
    setIdeaAutoNotice(null);
    setIdeaAutoStatus('Connecting to real AI Director (15s per-model failover)...');
    setAiErrorToast(null);

    try {
      const result = await runAutonomousOnePromptProduction({
        ideaPrompt: promptText,
        apiKeys,
        signal: controller.signal,
        onKeyHealthUpdate,
        activeBrand: brand,
        onProgress: (status) => {
          if (isMountedRef.current) setIdeaAutoStatus(status);
        },
      });
      if (!isMountedRef.current) return;
      const applied = applyAutoSetupConfig(
        result.config,
        `One-Prompt Studio (${result.providerLabel})`,
        { preserveActiveBrand: true },
      );
      let finalStoryboard = applied.nextStoryboard;
      let finalBrand = applied.nextBrand;
      if (result.isDialogueMode) {
        setVisualStyleMode('digital_human_3d');
        savePersistedCinemaVisualStyle('digital_human_3d');
      }
      if (autoPilotEnabled) {
        const autoApplied = applyScriptAutoPilot(
          applied.nextStoryboard,
          result.config.topic,
          applied.nextBrand,
          { respectDialogueMode: result.isDialogueMode },
        );
        finalStoryboard = autoApplied.analysis.enrichedStoryboard;
        finalBrand = autoApplied.nextBrand;
      }
      const isExplicitLegacyAuto = !rich2dSceneEngineEnabled;
      if (!isExplicitLegacyAuto && !result.isDialogueMode) {
        const resolvedAutoStyle = resolveEffectiveCinemaStyle(
          cinemaStyleSel.activeStyleId,
          result.config.topic,
          finalBrand.visualPreset,
        );
        finalStoryboard = enrichStoryboardWithMasterBlueprint({
          storyboard: finalStoryboard,
          visualPreset: finalBrand.visualPreset,
          style: resolvedAutoStyle,
          topicHint: result.config.topic,
          preferredCharacters: resolveLockedSeriesCharacters(cinemaStyleSel.activeStyleId),
        });
        setJsonText(JSON.stringify(finalStoryboard, null, 2));
      }
      setHighlightedShotIndices([]);
      setAiBlueprintEditNotice(null);
      const nextSessId = createNewMp4SessionId();
      setActiveSessionId(nextSessId);
      setGeneratedAudio(null);
      setGeneratedAudioSignature('');
      setExportResult(null);
      generatedShotBlobsRef.current = [];
      void persistCurrentProjectToHistory({
        sessionId: nextSessId,
        overrideStoryboard: finalStoryboard,
        overrideTopic: result.config.topic,
        overrideBrand: finalBrand,
        overrideGeneratedAudio: null,
        renderedResult: null,
      });
      setIdeaAutoNotice(
        `Broadcast Ready for "${finalBrand.brandName}": ${result.config.formatLabel} · ~${result.detectedDurationSec}s (${finalStoryboard.scenes.length} shots${result.isDialogueMode ? ' · Dual-Character 3D Dialogue' : autoPilotEnabled ? ' · ⚡ Auto-Pilot Faceless 3D Mix' : ' · Pure 3D'}) via ${result.providerLabel}.`,
      );
    } catch (err) {
      if (!isMountedRef.current) return;
      const errMsg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'All real AI providers failed to auto-configure MP4 Studio. Please retry.';
      setIdeaAutoError(errMsg);
      setAiErrorToast({
        source: 'auto_setup',
        message: errMsg,
        retryIdea: promptText,
      });
    } finally {
      aiRequestInFlightRef.current = null;
      if (aiRequestAbortRef.current === controller) {
        aiRequestAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setRunningIdeaAutoSetup(false);
        setIdeaAutoStatus(null);
      }
    }
  };

  // Consume incoming drafts from MP4 Studio Director Chat mode handoff safely
  const consumedDraftIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!incomingDraft || consumedDraftIdRef.current === incomingDraft.id) return;
    consumedDraftIdRef.current = incomingDraft.id;

    // SURGICAL SINGLE-SHOT / MASTER BLUEPRINT PATCH PATH:
    // Strictly preserve activeSessionId, untouched shots, and existing voiceover audio!
    if (incomingDraft.isSurgicalPatch) {
      if (incomingDraft.globalPatches) {
        applyGlobalMasterPatches(incomingDraft.globalPatches);
      }
      const patchedDoc = incomingDraft.storyboard;
      setJsonText(JSON.stringify(patchedDoc, null, 2));
      if (incomingDraft.preserveVoiceover === false) {
        setElevenLabsSsmlScript(patchedDoc.elevenlabs_script);
        setGeneratedAudio(null);
        setGeneratedAudioSignature('');
      }
      if (incomingDraft.routedBgmFile) {
        setBgmBlob(incomingDraft.routedBgmFile);
        setBgmFileName(incomingDraft.routedBgmFile.name);
        setBgmMode('upload_bgm');
        savePersistedBgmMode('upload_bgm');
        void savePersistedCustomBgm(incomingDraft.routedBgmFile, incomingDraft.routedBgmFile.name);
      }
      if (incomingDraft.routedVoiceoverFile) {
        const f = incomingDraft.routedVoiceoverFile;
        const clip: AttachedRenderAudio = {
          source: 'upload_audio',
          blob: f,
          fileName: f.name,
          mimeType: f.type || 'audio/mpeg',
          sizeBytes: f.size,
          label: `Chat Voiceover: ${f.name}`,
        };
        setUploadedAudio(clip);
        void saveActiveSessionUploadedAudio(activeSessionId, f);
        setAudioPrefs((prev) => ({ ...prev, mode: 'upload_audio' }));
      }
      if (incomingDraft.routedGlobalBackdropUrl) {
        setBackgroundImageUrl(incomingDraft.routedGlobalBackdropUrl);
      }

      const patchedIndices = incomingDraft.patchedShotIndices || [];
      setHighlightedShotIndices(patchedIndices);
      if (patchedIndices.length > 0) {
        setDirectorPanelOpen(true);
      }
      const summaryMsg =
        incomingDraft.patchSummary ||
        (patchedIndices.length > 0
          ? `Surgically patched Shot${patchedIndices.length > 1 ? 's' : ''} ${patchedIndices
              .map((i) => `#${i + 1}`)
              .join(', ')} — untouched shots & voiceover preserved.`
          : 'Updated Master Blueprint settings — all shots & voiceover preserved.');
      setAiBlueprintEditNotice(summaryMsg);
      setStoryboardNotice(`🎯 ${summaryMsg}`);
      onConsumeIncomingDraft?.();
      return;
    }

    let effectiveStoryboard = incomingDraft.storyboard;
    let effectiveBrand = brand;
    const nextSessionId = createNewMp4SessionId();
    setActiveSessionId(nextSessionId);
    setGeneratedAudio(null);
    setGeneratedAudioSignature('');
    setExportResult(null);
    setActivePreviewShotIndex(0);
    setHighlightedShotIndices([]);
    setAiBlueprintEditNotice(null);
    generatedShotBlobsRef.current = [];
    clearStaticBackgroundCache();

    if (incomingDraft.autoConfig) {
      const applied = applyAutoSetupConfig(incomingDraft.autoConfig, incomingDraft.sourceLabel, {
        preserveActiveBrand: true,
      });
      effectiveStoryboard = applied.nextStoryboard;
      effectiveBrand = applied.nextBrand;
    } else {
      const formatted = JSON.stringify(incomingDraft.storyboard, null, 2);
      setTopicInput(incomingDraft.topicHint || incomingDraft.storyboard.title);
      setJsonText(formatted);
      setElevenLabsSsmlScript(incomingDraft.storyboard.elevenlabs_script);
      setStoryboardNotice(
        `Loaded auto-repaired draft from ${incomingDraft.sourceLabel} (${incomingDraft.storyboard.scenes.length} scenes).`,
      );
    }

    if (autoPilotEnabled) {
      const autoApplied = applyScriptAutoPilot(
        effectiveStoryboard,
        incomingDraft.topicHint || effectiveStoryboard.title,
        effectiveBrand,
      );
      effectiveStoryboard = autoApplied.analysis.enrichedStoryboard;
      effectiveBrand = autoApplied.nextBrand;
    }

    // Apply active/locked Global Cinema Visual Style & enrich Master Blueprint 2D scenes automatically
    effectiveStoryboard = applyCinemaStyleToStoryboard({
      storyboard: effectiveStoryboard,
      globalStyleId: cinemaStyleSel.activeStyleId,
      topicHint: incomingDraft.topicHint || effectiveStoryboard.title,
      preserveShotOverrides: true,
    });
    const isExplicitLegacyDraft = !rich2dSceneEngineEnabled;
    if (!isExplicitLegacyDraft) {
      const resolvedIncomingStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        incomingDraft.topicHint || effectiveStoryboard.title,
        effectiveBrand.visualPreset,
      );
      effectiveStoryboard = enrichStoryboardWithMasterBlueprint({
        storyboard: effectiveStoryboard,
        visualPreset: effectiveBrand.visualPreset,
        style: resolvedIncomingStyle,
        topicHint: incomingDraft.topicHint || effectiveStoryboard.title,
        preferredCharacters: resolveLockedSeriesCharacters(cinemaStyleSel.activeStyleId),
      });
    }
    setJsonText(JSON.stringify(effectiveStoryboard, null, 2));

    // Apply any directly routed Chat media attachments (Custom BGM, Custom Voiceover, Global Backdrop)
    if (incomingDraft.routedBgmFile) {
      setBgmBlob(incomingDraft.routedBgmFile);
      setBgmFileName(incomingDraft.routedBgmFile.name);
      setBgmMode('upload_bgm');
      savePersistedBgmMode('upload_bgm');
      void savePersistedCustomBgm(incomingDraft.routedBgmFile, incomingDraft.routedBgmFile.name);
      setAudioActionNotice(
        `Chat BGM saved to IndexedDB & routed to Section 3: "${incomingDraft.routedBgmFile.name}" (Auto-Ducking ~16%).`,
      );
    }
    let routedUploadedClip: AttachedRenderAudio | null = null;
    if (incomingDraft.routedVoiceoverFile) {
      const f = incomingDraft.routedVoiceoverFile;
      routedUploadedClip = {
        source: 'upload_audio',
        blob: f,
        fileName: f.name,
        mimeType: f.type || 'audio/mpeg',
        sizeBytes: f.size,
        label: `Chat Voiceover: ${f.name}`,
      };
      setUploadedAudio(routedUploadedClip);
      void saveActiveSessionUploadedAudio(nextSessionId, f);
      setAudioPrefs((prev) => ({ ...prev, mode: 'upload_audio' }));
      setAudioActionNotice(`Chat Voiceover routed: "${f.name}".`);
    } else {
      const incomingVoice =
        incomingDraft.voicePersona ||
        (incomingDraft.autoConfig?.voicePersona as FreeHindiVoiceId | undefined) ||
        detectVoicePersonaFromScript(
          effectiveStoryboard.elevenlabs_script || effectiveStoryboard.narration,
        ).voicePersona;
      const lockedMaleChoice = userLockedVoiceInSessionRef.current;
      const keepLockedMaleChoice =
        lockedMaleChoice && isExplicitMaleFreeVoiceId(lockedMaleChoice)
          ? lockedMaleChoice
          : null;
      if (keepLockedMaleChoice || incomingVoice) {
        const finalIncomingVoice = keepLockedMaleChoice || incomingVoice!;
        setAudioPrefs((prev) => {
          const nextPrefs: RenderAudioPrefs = {
            ...prev,
            mode: 'free_hindi_voice',
            freeHindiVoice: finalIncomingVoice,
          };
          saveAudioPrefs(nextPrefs);
          return nextPrefs;
        });
      }
    }
    if (incomingDraft.routedGlobalBackdropUrl) {
      setBackgroundImageUrl(incomingDraft.routedGlobalBackdropUrl);
    }

    void persistCurrentProjectToHistory({
      sessionId: nextSessionId,
      overrideStoryboard: effectiveStoryboard,
      overrideTopic: incomingDraft.topicHint || effectiveStoryboard.title,
      overrideBrand: effectiveBrand,
      overrideGeneratedAudio: null,
      overrideUploadedAudio: routedUploadedClip,
      renderedResult: null,
    });

    onConsumeIncomingDraft?.();

    // Manual Trigger Only: NEVER auto-call Gemini TTS or ElevenLabs in the background when a script loads.
    // This eliminates unexpected HTTP 429 errors and protects API quota until the user clicks "Generate & Preview".
    if (!incomingDraft.routedVoiceoverFile && effectiveStoryboard.narration.trim()) {
      setAudioActionNotice(
        'Script loaded & cleaned for TTS. Click "Generate & Preview" below when ready to synthesize voiceover.',
      );
    }
  }, [
    incomingDraft,
    applyAutoSetupConfig,
    brand,
    persistCurrentProjectToHistory,
    onConsumeIncomingDraft,
    autoPilotEnabled,
    applyScriptAutoPilot,
  ]);

  // Keep Live MP4 Studio Snapshot synced so Chat Director can apply iterative natural-language edits
  useEffect(() => {
    saveLiveMp4ProjectSnapshot({
      storyboard: jsonReport.normalized,
      topicHint: topicInput || jsonReport.normalized.title,
      aspectRatio,
      bgmMode,
      updatedAt: Date.now(),
    });
  }, [jsonReport.normalized, topicInput, aspectRatio, bgmMode]);

  const bgmEnabled = bgmMode !== 'none';

  useEffect(() => {
    if (bgmMode !== 'none') {
      lastActiveBgmModeRef.current = bgmMode;
    }
  }, [bgmMode]);

  // Keep JSON audio.bgmEnabled / audio.bgmMode === 'none' synced whenever user edits JSON manually
  useEffect(() => {
    const jsonBgmEnabled = jsonReport.normalized.audio?.bgmEnabled;
    const jsonBgmMode = jsonReport.normalized.audio?.bgmMode;
    const explicitlyOff = jsonBgmEnabled === false || jsonBgmMode === 'none';
    if (explicitlyOff && bgmMode !== 'none') {
      setBgmMode('none');
      savePersistedBgmMode('none');
    }
  }, [jsonReport.normalized.audio?.bgmEnabled, jsonReport.normalized.audio?.bgmMode, bgmMode]);

  // Keep JSON audio.cinemaSfx synced whenever user edits JSON manually (omitted keeps current/true legacy parity)
  useEffect(() => {
    const jsonCinemaSfx = jsonReport.normalized.audio?.cinemaSfx;
    if (typeof jsonCinemaSfx === 'boolean' && jsonCinemaSfx !== enableAutoSfx) {
      setEnableAutoSfx(jsonCinemaSfx);
    }
  }, [jsonReport.normalized.audio?.cinemaSfx, enableAutoSfx]);

  const syncAudioFieldsIntoJson = useCallback(
    (
      nextBgmEnabled: boolean,
      nextBgmMode: BgmMode,
      extractedSourceMode?: ExtractedAudioMixMode,
      nextCinemaSfx?: boolean,
    ) => {
      const currentDoc = jsonReport.normalized;
      const resolvedCinemaSfx =
        typeof nextCinemaSfx === 'boolean'
          ? nextCinemaSfx
          : currentDoc.audio?.cinemaSfx;
      const nextDoc: NormalizedStoryboardDoc = {
        ...currentDoc,
        audio: {
          ...(currentDoc.audio || {}),
          bgmEnabled: nextBgmEnabled,
          bgmMode: nextBgmEnabled ? nextBgmMode : 'none',
          ...(typeof resolvedCinemaSfx === 'boolean' ? { cinemaSfx: resolvedCinemaSfx } : {}),
          ...(extractedSourceMode ? { extractedSourceMode } : {}),
        },
      };
      setJsonText(JSON.stringify(nextDoc, null, 2));
    },
    [jsonReport.normalized],
  );

  const handleSelectMotionTheme = useCallback((nextTheme: BrowserMotionThemeId) => {
    setMotionTheme(nextTheme);
    recordStylePreferenceSignal({ theme: nextTheme });
  }, []);

  const handleSelectBgmMode = useCallback(
    (nextBgm: BgmMode) => {
      const enabled = nextBgm !== 'none';
      if (enabled) {
        lastActiveBgmModeRef.current = nextBgm;
      }
      setBgmMode(nextBgm);
      savePersistedBgmMode(nextBgm);
      recordStylePreferenceSignal({ bgmMode: nextBgm });
      setProBlueprintConfig((prev) => {
        const next = { ...prev, bgmEnabled: enabled, bgmMode: nextBgm };
        saveProBlueprintConfig(next);
        return next;
      });
      syncAudioFieldsIntoJson(enabled, nextBgm);
    },
    [syncAudioFieldsIntoJson],
  );

  const handleToggleMasterBgm = useCallback(
    (enabled: boolean) => {
      const restoredMode: BgmMode =
        lastActiveBgmModeRef.current && lastActiveBgmModeRef.current !== 'none'
          ? lastActiveBgmModeRef.current
          : bgmBlob
            ? 'upload_bgm'
            : 'auto_match';
      const nextMode: BgmMode = enabled ? restoredMode : 'none';
      setBgmMode(nextMode);
      savePersistedBgmMode(nextMode);
      setProBlueprintConfig((prev) => {
        const next = { ...prev, bgmEnabled: enabled, bgmMode: nextMode };
        saveProBlueprintConfig(next);
        return next;
      });
      syncAudioFieldsIntoJson(enabled, nextMode);
      setAudioActionNotice(
        enabled
          ? `Master BGM switched ON (audio.bgmEnabled: true · ${nextMode}).`
          : 'Master BGM switched OFF (audio.bgmEnabled: false — all BGM tracks muted).',
      );
    },
    [bgmBlob, syncAudioFieldsIntoJson],
  );

  const handleToggleMasterSfx = useCallback(
    (enabled: boolean) => {
      setEnableAutoSfx(enabled);
      syncAudioFieldsIntoJson(bgmMode !== 'none', bgmMode, undefined, enabled);
      setAudioActionNotice(
        enabled
          ? 'SFX / Sound Effects switched ON (audio.cinemaSfx: true — shot & auto SFX enabled).'
          : 'SFX / Sound Effects switched OFF (audio.cinemaSfx: false — all shot SFX cues muted independently of BGM & voiceover).',
      );
    },
    [bgmMode, syncAudioFieldsIntoJson],
  );

  const handleProBlueprintConfigChange = useCallback(
    (
      patch: Partial<ProBlueprintCompilerConfig>,
      options?: { recalculateTiming?: boolean; resegment?: boolean },
    ) => {
      const nextCfg: ProBlueprintCompilerConfig = {
        ...proBlueprintConfig,
        ...patch,
        renderMode: patch.renderMode ?? volumetricRenderMode,
        bgmEnabled: bgmMode !== 'none',
        bgmMode,
      };
      setProBlueprintConfig(nextCfg);
      saveProBlueprintConfig(nextCfg);

      const activeStyle = resolveEffectiveCinemaStyle(
        cinemaStyleSel.activeStyleId,
        '',
        brand.visualPreset,
      );
      const updatedDoc = applyDirectBlueprintControlsToStoryboard({
        storyboard: jsonReport.normalized,
        config: nextCfg,
        recalculateTiming: options?.recalculateTiming,
        resegmentFromScript: options?.resegment,
        brand,
        activeStyle,
        aspectRatio,
      });
      setJsonText(JSON.stringify(updatedDoc, null, 2));
      setProCompileNotice(
        `Synced Direct Blueprint Controls → ${updatedDoc.scenes.length} shots (${nextCfg.depthMode} · ${nextCfg.wpm} WPM · Auto-Trigger ${nextCfg.autoTriggerJsonBlueprint ? 'ON' : 'OFF'} · Safe-Zone ${nextCfg.safeZoneLock1080x1920 ? 'ON' : 'OFF'}).`,
      );
    },
    [
      proBlueprintConfig,
      bgmMode,
      cinemaStyleSel.activeStyleId,
      brand,
      jsonReport.normalized,
      aspectRatio,
    ],
  );

  const handleToggleOfflineLocalOnly = useCallback((next: boolean) => {
    setOfflineLocalOnlyMode(next);
    saveOfflineLocalOnlyMode(next);
    setProCompileNotice(
      next
        ? 'Offline / Local-Only Mode ON — compilation, 2D/2.5D preview & MP4 export run 100% locally with zero internet or API keys.'
        : 'Offline / Local-Only Mode OFF — cloud AI & neural TTS enabled when online.',
    );
  }, []);

  const handleToggleAutoFixSanitizeJson = useCallback((next: boolean) => {
    setAutoFixSanitizeJson(next);
    saveAutoFixSanitizeJsonMode(next);
    setProCompileNotice(
      next
        ? 'Auto-Fix & Guardrail JSON ON — automatically protects character lanes, prop face clearance, facial Z-order & pacing.'
        : 'Auto-Fix & Guardrail JSON OFF (Strict Untouched Mode) — valid custom JSON coordinates, scales, layers, customShapes & durations remain untouched.',
    );
  }, []);

  useEffect(() => {
    const onOfflineChange = () => setOfflineLocalOnlyMode(loadOfflineLocalOnlyMode());
    const onAutoFixChange = () => setAutoFixSanitizeJson(loadAutoFixSanitizeJsonMode());
    const onPreserveBrandChange = () => setPreserveBrandOnImport(loadPreserveBrandOnImport());
    window.addEventListener(OFFLINE_LOCAL_ONLY_CHANGED_EVENT, onOfflineChange);
    window.addEventListener(AUTO_FIX_JSON_CHANGED_EVENT, onAutoFixChange);
    window.addEventListener(PRESERVE_BRAND_ON_IMPORT_CHANGED_EVENT, onPreserveBrandChange);
    return () => {
      window.removeEventListener(OFFLINE_LOCAL_ONLY_CHANGED_EVENT, onOfflineChange);
      window.removeEventListener(AUTO_FIX_JSON_CHANGED_EVENT, onAutoFixChange);
      window.removeEventListener(PRESERVE_BRAND_ON_IMPORT_CHANGED_EVENT, onPreserveBrandChange);
    };
  }, []);

  const handleCompileLocalV5Json = useCallback(() => {
    const rawSourceInput = topicInput || jsonReport.normalized.narration;
    const isPlaceholderTopic = /^\[?\s*sample topic\b/i.test(rawSourceInput.trim());
    if (lockedMasterBlueprintMeta && (isPlaceholderTopic || !topicInput.trim())) {
      const lockedDur = jsonReport.normalized.scenes.reduce(
        (sum, sc) => sum + (Number(sc.duration_sec) || 0),
        0,
      );
      setProCompileNotice(
        `Master Blueprint JSON is locked (${jsonReport.normalized.scenes.length} shot${jsonReport.normalized.scenes.length === 1 ? '' : 's'} · ${lockedDur.toFixed(1)}s). Replace the topic text with a script or unlock to recompile locally.`,
      );
      return null;
    }
    const activeStyle = resolveEffectiveCinemaStyle(
      cinemaStyleSel.activeStyleId,
      '',
      brand.visualPreset,
    );
    const effectiveCfg: ProBlueprintCompilerConfig = {
      ...proBlueprintConfig,
      renderMode: volumetricRenderMode,
      bgmEnabled: bgmMode !== 'none',
      bgmMode,
    };
    const isDirectJsonPaste = looksLikeBlueprintJsonPayload(rawSourceInput);
    const existingChars =
      !isDirectJsonPaste && activeStyleOnlyDna && activeStyleOnlyDna.characters.length > 0
        ? activeStyleOnlyDna.characters
        : undefined;
    const compiled = compileScriptToV5BlueprintJson({
      script: rawSourceInput,
      title: isDirectJsonPaste ? undefined : jsonReport.normalized.title,
      brand,
      activeStyle,
      config: effectiveCfg,
      preferredCharacters: existingChars,
      aspectRatio,
    });
    const finalCompiledDoc: NormalizedStoryboardDoc = activeStyleOnlyDna
      ? sanitizeAndNormalizeBlueprint(
          {
            ...compiled.storyboard,
            ...(activeStyleOnlyDna.assetLibrary
              ? { assetLibrary: activeStyleOnlyDna.assetLibrary }
              : {}),
            scenes: compiled.storyboard.scenes.map((sc) => {
              const bp = sc.customAnim?.blueprintShot;
              if (!bp) return sc;
              return {
                ...sc,
                customAnim: {
                  ...(sc.customAnim || {}),
                  blueprintShot: {
                    ...bp,
                    depthPreset: activeStyleOnlyDna.defaultDepthPreset,
                    easing: activeStyleOnlyDna.defaultEasing,
                    captionAutoShrink: activeStyleOnlyDna.devanagariAutoShrink,
                  },
                },
              };
            }),
          },
          { aspectRatio, hasLockedExternalAudio: Boolean(uploadedAudio?.blob || generatedAudio?.blob) },
        ).normalized
      : compiled.storyboard;
    setJsonText(JSON.stringify(finalCompiledDoc, null, 2));
    setRich2dSceneEngineEnabled(true);
    saveRich2dSceneEngineEnabled(true);
    const shotWord = compiled.shotCount === 1 ? 'shot' : 'shots';
    setProCompileNotice(
      `Compiled sanitized Blueprint JSON locally (0 tokens, 0 API calls) — ${compiled.shotCount} ${shotWord} · ${compiled.totalDurationSec.toFixed(1)}s ready for MP4 export.`,
    );
    setStoryboardNotice(
      `Offline Local Compiler generated ${compiled.shotCount} sanitized blueprint ${shotWord} (${compiled.totalDurationSec.toFixed(1)}s).`,
    );
    return compiled;
  }, [
    cinemaStyleSel.activeStyleId,
    brand,
    proBlueprintConfig,
    bgmMode,
    activeStyleOnlyDna,
    jsonReport.normalized,
    topicInput,
    aspectRatio,
    lockedMasterBlueprintMeta,
    uploadedAudio?.blob,
    generatedAudio?.blob,
  ]);

  // Pro Mode Master Toggle: Auto-Trigger JSON Blueprint compilation on script edit/paste
  useEffect(() => {
    if (studioUiMode === 'simple') return;
    if (!proBlueprintConfig.autoTriggerJsonBlueprint) return;
    if (lockedMasterBlueprintMeta) return;
    if (exportProgress.state === 'rendering' || generatingStoryboard || runningIdeaAutoSetup) return;
    const trimmed = topicInput.trim();
    if (trimmed.length < 12) return;
    const sig = `${trimmed}|${aspectRatio}|${proBlueprintConfig.depthMode}|${proBlueprintConfig.wpm}|${proBlueprintConfig.segmentationMode}|${proBlueprintConfig.safeZoneLock1080x1920}|${proBlueprintConfig.devanagariAutoShrink}`;
    if (lastAutoCompiledSigRef.current === sig) return;
    const timer = window.setTimeout(() => {
      lastAutoCompiledSigRef.current = sig;
      handleCompileLocalV5Json();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    studioUiMode,
    proBlueprintConfig.autoTriggerJsonBlueprint,
    proBlueprintConfig.depthMode,
    proBlueprintConfig.wpm,
    proBlueprintConfig.segmentationMode,
    proBlueprintConfig.safeZoneLock1080x1920,
    proBlueprintConfig.devanagariAutoShrink,
    lockedMasterBlueprintMeta,
    topicInput,
    aspectRatio,
    exportProgress.state,
    generatingStoryboard,
    runningIdeaAutoSetup,
    handleCompileLocalV5Json,
  ]);

  const handleCompileAndExportMp4 = useCallback(() => {
    const rawSourceInput = (topicInput || '').trim();
    const isPlaceholderTopic = /^\[?\s*sample topic\b/i.test(rawSourceInput);
    if (lockedMasterBlueprintMeta && (isPlaceholderTopic || !rawSourceInput)) {
      const lockedDur = jsonReport.normalized.scenes.reduce(
        (sum, sc) => sum + (Number(sc.duration_sec) || 0),
        0,
      );
      setProCompileNotice(
        `Exporting locked Master Blueprint JSON (${jsonReport.normalized.scenes.length} shot${jsonReport.normalized.scenes.length === 1 ? '' : 's'} · ${lockedDur.toFixed(1)}s) directly without overwriting shots.`,
      );
      void handleStartRender();
      return;
    }
    handleCompileLocalV5Json();
    window.setTimeout(() => {
      void handleStartRender();
    }, 90);
  }, [
    topicInput,
    lockedMasterBlueprintMeta,
    jsonReport.normalized.scenes,
    handleCompileLocalV5Json,
    handleStartRender,
  ]);

  const handleFocusCustomAiEdit = useCallback(() => {
    if (aiBlueprintEditInputRef.current) {
      aiBlueprintEditInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        aiBlueprintEditInputRef.current?.focus();
      }, 220);
    }
  }, []);

  const handleExtractedVideoAudioReady = useCallback(
    (result: VideoAudioExtractionResult, initialMode: ExtractedAudioMixMode) => {
      setExtractedVideoAudio(result);
      setExtractedAudioMixMode(initialMode);
      setAudioActionError(null);

      const sizeMb = result.sizeBytes / (1024 * 1024);
      const uploadedClip: AttachedRenderAudio = {
        source: 'upload_audio',
        blob: result.wavBlob,
        fileName: result.fileName,
        mimeType: 'audio/wav',
        sizeBytes: result.sizeBytes,
        label: `${result.fileName} (${sizeMb >= 1 ? `${sizeMb.toFixed(2)} MB` : `${Math.max(1, Math.round(result.sizeBytes / 1024))} KB`})`,
      };
      setUploadedAudio(uploadedClip);

      const nextAudioPrefs: RenderAudioPrefs = {
        ...audioPrefs,
        mode: 'upload_audio',
      };
      setAudioPrefs(nextAudioPrefs);
      saveAudioPrefs(nextAudioPrefs);
      void saveActiveSessionUploadedAudio(activeSessionId, result.wavBlob);
      void persistCurrentProjectToHistory({ overrideUploadedAudio: uploadedClip });

      if (initialMode === 'full_mix') {
        setBgmMode('none');
        savePersistedBgmMode('none');
        setProBlueprintConfig((prev) => {
          const next = { ...prev, bgmEnabled: false, bgmMode: 'none' as BgmMode };
          saveProBlueprintConfig(next);
          return next;
        });
        syncAudioFieldsIntoJson(false, 'none', 'full_mix');
        setAudioActionNotice(
          `Extracted "${result.sourceFileName}" (${result.durationSec.toFixed(1)}s) as Full Mix — Master BGM auto-switched OFF (audio.bgmEnabled: false) to prevent clashing music.`,
        );
      } else {
        const restoredMode: BgmMode =
          lastActiveBgmModeRef.current && lastActiveBgmModeRef.current !== 'none'
            ? lastActiveBgmModeRef.current
            : bgmBlob
              ? 'upload_bgm'
              : 'auto_match';
        setBgmMode(restoredMode);
        savePersistedBgmMode(restoredMode);
        setProBlueprintConfig((prev) => {
          const next = { ...prev, bgmEnabled: true, bgmMode: restoredMode };
          saveProBlueprintConfig(next);
          return next;
        });
        syncAudioFieldsIntoJson(true, restoredMode, 'raw_voiceover');
        setAudioActionNotice(
          `Extracted "${result.sourceFileName}" (${result.durationSec.toFixed(1)}s) as Raw Voiceover + Omni BGM (auto-ducking active).`,
        );
      }

      void syncStoryboardToAudioBlob(result.wavBlob, {
        forceResync: true,
        sourceLabel: result.fileName,
        snapSilenceOnUpload: true,
      });
    },
    [
      audioPrefs,
      activeSessionId,
      persistCurrentProjectToHistory,
      bgmBlob,
      syncAudioFieldsIntoJson,
      syncStoryboardToAudioBlob,
    ],
  );

  const handleChangeExtractedAudioMixMode = useCallback(
    (mode: ExtractedAudioMixMode) => {
      setExtractedAudioMixMode(mode);
      if (mode === 'full_mix') {
        setBgmMode('none');
        savePersistedBgmMode('none');
        setProBlueprintConfig((prev) => {
          const next = { ...prev, bgmEnabled: false, bgmMode: 'none' as BgmMode };
          saveProBlueprintConfig(next);
          return next;
        });
        syncAudioFieldsIntoJson(false, 'none', 'full_mix');
        setAudioActionNotice(
          'Switched extracted clip to Full Mix / Original Audio — Master BGM set OFF (audio.bgmEnabled: false).',
        );
      } else {
        const restoredMode: BgmMode =
          lastActiveBgmModeRef.current && lastActiveBgmModeRef.current !== 'none'
            ? lastActiveBgmModeRef.current
            : bgmBlob
              ? 'upload_bgm'
              : 'auto_match';
        setBgmMode(restoredMode);
        savePersistedBgmMode(restoredMode);
        setProBlueprintConfig((prev) => {
          const next = { ...prev, bgmEnabled: true, bgmMode: restoredMode };
          saveProBlueprintConfig(next);
          return next;
        });
        syncAudioFieldsIntoJson(true, restoredMode, 'raw_voiceover');
        setAudioActionNotice(
          'Switched extracted clip to Raw Voiceover + Omni BGM — Omni BGM ON with automatic voiceover ducking.',
        );
      }
    },
    [bgmBlob, syncAudioFieldsIntoJson],
  );

  const handleClearExtractedVideoAudio = useCallback(() => {
    setExtractedVideoAudio(null);
    setUploadedAudio(null);
    setAudioActionNotice('Cleared extracted video audio clip.');
  }, []);

  const handleApplyPackPresetDefaults = useCallback(
    (defaults: ShareablePackPresetDefaults) => {
      if (defaults.sceneTemplateId) {
        const updated = applyScene2dTemplateToStoryboard(
          jsonReport.normalized,
          defaults.sceneTemplateId,
        );
        setJsonText(JSON.stringify(updated, null, 2));
      }
      if (defaults.motionTheme) {
        setMotionTheme(defaults.motionTheme);
      }
      if (defaults.bgmMode) {
        setBgmMode(defaults.bgmMode);
        savePersistedBgmMode(defaults.bgmMode);
      }
      setStoryboardNotice('Applied style defaults from imported Shareable Skill Pack.');
    },
    [jsonReport.normalized],
  );

  const activePresetMeta = getVisualPresetById(brand.visualPreset);
  const totalDurationSec = jsonReport.normalized.scenes.reduce(
    (sum, s) => sum + (s.duration_sec || s.durationSec || 4),
    0,
  );
  const preflightMemoryGuard = useMemo(() => {
    const dims = resolveBrowserExportDimensions(aspectRatio, resolution, fps);
    return estimateBrowserExportMemory(
      Math.max(4, totalDurationSec || 15),
      dims.width,
      dims.height,
      dims.fps,
      audioPrefs.mode !== 'silent' || bgmMode !== 'none',
    );
  }, [aspectRatio, resolution, fps, totalDurationSec, audioPrefs.mode, bgmMode]);

  // ---------- Recent 5 Projects History Actions & ✨ New Blank Project ----------
  const handleNewBlankProject = useCallback(() => {
    cancelActiveExport();
    stopUploadedAudioPreview();
    const freshId = createNewMp4SessionId();
    const starter = buildEnrichedStarterStoryboard(brand, undefined, cinemaStyleSel.activeStyleId);
    setActiveSessionId(freshId);
    setTopicInput('');
    setIdeaAutoPrompt('');
    setIdeaAutoNotice(null);
    setIdeaAutoError(null);
    setAudioActionError(null);
    setAudioActionNotice(null);
    setSimpleUploadAudioError(null);
    setJsonText(JSON.stringify(starter, null, 2));
    setElevenLabsSsmlScript(starter.elevenlabs_script);
    setGeneratedAudio(null);
    setGeneratedAudioSignature('');
    setUploadedAudio(null);
    setUploadedAudioDurationSec(null);
    setLastSyncedAudioDurSec(null);
    setBackgroundImageUrl(null);
    setExportResult(null);
    setExportProgress({
      state: 'idle',
      percent: 0,
      frameIndex: 0,
      totalFrames: 0,
      message: 'Ready to encode H.264 + AAC MP4 directly in your browser.',
    });
    setLockedMasterBlueprintMeta(null);
    setPresetImportWarnings([]);
    generatedShotBlobsRef.current = [];
    clearActiveMp4WorkspaceSnapshot();
    setStoryboardNotice('✨ Started a fresh blank project (your Recent 5 Projects history is safe).');
  }, [brand, cancelActiveExport, stopUploadedAudioPreview]);

  const handleRestoreHistoryProject = useCallback(
    (project: Mp4StudioHistoryProject) => {
      cancelActiveExport();
      stopUploadedAudioPreview();
      setAudioActionError(null);
      setAudioActionNotice(null);
      setSimpleUploadAudioError(null);
      setBackgroundImageUrl(null);
      const snap = project.workspaceSnapshot;
      setActiveSessionId(project.id);
      setBrand(snap.brand);
      saveBrandProfile(snap.brand);
      setTopicInput(snap.topicInput || project.topicInput || '');
      setScriptLength(snap.scriptLength || 'reel_60s');
      setAspectRatio(snap.aspectRatio || '9:16');
      setAspectRatioLocked(Boolean(snap.aspectRatioLocked));
      setResolution(snap.resolution || '1080p');
      setFps(snap.fps || 60);
      saveRenderOutputPrefs({
        aspectRatio: snap.aspectRatio || '9:16',
        resolution: snap.resolution || '1080p',
        fps: snap.fps || 60,
        aspectRatioLocked: Boolean(snap.aspectRatioLocked),
      });
      setVisualStyleMode(snap.visualStyleMode || 'auto_cinema_mix');
      savePersistedCinemaVisualStyle(snap.visualStyleMode || 'auto_cinema_mix');
      const restored3d = snap.enable3dCharacter ?? false;
      setEnable3dCharacter(restored3d);
      savePersistedEnable3dCharacter(restored3d);
      setMotionTheme(snap.motionTheme || 'paper-atlas');
      const restoredBgmMode: BgmMode =
        snap.bgmMode === 'none' ||
        (snap.audioPrefs && (snap.audioPrefs as { bgmEnabled?: boolean }).bgmEnabled === false)
          ? 'none'
          : snap.bgmMode || 'auto_match';
      setBgmMode(restoredBgmMode);
      savePersistedBgmMode(restoredBgmMode);
      setSmartAutoSelectBgm(snap.smartAutoSelectBgm ?? true);
      setSelectedLibraryTrackId(snap.selectedLibraryTrackId ?? null);
      setEnableAutoSfx(snap.enableAutoSfx ?? true);
      setEnableOutro(snap.enableOutro ?? false);
      setEnableLowerThird(snap.enableLowerThird ?? false);
      setTickerText(snap.tickerText || '');
      setLastSyncedAudioDurSec(snap.lastSyncedAudioDurSec ?? null);
      setAudioPrefs((prev) => ({
        ...prev,
        ...snap.audioPrefs,
        elevenLabsApiKey: prev.elevenLabsApiKey,
      }));
      const restoredRich2d =
        typeof snap.rich2dSceneEngineEnabled === 'boolean'
          ? snap.rich2dSceneEngineEnabled
          : loadRich2dSceneEngineEnabled();
      setRich2dSceneEngineEnabled(restoredRich2d);
      saveRich2dSceneEngineEnabled(restoredRich2d);
      setLockedMasterBlueprintMeta(snap.lockedMasterBlueprintMeta ?? null);
      setJsonText(
        ensureV4EnrichedStoryboardJson(
          snap.storyboardJson,
          snap.brand,
          cinemaStyleSel.activeStyleId,
          snap.topicInput || project.topicInput,
        ),
      );
      setElevenLabsSsmlScript(snap.elevenLabsSsmlScript || '');

      // Hydrate saved TTS audio Blobs & uploaded voiceover immediately into live preview players
      generatedShotBlobsRef.current = project.generatedShotAudioBlobs || [];
      if (project.generatedMasterAudioBlob && snap.generatedAudioMeta) {
        setGeneratedAudio({
          source: snap.generatedAudioMeta.source,
          blob: project.generatedMasterAudioBlob,
          fileName: snap.generatedAudioMeta.fileName,
          mimeType: snap.generatedAudioMeta.mimeType,
          sizeBytes: project.generatedMasterAudioBlob.size,
          label: snap.generatedAudioMeta.label,
          voiceName: snap.generatedAudioMeta.voiceName,
          modelId: snap.generatedAudioMeta.modelId,
          shotAudioDurationsSec: snap.generatedAudioMeta.shotAudioDurationsSec,
        });
        setGeneratedAudioSignature(snap.generatedAudioMeta.signature || '');
        void saveActiveSessionGeneratedAudio({
          sessionId: project.id,
          masterBlob: project.generatedMasterAudioBlob,
          shotBlobs: project.generatedShotAudioBlobs,
        });
      } else {
        setGeneratedAudio(null);
        setGeneratedAudioSignature('');
      }

      if (project.uploadedMasterAudioBlob && snap.uploadedAudioMeta) {
        setUploadedAudio({
          source: 'upload_audio',
          blob: project.uploadedMasterAudioBlob,
          fileName: snap.uploadedAudioMeta.fileName,
          mimeType: snap.uploadedAudioMeta.mimeType,
          sizeBytes: project.uploadedMasterAudioBlob.size,
          label: snap.uploadedAudioMeta.label,
          shotAudioDurationsSec: snap.uploadedAudioMeta.shotAudioDurationsSec,
        });
        void saveActiveSessionUploadedAudio(project.id, project.uploadedMasterAudioBlob);
      } else {
        setUploadedAudio(null);
      }

      if (project.renderedMp4Blob && project.renderedMp4Meta) {
        const m = project.renderedMp4Meta;
        setExportResult({
          blob: project.renderedMp4Blob,
          mimeType: m.mimeType,
          extension: m.extension,
          engineUsed: 'webcodecs_mp4',
          videoCodecUsed: m.videoCodecUsed || 'H.264',
          audioCodecUsed: m.audioCodecUsed || 'aac',
          audioSourceLabel: m.audioSourceLabel || 'Cached Project',
          durationSec: m.durationSec,
          width: m.width,
          height: m.height,
          fps: m.fps,
          sizeBytes: project.renderedMp4Blob.size,
          memoryGuard: {
            estimatedSizeMb: Number((project.renderedMp4Blob.size / (1024 * 1024)).toFixed(2)),
            effectiveFps: m.fps,
            fpsFallbackApplied: false,
            targetVideoBitrateBps: 5_000_000,
            audioBitrateBps: 128_000,
            memoryGuardActive: false,
            advisory: 'Restored rendered MP4 from project history.',
          },
        });
        setExportProgress({
          state: 'done',
          percent: 100,
          frameIndex: Math.round(m.durationSec * m.fps),
          totalFrames: Math.round(m.durationSec * m.fps),
          message: `Restored cached ${(project.renderedMp4Blob.size / (1024 * 1024)).toFixed(2)} MB ${m.extension.toUpperCase()} (${m.width}×${m.height} @ ${m.fps}fps).`,
        });
        void saveActiveSessionRenderedMp4(project.id, project.renderedMp4Blob);
      } else {
        setExportResult(null);
        setExportProgress({
          state: 'idle',
          percent: 0,
          frameIndex: 0,
          totalFrames: 0,
          message: 'Project restored! Ready to preview or export MP4.',
        });
      }

      saveActiveMp4WorkspaceSnapshot(snap);
      setStoryboardNotice(
        `🕒 Restored "${project.coverTitle}" (${project.resolution} · ${project.sceneCount} shots${project.generatedMasterAudioBlob ? ' · Voiceover loaded' : ''}).`,
      );
    },
    [cancelActiveExport, stopUploadedAudioPreview],
  );

  const handleDuplicateHistorySettings = useCallback(
    (project: Mp4StudioHistoryProject) => {
      cancelActiveExport();
      stopUploadedAudioPreview();
      setAudioActionError(null);
      setAudioActionNotice(null);
      setSimpleUploadAudioError(null);
      setBackgroundImageUrl(null);
      const snap = project.workspaceSnapshot;
      const freshId = createNewMp4SessionId();
      const starter = buildEnrichedStarterStoryboard(snap.brand, undefined, cinemaStyleSel.activeStyleId);
      setActiveSessionId(freshId);
      setLockedMasterBlueprintMeta(null);
      setBrand(snap.brand);
      saveBrandProfile(snap.brand);
      setAspectRatio(snap.aspectRatio || '9:16');
      setAspectRatioLocked(Boolean(snap.aspectRatioLocked));
      setResolution(snap.resolution || '1080p');
      setFps(snap.fps || 60);
      saveRenderOutputPrefs({
        aspectRatio: snap.aspectRatio || '9:16',
        resolution: snap.resolution || '1080p',
        fps: snap.fps || 60,
        aspectRatioLocked: Boolean(snap.aspectRatioLocked),
      });
      setVisualStyleMode(snap.visualStyleMode || 'auto_cinema_mix');
      savePersistedCinemaVisualStyle(snap.visualStyleMode || 'auto_cinema_mix');
      const dup3d = snap.enable3dCharacter ?? false;
      setEnable3dCharacter(dup3d);
      savePersistedEnable3dCharacter(dup3d);
      setMotionTheme(snap.motionTheme || 'paper-atlas');
      const dupBgmMode: BgmMode =
        snap.bgmMode === 'none' ||
        (snap.audioPrefs && (snap.audioPrefs as { bgmEnabled?: boolean }).bgmEnabled === false)
          ? 'none'
          : snap.bgmMode || 'auto_match';
      setBgmMode(dupBgmMode);
      savePersistedBgmMode(dupBgmMode);
      setSmartAutoSelectBgm(snap.smartAutoSelectBgm ?? true);
      setSelectedLibraryTrackId(snap.selectedLibraryTrackId ?? null);
      setEnableAutoSfx(snap.enableAutoSfx ?? true);
      setEnableOutro(snap.enableOutro ?? false);
      setEnableLowerThird(snap.enableLowerThird ?? false);
      setTickerText(snap.tickerText || '');
      setAudioPrefs((prev) => ({
        ...prev,
        ...snap.audioPrefs,
        elevenLabsApiKey: prev.elevenLabsApiKey,
      }));
      // Reset content for a fresh episode in the same series (e.g. 12-Rashi)
      setTopicInput('');
      setIdeaAutoPrompt('');
      setJsonText(JSON.stringify(starter, null, 2));
      setElevenLabsSsmlScript(starter.elevenlabs_script);
      setGeneratedAudio(null);
      setGeneratedAudioSignature('');
      setUploadedAudio(null);
      setUploadedAudioDurationSec(null);
      setLastSyncedAudioDurSec(null);
      setExportResult(null);
      setExportProgress({
        state: 'idle',
        percent: 0,
        frameIndex: 0,
        totalFrames: 0,
        message: 'Series settings duplicated into a fresh storyboard.',
      });
      generatedShotBlobsRef.current = [];
      setStoryboardNotice(
        `📋 Duplicated settings from "${project.coverTitle}" (${snap.resolution} · ${snap.aspectRatio} · ${snap.brand.brandName}) into a fresh storyboard.`,
      );
    },
    [cancelActiveExport, stopUploadedAudioPreview],
  );

  const handleDownloadHistoryProjectMp4 = useCallback((project: Mp4StudioHistoryProject) => {
    if (!project.renderedMp4Blob || project.renderedMp4Blob.size === 0) return;
    const url = URL.createObjectURL(project.renderedMp4Blob);
    const safeSlug = (project.coverTitle || project.topicInput || 'omniflow-video')
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42);
    const ext = project.renderedMp4Meta?.extension || 'mp4';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug || 'omniflow-video'}-${project.resolution}.${ext}`;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      if (a.parentNode) a.parentNode.removeChild(a);
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, []);

  const handleDeleteHistoryProject = useCallback(
    (projectId: string) => {
      void deleteMp4HistoryProject(projectId, activeSessionId).then((remaining) => {
        if (isMountedRef.current) setRecentProjects(remaining);
      });
    },
    [activeSessionId],
  );

  const backupRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const handleExportStudioBackup = useCallback(async () => {
    try {
      const res = await exportStudioBackupToJsonFile();
      setBackupNotice(
        `Saved ${res.fileName} (${res.characterCount} 3D chars, ${res.projectCount} projects, ${res.selfCodedAnimationCount} AI 3D scenes & ${res.customExportPresetCount} export presets).`,
      );
      window.setTimeout(() => setBackupNotice(null), 5000);
    } catch (err) {
      setBackupNotice(
        `Backup failed: ${err instanceof Error ? err.message : 'could not export JSON'}`,
      );
    }
  }, []);

  const handleRestoreStudioBackupFile = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      cancelActiveExport();
      stopUploadedAudioPreview();
      const report = await restoreStudioBackupFromJsonFile(file);
      if (report.restoredBrand) {
        setBrand(report.restoredBrand);
        saveBrandProfile(report.restoredBrand);
      }
      if (report.restoredProjectsList) {
        setRecentProjects(report.restoredProjectsList);
      }
      if (report.restoredWorkspace) {
        const snap = report.restoredWorkspace;
        const restoredPreFlight = validateAndAutoFixBlueprint(snap.storyboardJson, {
          refreshContract: false,
          stripLegacyBloatHeaders: false,
        });
        const cleanRestoredJson =
          restoredPreFlight.fixedObject && restoredPreFlight.fixedJsonText
            ? restoredPreFlight.fixedJsonText
            : snap.storyboardJson;
        lastPreFlightSanitizedRef.current = cleanRestoredJson;
        setActiveSessionId(snap.sessionId);
        setTopicInput(snap.topicInput || '');
        setJsonText(cleanRestoredJson);
        setAspectRatio(snap.aspectRatio);
        setAspectRatioLocked(Boolean(snap.aspectRatioLocked));
        setResolution(snap.resolution);
        setFps(snap.fps);
        setVisualStyleMode(snap.visualStyleMode);
        savePersistedCinemaVisualStyle(snap.visualStyleMode);
        const restored3d = snap.enable3dCharacter ?? false;
        setEnable3dCharacter(restored3d);
        savePersistedEnable3dCharacter(restored3d);
        setMotionTheme(snap.motionTheme);
        const backupBgmMode: BgmMode =
          snap.bgmMode === 'none' ||
          (snap.audioPrefs && (snap.audioPrefs as { bgmEnabled?: boolean }).bgmEnabled === false)
            ? 'none'
            : snap.bgmMode || 'auto_match';
        setBgmMode(backupBgmMode);
        savePersistedBgmMode(backupBgmMode);
        setSmartAutoSelectBgm(snap.smartAutoSelectBgm ?? true);
        setSelectedLibraryTrackId(snap.selectedLibraryTrackId ?? null);
        setEnableAutoSfx(snap.enableAutoSfx ?? true);
        setEnableOutro(snap.enableOutro ?? false);
        setEnableLowerThird(snap.enableLowerThird ?? false);
        setTickerText(snap.tickerText || '');
        if (snap.audioPrefs) {
          setAudioPrefs((prev) => ({
            ...prev,
            ...snap.audioPrefs,
            elevenLabsApiKey: prev.elevenLabsApiKey,
          }));
        }
        // Clear transient audio/export state from the previous session so stale tracks never attach
        setGeneratedAudio(null);
        setGeneratedAudioSignature('');
        setUploadedAudio(null);
        setUploadedAudioDurationSec(null);
        setLastSyncedAudioDurSec(null);
        setBackgroundImageUrl(null);
        setExportResult(null);
        setExportProgress({
          state: 'idle',
          percent: 0,
          frameIndex: 0,
          totalFrames: 0,
          message: 'Backup restored! Ready to preview or export MP4.',
        });
        generatedShotBlobsRef.current = [];
      }
      setBackupNotice(
        `Restored ${report.charactersRestored} 3D chars, ${report.projectsRestored} projects, ${report.selfCodedAnimationsRestored} AI 3D scenes & ${report.customExportPresetsRestored} export presets!`,
      );
      window.setTimeout(() => setBackupNotice(null), 6000);
    } catch (err) {
      setBackupNotice(
        `Restore failed: ${err instanceof Error ? err.message : 'invalid backup file'}`,
      );
    }
  }, [cancelActiveExport, stopUploadedAudioPreview]);

  const activeBgmLabel = useMemo(() => {
    if (bgmMode === 'upload_bgm' && bgmFileName) return `Custom: ${bgmFileName}`;
    return (
      BGM_MOOD_OPTIONS.find((opt) => opt.id === bgmMode)?.label ||
      liveAutoPilotSummary.recommendedBgmLabel
    );
  }, [bgmMode, bgmFileName, liveAutoPilotSummary.recommendedBgmLabel]);

  const activeToneLabel = useMemo(
    () => VIDEO_TONE_OPTIONS.find((t) => t.id === brand.tone)?.label || brand.tone,
    [brand.tone],
  );

  const vaultRigPickerNode =
    vaultRigItems.length > 0 ? (
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="mp4-vault-rig-picker" className="text-[11px] font-medium text-zinc-200">
            1-Tap Rig Picker (Shared Vault · {vaultRigItems.length})
          </label>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            id="mp4-vault-rig-picker"
            value={selectedVaultRigKey || vaultRigItems[0]?.compositeKey || ''}
            onChange={(e) => setSelectedVaultRigKey(e.target.value)}
            className="min-h-[40px] flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100"
          >
            {vaultRigItems.map((it) => (
              <option key={it.compositeKey} value={it.compositeKey}>
                {it.label} ({it.category} · {it.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleInsertVaultRigIntoShot()}
            className="min-h-[40px] shrink-0 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap"
          >
            Insert into Shot #{activePreviewShotIndex + 1}
          </button>
        </div>
      </div>
    ) : null;

  const manualOverrideSlotNode = (
    <div className="space-y-4">
      {/* Brand Profile & Visual Theme Preset */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60">
        <button
          type="button"
          onClick={() => setBrandSectionOpen((o) => !o)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-zinc-800/40"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Palette className="h-4 w-4 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white">
                Brand Profile &amp; Visual Theme Preset
              </div>
              <div className="truncate text-[11px] text-zinc-400">
                {brand.brandName} · {activePresetMeta.shortName} ·{' '}
                {SCRIPT_LANGUAGE_OPTIONS.find((l) => l.id === brand.language)?.label}
              </div>
            </div>
          </div>
          {brandSectionOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
        </button>

        {brandSectionOpen && (
          <div className="space-y-4 border-t border-zinc-800/80 px-4 py-4">
            {/* One-Click Brand Presets */}
            <div>
              <span className="text-[11px] font-medium text-zinc-400">
                Quick Brand Presets (1-Tap Apply)
              </span>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {SAVED_BRAND_PRESETS.map((item) => {
                  const isMatch =
                    brand.brandName === item.profile.brandName &&
                    brand.websiteCta === item.profile.websiteCta;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleApplySavedBrandPreset(item.id)}
                      className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                        isMatch
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold text-white">
                          {item.label}
                        </span>
                        <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-300">
                          {item.badge}
                        </span>
                      </div>
                      <span className="mt-1 line-clamp-1 text-[10.5px] text-zinc-400">
                        {item.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brand Inputs */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Channel / Brand Name
                </label>
                <input
                  type="text"
                  value={brand.brandName}
                  onChange={(e) => updateBrandField('brandName', e.target.value)}
                  placeholder="Pandit Ji Online"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Footer Handle / Website Link{' '}
                  <span className="font-normal text-zinc-500">(blank to hide)</span>
                </label>
                <input
                  type="text"
                  value={brand.websiteCta}
                  onChange={(e) => updateBrandField('websiteCta', e.target.value)}
                  placeholder="www.panditjionline.online or @handle"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <label className="sm:col-span-2 flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-300">
                <input
                  type="checkbox"
                  checked={preserveBrandOnImport}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPreserveBrandOnImport(next);
                    savePreserveBrandOnImport(next);
                  }}
                  className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                />
                <span>
                  Keep my Channel Brand &amp; Footer Handle when importing JSON blueprints that omit them
                </span>
              </label>

              <div className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={brand.hideBrandBadge === true}
                    onChange={(e) => updateBrandField('hideBrandBadge', e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>Hide Brand Badge (clean canvas; block JSON brand override)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={brand.hideCaptions === true}
                    onChange={(e) => updateBrandField('hideCaptions', e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>Hide Captions (clean canvas on preview &amp; MP4)</span>
                </label>
              </div>

              {brand.hideCaptions !== true && (
                <div className="sm:col-span-2 grid grid-cols-1 gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300">
                      Caption Pill Design
                    </label>
                    <select
                      value={brand.captionPillDesign || 'glass_cinema'}
                      onChange={(e) =>
                        updateBrandField(
                          'captionPillDesign',
                          e.target.value as NonNullable<CreatorBrandProfile['captionPillDesign']>,
                        )
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="glass_cinema">Glass Cinema</option>
                      <option value="solid_dark">Solid Dark</option>
                      <option value="outline_gold">Outline Gold</option>
                      <option value="minimal_text">Minimal Text (No Box)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300">
                      Caption Size ({(brand.captionScale ?? 1).toFixed(2)}×)
                    </label>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={brand.captionScale ?? 1}
                      onChange={(e) =>
                        updateBrandField(
                          'captionScale',
                          Number(Math.max(0.75, Math.min(1.35, Number(e.target.value))).toFixed(2)),
                        )
                      }
                      className="mt-2.5 w-full accent-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300">
                      Caption Position
                    </label>
                    <select
                      value={brand.captionPosition || 'bottom'}
                      onChange={(e) =>
                        updateBrandField(
                          'captionPosition',
                          e.target.value as NonNullable<CreatorBrandProfile['captionPosition']>,
                        )
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="bottom">Bottom (Default)</option>
                      <option value="lower_third">Lower Third</option>
                      <option value="top_safe">Top Safe</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300">
                      Vertical Offset ({(brand.captionYOffsetPercent ?? 0) >= 0 ? '+' : ''}
                      {brand.captionYOffsetPercent ?? 0}%)
                    </label>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={brand.captionYOffsetPercent ?? 0}
                      onChange={(e) =>
                        updateBrandField(
                          'captionYOffsetPercent',
                          Math.max(-12, Math.min(12, Math.round(Number(e.target.value)))),
                        )
                      }
                      className="mt-2.5 w-full accent-emerald-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Language / Script
                </label>
                <select
                  value={brand.language}
                  onChange={(e) =>
                    updateBrandField('language', e.target.value as ScriptLanguageId)
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {SCRIPT_LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.label} — {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Logo URL or Local Upload (Optional)
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  {brand.logoUrl.trim() && !logoThumbError && (
                    <img
                      src={brand.logoUrl.trim()}
                      alt="Brand logo preview"
                      onError={() => setLogoThumbError(true)}
                      className="h-[30px] w-[30px] shrink-0 rounded-full border border-emerald-500/45 bg-zinc-900 object-cover"
                    />
                  )}
                  <input
                    type="text"
                    value={brand.logoUrl.startsWith('data:') ? '[Uploaded Local Logo]' : brand.logoUrl}
                    onChange={(e) => {
                      setLogoWarning(null);
                      updateBrandField('logoUrl', e.target.value);
                    }}
                    placeholder="https://... or upload PNG"
                    className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <label className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {brand.logoUrl && (
                    <button
                      type="button"
                      onClick={() => updateBrandField('logoUrl', '')}
                      title="Remove Logo"
                      className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {logoWarning && (
                  <p className="mt-1 text-[10.5px] text-amber-300">{logoWarning}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Brand Placement Mode{' '}
                  <span className="font-normal text-zinc-500">(always on by default)</span>
                </label>
                <select
                  value={brand.placementMode || 'always_on'}
                  onChange={(e) =>
                    updateBrandField('placementMode', e.target.value as BrandPlacementMode)
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {BRAND_PLACEMENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] leading-snug text-zinc-400">
                  {
                    BRAND_PLACEMENT_OPTIONS.find(
                      (o) => o.id === (brand.placementMode || 'always_on'),
                    )?.hint
                  }
                </p>
              </div>

              {(brand.placementMode || 'always_on') === 'custom_shot_placement' && (
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300">
                    Custom Brand Shot Numbers{' '}
                    <span className="font-normal text-zinc-500">(e.g. 1, 4, last)</span>
                  </label>
                  <input
                    type="text"
                    value={brand.customBrandShots || ''}
                    onChange={(e) => updateBrandField('customBrandShots', e.target.value)}
                    placeholder="1, last"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}

              <CustomAssetVaultCard
                onNotice={(msg) => setStoryboardNotice(msg)}
                activeBlueprint={jsonReport.normalized}
                onImportBundleBlueprint={(bp) => {
                  if (bp && typeof bp === 'object') {
                    pushJsonUndoSnapshot('Import portable bundle (.zip)');
                    setJsonText(JSON.stringify(bp, null, 2));
                  }
                }}
              />

              {vaultRigPickerNode}

              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  Video Tone &amp; Voice Style
                </label>
                <select
                  value={brand.tone}
                  onChange={(e) => updateBrandField('tone', e.target.value as VideoToneId)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {VIDEO_TONE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} — {t.hint}
                    </option>
                  ))}
                </select>
              </div>

              {brand.tone === 'custom' && (
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300">
                    Custom Tone Description
                  </label>
                  <input
                    type="text"
                    value={brand.customTone}
                    onChange={(e) => updateBrandField('customTone', e.target.value)}
                    placeholder="e.g. Funny Gen-Z commentary, calm documentary..."
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Visual Presets Grid */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-300">Visual Theme Preset</span>
                <button
                  type="button"
                  onClick={handleSyncBrandIntoJson}
                  className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Sync Brand into JSON
                </button>
              </div>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CREATOR_VISUAL_PRESETS.map((preset) => {
                  const selected = brand.visualPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectVisualPreset(preset.id)}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-emerald-500/55 bg-emerald-500/10'
                          : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                      }`}
                    >
                      <span
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.accentHex }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-white">
                            {preset.name}
                          </span>
                          <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9.5px] text-zinc-300">
                            {preset.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-zinc-400">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Browser-Native AI Custom Visual, SVG Generator & Skill Studio */}
      <CustomVisualSkillStudio
        storyboard={jsonReport.normalized}
        brand={brand}
        apiKeys={apiKeys}
        onKeyHealthUpdate={onKeyHealthUpdate}
        customGraphics={customGraphics}
        onChangeCustomGraphics={setCustomGraphics}
        visualSkills={visualSkills}
        onChangeVisualSkills={setVisualSkills}
        activeVisualSkillId={activeVisualSkillId}
        onChangeActiveVisualSkillId={setActiveVisualSkillId}
        onUpdateShotCustomAnim={handleUpdateShotCustomAnim}
        motionTheme={motionTheme}
        bgmMode={bgmMode}
        onApplyPackPresetDefaults={handleApplyPackPresetDefaults}
      />

      {/* Pro Studio & Automation Drawer (Batch Queue, Vault, Outro, Ticker) */}
      <ProStudioAutomationDrawer
        brand={brand}
        topic={topicInput}
        narration={jsonReport.normalized.narration}
        storyboard={jsonReport.normalized}
        jsonText={jsonText}
        aspectRatio={aspectRatio}
        motionTheme={motionTheme}
        bgmMode={bgmMode}
        enableOutro={enableOutro}
        onChangeEnableOutro={setEnableOutro}
        enableAutoSfx={enableAutoSfx}
        onChangeEnableAutoSfx={handleToggleMasterSfx}
        enableLowerThird={enableLowerThird}
        onChangeEnableLowerThird={setEnableLowerThird}
        tickerText={tickerText}
        onChangeTickerText={setTickerText}
        onChangeAspectRatio={handleSelectAspectRatio}
        aspectRatioLocked={aspectRatioLocked}
        onToggleAspectRatioLock={handleToggleAspectRatioLock}
        hasLoadedBlueprint={Boolean(lockedMasterBlueprintMeta || detectedJsonAspectRatio)}
        onInsertStoryboardShot={handleInsertStoryboardShot}
        onLoadDraft={handleLoadProjectDraft}
        onVaultRestored={handleVaultRestored}
        batchStatus={batchStatus}
        onStartBatchQueue={(topics) => void handleStartBatchQueue(topics)}
        onCancelBatchQueue={handleCancelBatchQueue}
      />
    </div>
  );

  const safeDownloadSlug = (topicInput || jsonReport.normalized.title || 'omniflow-video')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 38);

  return (
    <div className="space-y-4">
      {/* Clean Top Studio Mode Switcher: Simple Mode (Default) vs. Pro Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <Film className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">OmniFlow Video Studio</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                  isEffectiveOffline
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                {isEffectiveOffline ? (
                  <WifiOff className="h-3 w-3" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                <span>
                  {isEffectiveOffline ? 'Offline · 100% Local' : 'Offline-Ready Local Engine'}
                </span>
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              {studioUiMode === 'simple'
                ? 'Effortless 3-step 60fps cinema video creator'
                : studioUiMode === 'ultra'
                  ? 'Ultra Mode · Expanded 2D/2.5D/3D caps, 2048px shadows & 1024px textures'
                  : 'Full Storyboard Editor, Per-Shot Visual Controls & Pro Mastering'}
            </p>
          </div>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1"
          role="tablist"
          aria-label="Studio workspace mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioUiMode === 'simple'}
            onClick={() => handleToggleStudioUiMode('simple')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              studioUiMode === 'simple'
                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Simple Mode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioUiMode === 'pro'}
            onClick={() => handleToggleStudioUiMode('pro')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              studioUiMode === 'pro'
                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Pro Mode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioUiMode === 'ultra'}
            onClick={() => handleToggleStudioUiMode('ultra')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              studioUiMode === 'ultra'
                ? 'bg-violet-500 text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Ultra Mode
          </button>
        </div>
      </div>

      {studioUiMode === 'simple' ? (
        <SimpleStudioModeView
          topicInput={topicInput}
          onChangeTopic={setTopicInput}
          brandName={brand.brandName}
          onChangeBrandName={(val) => updateBrandField('brandName', val)}
          brandLogoUrl={brand.logoUrl}
          onUploadBrandLogo={handleLogoUpload}
          onClearBrandLogo={() => {
            setLogoWarning(null);
            updateBrandField('logoUrl', '');
          }}
          logoWarning={logoWarning}
          footerHandle={brand.websiteCta}
          onChangeFooterHandle={(val) => updateBrandField('websiteCta', val)}
          brandPlacementMode={brand.placementMode || 'always_on'}
          onChangeBrandPlacementMode={(mode) => updateBrandField('placementMode', mode)}
          customBrandShots={brand.customBrandShots || ''}
          onChangeCustomBrandShots={(val) => updateBrandField('customBrandShots', val)}
          preserveBrandOnImport={preserveBrandOnImport}
          onTogglePreserveBrandOnImport={(next) => {
            setPreserveBrandOnImport(next);
            savePreserveBrandOnImport(next);
          }}
          selectedVoiceId={audioPrefs.freeHindiVoice || 'en_neerja_india'}
          onSelectVoice={handleSelectFreeHindiVoice}
          isUploadAudioActive={audioPrefs.mode === 'upload_audio'}
          uploadedAudioFileName={uploadedAudio?.fileName || null}
          uploadedAudioDurationSec={uploadedAudioDurationSec}
          uploadedAudioPlaying={uploadedAudioPlaying}
          uploadedAudioError={simpleUploadAudioError}
          onSelectUploadAudioFile={(file) => void handleSimpleUploadAudioFile(file)}
          onActivateUploadAudioMode={handleActivateUploadAudioMode}
          onTogglePreviewUploadedAudio={() => void handleTogglePreviewUploadedAudio()}
          onClearUploadedAudio={handleClearSimpleUploadedAudio}
          sampleVoiceLoadingId={sampleVoiceLoadingId}
          sampleVoicePlayingId={sampleVoicePlayingId}
          onPreviewVoiceSample={(voiceId) => void handlePreviewVoiceSample(voiceId)}
          visualPreset={brand.visualPreset}
          onSelectVisualPreset={handleSelectVisualPreset}
          rich2dSceneEngineEnabled={rich2dSceneEngineEnabled}
          onToggleRich2dSceneEngine={handleToggleRich2dSceneEngine}
          volumetricRenderMode={volumetricRenderMode}
          onToggleVolumetricRenderMode={handleToggleVolumetricRenderMode}
          activeStyleId={cinemaStyleSel.activeStyleId}
          isStyleLocked={cinemaStyleSel.isLocked}
          onSelectStyle={handleSelectGlobalCinemaStyle}
          onToggleLockStyle={handleToggleLockCinemaStyle}
          onApplyPresetFile={handleApplySmartPresetFile}
          onBuildSavePreset={handleBuildSavePresetFile}
          activeStyleOnlyBadge={
            activeStyleOnlyDna
              ? {
                  presetName: activeStyleOnlyDna.presetName,
                  characterCount: activeStyleOnlyDna.characters.length,
                  depthPresetLabel: activeStyleOnlyDna.defaultDepthPreset,
                  safeZoneLocked: activeStyleOnlyDna.safeZoneLock1080x1920,
                  bgmEnabled: bgmEnabled,
                }
              : null
          }
          onClearStyleOnlyBadge={() => setActiveStyleOnlyDna(null)}
          onImportVisualAsset={handleImportUniversalVisualAsset}
          brand={brand}
          compilerConfig={proBlueprintConfig}
          pipeline={simplePipeline}
          onGenerateOneMinuteVideo={() => void handleGenerateSimpleOneMinuteVideo()}
          onCancelGeneration={handleCancelSimpleGeneration}
          videoUrl={exportVideoUrl}
          videoBlob={exportResult?.blob || null}
          videoFileName={`${safeDownloadSlug || 'omniflow-video'}-${resolution}-${fps}fps.${exportResult?.extension || 'mp4'}`}
          aspectRatio={aspectRatio}
          onChangeAspectRatio={handleSelectAspectRatio}
          aspectRatioLocked={aspectRatioLocked}
          onToggleAspectRatioLock={handleToggleAspectRatioLock}
          detectedJsonAspectRatio={detectedJsonAspectRatio}
          resolution={resolution}
          onChangeResolution={handleSelectResolution}
          fps={fps}
          onChangeFps={handleSelectFps}
          styleRethemeNotice={styleRethemeNotice}
          aiEditPrompt={aiBlueprintEditPrompt}
          onChangeAiEditPrompt={setAiBlueprintEditPrompt}
          aiEditBusy={aiBlueprintEditBusy}
          aiEditNotice={aiBlueprintEditNotice}
          aiEditError={aiBlueprintEditError}
          onApplyAiEdit={() => void handleRunAiMasterBlueprintEdit()}
          onReExportWithPreservedVoice={() => void runBrowserMp4Export()}
          canQuickReExport={Boolean(
            (audioPrefs.mode === 'upload_audio' && uploadedAudio?.blob) ||
              (generatedAudio?.blob && generatedAudio.blob.size > 0) ||
              exportVideoUrl,
          )}
          shotCount={jsonReport.normalized.scenes.length}
          lockedBlueprintMeta={lockedMasterBlueprintMeta}
          onUnlockBlueprint={() => setLockedMasterBlueprintMeta(null)}
          onDownloadCoverPng={() => void handleDownloadCoverPng()}
          exportingCoverPng={exportingCoverPng}
          activeBlueprintShots={activeBlueprintShotsForStylePreview}
          activeShotIndex={activePreviewShotIndex}
          lockedEditShotIndex={lockedEditShotIndex}
          onToggleEditCurrentScene={() =>
            setLockedEditShotIndex((prev) =>
              prev !== null ? null : activePreviewShotIndex,
            )
          }
          canUndoJson={jsonUndoStack.length > 0}
          undoCount={jsonUndoStack.length}
          onUndoJson={handleUndoJson}
          memoryGuard={preflightMemoryGuard}
          rigPickerSlot={vaultRigPickerNode}
          activeBlueprint={jsonReport.normalized}
          onImportBundleBlueprint={(bp) => {
            if (bp && typeof bp === 'object') {
              pushJsonUndoSnapshot('Import portable bundle (.zip)');
              setJsonText(JSON.stringify(bp, null, 2));
            }
          }}
          starterPreviewNode={
            jsonReport.normalized.scenes.length > 0 ? (
              <SimpleStaticPreviewCanvas
                storyboard={jsonReport.normalized}
                brand={brand}
                motionTheme={motionTheme}
                aspectRatio={aspectRatio}
                resolution={resolution}
                fps={fps}
                styleVariant={styleLockState.activeVariant}
                visualStyleMode={visualStyleMode}
                enable3dCharacter={enable3dCharacter}
                rich2dSceneEngineEnabled={rich2dSceneEngineEnabled}
                volumetricRenderMode={volumetricRenderMode}
                enableOutro={enableOutro}
                tickerText={tickerText}
                enableLowerThird={enableLowerThird}
                activeVisualSkill={activeVisualSkill}
                customGraphics={customGraphics}
                totalDurationSec={totalDurationSec}
                onQuickGenerate={() => void handleGenerateSimpleOneMinuteVideo()}
                generateLabel={`Generate ${resolution} ${fps}fps Video (${aspectRatio})`}
                isBusy={
                  simplePipeline.phase === 'script' ||
                  simplePipeline.phase === 'voice' ||
                  simplePipeline.phase === 'render'
                }
              />
            ) : null
          }
          jsonHealthSummary={
            jsonText.trim().length > 0 ||
            lockedMasterBlueprintMeta ||
            jsonReport.normalized.scenes.length > 0 ? (
              <BlueprintJsonHealthSummary
                compact
                schemaReport={schemaReport}
                jsonOk={jsonReport.ok}
                syntaxError={jsonReport.syntaxError}
                lockedDurationSec={totalDurationSec}
                activeAspectRatio={aspectRatio}
                extraRepairCount={jsonReport.repairs.length}
                extraRepairs={jsonReport.repairs}
                extraWarnings={mergedHealthWarnings}
                mobileMemoryGuard={{
                  active: Boolean(
                    preflightMemoryGuard.memoryGuardActive ||
                      preflightMemoryGuard.resolutionFallbackApplied ||
                      preflightMemoryGuard.fpsFallbackApplied,
                  ),
                  advisory: preflightMemoryGuard.advisory,
                }}
                onApplyAutoFix={handleApplyAutoRepair}
                onApplyStaleTemplateMismatchFix={handleApplyStaleTemplateMismatchFix}
                onOptimizeFrameBudget={handleOptimizeFrameBudget}
                onSyncAspectRatio={handleSyncDetectedAspectRatio}
              />
            ) : null
          }
        />
      ) : (
        <>
          {/* Pro Mode: Rich 2D Engine ON/OFF + Global Visual Style Selector + Style JSON Export/Import Bar */}
          <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">
                    Rich 2D/2.5D Scene &amp; Caption Engine
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      rich2dSceneEngineEnabled
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {rich2dSceneEngineEnabled ? 'ON' : 'OFF · Legacy 2D'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {rich2dSceneEngineEnabled
                    ? 'Synced with Simple Mode: upgraded 7 visual styles, active 2D/2.5D cards, custom directives & full-phrase captions.'
                    : 'Synced with Simple Mode: standard/legacy 2D canvas & concise captions.'}
                </p>
              </div>
              <div className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleToggleRich2dSceneEngine(true)}
                  className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors ${
                    rich2dSceneEngineEnabled
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleRich2dSceneEngine(false)}
                  className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors ${
                    !rich2dSceneEngineEnabled
                      ? 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">
                    Volumetric 3D-Look
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      volumetricRenderMode === 'volumetric_25d'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {volumetricRenderMode === 'volumetric_25d' ? 'ON · 2.5D Depth' : 'OFF · Classic 2D'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {volumetricRenderMode === 'volumetric_25d'
                    ? 'Active for character & faceless shots: directional rim light, 3-stop volume shading, contact shadows & 2.5D prop depth.'
                    : 'Classic flat 2D rendering. Toggle ON anytime for 2.5D directional rim lighting & depth on both faceless and character scenes.'}
                </p>
              </div>
              <div className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleToggleVolumetricRenderMode(true)}
                  className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors ${
                    volumetricRenderMode === 'volumetric_25d'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleVolumetricRenderMode(false)}
                  className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors ${
                    volumetricRenderMode !== 'volumetric_25d'
                      ? 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>
            <CinemaStyleBar
              activeStyleId={cinemaStyleSel.activeStyleId}
              isStyleLocked={cinemaStyleSel.isLocked}
              onSelectStyle={handleSelectGlobalCinemaStyle}
              onToggleLockStyle={handleToggleLockCinemaStyle}
              onApplyPresetFile={handleApplySmartPresetFile}
              activeBlueprintShots={activeBlueprintShotsForStylePreview}
              aspectRatio={aspectRatio}
              brandName={brand.brandName}
              renderMode={volumetricRenderMode}
            />
            <div className="border-t border-zinc-800/80 pt-3">
              <StudioPresetBar
                onApplyPresetFile={handleApplySmartPresetFile}
                onBuildSavePreset={handleBuildSavePresetFile}
                activeStyleOnlyBadge={
                  activeStyleOnlyDna
                    ? {
                        presetName: activeStyleOnlyDna.presetName,
                        characterCount: activeStyleOnlyDna.characters.length,
                        depthPresetLabel: activeStyleOnlyDna.defaultDepthPreset,
                        safeZoneLocked: activeStyleOnlyDna.safeZoneLock1080x1920,
                        bgmEnabled: bgmEnabled,
                      }
                    : null
                }
                onClearStyleOnlyBadge={() => setActiveStyleOnlyDna(null)}
                onImportVisualAsset={handleImportUniversalVisualAsset}
                brand={brand}
                aspectRatio={aspectRatio}
                compilerConfig={proBlueprintConfig}
              />
            </div>
          </div>

          {/* Hybrid Pro Mode: Direct JSON Blueprint Controls + Zero-AI Local Script-to-JSON-to-MP4 Compiler */}
          <ProBlueprintControlsPanel
            config={proBlueprintConfig}
            scriptText={topicInput}
            onChangeScriptText={setTopicInput}
            onChangeConfig={handleProBlueprintConfigChange}
            onCompileLocalV5Json={() => void handleCompileLocalV5Json()}
            onCompileAndExportMp4={handleCompileAndExportMp4}
            onFocusCustomAiEdit={handleFocusCustomAiEdit}
            currentShotCount={jsonReport.normalized.scenes.length}
            currentTotalDurationSec={totalDurationSec}
            bgmEnabled={bgmEnabled}
            isExporting={exportProgress.state === 'rendering'}
            compileNotice={proCompileNotice}
            offlineLocalOnlyMode={offlineLocalOnlyMode}
            isBrowserOnline={isBrowserOnline}
            onToggleOfflineLocalOnly={() => handleToggleOfflineLocalOnly(!offlineLocalOnlyMode)}
            autoFixSanitizeJson={autoFixSanitizeJson}
            onToggleAutoFixSanitizeJson={() =>
              handleToggleAutoFixSanitizeJson(!autoFixSanitizeJson)
            }
            onFixIssuesNow={handleApplyAutoRepair}
          />

          {/* Pro Mode: Unified One-Click "Quick Script & Audio Auto-Fill" Bar (Synced with Simple Mode) */}
          <ProQuickScriptAutoFillBar
            scriptText={topicInput}
            onChangeScriptText={setTopicInput}
            uploadedAudioName={uploadedAudio?.fileName || null}
            uploadedAudioDurationSec={uploadedAudioDurationSec}
            uploadedAudioPlaying={uploadedAudioPlaying}
            uploadedAudioError={simpleUploadAudioError}
            onUploadAudioFile={(file) => void handleSimpleUploadAudioFile(file)}
            onTogglePreviewUploadedAudio={handleTogglePreviewUploadedAudio}
            onClearUploadedAudio={handleClearSimpleUploadedAudio}
            hasActiveGeminiKey={activeGeminiKeys.length > 0}
            isBuilding={proQuickBuilding}
            buildProgressText={proQuickProgressText}
            activeBrandFormatLabel={
              resolveEffectiveCinemaStyle(
                cinemaStyleSel.activeStyleId,
                '',
                brand.visualPreset,
              ).name
            }
            isStyleLocked={cinemaStyleSel.isLocked}
            onBuildStoryboardAndSyncAudio={() => void handleProQuickBuildStoryboardAndSyncAudio()}
          />

          {/* Top Bar: Clean 2D/2.5D MP4 Studio Header + Collapsible Studio Tools */}
          <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/75 p-3.5 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                  <Film className="h-4.5 w-4.5" />
                </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-white">
                  Browser-Native 2D/2.5D MP4 Studio
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300">
                  <Cpu className="h-3 w-3" />
                  <span>{browserCaps.engineLabel}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    isEffectiveOffline
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-sky-500/35 bg-sky-500/10 text-sky-200'
                  }`}
                >
                  {isEffectiveOffline ? (
                    <WifiOff className="h-3 w-3" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" />
                  )}
                  <span>
                    {isEffectiveOffline ? 'Offline · Local-Only Active' : 'Offline-Ready Local Engine'}
                  </span>
                </span>
                <span className="rounded-md border border-zinc-700 bg-zinc-950/90 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-300">
                  {deviceCapabilities.summaryBadge}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                2D/2.5D Motion Graphics &amp; Canvas + WebCodecs + mp4-muxer · {providerTierStatus.shortBadge} · Auto-Saved Session
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={backupRestoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleRestoreStudioBackupFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={exportProgress.state === 'rendering'}
              onClick={handleNewBlankProject}
              className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>New Blank Project</span>
            </button>
            <button
              type="button"
              onClick={() => setProUtilitiesOpen((v) => !v)}
              className={`inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors ${
                proUtilitiesOpen
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Studio Tools &amp; Backup</span>
              {proUtilitiesOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onSwitchToBrowserReel}
              className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              Quick Reel Editor
            </button>
          </div>
        </div>
        {backupNotice && (
          <p className="mt-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-[11px] font-medium text-sky-200">
            {backupNotice}
          </p>
        )}
      </div>

      {/* Compact Horizontal "🕒 Recent 5 Projects" History Strip */}
      <RecentProjectsHistoryBar
        projects={recentProjects}
        activeSessionId={activeSessionId}
        disabled={exportProgress.state === 'rendering'}
        onRestoreProject={handleRestoreHistoryProject}
        onDuplicateSettings={handleDuplicateHistorySettings}
        onDownloadProjectMp4={handleDownloadHistoryProjectMp4}
        onDeleteProject={handleDeleteHistoryProject}
      />

      {/* Collapsible Secondary Pro Utilities: Backup/Restore, Auto-Pilot Details & AI Idea Auto-Setup (collapsed by default) */}
      {proUtilitiesOpen && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/55 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
            <span className="text-xs font-semibold text-zinc-200">
              Backup, Auto-Pilot Status &amp; AI Idea Auto-Setup
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportProgress.state === 'rendering'}
                onClick={() => void handleExportStudioBackup()}
                title="Export saved brand presets & projects to a local .json backup file"
                className="inline-flex min-h-[32px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/20 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Backup</span>
              </button>
              <button
                type="button"
                disabled={exportProgress.state === 'rendering'}
                onClick={() => backupRestoreInputRef.current?.click()}
                title="Restore brand presets & saved projects from a .json backup file"
                className="inline-flex min-h-[32px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 text-[11px] font-semibold text-violet-200 transition-colors hover:bg-violet-500/20 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Restore Backup</span>
              </button>
            </div>
          </div>

      {/* Master ⚡ Auto-Pilot Mode (Script-Driven Zero-Touch Engine) Bar & Live Status Summary */}
      <div
        className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
          autoPilotEnabled
            ? 'border-emerald-500/40 bg-gradient-to-r from-emerald-500/12 via-zinc-900/90 to-cyan-500/10'
            : 'border-zinc-800 bg-zinc-900/75'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportProgress.state === 'rendering'}
              onClick={handleToggleAutoPilot}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-all disabled:opacity-50 ${
                autoPilotEnabled
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-sm shadow-emerald-500/15 hover:bg-emerald-500/30'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
              }`}
            >
              <Zap
                className={`h-3.5 w-3.5 ${
                  autoPilotEnabled ? 'fill-emerald-300 text-emerald-300' : 'text-zinc-400'
                }`}
              />
              <span>
                {autoPilotEnabled
                  ? '⚡ Auto-Pilot Mode: ON (Script-Driven)'
                  : '⚡ Auto-Pilot Mode: OFF (Manual)'}
              </span>
            </button>
            <span className="text-[11px] text-zinc-400">
              {autoPilotEnabled
                ? 'One-pass auto-config for Theme, Faceless Auto 3D Mix, Per-Shot Actions, Sub-Labels & BGM'
                : 'Manual editing active — toggle ON anytime for zero-touch script-driven setup'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exportProgress.state === 'rendering'}
              onClick={() =>
                applyScriptAutoPilot(jsonReport.normalized, topicInput, brandLatestRef.current)
              }
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Sync Script Now</span>
            </button>
            <button
              type="button"
              onClick={handleOpenManualOverrideDrawer}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950/90 px-2.5 text-[11px] font-semibold text-zinc-200 transition-colors hover:border-amber-500/50 hover:text-amber-200"
            >
              <SlidersHorizontal className="h-3 w-3 text-amber-400" />
              <span>🛠️ Manual Override</span>
            </button>
          </div>
        </div>

        {/* Live 4-Card Auto-Pilot Status Summary */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Brand &amp; Theme
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-white">
              {activePresetMeta.shortName} · {activeToneLabel}
            </div>
            <div className="truncate text-[10.5px] text-emerald-300/90">
              {brand.brandName} · {liveAutoPilotSummary.domainLabel}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Visual Engine
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-white">
              {enable3dCharacter ? '3D Character: ON' : 'Faceless (3D Off)'} ·{' '}
              {visualStyleMode === 'auto_cinema_mix' ? 'Auto 3D Mix' : visualStyleMode}
            </div>
            <div className="truncate text-[10.5px] text-cyan-300/90">
              Single-Hero Rule · Centered Kundli
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Per-Shot Animations
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-white">
              {
                liveAutoPilotSummary.assignedActions.filter((a) => a.action !== 'ai_slow_motion')
                  .length
              }
              /{liveAutoPilotSummary.assignedActions.length} Shots Script-Matched
            </div>
            <div className="truncate text-[10.5px] text-amber-300/90">
              {(() => {
                const uniqueLabels = Array.from(
                  new Set(
                    liveAutoPilotSummary.assignedActions
                      .filter((a) => a.action !== 'ai_slow_motion')
                      .map((a) => a.actionLabel),
                  ),
                );
                return uniqueLabels.length > 0
                  ? uniqueLabels.slice(0, 3).join(' · ')
                  : 'Clean Thematic Motion';
              })()}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Voice &amp; BGM Auto-Sync
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold text-white">
              BGM: {activeBgmLabel}
            </div>
            <div className="truncate text-[10.5px] text-violet-300/90">
              {lastSyncedAudioDurSec
                ? `Voice synced (${lastSyncedAudioDurSec.toFixed(1)}s)`
                : generatedAudio
                  ? 'Voice generated · Ready to mux'
                  : 'Auto-syncs duration on voice gen'}
            </div>
          </div>
        </div>

        {autoPilotNotice && autoPilotEnabled && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
            <div className="flex min-w-0 items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">{autoPilotNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setAutoPilotNotice(null)}
              aria-label="Dismiss auto-pilot notice"
              className="shrink-0 text-emerald-300/80 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Compact ✨ AI Auto-Setup from Idea bar inside MP4 Studio tab */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-zinc-900/80 to-emerald-500/10 p-3 sm:p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span className="text-xs font-semibold text-amber-100">
              AI Auto-Setup from Idea
            </span>
          </div>
          <span className="text-[10.5px] text-zinc-400">
            Preserves your active Brand Preset, Logo, Theme &amp; Language
          </span>
        </div>

        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="text"
              value={ideaAutoPrompt}
              onChange={(e) => setIdeaAutoPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ideaAutoPrompt.trim() && !isAnyAiRequestRunning) {
                  e.preventDefault();
                  void handleRunIdeaAutoSetup();
                }
              }}
              placeholder="e.g. Pandit Ji Online ke liye Shani sade sati par 1 min ki Hindi reel banao"
              className="min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-950/90 py-1.5 pr-8 pl-3 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
            {ideaAutoPrompt && (
              <button
                type="button"
                onClick={() => setIdeaAutoPrompt('')}
                aria-label="Clear idea input"
                className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={!ideaAutoPrompt.trim() || isAnyAiRequestRunning}
            onClick={() => void handleRunIdeaAutoSetup()}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {runningIdeaAutoSetup ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Auto-Configuring...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" />
                <span>Auto-Setup</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isAnyAiRequestRunning}
            onClick={() =>
              void handleRunIdeaAutoSetup(
                'Pandit Ji Online ke liye Shani sade sati par 1 min ki Hindi reel banao',
              )
            }
            className="rounded-md border border-zinc-800 bg-zinc-950/75 px-2 py-1 text-[10.5px] text-zinc-300 transition-colors hover:border-amber-500/45 hover:text-amber-200 disabled:opacity-50"
          >
            Shani Sade Sati · 1-min Hindi Reel
          </button>
          <button
            type="button"
            disabled={isAnyAiRequestRunning}
            onClick={() =>
              void handleRunIdeaAutoSetup(
                'Kundali milan par 3 min ka YouTube video Hindi me banao',
              )
            }
            className="rounded-md border border-zinc-800 bg-zinc-950/75 px-2 py-1 text-[10.5px] text-zinc-300 transition-colors hover:border-amber-500/45 hover:text-amber-200 disabled:opacity-50"
          >
            Kundali Milan · 3-min YouTube Video
          </button>
        </div>

        {runningIdeaAutoSetup && ideaAutoStatus && (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />
            <span>{ideaAutoStatus}</span>
          </div>
        )}
        {ideaAutoNotice && (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{ideaAutoNotice}</span>
          </div>
        )}
        {ideaAutoError && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
            <div className="flex min-w-0 flex-1 items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span className="break-words">{ideaAutoError}</span>
            </div>
            <button
              type="button"
              disabled={isAnyAiRequestRunning}
              onClick={() => void handleRunIdeaAutoSetup()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition-colors hover:bg-rose-500/30 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry AI</span>
            </button>
          </div>
        )}
      </div>
        </div>
      )}

      {/* Step 2: Topic-to-Storyboard Generator, Resilient JSON Editor & Manual Scene Director */}
      <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-semibold text-white">
              2. Topic-to-Storyboard & Resilient JSON Editor
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dual Mode Toggle: Auto AI Mode vs Manual Scene Director */}
            <div
              role="tablist"
              aria-label="Storyboard editing mode"
              className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={storyboardEditorMode === 'auto'}
                onClick={() => setStoryboardEditorMode('auto')}
                className={`inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  storyboardEditorMode === 'auto'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>✨ Auto AI Mode</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={storyboardEditorMode === 'manual'}
                onClick={() => {
                  setStoryboardEditorMode('manual');
                  setDirectorPanelOpen(true);
                }}
                className={`inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  storyboardEditorMode === 'manual'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>🎛️ Manual Scene Director</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleLoadSampleStoryboard}
              className="whitespace-nowrap text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
            >
              Load 8-Shot Golden Sample
            </button>
          </div>
        </div>

        {/* Topic Input (with 1-Tap Clear) + Script Duration Selector + AI Generate */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder={`Topic idea (e.g. ${activePresetMeta.sampleTopic})`}
              className="min-h-[40px] w-full rounded-lg border border-zinc-700 bg-zinc-950 pl-3 pr-9 text-xs text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            {topicInput.length > 0 && (
              <button
                type="button"
                onClick={() => setTopicInput('')}
                aria-label="Clear topic"
                title="Clear topic"
                className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <select
            value={scriptLength}
            onChange={(e) => setScriptLength(e.target.value as StoryboardLengthMode)}
            aria-label="Script Duration"
            className="min-h-[40px] shrink-0 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-100 focus:border-sky-500 focus:outline-none sm:w-[245px]"
          >
            <option value="short_30s">30s Reel (5–6 shots · max 65–75w)</option>
            <option value="reel_60s">60s Reel (10–12 shots · max 130–145w)</option>
            <option value="long_3m">3-Min Video (24–30 shots · max 380–420w)</option>
          </select>
          <button
            type="button"
            disabled={isAnyAiRequestRunning || chunkedQueueRunning}
            onClick={() => void handleGenerateAiStoryboard()}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {generatingStoryboard ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Generate JSON</span>
              </>
            )}
          </button>
          {(scriptLength === 'long_3m' || topicInput.trim().length > 220) && (
            <button
              type="button"
              disabled={isAnyAiRequestRunning || chunkedQueueRunning}
              onClick={() => void handleStartOrResumeChunkedQueue(null)}
              title="Build uncapped 3+ minute videos in crash-safe 5–6 shot IndexedDB batches with Multi-Key Rotation"
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-violet-400/45 bg-violet-500/20 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-500/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Layers className="h-3.5 w-3.5 text-violet-300" />
              <span>Uncapped Queue</span>
            </button>
          )}
        </div>

        {/* Crash-Safe IndexedDB Uncapped Chunked Queue Banner */}
        {chunkedJob && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-950/25 px-3 py-2 text-[11px] text-violet-100">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {chunkedQueueRunning ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-violet-300" />
              ) : (
                <Layers className="h-3.5 w-3.5 shrink-0 text-violet-300" />
              )}
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  Uncapped Chunked Queue · Batch {chunkedJob.completedBatches}/{chunkedJob.totalBatches}{' '}
                  ({chunkedJob.completedScenes.length}/{chunkedJob.totalShots} shots)
                </p>
                {chunkedQueueProgressMsg && (
                  <p className="truncate text-[10.5px] text-violet-200/80">
                    {chunkedQueueProgressMsg}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {chunkedQueueRunning ? (
                <button
                  type="button"
                  onClick={() => chunkedQueueAbortRef.current?.abort()}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/20 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  <Square className="h-3 w-3" />
                  <span>Pause</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleStartOrResumeChunkedQueue(chunkedJob)}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-violet-500 px-2.5 text-[11px] font-semibold text-zinc-950 hover:bg-violet-400"
                  >
                    <Play className="h-3 w-3" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = chunkedJob.id;
                      setChunkedJob(null);
                      setChunkedQueueProgressMsg(null);
                      void deleteChunkedBlueprintJob(id);
                    }}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Discard</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {generatingStoryboard && storyboardStatus && (
          <div className="flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
            <span>{storyboardStatus}</span>
          </div>
        )}

        {storyboardNotice && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
            {storyboardNotice}
          </div>
        )}

        {storyboardError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            <div className="flex min-w-0 flex-1 items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span className="break-words">{storyboardError}</span>
            </div>
            <button
              type="button"
              disabled={isAnyAiRequestRunning}
              onClick={() => void handleGenerateAiStoryboard()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition-colors hover:bg-rose-500/30 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry AI</span>
            </button>
          </div>
        )}

        {/* Built-in AI Master Blueprint & Surgical Single-Shot Editor Bar */}
        <div className="space-y-2 rounded-xl border border-sky-500/30 bg-sky-950/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-sky-200">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <span>AI Master Blueprint &amp; Surgical Single-Shot Editor</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-zinc-400">
              {jsonReport.normalized.scenes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setLockedEditShotIndex((prev) =>
                      prev !== null ? null : activePreviewShotIndex,
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold transition-colors ${
                    lockedEditShotIndex !== null
                      ? 'border-sky-400/65 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400/60 hover:text-white'
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  <span>
                    {lockedEditShotIndex !== null
                      ? `Editing Current Scene #${lockedEditShotIndex + 1} ×`
                      : `Edit Current Scene (#${activePreviewShotIndex + 1})`}
                  </span>
                </button>
              )}
              {jsonUndoStack.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoJson}
                  title={`Restore previous JSON (${jsonUndoStack[jsonUndoStack.length - 1]?.label})`}
                  className="inline-flex items-center gap-1 rounded border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/25"
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Undo ({jsonUndoStack.length})</span>
                </button>
              )}
              {jsonRedoStack.length > 0 && (
                <button
                  type="button"
                  onClick={handleRedoJson}
                  title="Redo restored JSON change"
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-semibold text-zinc-200 hover:border-zinc-500 hover:text-white"
                >
                  <Redo2 className="h-3 w-3" />
                  <span>Redo</span>
                </button>
              )}
              {highlightedShotIndices.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHighlightedShotIndices([])}
                  className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  Patched: {highlightedShotIndices.map((i) => `Shot #${i + 1}`).join(', ')} ×
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={aiBlueprintEditInputRef}
              type="text"
              value={aiBlueprintEditPrompt}
              onChange={(e) => setAiBlueprintEditPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && aiBlueprintEditPrompt.trim() && !aiBlueprintEditBusy) {
                  e.preventDefault();
                  void handleRunAiMasterBlueprintEdit();
                }
              }}
              placeholder={
                lockedEditShotIndex !== null
                  ? `Editing ONLY Scene #${lockedEditShotIndex + 1} (e.g. "Add rain, zoom camera in, make hero wave")...`
                  : 'Describe any shot or say "make this scene night with rain" (auto-targets shot & preserves voiceover)'
              }
              className="min-h-[38px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
            />
            <input
              ref={aiEditScreenshotInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleSelectAiEditScreenshot}
              className="hidden"
            />
            <button
              type="button"
              disabled={aiBlueprintEditBusy}
              onClick={() => aiEditScreenshotInputRef.current?.click()}
              title="Upload a screenshot of any shot so AI matches and patches only that shot via a vision-capable key"
              className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                aiEditReferenceImage
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400/60 hover:text-white'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{aiEditReferenceImage ? 'Shot Ref' : 'Screenshot'}</span>
            </button>
            <button
              type="button"
              disabled={aiBlueprintEditBusy || !aiBlueprintEditPrompt.trim()}
              onClick={() => void handleRunAiMasterBlueprintEdit()}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {aiBlueprintEditBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Patching...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Apply AI Patch</span>
                </>
              )}
            </button>
          </div>
          {aiEditReferenceImage && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1.5 text-[11px] text-emerald-200">
              <div className="flex min-w-0 items-center gap-2">
                <img
                  src={aiEditReferenceImage.previewUrl}
                  alt="Target shot reference"
                  className="h-8 w-8 shrink-0 rounded border border-emerald-500/40 object-cover"
                />
                <span className="truncate">
                  Visual target attached ({aiEditReferenceImage.name || 'screenshot'}) — auto-routes to vision key
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAiEditReferenceImage(null)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-300 hover:bg-zinc-800 hover:text-white"
                aria-label="Remove screenshot"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {aiBlueprintEditNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
              <span>{aiBlueprintEditNotice}</span>
              <button
                type="button"
                disabled={exportProgress.state === 'rendering'}
                onClick={() => void runBrowserMp4Export()}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-emerald-500 px-2.5 text-[10.5px] font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                <span>Re-Export MP4</span>
              </button>
            </div>
          )}
          {aiBlueprintEditError && (
            <p className="text-[11px] font-medium text-rose-300">{aiBlueprintEditError}</p>
          )}
        </div>

        {/* MANUAL SCENE DIRECTOR PRIMARY VIEW */}
        {storyboardEditorMode === 'manual' && (
          <VisualSceneDirector
            scenes={jsonReport.normalized.scenes}
            visualPreset={brand.visualPreset}
            isHindi={brand.language === 'hindi_devanagari'}
            topicHint={topicInput.trim() || jsonReport.normalized.title}
            onChangeScenes={handleManualScenesChange}
            apiKeys={apiKeys}
            aspectRatio={aspectRatio}
            motionTheme={motionTheme}
            styleVariant={styleLockState.activeVariant}
            globalCinemaStyleId={cinemaStyleSel.activeStyleId}
            onOverrideShotStyle={handleOverrideShotStyle}
            onRegenerateShotVisual={handleRegenerateShotVisual}
            highlightedShotIndices={highlightedShotIndices}
            onAiPatchShot={(shotIdx, instr) => void handleRunAiMasterBlueprintEdit(instr, shotIdx)}
            aiPatchBusyShotIndex={aiPatchBusyShotIndex}
            onKeyHealthUpdate={onKeyHealthUpdate}
          />
        )}

        {/* Pre-Export JSON Health Summary Badge & Auto-Fix Toolbar */}
        <BlueprintJsonHealthSummary
          schemaReport={schemaReport}
          jsonOk={jsonReport.ok}
          syntaxError={jsonReport.syntaxError}
          lockedDurationSec={totalDurationSec}
          activeAspectRatio={aspectRatio}
          extraRepairCount={jsonReport.repairs.length}
          extraRepairs={jsonReport.repairs}
          extraWarnings={mergedHealthWarnings}
          onApplyAutoFix={handleApplyAutoRepair}
          onApplyStaleTemplateMismatchFix={handleApplyStaleTemplateMismatchFix}
          onOptimizeFrameBudget={handleOptimizeFrameBudget}
          onSyncAspectRatio={handleSyncDetectedAspectRatio}
          mobileMemoryGuard={{
            active: Boolean(
              preflightMemoryGuard.memoryGuardActive ||
                preflightMemoryGuard.resolutionFallbackApplied ||
                preflightMemoryGuard.fpsFallbackApplied,
            ),
            advisory: preflightMemoryGuard.advisory,
          }}
          actionSlot={
            <>
              <button
                type="button"
                onClick={() => handleToggleAutoFixSanitizeJson(!autoFixSanitizeJson)}
                title={
                  autoFixSanitizeJson
                    ? 'Safe / Guided Mode (ON): non-destructively heals numeric fills, face Z-order, collisions & safe-zone pacing while keeping full raw JSON freedom'
                    : 'Pro / Raw JSON Mode (Strict OFF): preserves exact authored JSON coordinates, shapes, anchors, layers & durations without auto-modifying them'
                }
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2.5 text-[10.5px] font-semibold transition-colors ${
                  autoFixSanitizeJson
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                    : 'border-zinc-700 bg-zinc-900/90 text-zinc-300 hover:border-zinc-500 hover:text-white'
                }`}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>
                  {autoFixSanitizeJson ? 'Safe / Guided: ON' : 'Pro / Raw JSON (Strict)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (storyboardEditorMode === 'manual') {
                    setManualJsonOpen((prev) => !prev);
                  } else {
                    setRawJsonExpanded((prev) => !prev);
                  }
                }}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-black/30 px-2.5 text-[10.5px] font-medium text-zinc-100 hover:bg-black/50"
              >
                {(storyboardEditorMode === 'manual' ? manualJsonOpen : rawJsonExpanded) ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
                <span>
                  {(storyboardEditorMode === 'manual' ? manualJsonOpen : rawJsonExpanded)
                    ? 'Collapse Raw JSON'
                    : 'Expand Raw JSON'}
                </span>
              </button>
              {jsonUndoStack.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoJson}
                  title={`Restore previous JSON (${jsonUndoStack[jsonUndoStack.length - 1]?.label})`}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2.5 text-[10.5px] font-semibold text-amber-100 hover:bg-amber-500/25"
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Undo ({jsonUndoStack.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleApplyAutoRepair}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-2.5 text-[10.5px] font-semibold text-sky-100 hover:bg-sky-500/25"
              >
                <Wand2 className="h-3 w-3" />
                <span>{jsonReport.ok ? 'Auto-Fix Blueprint' : 'Restore Safe JSON'}</span>
              </button>
              <button
                type="button"
                onClick={handleApplyRawJsonToStudio}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2.5 text-[10.5px] font-bold text-emerald-100 hover:bg-emerald-500/30"
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>Apply JSON to Studio</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-black/30 px-2 text-[10.5px] font-medium text-zinc-200 hover:bg-black/50"
              >
                {copiedJson ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                <span>{copiedJson ? 'Copied' : 'Copy'}</span>
              </button>
            </>
          }
        />

        {/* Expandable Raw JSON Textarea (Synced two-way with Visual Scene Director) */}
        {((storyboardEditorMode === 'auto' && rawJsonExpanded) ||
          (storyboardEditorMode === 'manual' && manualJsonOpen)) && (
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={10}
            spellCheck={false}
            aria-label="Storyboard JSON Editor"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11.5px] leading-relaxed text-emerald-200 focus:border-emerald-500 focus:outline-none"
          />
        )}

        {/* Collapsible Visual Scene Director Panel directly below JSON box in Auto AI Mode */}
        {storyboardEditorMode === 'auto' && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setDirectorPanelOpen((prev) => !prev)}
              aria-expanded={directorPanelOpen}
              className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-left transition-colors hover:border-zinc-700"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-white">
                <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
                <span>🎛️ Visual Scene Director (Manual Shot Editor)</span>
              </span>
              <span className="flex items-center gap-2 text-[11px] text-zinc-400">
                <span className="font-mono tabular-nums">
                  {jsonReport.normalized.scenes.length}{' '}
                  {jsonReport.normalized.scenes.length === 1 ? 'shot' : 'shots'} ·{' '}
                  {Number(totalDurationSec.toFixed(1))}s
                </span>
                {directorPanelOpen ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </span>
            </button>

            {directorPanelOpen && (
              <VisualSceneDirector
                scenes={jsonReport.normalized.scenes}
                visualPreset={brand.visualPreset}
                isHindi={brand.language === 'hindi_devanagari'}
                topicHint={topicInput.trim() || jsonReport.normalized.title}
                onChangeScenes={handleManualScenesChange}
                apiKeys={apiKeys}
                aspectRatio={aspectRatio}
                motionTheme={motionTheme}
                styleVariant={styleLockState.activeVariant}
                globalCinemaStyleId={cinemaStyleSel.activeStyleId}
                onOverrideShotStyle={handleOverrideShotStyle}
                onRegenerateShotVisual={handleRegenerateShotVisual}
                highlightedShotIndices={highlightedShotIndices}
                onAiPatchShot={(shotIdx, instr) => void handleRunAiMasterBlueprintEdit(instr, shotIdx)}
                aiPatchBusyShotIndex={aiPatchBusyShotIndex}
                onKeyHealthUpdate={onKeyHealthUpdate}
              />
            )}
          </div>
        )}

        {/* Compact Parsed Preview Summary (Shows houses & slices safely) */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-300">
          <span className="truncate font-semibold text-white">
            {jsonReport.normalized.title}
          </span>
          <span className="text-zinc-600">·</span>
          <span className="tabular-nums">{jsonReport.normalized.scenes.length} shots</span>
          {jsonReport.normalized.houses.length > 0 && (
            <>
              <span className="text-zinc-600">·</span>
              <span className="text-amber-300">
                Houses: {jsonReport.normalized.houses.join(', ')}
              </span>
            </>
          )}
          {jsonReport.normalized.slices.length > 0 && (
            <>
              <span className="text-zinc-600">·</span>
              <span className="text-sky-300">
                Slices: {jsonReport.normalized.slices.map((s) => `${s.label} (${s.value})`).join(', ')}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Step 3: Collapsible Advanced Voiceover & BGM Controls (auto-defaults handle routine setup silently) */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-zinc-800/35">
          <button
            type="button"
            onClick={() => setProAdvancedAudioOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <FileAudio className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold text-white">
                  3. Sound, Voiceover, Video-to-Audio &amp; BGM Settings
                </h3>
                <span className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  {audioPrefs.mode === 'upload_audio'
                    ? uploadedAudio?.fileName || 'Uploaded Audio'
                    : audioPrefs.mode === 'elevenlabs'
                      ? 'ElevenLabs Voice'
                      : audioPrefs.mode === 'gemini_voice'
                        ? 'Gemini Voice'
                        : audioPrefs.mode === 'silent'
                          ? 'Silent Visuals'
                          : 'Free Hindi Voice'}
                  {' · '}BGM: {bgmEnabled ? activeBgmLabel : 'OFF'}
                  {' · '}SFX: {enableAutoSfx ? 'ON' : 'OFF'}
                </span>
                {sharedAudioLabel && (
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                    Clip: {sharedAudioLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                {proAdvancedAudioOpen
                  ? 'Expanded · Master BGM switch, .MP4/.MOV Video-to-Audio Extractor, TTS engine & BGM library'
                  : 'Collapsed · Click to open Video-to-Audio Extractor, voice engine, or BGM library'}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-950 p-0.5"
              role="group"
              aria-label="Quick Master BGM ON/OFF switch"
            >
              <button
                type="button"
                onClick={() => handleToggleMasterBgm(true)}
                className={`min-h-[28px] rounded-md px-2.5 text-[10.5px] font-bold transition-colors ${
                  bgmEnabled
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                BGM: ON
              </button>
              <button
                type="button"
                onClick={() => handleToggleMasterBgm(false)}
                className={`min-h-[28px] rounded-md px-2.5 text-[10.5px] font-bold transition-colors ${
                  !bgmEnabled
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                BGM: OFF
              </button>
            </div>
            <div
              className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-950 p-0.5"
              role="group"
              aria-label="Quick SFX ON/OFF switch"
              title="Toggle all sound effects (chime, whoosh, sparkle, bell) independently of BGM and voiceover"
            >
              <button
                type="button"
                onClick={() => handleToggleMasterSfx(true)}
                className={`min-h-[28px] rounded-md px-2.5 text-[10.5px] font-bold transition-colors ${
                  enableAutoSfx
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                SFX: ON
              </button>
              <button
                type="button"
                onClick={() => handleToggleMasterSfx(false)}
                className={`min-h-[28px] rounded-md px-2.5 text-[10.5px] font-bold transition-colors ${
                  !enableAutoSfx
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                SFX: OFF
              </button>
            </div>
            <button
              type="button"
              onClick={() => setProAdvancedAudioOpen((v) => !v)}
              aria-label={proAdvancedAudioOpen ? 'Collapse audio settings' : 'Expand audio settings'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
            >
              {proAdvancedAudioOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {proAdvancedAudioOpen && (
          <div className="space-y-3 border-t border-zinc-800/80 p-4">
        {/* MASTER BGM ON/OFF SWITCH — Very Top of Sound / Audio Panel, synced directly to audio.bgmEnabled */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
            bgmEnabled
              ? 'border-emerald-500/45 bg-emerald-500/10'
              : 'border-amber-500/45 bg-amber-500/10'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {bgmEnabled ? (
              <Volume2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <VolumeX className="h-5 w-5 shrink-0 text-amber-400" />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-white">
                  Master BGM: {bgmEnabled ? 'ON' : 'OFF'}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    bgmEnabled
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  audio.bgmEnabled: {bgmEnabled ? 'true' : 'false'}
                </span>
              </div>
              <p className="mt-0.5 text-[10.5px] text-zinc-300">
                {bgmEnabled
                  ? `Active BGM (${activeBgmLabel}) with smooth fade & automatic voiceover ducking.`
                  : 'All background music tracks & volume controls are muted and disabled so voiceover or original clip audio plays cleanly.'}
              </p>
            </div>
          </div>

          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-zinc-700 bg-zinc-950 p-1"
            role="group"
            aria-label="Master BGM ON/OFF switch"
          >
            <button
              type="button"
              onClick={() => handleToggleMasterBgm(true)}
              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                bgmEnabled
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              BGM: ON
            </button>
            <button
              type="button"
              onClick={() => handleToggleMasterBgm(false)}
              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                !bgmEnabled
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              BGM: OFF
            </button>
          </div>
        </div>

        {/* MASTER SFX / SOUND EFFECTS ON/OFF SWITCH — independent of BGM & voiceover, synced directly to audio.cinemaSfx */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
            enableAutoSfx
              ? 'border-emerald-500/45 bg-emerald-500/10'
              : 'border-amber-500/45 bg-amber-500/10'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Sparkles
              className={`h-5 w-5 shrink-0 ${enableAutoSfx ? 'text-emerald-400' : 'text-amber-400'}`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-white">
                  SFX / Sound Effects: {enableAutoSfx ? 'ON' : 'OFF'}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    enableAutoSfx
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  audio.cinemaSfx: {enableAutoSfx ? 'true' : 'false'}
                </span>
              </div>
              <p className="mt-0.5 text-[10.5px] text-zinc-300">
                {enableAutoSfx
                  ? 'Auto & JSON shot SFX cues (chime, whoosh, sparkle, bell, pop) play smoothly with voiceover ducking.'
                  : 'All auto & JSON shot.sfx cues are strictly muted in both preview audio & MP4 export without affecting BGM or voiceover.'}
              </p>
            </div>
          </div>

          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-zinc-700 bg-zinc-950 p-1"
            role="group"
            aria-label="Master SFX ON/OFF switch"
          >
            <button
              type="button"
              onClick={() => handleToggleMasterSfx(true)}
              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                enableAutoSfx
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              SFX: ON
            </button>
            <button
              type="button"
              onClick={() => handleToggleMasterSfx(false)}
              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                !enableAutoSfx
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              SFX: OFF
            </button>
          </div>
        </div>

        {/* Browser-Native Video-to-Audio Extractor (.mp4 / .mov via Web Audio API) */}
        <VideoToAudioExtractorCard
          extractedResult={extractedVideoAudio}
          selectedMixMode={extractedAudioMixMode}
          onExtractedAudioReady={handleExtractedVideoAudioReady}
          onChangeMixMode={handleChangeExtractedAudioMixMode}
          onClearExtractedAudio={handleClearExtractedVideoAudio}
          disabled={exportProgress.state === 'rendering'}
        />

        {/* 5-Way Smart Zero-Failure Audio Mode Switcher */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              {
                id: 'free_hindi_voice' as RenderAudioMode,
                title: 'Free Unlimited Hindi Voice',
                badge: 'Zero Key · MP4 Mux',
                desc: 'Unlimited Hindi, English & regional neural voice with zero API keys or billing — full 60fps MP4 sync.',
                icon: Sparkles,
              },
              {
                id: 'elevenlabs' as RenderAudioMode,
                title: 'ElevenLabs Auto Voice',
                badge: 'Studio Voice',
                desc: 'Saved API key, Auto Voice when Voice ID is blank, and automatic best-model fallback.',
                icon: Mic,
              },
              {
                id: 'gemini_voice' as RenderAudioMode,
                title: 'Gemini Voice',
                badge: 'Built-in TTS',
                desc: 'Generate narration with Gemini preset voices (Charon & more) + speaking style prompt.',
                icon: AudioLines,
              },
              {
                id: 'upload_audio' as RenderAudioMode,
                title: 'Upload Audio File',
                badge: 'Direct Mux',
                desc: 'Pick any .mp3, .wav, .m4a, or .ogg file from your device — synced directly to captions.',
                icon: Upload,
              },
              {
                id: 'silent' as RenderAudioMode,
                title: 'No Voiceover (Silent)',
                badge: 'Visuals Only',
                desc: 'Export crisp 60fps motion graphics & kinetic karaoke captions without a voice track.',
                icon: VolumeX,
              },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = audioPrefs.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setAudioActionError(null);
                  setAudioActionNotice(null);
                  setAudioPrefs((prev) => ({ ...prev, mode: opt.id }));
                }}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-emerald-500/55 bg-emerald-500/10'
                    : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-emerald-400' : 'text-zinc-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-white">{opt.title}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9.5px] text-zinc-300">
                      {opt.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-zinc-400">{opt.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mode-specific Controls */}
        {audioPrefs.mode === 'free_hindi_voice' && (
          <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-zinc-950/75 p-3">
            {/* 3 Primary Hindi Neural Personas + 1-Click Sample Preview Buttons */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Genuine Hindi Voices &amp; Dialogue Mode (Zero Fake Pitch-Shift)
                </span>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                  MadhurNeural · SwaraNeural · Gemini Charon/Aoede
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'hi_madhur_male' as FreeHindiVoiceId,
                      title: 'Male — Madhur',
                      sub: 'True MadhurNeural → Gemini Charon',
                    },
                    {
                      id: 'hi_swara_natural' as FreeHindiVoiceId,
                      title: 'Female — Swara',
                      sub: 'True SwaraNeural → Gemini Aoede',
                    },
                    {
                      id: 'hi_dialogue_swara_madhur' as FreeHindiVoiceId,
                      title: 'Dialogue (Swara + Madhur)',
                      sub: '[female]/[male] · 25ms crossfade · -14 LUFS',
                    },
                  ] as const
                ).map((card) => {
                  const selected = (audioPrefs.freeHindiVoice || 'hi_madhur_male') === card.id;
                  const loadingSample = sampleVoiceLoadingId === card.id;
                  const playingSample = sampleVoicePlayingId === card.id;
                  return (
                    <div
                      key={card.id}
                      onClick={() => handleSelectFreeHindiVoice(card.id)}
                      className={`flex cursor-pointer flex-col justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                        selected
                          ? 'border-emerald-400/70 bg-emerald-500/12'
                          : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-700'
                      }`}
                    >
                      <div>
                        <div className="text-[11.5px] font-semibold text-white">{card.title}</div>
                        <div className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                          {card.sub}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handlePreviewVoiceSample(card.id);
                        }}
                        className={`inline-flex min-h-[28px] items-center justify-center gap-1.5 rounded-md border px-2 text-[10.5px] font-semibold transition-colors ${
                          playingSample
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                            : 'border-zinc-700 bg-zinc-950/90 text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-200'
                        }`}
                      >
                        {loadingSample ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Loading Sample...</span>
                          </>
                        ) : playingSample ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop Sample</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>1-Click Sample</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-zinc-200">
                    All Regional &amp; Studio Personas
                  </label>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                    Warmth EQ · 3% Room Tone
                  </span>
                </div>
                <select
                  value={audioPrefs.freeHindiVoice || 'hi_madhur_male'}
                  onChange={(e) =>
                    handleSelectFreeHindiVoice(e.target.value as FreeHindiVoiceId)
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {FREE_HINDI_VOICES.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-zinc-400">
                  {(
                    FREE_HINDI_VOICES.find((v) => v.id === (audioPrefs.freeHindiVoice || 'hi_madhur_male')) ||
                    FREE_HINDI_VOICES[0]
                  ).hint}
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-[10.5px] text-zinc-300">
                <div className="font-semibold text-emerald-300">
                  Zero-Tag Prosody + Broadcast Warmth EQ
                </div>
                <p className="mt-1 leading-relaxed text-zinc-400">
                  Strictly strips all <code className="font-mono text-zinc-300">&lt;break&gt;</code>,{' '}
                  <code className="font-mono text-zinc-300">[pause]</code>,{' '}
                  <code className="font-mono text-zinc-300">[female]/[male]</code> &amp; stage tags
                  before TTS. Inserts real 450ms silence, 220ms organic micro-breath &amp;{' '}
                  <code className="font-mono text-zinc-300">*word*</code> emphasis.
                </p>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Narration Script (Pure Spoken Text Auto-Extracted Before Voiceover)
                </label>
                {nonSpokenTagCount > 0 ? (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    Auto-Clean: {nonSpokenTagCount} non-spoken tag{nonSpokenTagCount > 1 ? 's' : ''} will be stripped
                  </span>
                ) : (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    Pure Spoken Script Ready
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                value={jsonReport.normalized.narration}
                onChange={(e) => handleUpdateNarration(e.target.value)}
                placeholder="Write or paste Hindi / English voiceover narration here..."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingAudio || !jsonReport.normalized.narration.trim()}
                onClick={() => void handleGenerateFreeHindiVoice()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {generatingAudio ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating Neural Hindi Voice...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Generate &amp; Preview Neural Hindi Voice</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!jsonReport.normalized.narration.trim()}
                onClick={() => {
                  const selectedMeta =
                    FREE_HINDI_VOICES.find(
                      (v) => v.id === (audioPrefs.freeHindiVoice || 'hi_madhur_male'),
                    ) || FREE_HINDI_VOICES[0];
                  const firstVoiceSpec = buildStoryboardVoiceSpecs(jsonReport.normalized)[0];
                  const prefGender =
                    firstVoiceSpec?.speaker ??
                    (selectedMeta.gender === 'male'
                      ? 'male'
                      : selectedMeta.gender === 'female'
                        ? 'female'
                        : undefined);
                  const res = speakBrowserPreviewFallback(
                    jsonReport.normalized.narration,
                    'hi-IN',
                    prefGender,
                    firstVoiceSpec
                      ? {
                          voicePitch: firstVoiceSpec.voicePitch,
                          voiceRate: firstVoiceSpec.voiceRate,
                          voiceProfile: firstVoiceSpec.voiceProfile,
                        }
                      : undefined,
                  );
                  if (!res.ok && res.error) setAudioActionError(res.error);
                  else setAudioActionNotice('Playing quick offline browser speech audition...');
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                <span>Offline Browser Listen</span>
              </button>
            </div>

            {generatedAudio?.source === 'free_hindi_voice' && generatedPreviewUrl && (
              <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-emerald-300">
                    Attached for MP4 Mux: {generatedAudio.label}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {!isGeneratedAudioFresh && (
                      <span className="text-[10px] text-amber-300">
                        Script/Voice changed — will refresh on render
                      </span>
                    )}
                    <a
                      href={generatedPreviewUrl}
                      download={generatedAudio.fileName || 'free_hindi_voice.wav'}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download Audio</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setGeneratedAudio(null);
                        setGeneratedAudioSignature('');
                      }}
                      className="text-[10.5px] text-zinc-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <audio
                  ref={geminiPreviewAudioRef}
                  controls
                  src={generatedPreviewUrl}
                  className="h-9 w-full"
                />
              </div>
            )}
          </div>
        )}

        {audioPrefs.mode === 'silent' && (
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3 text-[11px] text-zinc-300">
            Silent Visuals mode is active — captions and scenes will animate using your storyboard
            scene durations ({Number(totalDurationSec.toFixed(1))}s total) with zero audio API keys
            needed.
          </div>
        )}

        {audioPrefs.mode === 'elevenlabs' && (
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Persistent ElevenLabs API Key Storage */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-zinc-300">
                    ElevenLabs API Key
                  </label>
                  <button
                    type="button"
                    onClick={onNavigateKeys}
                    className="inline-flex items-center gap-1 text-[10.5px] font-medium text-sky-400 hover:text-sky-300"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>API Keys Tab</span>
                  </button>
                </div>

                {hasSavedElevenKey && !editingElevenKey ? (
                  <div className="mt-1 space-y-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span className="text-[11px] font-semibold text-emerald-300">
                          Saved / Active
                        </span>
                        <span className="truncate font-mono text-[10.5px] text-zinc-300">
                          ••••{resolvedElevenLabsKey.slice(-4)}
                        </span>
                      </div>
                      <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-200">
                        {savedBridgeElevenKey ? 'localStorage' : 'Keys Tab'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setElevenKeyDraft('');
                          setEditingElevenKey(true);
                          setAudioActionError(null);
                        }}
                        className="inline-flex min-h-[28px] items-center rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-[10.5px] font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        Change Key
                      </button>
                      {savedBridgeElevenKey && (
                        <button
                          type="button"
                          onClick={handleClearElevenKey}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[10.5px] font-medium text-rose-200 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Clear Key</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type={showLocalKey ? 'text' : 'password'}
                        value={elevenKeyDraft}
                        onChange={(e) => setElevenKeyDraft(e.target.value)}
                        placeholder="Paste your xi-api-key once..."
                        className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLocalKey((s) => !s)}
                        className="min-h-[38px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                      >
                        {showLocalKey ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] text-zinc-400">
                        <input
                          type="checkbox"
                          checked={audioPrefs.rememberLocalKey}
                          onChange={(e) =>
                            setAudioPrefs((prev) => ({
                              ...prev,
                              rememberLocalKey: e.target.checked,
                            }))
                          }
                          className="rounded border-zinc-600 bg-zinc-900"
                        />
                        <span>Save permanently in localStorage</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        {editingElevenKey && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingElevenKey(false);
                              setElevenKeyDraft('');
                            }}
                            className="min-h-[28px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-[10.5px] text-zinc-300 hover:bg-zinc-800"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveElevenKey}
                          className="min-h-[28px] rounded-md bg-emerald-500 px-3 text-[10.5px] font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          Save Key
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ElevenLabs Voice ID (Optional — Auto Voice when blank) */}
              <div>
                <label className="block text-[11px] font-medium text-zinc-300">
                  ElevenLabs Voice ID{' '}
                  <span className="font-normal text-zinc-500">(Optional — Auto if blank)</span>
                </label>
                <input
                  type="text"
                  value={audioPrefs.elevenLabsVoiceId}
                  onChange={(e) =>
                    setAudioPrefs((prev) => ({ ...prev, elevenLabsVoiceId: e.target.value }))
                  }
                  placeholder="Leave blank for Auto Voice, or paste Voice ID"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />

                {/* Auto-selected Voice & Model Cascade Badge */}
                <div className="mt-1.5 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-2 text-[10.5px] text-zinc-300">
                  {resolvingAutoVoice ? (
                    <div className="flex items-center gap-1.5 text-sky-300">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Detecting best available voice from ElevenLabs...</span>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-medium text-emerald-300">
                          {audioPrefs.elevenLabsVoiceId.trim()
                            ? 'Custom Voice ID'
                            : 'Auto Voice Active'}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {resolvedAutoVoice?.voiceId || ELEVENLABS_FALLBACK_VOICE_ID}
                        </span>
                      </div>
                      <div className="truncate text-zinc-200">
                        Voice: {resolvedAutoVoice?.voiceName || ELEVENLABS_FALLBACK_VOICE_NAME}
                      </div>
                      <div className="truncate text-[10px] text-zinc-400">
                        Model:{' '}
                        <span className="font-mono text-sky-300">
                          {resolvedAutoVoice?.modelId || ELEVENLABS_MODEL_CASCADE[0]}
                        </span>{' '}
                        <span className="text-zinc-500">
                          (fallback: eleven_multilingual_v2 → eleven_turbo_v2_5)
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Narration Script (Clean Display · ElevenLabs uses SSML Script)
                </label>
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  {ssmlBreakCount > 0
                    ? `SSML Active (${ssmlBreakCount} <break> pauses)`
                    : 'Auto SSML Pacing Ready'}
                </span>
              </div>
              <textarea
                rows={3}
                value={jsonReport.normalized.narration}
                onChange={(e) => handleUpdateNarration(e.target.value)}
                placeholder="Write or paste voiceover narration text here..."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingAudio || !resolvedElevenLabsKey || !effectiveElevenLabsScript}
                onClick={() => void handleGenerateElevenLabsVoice()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {generatingAudio ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Synthesizing ElevenLabs...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Generate &amp; Preview ElevenLabs Voice</span>
                  </>
                )}
              </button>
              <span className="text-[10.5px] text-zinc-400">
                Sends SSML <code className="font-mono text-zinc-300">&lt;break&gt;</code> script for natural pauses before remedies &amp; CTA.
              </span>
            </div>

            {generatedAudio?.source === 'elevenlabs' && generatedPreviewUrl && (
              <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-emerald-300">
                    Ready: {generatedAudio.label} ({Math.max(1, Math.round(generatedAudio.sizeBytes / 1024))} KB)
                  </span>
                  {!isGeneratedAudioFresh && (
                    <span className="text-[10px] text-amber-300">
                      Script/Voice changed — will refresh on render
                    </span>
                  )}
                </div>
                <audio controls src={generatedPreviewUrl} className="h-9 w-full" />
              </div>
            )}
          </div>
        )}

        {audioPrefs.mode === 'gemini_voice' && (
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-zinc-300">
                    Gemini Preset Voice
                  </label>
                  {activeGeminiKeys.length > 0 ? (
                    <span className="text-[10px] font-medium text-emerald-400">
                      {activeGeminiKeys.length} Gemini key{activeGeminiKeys.length > 1 ? 's' : ''} active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onNavigateKeys}
                      className="inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-300 hover:text-amber-200"
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>Add Gemini Key</span>
                    </button>
                  )}
                </div>
                <select
                  value={audioPrefs.geminiVoice}
                  onChange={(e) =>
                    setAudioPrefs((prev) => ({
                      ...prev,
                      geminiVoice: e.target.value as GeminiVoiceName,
                    }))
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {GEMINI_TTS_VOICES.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-zinc-300">
                    Speaking Style &amp; Pace{' '}
                    <span className="font-normal text-emerald-400">(Auto-Directed)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setAudioPrefs((prev) => ({
                        ...prev,
                        geminiStylePrompt: buildDirectorStylePrompt(brand),
                      }))
                    }
                    className="text-[10px] font-medium text-sky-400 hover:text-sky-300"
                  >
                    Reset to Tone
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={audioPrefs.geminiStylePrompt}
                  onChange={(e) =>
                    setAudioPrefs((prev) => ({ ...prev, geminiStylePrompt: e.target.value }))
                  }
                  placeholder="Director instructions for vocal gravity, pauses, and pacing..."
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-[11.5px] leading-snug text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Narration Script (Timestamps, Scene Headers &amp; [Visual] Tags Auto-Stripped)
                </label>
                {nonSpokenTagCount > 0 ? (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    Auto-Clean: {nonSpokenTagCount} tag{nonSpokenTagCount > 1 ? 's' : ''} stripped before TTS
                  </span>
                ) : (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    Clean Spoken Script
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                value={jsonReport.normalized.narration}
                onChange={(e) => handleUpdateNarration(e.target.value)}
                placeholder="Write or paste voiceover narration text here..."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingAudio || activeGeminiKeys.length === 0 || !jsonReport.normalized.narration.trim()}
                onClick={() => void handleGenerateGeminiVoice()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {generatingAudio ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating Gemini Voice...</span>
                  </>
                ) : (
                  <>
                    <AudioLines className="h-3.5 w-3.5" />
                    <span>Generate &amp; Preview Gemini Voice</span>
                  </>
                )}
              </button>
              <span className="text-[10.5px] text-zinc-400">
                Uses your active Gemini key; audio is verified non-empty before sending to render.
              </span>
            </div>

            {generatedAudio?.source === 'gemini_voice' && generatedPreviewUrl && (
              <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-emerald-300">
                    Attached: {generatedAudio.label}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {!isGeneratedAudioFresh && (
                      <span className="text-[10px] text-amber-300">
                        Script/Voice changed — will regenerate on render
                      </span>
                    )}
                    <a
                      href={generatedPreviewUrl}
                      download={generatedAudio.fileName || 'gemini_voice.wav'}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download .wav</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setGeneratedAudio(null);
                        setGeneratedAudioSignature('');
                      }}
                      className="text-[10.5px] text-zinc-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <audio
                  ref={geminiPreviewAudioRef}
                  controls
                  src={generatedPreviewUrl}
                  className="h-9 w-full"
                />
              </div>
            )}
          </div>
        )}

        {audioPrefs.mode === 'upload_audio' && (
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-zinc-200">
                  Upload Audio File (.mp3, .wav, .m4a, .ogg)
                </div>
                <p className="text-[10.5px] text-zinc-400">
                  Validated for non-empty content (up to {MAX_UPLOAD_AUDIO_MB} MB) before passing to
                  the render pipeline.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadedAudio ? 'Replace Audio File' : 'Choose Audio File'}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
                    onChange={handleAudioFileUpload}
                    className="hidden"
                  />
                </label>
                {sharedAudioBlob && sharedAudioBlob.size > 0 && (
                  <button
                    type="button"
                    onClick={handleAttachSharedStudioClip}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <FileAudio className="h-3.5 w-3.5 text-sky-400" />
                    <span>Use Studio Clip</span>
                  </button>
                )}
              </div>
            </div>

            {uploadedAudio && uploadedPreviewUrl ? (
              <div className="space-y-2 rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {uploadedAudio.fileName}
                      </div>
                      <div className="text-[10.5px] text-emerald-300">
                        {uploadedAudio.label} · {uploadedAudio.mimeType}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedAudio(null);
                      setAudioActionNotice(null);
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-rose-300"
                    title="Remove uploaded audio"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <audio controls src={uploadedPreviewUrl} className="h-9 w-full" />
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-900/50 px-3 py-4 text-center text-[11px] text-zinc-400">
                No audio file selected yet. Click <strong className="text-zinc-200">Choose Audio File</strong> above to attach your voiceover or music track.
              </div>
            )}
          </div>
        )}

        {/* Upgrade 3 & 8: Audio-First Auto-Storyboard Sync + Optional Instrumental BGM with Auto-Ducking */}
        <div className="space-y-2.5 rounded-xl border border-zinc-800/90 bg-zinc-950/75 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {bgmMode === 'none' ? (
                <VolumeX className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span className="text-[11px] font-semibold text-white">
                Optional Instrumental BGM (Auto-Ducked 12% under voice) + Cinema SFX
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleToggleMasterSfx(!enableAutoSfx)}
                title="Procedural & JSON shot SFX (Soft Whoosh, Cosmic Chime, Sparkle, Bell)"
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors ${
                  enableAutoSfx
                    ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>{enableAutoSfx ? 'Cinema SFX: ON' : 'Cinema SFX: OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSelectBgmMode(
                    bgmMode === 'none' ? (bgmBlob ? 'upload_bgm' : 'auto_match') : 'none',
                  )
                }
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors ${
                  bgmMode === 'none'
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <VolumeX className="h-3 w-3" />
                <span>{bgmMode === 'none' ? 'Voice Only Active' : 'No BGM (Voice Only)'}</span>
              </button>
              {(generatedAudio?.blob || uploadedAudio?.blob) && (
                <button
                  type="button"
                  onClick={() => {
                    const targetBlob =
                      audioPrefs.mode === 'upload_audio'
                        ? uploadedAudio?.blob
                        : generatedAudio?.blob || uploadedAudio?.blob;
                    if (targetBlob) {
                      void syncStoryboardToAudioBlob(targetBlob, {
                        forceResync: true,
                        sourceLabel: 'Manual Sync',
                      });
                    }
                  }}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>
                    Auto-Sync Shots to Audio
                    {lastSyncedAudioDurSec ? ` (${lastSyncedAudioDurSec.toFixed(1)}s)` : ''}
                  </span>
                </button>
              )}
            </div>
          </div>

          {!bgmEnabled && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <span>
                Master BGM is OFF (<code className="font-mono">audio.bgmEnabled: false</code>) — BGM
                tracks &amp; library controls below are disabled.
              </span>
              <button
                type="button"
                onClick={() => handleToggleMasterBgm(true)}
                className="shrink-0 rounded-md bg-amber-400 px-2.5 py-1 text-[10.5px] font-bold text-zinc-950 hover:bg-amber-300"
              >
                Turn BGM ON
              </button>
            </div>
          )}

          <div
            aria-disabled={!bgmEnabled}
            className={`space-y-2.5 transition-opacity ${
              !bgmEnabled ? 'pointer-events-none select-none opacity-40' : ''
            }`}
          >
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {BGM_MOOD_OPTIONS.map((opt) => {
              const active = bgmMode === opt.id;
              const hintText =
                opt.id === 'upload_bgm' && bgmFileName
                  ? `Saved: ${bgmFileName}`
                  : opt.hint;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!bgmEnabled}
                  onClick={() => handleSelectBgmMode(opt.id)}
                  className={`flex flex-col items-start rounded-lg border p-2 text-left transition-colors disabled:cursor-not-allowed ${
                    active
                      ? opt.id === 'none'
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-100'
                        : 'border-emerald-500/55 bg-emerald-500/12 text-white'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="text-[11px] font-semibold">{opt.shortLabel}</span>
                  <span className="mt-0.5 line-clamp-1 text-[9.5px] text-zinc-400">
                    {hintText}
                  </span>
                </button>
              );
            })}
          </div>

          {bgmMode === 'upload_bgm' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="truncate text-[11px] text-zinc-300">
                  {bgmFileName
                    ? `Custom BGM: ${bgmFileName}`
                    : 'Choose an instrumental MP3 or WAV track — saved in browser (IndexedDB) across sessions.'}
                </span>
                {bgmBlob && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                    Saved in IndexedDB
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <label className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25">
                  <Upload className="h-3 w-3" />
                  <span>{bgmFileName ? 'Replace BGM' : 'Upload BGM'}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg"
                    disabled={!bgmEnabled}
                    onChange={handleBgmFileUpload}
                    className="hidden"
                  />
                </label>
                {bgmBlob && (
                  <button
                    type="button"
                    disabled={!bgmEnabled}
                    onClick={() => {
                      setBgmBlob(null);
                      setBgmFileName(null);
                      handleToggleMasterBgm(false);
                      void clearPersistedCustomBgm();
                    }}
                    className="inline-flex min-h-[30px] items-center rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[10.5px] text-zinc-400 hover:text-rose-300"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Smart Batch MP4-to-BGM Library (IndexedDB + Auto Mood Tagging + Vocal Detection + 1.5s Crossfade Loop) */}
          <SmartBgmLibraryPanel
            tracks={bgmLibraryTracks}
            smartAutoSelect={smartAutoSelectBgm}
            onToggleSmartAutoSelect={(enabled) => {
              setSmartAutoSelectBgm(enabled);
              saveSmartAutoSelectBgm(enabled);
              if (enabled && bgmMode === 'none') {
                handleToggleMasterBgm(true);
              }
            }}
            selectedTrackId={selectedLibraryTrackId}
            onSelectManualTrack={(track) => {
              setSmartAutoSelectBgm(false);
              saveSmartAutoSelectBgm(false);
              setSelectedLibraryTrackId(track.id);
              saveSelectedLibraryTrackId(track.id);
              setBgmBlob(track.blob);
              setBgmFileName(track.name);
              handleSelectBgmMode('upload_bgm');
              setAudioActionNotice(
                `Pinned library BGM "${track.name}" (1.5s crossfade loop @ ~16% under voice).`,
              );
            }}
            onLibraryChanged={refreshBgmLibrary}
            bgmDisabledVoiceOnly={!bgmEnabled}
            visualPreset={brand.visualPreset}
            motionTheme={motionTheme}
            narrationText={jsonReport.normalized.narration}
            topic={topicInput || jsonReport.normalized.title}
          />
          </div>
        </div>
          </div>
        )}

        {/* Action-level Error & Smart 1-Tap Fallback Recovery Banner (always visible if triggered) */}
        {(audioActionError || audioActionNotice || audioSafety.blockingError || audioSafety.warnings.length > 0) && (
          <div className="space-y-2 border-t border-zinc-800/60 px-4 py-3">
        {audioActionError && (
          <div className="space-y-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div className="space-y-1">
                  <span className="block leading-relaxed">{audioActionError}</span>
                  {isTtsEndpoint404Error(audioActionError) ? (
                    <span className="block text-[11px] text-amber-200">
                      Server TTS returned HTTP 404 on this host — pick any recovery option below to keep rendering without a dead-end:
                    </span>
                  ) : /(429|quota|rate|limit|timeout|key|failed)/i.test(audioActionError) && (
                    <span className="block text-[11px] text-rose-100/90">
                      Instant 1-Tap Recovery — switch voice engine without losing your script:
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAudioActionError(null)}
                className="shrink-0 text-rose-300 hover:text-white"
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              {hasSavedElevenKey && audioPrefs.mode !== 'elevenlabs' && (
                <button
                  type="button"
                  disabled={generatingAudio}
                  onClick={() => {
                    setAudioActionError(null);
                    setAudioPrefs((prev) => ({ ...prev, mode: 'elevenlabs' }));
                    void handleGenerateElevenLabsVoice();
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-[11px] font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  <Mic className="h-3.5 w-3.5" />
                  <span>Switch to ElevenLabs Auto Voice</span>
                </button>
              )}
              {audioPrefs.mode !== 'free_hindi_voice' && (
                <button
                  type="button"
                  disabled={generatingAudio}
                  onClick={() => {
                    setAudioActionError(null);
                    setAudioPrefs((prev) => ({ ...prev, mode: 'free_hindi_voice' }));
                    void handleGenerateFreeHindiVoice();
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Use Free Unlimited Hindi Voice (No Key)</span>
                </button>
              )}
              {audioPrefs.mode !== 'upload_audio' && (
                <button
                  type="button"
                  onClick={() => {
                    setAudioActionError(null);
                    setAudioPrefs((prev) => ({ ...prev, mode: 'upload_audio' }));
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-900 px-3 text-[11px] font-medium text-zinc-100 hover:bg-zinc-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Audio File</span>
                </button>
              )}
              {audioPrefs.mode !== 'silent' && (
                <button
                  type="button"
                  onClick={() => {
                    setAudioActionError(null);
                    handleToggleOfflineLocalOnly(true);
                    setAudioPrefs((prev) => ({ ...prev, mode: 'silent' }));
                    setAudioActionNotice(
                      'Switched to Offline / Silent Mode — your storyboard & animations will export locally without cloud TTS.',
                    );
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>Continue in Offline / Silent Mode</span>
                </button>
              )}
            </div>
          </div>
        )}
        {audioActionNotice && !audioActionError && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{audioActionNotice}</span>
          </div>
        )}

        {/* Audio Safety Alerts */}
        {audioSafety.blockingError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{audioSafety.blockingError}</span>
          </div>
        )}
        {audioSafety.warnings.length > 0 && (
          <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-100">
            {audioSafety.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
          </div>
        )}
      </div>

      {/* Step 4: Browser-Native 60fps MP4 Export + Unified Collapsible Manual Override Drawer */}
      <BrowserMp4ExportPanel
        storyboard={jsonReport.normalized}
        brand={brand}
        topicHint={topicInput}
        apiKeys={apiKeys}
        onKeyHealthUpdate={onKeyHealthUpdate}
        motionTheme={motionTheme}
        onChangeMotionTheme={handleSelectMotionTheme}
        styleVariant={styleLockState.activeVariant}
        isStyleLocked={styleLockState.locked}
        lockedTemplateName={styleLockState.lockedTemplateName}
        viralTemplates={viralTemplates}
        onToggleStyleLock={handleToggleStyleLock}
        onRotateStyleVariant={handleRotateStyleVariant}
        onChangeStyleVariant={handleChangeStyleVariant}
        onSaveViralTemplate={handleSaveViralTemplate}
        onApplyViralTemplate={handleApplyViralTemplate}
        onDeleteViralTemplate={handleDeleteViralTemplate}
        aspectRatio={aspectRatio}
        onChangeAspectRatio={handleSelectAspectRatio}
        aspectRatioLocked={aspectRatioLocked}
        onToggleAspectRatioLock={handleToggleAspectRatioLock}
        hasLoadedBlueprint={Boolean(lockedMasterBlueprintMeta || detectedJsonAspectRatio)}
        detectedJsonAspectRatio={detectedJsonAspectRatio}
        resolution={resolution}
        onChangeResolution={handleSelectResolution}
        fps={fps}
        onChangeFps={handleSelectFps}
        studioTier={studioUiMode}
        onChangeStudioTier={handleToggleStudioUiMode}
        exportFullRes3d={exportFullRes3d}
        onToggleExportFullRes3d={setExportFullRes3d}
        backgroundImageUrl={backgroundImageUrl}
        onChangeBackgroundImageUrl={setBackgroundImageUrl}
        hasAudioSelected={audioPrefs.mode !== 'silent'}
        isExternalUploadedAudio={audioPrefs.mode === 'upload_audio'}
        voiceAudioBlob={
          audioPrefs.mode === 'upload_audio'
            ? uploadedAudio?.blob ?? null
            : audioPrefs.mode !== 'silent' && isGeneratedAudioFresh
              ? generatedAudio?.blob ?? null
              : null
        }
        shotAudioDurationsSec={
          audioPrefs.mode === 'upload_audio'
            ? uploadedAudio?.shotAudioDurationsSec
            : audioPrefs.mode !== 'silent' && isGeneratedAudioFresh
              ? generatedAudio?.shotAudioDurationsSec
              : null
        }
        shotTurnTimingsSec={
          audioPrefs.mode === 'upload_audio'
            ? uploadedAudio?.shotTurnTimingsSec
            : audioPrefs.mode !== 'silent' && isGeneratedAudioFresh
              ? generatedAudio?.shotTurnTimingsSec
              : null
        }
        syncedAudioDurationSec={
          audioPrefs.mode === 'upload_audio'
            ? uploadedAudioDurationSec ?? lastSyncedAudioDurSec
            : audioPrefs.mode !== 'silent' && isGeneratedAudioFresh
              ? lastSyncedAudioDurSec
              : null
        }
        visualStyleMode={visualStyleMode}
        onChangeVisualStyleMode={handleChangeVisualStyleMode}
        enable3dCharacter={enable3dCharacter}
        onToggleEnable3dCharacter={handleToggleEnable3dCharacter}
        rich2dSceneEngineEnabled={rich2dSceneEngineEnabled}
        onToggleRich2dSceneEngine={handleToggleRich2dSceneEngine}
        volumetricRenderMode={volumetricRenderMode}
        onToggleVolumetricRenderMode={handleToggleVolumetricRenderMode}
        onUpdateSceneAt={handleUpdateSceneFromFilmstrip}
        onApplyAuditRepair={handleApplyAuditRepair}
        enableOutro={enableOutro}
        tickerText={tickerText}
        enableLowerThird={enableLowerThird}
        activeVisualSkill={activeVisualSkill}
        customGraphics={customGraphics}
        canExport={audioSafety.canRender}
        exportBlockingReason={audioSafety.blockingError}
        exportProgress={exportProgress}
        exportResult={exportResult}
        exportVideoUrl={exportVideoUrl}
        previewCanvasRef={previewCanvasRef}
        onStartExport={(resOverride, fpsOverride, customPreset) =>
          void handleStartRender(resOverride, fpsOverride, customPreset)
        }
        onDownloadAudioWav={handleDownloadMasterAudioWav}
        exportingAudioWav={exportingAudioWav}
        onCancelExport={cancelActiveExport}
        onResetExport={() => {
          setExportResult(null);
          setExportProgress({
            state: 'idle',
            percent: 0,
            frameIndex: 0,
            totalFrames: 0,
            message: 'Ready to encode H.264 + AAC MP4 directly in your browser.',
          });
        }}
        autoPilotEnabled={autoPilotEnabled}
        manualOverrideOpen={manualOverrideOpen}
        onToggleManualOverride={() => setManualOverrideOpen((o) => !o)}
        manualOverrideSlot={manualOverrideSlotNode}
        manualOverrideRef={manualOverrideRef}
        onActivePreviewShotChange={setActivePreviewShotIndex}
        onEditCurrentScene={handleFocusEditCurrentScene}
        qolJsonReport={qolJsonReport}
        onRunQolAutoFix={handleRunQolAutoFix}
        onMarkShotEnd={handleMarkShotEnd}
        lastSyncNotice={lastSyncNotice}
        autoSavedAtMs={autoSavedAtMs}
        hasAutoSaveBackup={hasAutoSaveBackup}
        onRestoreAutoSave={handleRestoreAutoSave}
      />

      {aiErrorToast && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-rose-500/45 bg-zinc-950/95 p-3.5 shadow-2xl shadow-black/70 backdrop-blur-md"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-rose-100">
                {aiErrorToast.source === 'auto_setup'
                  ? 'AI Auto-Setup Failed (Real AI Only)'
                  : 'Topic-to-Storyboard Failed (Real AI Only)'}
              </div>
              <p className="mt-1 break-words text-[11px] leading-relaxed text-rose-200/90">
                {aiErrorToast.message}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAnyAiRequestRunning}
                  onClick={() => {
                    const failedToast = aiErrorToast;
                    setAiErrorToast(null);
                    if (failedToast.source === 'auto_setup') {
                      void handleRunIdeaAutoSetup(failedToast.retryIdea);
                    } else {
                      void handleGenerateAiStoryboard();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-rose-400 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAiErrorToast(null)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAiErrorToast(null)}
              aria-label="Close AI error notification"
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
        </>
      )}

      {/* Always-accessible Collapsible YouTube / Instagram / Facebook SEO Kit (Simple Mode + Pro Mode) */}
      <SocialSeoKitCard
        seoPack={liveSocialSeoPack}
        defaultExpanded={false}
        syncedToJson={Boolean(
          jsonReport.normalized.seo?.title === liveSocialSeoPack.title &&
            jsonReport.normalized.seo?.description === liveSocialSeoPack.description,
        )}
        onSyncToJson={handleSyncSeoIntoJson}
      />
    </div>
  );
}
