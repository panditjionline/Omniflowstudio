import {
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crosshair,
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Monitor,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { ChangeEvent, ReactNode, RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  BrowserExportFps,
  BrowserExportResolution,
  BrowserMotionThemeId,
  BrowserMp4ExportResult,
  buildAutoSfxCuesForTimeline,
  collectExplicitShotSfxCues,
  collectResolvedBlueprintSfxEvents,
  compileTimedStoryboard,
  decodeAudioBlobSafe,
  detectEffectiveInterShotPauseSec,
  detectSceneContext,
  drawBrowserMotionFrame,
  ensureStudioFontsReady,
  estimateBrowserExportMemory,
  exportHighContrastCoverPng,
  isStoryboardHeavyForMobile,
  loadImageSafe,
  OUTRO_DURATION_SEC,
  reconcileShotAudioDurations,
  resolveBrowserExportDimensions,
  resolveEffectiveSfxEnabled,
  resolveStoryboardTimelineLeadTrail,
  SceneContextKind,
} from '../../services/browserNativeMp4Engine';
import {
  type BgmMode,
  buildMasterStudioAudioMix,
  extractVoiceAmplitudeEnvelope,
} from '../../services/proceduralAudioEngine';
import {
  buildLipSyncVisemeTrack,
  LipSyncVisemeTrack,
  sampleLipSyncVisemeAtTime,
} from '../../services/lipSyncVisemeAnalyzer';
import {
  preloadBlueprintSprites,
  subscribeBlueprintSpriteLoads,
} from '../../services/blueprint2dSceneEngine';
import { resolveEffectiveRenderModeParity } from '../../services/exportPipelineHelpers';
import { CUSTOM_CHARACTER_OVERRIDE_EVENT } from '../../services/customCharacterLibrary';
import { disposeDigitalHuman3dRenderer } from '../../services/digitalHuman3dEngine';
import { UnifiedExportSettingsBar } from './UnifiedExportSettingsBar';
import { StudioQolToolsDrawer } from './StudioQolToolsDrawer';
import {
  resolveThumbnailDimensions,
  type ImportJsonAutoFixResult,
} from '../../services/studioQolUtilities';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
} from '../../services/customVisualSkillStore';
import {
  BlueprintRenderMode,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  resolveEffectiveBlueprintBrand,
  ShotDialogueTurnTiming,
  StoryboardSceneItem,
} from '../../services/mp4DirectorService';
import {
  CUSTOM_EXPORT_PRESETS_CHANGED_EVENT,
  CustomExportFps,
  CustomExportMode,
  CustomExportPreset,
  deleteCustomExportPreset,
  listCustomExportPresets,
  saveCustomExportPreset,
} from '../../services/customExportPresetStore';
import {
  CinemaVisualStyleMode,
  runBroadcastPreRenderAudit,
} from '../../services/cinemaMixEngine';
import { CinemaMixInspectorPanel } from './CinemaMixInspectorPanel';
import {
  VideoStyleVariant,
  ViralFormatTemplate,
} from '../../services/videoStyleVariantService';
import { generateViralSocialSeoPack } from '../../services/socialSeoGenerator';
import { SocialSeoKitCard } from './SocialSeoKitCard';
import { ApiKeyEntry, KeyHealthStatus } from '../../types/studio';
import type { StudioUiMode } from '../../services/cinemaStyleStore';

export interface BrowserExportProgressState {
  state: 'idle' | 'rendering' | 'done' | 'error';
  percent: number;
  frameIndex: number;
  totalFrames: number;
  message: string;
}

interface BrowserMp4ExportPanelProps {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  topicHint: string;
  apiKeys: ApiKeyEntry[];
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  motionTheme: BrowserMotionThemeId;
  onChangeMotionTheme: (theme: BrowserMotionThemeId) => void;
  styleVariant: VideoStyleVariant;
  isStyleLocked: boolean;
  lockedTemplateName?: string | null;
  viralTemplates: ViralFormatTemplate[];
  onToggleStyleLock: () => void;
  onRotateStyleVariant: () => void;
  onChangeStyleVariant: (patch: Partial<VideoStyleVariant>) => void;
  onSaveViralTemplate: (templateName: string) => void;
  onApplyViralTemplate: (template: ViralFormatTemplate) => void;
  onDeleteViralTemplate: (templateId: string) => void;
  aspectRatio: RenderAspectRatio;
  onChangeAspectRatio: (ratio: RenderAspectRatio) => void;
  aspectRatioLocked?: boolean;
  onToggleAspectRatioLock?: () => void;
  hasLoadedBlueprint?: boolean;
  detectedJsonAspectRatio?: RenderAspectRatio | null;
  resolution: BrowserExportResolution;
  onChangeResolution: (res: BrowserExportResolution) => void;
  fps: BrowserExportFps;
  onChangeFps: (fps: BrowserExportFps) => void;
  backgroundImageUrl: string | null;
  onChangeBackgroundImageUrl: (url: string | null) => void;
  hasAudioSelected: boolean;
  isExternalUploadedAudio?: boolean;
  voiceAudioBlob?: Blob | null;
  shotAudioDurationsSec?: number[] | null;
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][] | null;
  syncedAudioDurationSec?: number | null;
  visualStyleMode?: CinemaVisualStyleMode;
  onChangeVisualStyleMode?: (mode: CinemaVisualStyleMode) => void;
  enable3dCharacter?: boolean;
  onToggleEnable3dCharacter?: (nextEnabled?: boolean) => void;
  rich2dSceneEngineEnabled?: boolean;
  onToggleRich2dSceneEngine?: (enabled: boolean) => void;
  volumetricRenderMode?: BlueprintRenderMode;
  onToggleVolumetricRenderMode?: (enabled: boolean) => void;
  onUpdateSceneAt?: (
    sceneIndex: number,
    patch: Partial<
      Pick<
        StoryboardSceneItem,
        'imageUrl' | 'imagePrompt' | 'visualModeOverride' | 'avatarRig' | 'directorSpec' | 'cast'
      >
    >,
  ) => void;
  onApplyAuditRepair?: (repaired: NormalizedStoryboardDoc) => void;
  enableOutro?: boolean;
  tickerText?: string;
  enableLowerThird?: boolean;
  activeVisualSkill?: CustomVisualSkillProfile | null;
  customGraphics?: CustomUploadedGraphic[];
  canExport: boolean;
  exportBlockingReason?: string | null;
  exportProgress: BrowserExportProgressState;
  exportResult: BrowserMp4ExportResult | null;
  exportVideoUrl: string | null;
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
  onStartExport: (
    resolutionOverride?: BrowserExportResolution,
    fpsOverride?: BrowserExportFps,
    customPreset?: CustomExportPreset,
  ) => void;
  onDownloadAudioWav?: () => Promise<void>;
  onActivePreviewShotChange?: (shotIndex: number) => void;
  onEditCurrentScene?: (shotIndex: number) => void;
  exportingAudioWav?: boolean;
  onCancelExport: () => void;
  onResetExport: () => void;
  autoPilotEnabled?: boolean;
  manualOverrideOpen?: boolean;
  onToggleManualOverride?: () => void;
  manualOverrideSlot?: ReactNode;
  manualOverrideRef?: RefObject<HTMLDivElement | null>;
  qolJsonReport?: ImportJsonAutoFixResult | null;
  onRunQolAutoFix?: () => void;
  onMarkShotEnd?: (audioTimeSec: number, shotIndex: number) => void;
  lastSyncNotice?: string | null;
  autoSavedAtMs?: number | null;
  hasAutoSaveBackup?: boolean;
  onRestoreAutoSave?: () => void;
  studioTier?: StudioUiMode;
  onChangeStudioTier?: (tier: StudioUiMode) => void;
  exportFullRes3d?: boolean;
  onToggleExportFullRes3d?: (next: boolean) => void;
}

const CONTEXT_LABELS: Record<SceneContextKind, { label: string; colorClass: string }> = {
  vedic_kundali: {
    label: 'Vedic 12-House Kundali',
    colorClass: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
  },
  vedic_vivah: {
    label: 'Golden Shukra & Wedding Kalash',
    colorClass: 'border-rose-500/45 bg-rose-500/15 text-rose-200',
  },
  vedic_brihaspati: {
    label: 'Brihaspati Swastika-Lotus Aura',
    colorClass: 'border-amber-400/50 bg-amber-500/15 text-amber-100',
  },
  vedic_upay: {
    label: 'Lit Vedic Diya',
    colorClass: 'border-yellow-500/45 bg-yellow-500/15 text-yellow-200',
  },
  vedic_wealth: {
    label: 'Gold Coin & Kalash',
    colorClass: 'border-amber-400/50 bg-amber-400/15 text-amber-100',
  },
  vedic_graha: {
    label: 'Graha Orbit Mandala',
    colorClass: 'border-fuchsia-400/45 bg-fuchsia-500/15 text-fuchsia-200',
  },
  vedic_yantra: {
    label: 'Sacred Sri Yantra',
    colorClass: 'border-orange-500/45 bg-orange-500/15 text-orange-200',
  },
  vedic_mala: {
    label: '108-Bead Japa Mala',
    colorClass: 'border-amber-500/45 bg-amber-500/15 text-amber-100',
  },
  editorial_silhouette: {
    label: 'Editorial Silhouette Stage',
    colorClass: 'border-orange-500/45 bg-orange-500/15 text-orange-200',
  },
  warning: {
    label: 'Warning / Alert',
    colorClass: 'border-rose-500/35 bg-rose-500/10 text-rose-200',
  },
  security: {
    label: 'Security / Lock',
    colorClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
  },
  encryption: {
    label: 'Encryption / Cyber',
    colorClass: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200',
  },
  banking: {
    label: 'Banking / Card',
    colorClass: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
  },
  smartphone: {
    label: 'Smartphone / Web',
    colorClass: 'border-violet-500/35 bg-violet-500/10 text-violet-200',
  },
  cta: {
    label: 'Brand CTA',
    colorClass: 'border-teal-500/35 bg-teal-500/10 text-teal-200',
  },
  general: {
    label: 'Editorial Motion',
    colorClass: 'border-zinc-700 bg-zinc-800/80 text-zinc-200',
  },
};

export function BrowserMp4ExportPanel({
  storyboard,
  brand,
  topicHint,
  apiKeys,
  onKeyHealthUpdate,
  motionTheme,
  styleVariant,
  aspectRatio,
  onChangeAspectRatio,
  aspectRatioLocked = false,
  onToggleAspectRatioLock,
  hasLoadedBlueprint = false,
  detectedJsonAspectRatio = null,
  resolution,
  onChangeResolution,
  fps,
  onChangeFps,
  backgroundImageUrl,
  onChangeBackgroundImageUrl,
  hasAudioSelected,
  isExternalUploadedAudio = false,
  voiceAudioBlob = null,
  shotAudioDurationsSec = null,
  shotTurnTimingsSec = null,
  syncedAudioDurationSec = null,
  visualStyleMode = 'auto_cinema_mix',
  onChangeVisualStyleMode,
  enable3dCharacter = false,
  onToggleEnable3dCharacter,
  rich2dSceneEngineEnabled = true,
  onToggleRich2dSceneEngine: _onToggleRich2dSceneEngine,
  volumetricRenderMode = '2d',
  onToggleVolumetricRenderMode: _onToggleVolumetricRenderMode,
  onUpdateSceneAt,
  onApplyAuditRepair,
  enableOutro = false,
  tickerText = '',
  enableLowerThird = false,
  activeVisualSkill = null,
  customGraphics = [],
  canExport,
  exportBlockingReason,
  exportProgress,
  exportResult,
  exportVideoUrl,
  previewCanvasRef,
  onStartExport,
  onDownloadAudioWav,
  exportingAudioWav = false,
  onCancelExport,
  onResetExport,
  autoPilotEnabled = false,
  manualOverrideOpen = true,
  studioTier,
  onChangeStudioTier,
  exportFullRes3d = false,
  onToggleExportFullRes3d,
  onToggleManualOverride,
  manualOverrideSlot,
  manualOverrideRef,
  onActivePreviewShotChange,
  onEditCurrentScene,
  qolJsonReport = null,
  onRunQolAutoFix,
  onMarkShotEnd,
  lastSyncNotice = null,
  autoSavedAtMs = null,
  hasAutoSaveBackup = false,
  onRestoreAutoSave,
}: BrowserMp4ExportPanelProps) {
  const [backdropError, setBackdropError] = useState<string | null>(null);
  const [exportingCover, setExportingCover] = useState(false);
  const [exportingThumbnail, setExportingThumbnail] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [previewScrubPct, setPreviewScrubPct] = useState<number>(18);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
  const [isPreviewAudioLoading, setIsPreviewAudioLoading] = useState<boolean>(false);
  const previewAudioCacheRef = useRef<{ sig: string; buffer: AudioBuffer | null }>({
    sig: '',
    buffer: null,
  });
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewPlayRafRef = useRef<number | null>(null);
  const previewPlayAnchorRef = useRef<{ wallMs: number; startSec: number; totalSec: number } | null>(null);
  const [optional3dInspectorOpen, setOptional3dInspectorOpen] = useState(false);
  const bgUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Custom Export Presets (localStorage + Backup JSON synced)
  const [customPresets, setCustomPresets] = useState<CustomExportPreset[]>(() =>
    listCustomExportPresets(),
  );
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);
  const [showCustomPresetForm, setShowCustomPresetForm] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [presetModeDraft, setPresetModeDraft] = useState<CustomExportMode>('mp4');
  const [presetWidthDraft, setPresetWidthDraft] = useState('1080');
  const [presetHeightDraft, setPresetHeightDraft] = useState('1350');
  const [presetFpsDraft, setPresetFpsDraft] = useState<CustomExportFps>(60);
  const [presetBitrateDraft, setPresetBitrateDraft] = useState('8');

  useEffect(() => {
    const syncPresets = () => setCustomPresets(listCustomExportPresets());
    window.addEventListener(CUSTOM_EXPORT_PRESETS_CHANGED_EVENT, syncPresets);
    return () => window.removeEventListener(CUSTOM_EXPORT_PRESETS_CHANGED_EVENT, syncPresets);
  }, []);

  const prevAspectRatioRef = useRef<RenderAspectRatio>(aspectRatio);
  useEffect(() => {
    if (prevAspectRatioRef.current !== aspectRatio) {
      prevAspectRatioRef.current = aspectRatio;
      setActiveCustomPresetId(null);
    }
  }, [aspectRatio]);

  const activeCustomPreset = useMemo(
    () => customPresets.find((p) => p.id === activeCustomPresetId) || null,
    [customPresets, activeCustomPresetId],
  );

  const dims = useMemo(
    () =>
      activeCustomPreset && activeCustomPreset.mode === 'mp4'
        ? resolveBrowserExportDimensions(aspectRatio, resolution, activeCustomPreset.fps, {
            width: activeCustomPreset.width,
            height: activeCustomPreset.height,
          })
        : resolveBrowserExportDimensions(aspectRatio, resolution, fps),
    [activeCustomPreset, aspectRatio, resolution, fps],
  );

  const socialSeoPack = useMemo(
    () =>
      generateViralSocialSeoPack({
        storyboard,
        brand,
        topicHint,
      }),
    [storyboard, brand, topicHint],
  );

  const [previewVoiceBuffer, setPreviewVoiceBuffer] = useState<AudioBuffer | null>(null);
  const [previewLipSyncTrack, setPreviewLipSyncTrack] = useState<LipSyncVisemeTrack | null>(null);

  const previewTimelineCfg = useMemo(
    () =>
      resolveStoryboardTimelineLeadTrail({
        storyboard,
        hasAudioSelected,
        hasActualAudioBufferOrDuration: Boolean(
          previewVoiceBuffer || syncedAudioDurationSec || (shotAudioDurationsSec && shotAudioDurationsSec.length > 0),
        ),
        isExternalUploadedAudio,
        hasExplicitPerShotAudio: Boolean(shotAudioDurationsSec && shotAudioDurationsSec.length > 0),
      }),
    [
      storyboard,
      hasAudioSelected,
      previewVoiceBuffer,
      syncedAudioDurationSec,
      shotAudioDurationsSec,
      isExternalUploadedAudio,
    ],
  );
  const effectivePreviewLeadIn = previewTimelineCfg.leadInSec;
  const previewVoiceEnvelope = useMemo(
    () =>
      previewVoiceBuffer
        ? extractVoiceAmplitudeEnvelope(
            previewVoiceBuffer,
            Math.max(1, previewVoiceBuffer.duration + effectivePreviewLeadIn + 1),
            effectivePreviewLeadIn,
            60,
          )
        : null,
    [previewVoiceBuffer, effectivePreviewLeadIn],
  );
  const previewBgmEnvelopeRef = useRef<{ sig: string; env: Float32Array | null }>({
    sig: '',
    env: null,
  });

  useEffect(() => {
    let cancelled = false;
    if (!hasAudioSelected || !voiceAudioBlob || voiceAudioBlob.size === 0) {
      setPreviewVoiceBuffer(null);
      setPreviewLipSyncTrack(null);
      return;
    }
    void decodeAudioBlobSafe(voiceAudioBlob).then((buf) => {
      if (cancelled) return;
      setPreviewVoiceBuffer(buf);
      setPreviewLipSyncTrack(buf ? buildLipSyncVisemeTrack(buf, effectivePreviewLeadIn, 60) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [hasAudioSelected, voiceAudioBlob, effectivePreviewLeadIn]);

  const previewSpeechCadence = useMemo(() => {
    const raw = storyboard.audio?.speechCadence;
    return typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw - 1.0) > 0.015
      ? Math.max(0.85, Math.min(1.2, raw))
      : 1.0;
  }, [storyboard.audio?.speechCadence]);

  const effectivePreviewVoiceDurSec = useMemo(() => {
    const baseDur =
      previewVoiceBuffer?.duration ??
      (typeof syncedAudioDurationSec === 'number' && Number.isFinite(syncedAudioDurationSec)
        ? syncedAudioDurationSec
        : null);
    return baseDur !== null ? baseDur / previewSpeechCadence : null;
  }, [previewVoiceBuffer, syncedAudioDurationSec, previewSpeechCadence]);

  const previewCadenceShotDurationsSec = useMemo(() => {
    if (!shotAudioDurationsSec || shotAudioDurationsSec.length === 0) return null;
    const inv = 1 / previewSpeechCadence;
    return shotAudioDurationsSec.map((d) => (Number.isFinite(d) ? d * inv : d));
  }, [shotAudioDurationsSec, previewSpeechCadence]);

  const previewCadenceTurnTimingsSec = useMemo(() => {
    if (!shotTurnTimingsSec || previewSpeechCadence === 1.0) return shotTurnTimingsSec;
    const inv = 1 / previewSpeechCadence;
    return shotTurnTimingsSec.map((turns) =>
      turns.map((t) => ({
        ...t,
        startSec: t.startSec * inv,
        endSec: t.endSec * inv,
      })),
    );
  }, [shotTurnTimingsSec, previewSpeechCadence]);

  const effectivePreviewInterShotPause = useMemo(
    () =>
      detectEffectiveInterShotPauseSec(
        previewCadenceShotDurationsSec,
        effectivePreviewVoiceDurSec ?? undefined,
      ),
    [previewCadenceShotDurationsSec, effectivePreviewVoiceDurSec],
  );

  const reconciledPreviewShotDurations = useMemo(() => {
    if (!previewCadenceShotDurationsSec || previewCadenceShotDurationsSec.length === 0) return null;
    return reconcileShotAudioDurations(
      previewCadenceShotDurationsSec,
      storyboard.scenes.length,
      effectivePreviewVoiceDurSec ?? undefined,
      effectivePreviewInterShotPause,
    );
  }, [
    previewCadenceShotDurationsSec,
    storyboard.scenes.length,
    effectivePreviewVoiceDurSec,
    effectivePreviewInterShotPause,
  ]);

  const compiledPreview = useMemo(
    () =>
      compileTimedStoryboard(
        storyboard,
        reconciledPreviewShotDurations && reconciledPreviewShotDurations.length > 0
          ? null
          : effectivePreviewVoiceDurSec,
        brand.visualPreset,
        previewTimelineCfg.leadInSec,
        previewTimelineCfg.trailOutSec,
        reconciledPreviewShotDurations,
        effectivePreviewInterShotPause,
        previewVoiceBuffer,
        previewCadenceTurnTimingsSec,
        previewTimelineCfg.shouldPreserveAuthoredDurations,
        null,
        isExternalUploadedAudio,
        previewTimelineCfg.minAuthoredDurationFloor,
      ),
    [
      storyboard,
      reconciledPreviewShotDurations,
      effectivePreviewVoiceDurSec,
      brand.visualPreset,
      previewTimelineCfg,
      effectivePreviewInterShotPause,
      previewVoiceBuffer,
      previewCadenceTurnTimingsSec,
      isExternalUploadedAudio,
    ],
  );

  const heavyPreviewComplexity = useMemo(
    () => isStoryboardHeavyForMobile(storyboard),
    [storyboard],
  );

  const memoryGuard = useMemo(
    () =>
      estimateBrowserExportMemory(
        compiledPreview.totalDurationSec,
        dims.width,
        dims.height,
        dims.fps,
        hasAudioSelected,
        activeCustomPreset && activeCustomPreset.mode === 'mp4'
          ? Math.round(activeCustomPreset.bitrateMbps * 1_000_000)
          : undefined,
        undefined,
        heavyPreviewComplexity,
      ),
    [
      compiledPreview.totalDurationSec,
      dims.width,
      dims.height,
      dims.fps,
      hasAudioSelected,
      activeCustomPreset,
      heavyPreviewComplexity,
    ],
  );

  const handleCreateCustomPreset = () => {
    const cleanName =
      presetNameDraft.trim() ||
      (presetModeDraft === 'audio_wav'
        ? 'Podcast WAV Master'
        : `${presetWidthDraft || '1080'}×${presetHeightDraft || '1350'} @ ${presetFpsDraft}fps`);
    const saved = saveCustomExportPreset({
      name: cleanName,
      mode: presetModeDraft,
      width: Number(presetWidthDraft) || 1080,
      height: Number(presetHeightDraft) || 1350,
      fps: presetFpsDraft,
      bitrateMbps: Number(presetBitrateDraft) || 8,
    });
    setCustomPresets(listCustomExportPresets());
    setActiveCustomPresetId(saved.id);
    if (saved.mode === 'mp4') {
      onChangeFps(saved.fps);
    }
    setPresetNameDraft('');
    setShowCustomPresetForm(false);
  };

  const handleDeleteCustomPreset = (id: string) => {
    deleteCustomExportPreset(id);
    setCustomPresets(listCustomExportPresets());
    if (activeCustomPresetId === id) {
      setActiveCustomPresetId(null);
    }
  };

  const auditReport = useMemo(
    () =>
      runBroadcastPreRenderAudit({
        storyboard,
        brand,
        visualStyleMode,
        shotAudioDurationsSec,
        totalTimelineDurationSec: compiledPreview.totalDurationSec,
        hasVoiceAudio: hasAudioSelected,
      }),
    [
      storyboard,
      brand,
      visualStyleMode,
      shotAudioDurationsSec,
      compiledPreview.totalDurationSec,
      hasAudioSelected,
    ],
  );

  const detectedContexts = useMemo(() => {
    const found = new Set<SceneContextKind>();
    let prevCtx: SceneContextKind | undefined;
    storyboard.scenes.forEach((sc, idx) => {
      const ctx = detectSceneContext(sc, idx, storyboard.scenes.length, brand.visualPreset, prevCtx);
      prevCtx = ctx;
      found.add(ctx);
    });
    return Array.from(found);
  }, [storyboard.scenes, brand.visualPreset]);

  const perShotArtCount = useMemo(
    () => storyboard.scenes.filter((s) => Boolean(s.imageUrl && s.imageUrl.trim())).length,
    [storyboard.scenes],
  );

  // Cached decoded preview assets so scrubbing the timeline never re-fetches or leaks <video> elements
  const previewAssetsRef = useRef<{
    logoImg: HTMLImageElement | null;
    globalBgImg: HTMLImageElement | null;
    sceneImages: Map<number, HTMLImageElement>;
    sceneVideos: Map<number, HTMLVideoElement>;
    customOverlayImages: Map<string, HTMLImageElement>;
  }>({
    logoImg: null,
    globalBgImg: null,
    sceneImages: new Map(),
    sceneVideos: new Map(),
    customOverlayImages: new Map(),
  });
  const [previewAssetsVersion, setPreviewAssetsVersion] = useState(0);

  // Release optional Three.js WebGL preview renderer immediately when 3D Mode is toggled off or panel unmounts
  useEffect(() => {
    if (!enable3dCharacter) {
      disposeDigitalHuman3dRenderer();
    }
    return () => {
      disposeDigitalHuman3dRenderer();
    };
  }, [enable3dCharacter]);

  // Stable media-source signature so normal JSON/timing/style edits never tear down & reload cached images/videos,
  // while ANY modular PNG/WebP `partRole` image (`customShapes[].src`, `views`, `props`, `splitScreen.panels`, `assetLibrary.media`)
  // triggers eager preloading & decoding before Frame 0 renders!
  const previewMediaSignature = useMemo(() => {
    const parts: string[] = [
      brand.logoUrl || '',
      storyboard.brand?.logo || '',
      storyboard.brand?.logoUrl || '',
      backgroundImageUrl || '',
    ];
    const pushShapeSrcs = (shapes?: Array<{ src?: string; clipChildren?: unknown[] }>, tag = 'sh') => {
      if (!Array.isArray(shapes)) return;
      for (const sh of shapes) {
        if (!sh) continue;
        if (typeof sh.src === 'string' && sh.src.trim()) {
          const s = sh.src.trim();
          parts.push(`${tag}:${s.slice(0, 96)}:${s.length}`);
        }
        if (Array.isArray(sh.clipChildren)) {
          pushShapeSrcs(sh.clipChildren as Array<{ src?: string; clipChildren?: unknown[] }>, tag);
        }
      }
    };
    const assetLib = (
      storyboard as NormalizedStoryboardDoc & {
        assetLibrary?: {
          media?: Record<string, string | { dataUri?: string; svg?: string; url?: string }>;
          characters?: Record<string, { spriteUrl?: string; customShapes?: Array<{ src?: string }>; views?: { front?: Array<{ src?: string }>; side?: Array<{ src?: string }>; back?: Array<{ src?: string }> } }>;
          props?: Record<string, { customShapes?: Array<{ src?: string }>; views?: { front?: Array<{ src?: string }>; side?: Array<{ src?: string }>; back?: Array<{ src?: string }> } }>;
        };
      }
    ).assetLibrary;
    if (assetLib?.media) {
      for (const [k, v] of Object.entries(assetLib.media)) {
        const raw = typeof v === 'string' ? v : (v?.url || v?.dataUri || v?.svg || '');
        if (raw) parts.push(`m:${k}:${raw.slice(0, 64)}:${raw.length}`);
      }
    }
    if (assetLib?.characters) {
      for (const [k, c] of Object.entries(assetLib.characters)) {
        if (c?.spriteUrl) parts.push(`acsp:${k}:${c.spriteUrl}`);
        pushShapeSrcs(c?.customShapes, `ac:${k}`);
        pushShapeSrcs(c?.views?.front, `acf:${k}`);
        pushShapeSrcs(c?.views?.side, `acs:${k}`);
        pushShapeSrcs(c?.views?.back, `acb:${k}`);
      }
    }
    if (assetLib?.props) {
      for (const [k, p] of Object.entries(assetLib.props)) {
        pushShapeSrcs(p?.customShapes, `ap:${k}`);
        pushShapeSrcs(p?.views?.front, `apf:${k}`);
        pushShapeSrcs(p?.views?.side, `aps:${k}`);
        pushShapeSrcs(p?.views?.back, `apb:${k}`);
      }
    }
    for (const g of customGraphics) {
      if (g?.id || g?.dataUrl) {
        parts.push(`g:${g.id || ''}:${(g.dataUrl || '').slice(0, 64)}:${(g.dataUrl || '').length}`);
      }
    }
    for (const sc of compiledPreview.scenes) {
      const s = sc.scene;
      parts.push(
        `s:${sc.index}:${s.imageUrl || ''}:${s.videoUrl || ''}:${s.customAnim?.svgOverlayDataUrl ? s.customAnim.svgOverlayDataUrl.length : 0}`,
      );
      const bp = s.customAnim?.blueprintShot;
      if (bp?.backgroundShapes) {
        pushShapeSrcs(bp.backgroundShapes, `bg:${sc.index}`);
      }
      if (bp?.layers) {
        for (const l of bp.layers) {
          if (l?.kind === 'image' && l.imageUrl) parts.push(`l:${l.imageUrl}`);
          if (l?.shapes) pushShapeSrcs(l.shapes, `ls:${sc.index}`);
        }
      }
      if (bp?.characters) {
        for (const c of bp.characters) {
          if (c?.spriteUrl) parts.push(`sp:${c.spriteUrl}`);
          pushShapeSrcs(c?.customShapes, `ch:${sc.index}`);
          pushShapeSrcs(c?.views?.front, `chf:${sc.index}`);
          pushShapeSrcs(c?.views?.side, `chs:${sc.index}`);
          pushShapeSrcs(c?.views?.back, `chb:${sc.index}`);
        }
      }
      if (bp?.props) {
        for (const p of bp.props) {
          pushShapeSrcs(p?.customShapes, `pr:${sc.index}`);
          pushShapeSrcs(p?.views?.front, `prf:${sc.index}`);
          pushShapeSrcs(p?.views?.side, `prs:${sc.index}`);
          pushShapeSrcs(p?.views?.back, `prb:${sc.index}`);
        }
      }
      if (bp?.splitScreen?.panels) {
        for (const panel of bp.splitScreen.panels) {
          pushShapeSrcs(panel?.backgroundShapes, `pbg:${sc.index}`);
          for (const pc of panel?.characters || []) {
            if (pc?.spriteUrl) parts.push(`psp:${pc.spriteUrl}`);
            pushShapeSrcs(pc?.customShapes, `pch:${sc.index}`);
            pushShapeSrcs(pc?.views?.front, `pchf:${sc.index}`);
            pushShapeSrcs(pc?.views?.side, `pchs:${sc.index}`);
            pushShapeSrcs(pc?.views?.back, `pchb:${sc.index}`);
          }
          for (const pp of panel?.props || []) {
            pushShapeSrcs(pp?.customShapes, `ppr:${sc.index}`);
          }
        }
      }
    }
    return parts.join('|');
  }, [
    brand.logoUrl,
    storyboard,
    backgroundImageUrl,
    customGraphics,
    compiledPreview.scenes,
  ]);

  // Reset preview timeline to Frame 0 whenever a different storyboard blueprint (`shots[]`) is imported
  const storyboardImportIdentity = useMemo(() => {
    const first = storyboard.scenes?.[0];
    const last = storyboard.scenes?.[Math.max(0, (storyboard.scenes?.length || 1) - 1)];
    return `${storyboard.title || ''}|${storyboard.scenes?.length || 0}|${first?.title || ''}|${(first?.narration || '').slice(0, 48)}|${(last?.narration || '').slice(0, 48)}`;
  }, [storyboard]);
  const prevStoryboardIdentityRef = useRef<string>(storyboardImportIdentity);
  useEffect(() => {
    if (prevStoryboardIdentityRef.current !== storyboardImportIdentity) {
      prevStoryboardIdentityRef.current = storyboardImportIdentity;
      setPreviewScrubPct(0);
    }
  }, [storyboardImportIdentity]);

  const latestPreviewMediaInputsRef = useRef({
    compiledPreview,
    storyboard,
    customGraphics,
    brandLogoUrl: brand.logoUrl,
    backgroundImageUrl,
  });
  latestPreviewMediaInputsRef.current = {
    compiledPreview,
    storyboard,
    customGraphics,
    brandLogoUrl: brand.logoUrl,
    backgroundImageUrl,
  };

  // 1. Load & cache preview media assets ONLY when media sources change (NOT on scrub ticks or non-media JSON edits)
  useEffect(() => {
    if (exportProgress.state === 'rendering' || exportProgress.state === 'done') return;
    let cancelled = false;
    const spawnedVideos: HTMLVideoElement[] = [];
    const {
      compiledPreview: curCompiled,
      storyboard: curStoryboard,
      customGraphics: curGraphics,
      brandLogoUrl: curBrandLogo,
      backgroundImageUrl: curBgUrl,
    } = latestPreviewMediaInputsRef.current;

    const detachPreviewVideos = (videos: Iterable<HTMLVideoElement>) => {
      for (const vid of videos) {
        try {
          vid.pause();
          vid.onloadeddata = null;
          vid.onerror = null;
          vid.removeAttribute('src');
          vid.load();
        } catch {
          // ignore cleanup errors
        }
      }
    };

    void (async () => {
      await ensureStudioFontsReady(storyboard);
      const overlayEntries: Array<[string, string]> = [];
      for (const g of curGraphics) {
        if (g?.id && g?.dataUrl) overlayEntries.push([g.id, g.dataUrl]);
      }
      for (const sc of curCompiled.scenes) {
        const svgUrl = sc.scene.customAnim?.svgOverlayDataUrl;
        if (svgUrl) overlayEntries.push([svgUrl, svgUrl]);
      }

      const loadPreviewVideo = (url?: string): Promise<HTMLVideoElement | null> => {
        if (!url) return Promise.resolve(null);
        return new Promise((resolve) => {
          const vid = document.createElement('video');
          spawnedVideos.push(vid);
          vid.muted = true;
          vid.playsInline = true;
          vid.preload = 'auto';
          let settled = false;
          const finish = (result: HTMLVideoElement | null) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            vid.onloadeddata = null;
            vid.onerror = null;
            if (!result) {
              try {
                vid.pause();
                vid.removeAttribute('src');
                vid.load();
              } catch {
                // ignore
              }
            }
            resolve(result);
          };
          const timer = window.setTimeout(() => finish(null), 2500);
          vid.onloadeddata = () => finish(vid.videoWidth > 0 ? vid : null);
          vid.onerror = () => finish(null);
          vid.src = url;
          vid.load();
        });
      };

      const isBlockedLegacyImg = (url?: string | null): boolean => {
        if (!url || typeof url !== 'string') return false;
        const trimmed = url.trim();
        return /style[-_]?sheet|reference[-_]?sheet|brand[-_]?sheet|pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(
          trimmed,
        );
      };

      const [logoImg, globalBgImg, shotImgs, shotVids, overlayImgs] = await Promise.all([
        loadImageSafe(curBrandLogo || curStoryboard.brand?.logo || curStoryboard.brand?.logoUrl),
        isBlockedLegacyImg(curBgUrl)
          ? Promise.resolve(null)
          : loadImageSafe(curBgUrl),
        Promise.all(
          curCompiled.scenes.map(async (sc) => {
            if (!sc.scene.imageUrl || isBlockedLegacyImg(sc.scene.imageUrl)) {
              return [sc.index, null] as const;
            }
            const img = await loadImageSafe(sc.scene.imageUrl);
            return [sc.index, img] as const;
          }),
        ),
        Promise.all(
          curCompiled.scenes.map(async (sc) => {
            if (!sc.scene.videoUrl) return [sc.index, null] as const;
            const vid = await loadPreviewVideo(sc.scene.videoUrl);
            return [sc.index, vid] as const;
          }),
        ),
        Promise.all(
          overlayEntries.map(async ([k, url]) => {
            if (/style[-_]?sheet|reference[-_]?sheet/i.test(url)) {
              return [k, null] as const;
            }
            const img = await loadImageSafe(url);
            return [k, img] as const;
          }),
        ),
        preloadBlueprintSprites(curStoryboard).catch(() => undefined),
      ]);

      if (cancelled) {
        detachPreviewVideos(spawnedVideos);
        return;
      }

      const sceneImages = new Map<number, HTMLImageElement>();
      for (const [idx, img] of shotImgs) {
        if (img) sceneImages.set(idx, img);
      }
      const sceneVideos = new Map<number, HTMLVideoElement>();
      for (const [idx, vid] of shotVids) {
        if (vid) sceneVideos.set(idx, vid);
      }
      const customOverlayImages = new Map<string, HTMLImageElement>();
      for (const [k, img] of overlayImgs) {
        if (img) customOverlayImages.set(k, img);
      }

      detachPreviewVideos(previewAssetsRef.current.sceneVideos.values());
      previewAssetsRef.current = {
        logoImg,
        globalBgImg,
        sceneImages,
        sceneVideos,
        customOverlayImages,
      };
      setPreviewAssetsVersion((v) => v + 1);
    })();

    return () => {
      cancelled = true;
      detachPreviewVideos(spawnedVideos);
    };
  }, [exportProgress.state, previewMediaSignature]);

  // Immediately repaint live preview when any custom 8-pose sprite finishes loading or user swaps Saved Custom Character
  useEffect(() => {
    const bump = () => setPreviewAssetsVersion((v) => v + 1);
    const unsubSprites = subscribeBlueprintSpriteLoads(bump);
    const handleOverrideChange = () => {
      preloadBlueprintSprites(storyboard)
        .catch(() => undefined)
        .finally(bump);
    };
    window.addEventListener(CUSTOM_CHARACTER_OVERRIDE_EVENT, handleOverrideChange);
    return () => {
      unsubSprites();
      window.removeEventListener(CUSTOM_CHARACTER_OVERRIDE_EVENT, handleOverrideChange);
    };
  }, [storyboard]);

  // Ensure cached preview videos are detached on unmount
  useEffect(() => {
    return () => {
      for (const vid of previewAssetsRef.current.sceneVideos.values()) {
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {
          // ignore
        }
      }
      previewAssetsRef.current.sceneVideos.clear();
      previewAssetsRef.current.sceneImages.clear();
      previewAssetsRef.current.customOverlayImages.clear();
      previewAssetsRef.current.logoImg = null;
      previewAssetsRef.current.globalBgImg = null;
    };
  }, []);

  // 2. Lightweight synchronous Canvas frame redraw on scrub/style/prop updates (zero media reloads)
  // Renders inside exact export coordinate space (`dims.width × dims.height`) scaled 1:1 onto the preview canvas
  // so typography, captions, comic tails, cards, and safe-zones match 1080p 60fps MP4 export pixel-for-pixel.
  useEffect(() => {
    if (exportProgress.state === 'rendering' || exportProgress.state === 'done') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const assets = previewAssetsRef.current;
    const previewTotalSec =
      compiledPreview.totalDurationSec + (enableOutro ? OUTRO_DURATION_SEC : 0);
    const tSec = (previewScrubPct / 100) * Math.max(1, previewTotalSec);
    const exportW = Math.max(1, dims.width);
    const exportH = Math.max(1, dims.height);

    const previewVisemeSample = previewLipSyncTrack
      ? sampleLipSyncVisemeAtTime(previewLipSyncTrack, tSec)
      : null;
    const previewAudioPulse = previewVisemeSample
      ? previewVisemeSample.energy
      : 0;

    const parityRenderMode = resolveEffectiveRenderModeParity({
      explicitRenderMode: volumetricRenderMode,
      docRenderMode: storyboard.renderMode,
      blueprintConfigRenderMode: storyboard.blueprintConfig?.renderMode,
    });
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(canvas.width / exportW, canvas.height / exportH);
      drawBrowserMotionFrame({
        ctx,
        width: exportW,
        height: exportH,
        timeSec: tSec,
        totalDurationSec: previewTotalSec,
        scenes: compiledPreview.scenes,
        theme: motionTheme,
        brand: resolveEffectiveBlueprintBrand(brand, storyboard.brand),
        logoImage: assets.logoImg,
        globalBgImage: assets.globalBgImg,
        sceneImages: assets.sceneImages,
        sceneVideos: assets.sceneVideos,
        audioPulse: previewAudioPulse,
        voiceEnvelope: previewVoiceEnvelope,
        bgmEnvelope:
          storyboard.audio?.bgmEnabled !== false &&
          storyboard.audio?.bgmMode !== 'none'
            ? previewBgmEnvelopeRef.current.env
            : null,
        hasVoiceAudio: Boolean(previewLipSyncTrack),
        lipSyncTrack: previewLipSyncTrack,
        enableOutro,
        tickerText,
        enableLowerThird,
        styleVariant,
        visualStyleMode,
        enable3dCharacter,
        rich2dSceneEngineEnabled,
        renderMode: parityRenderMode,
        activeVisualSkill,
        customGraphics,
        customOverlayImages: assets.customOverlayImages,
        assetLibraryMedia:
          (storyboard as { assetLibrary?: { media?: Record<string, unknown> } }).assetLibrary?.media ?? null,
      });
    } catch (err) {
      console.warn('Preview frame render recovered safely:', err);
    } finally {
      ctx.restore();
    }
  }, [
    previewAssetsVersion,
    exportProgress.state,
    previewCanvasRef,
    compiledPreview,
    previewScrubPct,
    motionTheme,
    styleVariant,
    visualStyleMode,
    enable3dCharacter,
    rich2dSceneEngineEnabled,
    volumetricRenderMode,
    storyboard.renderMode,
    storyboard.blueprintConfig?.renderMode,
    activeVisualSkill,
    customGraphics,
    brand,
    storyboard.brand,
    aspectRatio,
    dims.width,
    dims.height,
    enableOutro,
    tickerText,
    enableLowerThird,
    hasAudioSelected,
    previewLipSyncTrack,
    previewVoiceEnvelope,
    storyboard.audio?.bgmEnabled,
    storyboard.audio?.bgmMode,
  ]);

  // External AI image generation removed: Pure 3D & Procedural visuals render natively at 60fps

  const handleUploadBackdrop = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackdropError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeBackgroundImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const buildFileSlug = () =>
    (topicHint || brand.brandName || 'omniflow-video')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'omniflow-studio';

  const handleDownloadMp4 = () => {
    if (!exportVideoUrl || !exportResult || !exportResult.blob || exportResult.blob.size === 0) {
      return;
    }
    const a = document.createElement('a');
    a.href = exportVideoUrl;
    a.download = `${buildFileSlug()}-${exportResult.width}x${exportResult.height}-${exportResult.fps}fps.${exportResult.extension}`;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      if (a.parentNode) a.parentNode.removeChild(a);
    }
  };

  const canNativeShareFile = useMemo(() => {
    if (!exportResult?.blob || typeof navigator === 'undefined' || typeof File === 'undefined') {
      return false;
    }
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      const testFile = new File(
        [exportResult.blob],
        `${buildFileSlug()}.${exportResult.extension}`,
        { type: exportResult.mimeType || 'video/mp4' },
      );
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportResult]);

  const handleNativeShareMp4 = async () => {
    if (!exportResult?.blob || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return;
    }
    const fileName = `${buildFileSlug()}-${exportResult.width}x${exportResult.height}-${exportResult.fps}fps.${exportResult.extension}`;
    const file = new File([exportResult.blob], fileName, {
      type: exportResult.mimeType || 'video/mp4',
    });
    try {
      await navigator.share({
        files: [file],
        title: brand.brandName || 'OmniFlow Video',
      });
    } catch {
      // user cancelled share sheet
    }
  };

  // Upgrade 9: 1-Click High-Contrast Cover Thumbnail (1080x1920 / 1920x1080 PNG) Export
  const handleDownloadCoverPng = async () => {
    if (exportingCover) return;
    setExportingCover(true);
    setCoverError(null);
    try {
      const res = await exportHighContrastCoverPng({
        storyboard,
        brand: resolveEffectiveBlueprintBrand(brand, storyboard.brand),
        theme: motionTheme,
        aspectRatio,
        topicHint,
        globalBgUrl: backgroundImageUrl,
        styleVariant,
        renderMode: resolveEffectiveRenderModeParity({
          explicitRenderMode: volumetricRenderMode,
          docRenderMode: storyboard.renderMode,
          blueprintConfigRenderMode: storyboard.blueprintConfig?.renderMode,
        }),
      });
      if (!res.blob || res.blob.size === 0) {
        throw new Error('Generated cover PNG is empty.');
      }
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${buildFileSlug()}-cover-${res.width}x${res.height}.png`;
      document.body.appendChild(a);
      try {
        a.click();
      } finally {
        if (a.parentNode) a.parentNode.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
      }
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Failed to export Cover PNG.');
    } finally {
      setExportingCover(false);
    }
  };

  const previewW =
    activeCustomPreset && activeCustomPreset.mode === 'mp4'
      ? Math.max(360, Math.min(960, Math.round((activeCustomPreset.width / Math.max(activeCustomPreset.width, activeCustomPreset.height)) * 960)))
      : aspectRatio === '9:16'
        ? 540
        : aspectRatio === '4:5'
          ? 540
          : aspectRatio === '1:1'
            ? 640
            : 960;
  const previewH =
    activeCustomPreset && activeCustomPreset.mode === 'mp4'
      ? Math.max(360, Math.min(960, Math.round((activeCustomPreset.height / Math.max(activeCustomPreset.width, activeCustomPreset.height)) * 960)))
      : aspectRatio === '9:16'
        ? 960
        : aspectRatio === '4:5'
          ? 675
          : aspectRatio === '1:1'
            ? 640
            : 540;
  const previewDisplayTotalSec =
    compiledPreview.totalDurationSec + (enableOutro ? OUTRO_DURATION_SEC : 0);
  const currentPreviewShotIndex = useMemo(() => {
    const scenesList = compiledPreview.scenes;
    if (!scenesList || scenesList.length === 0) return 0;
    const tSec = (previewScrubPct / 100) * Math.max(0.1, previewDisplayTotalSec);
    const hitIdx = scenesList.findIndex((s) => tSec >= s.startSec && tSec <= s.endSec);
    if (hitIdx >= 0) return hitIdx;
    return tSec >= compiledPreview.totalDurationSec ? scenesList.length - 1 : 0;
  }, [compiledPreview.scenes, compiledPreview.totalDurationSec, previewDisplayTotalSec, previewScrubPct]);

  useEffect(() => {
    onActivePreviewShotChange?.(currentPreviewShotIndex);
  }, [currentPreviewShotIndex, onActivePreviewShotChange]);

  const isRendering = exportProgress.state === 'rendering';

  // Batch 3: Memoized audio-signature key so scrubbing NEVER re-renders OfflineAudioContext
  const previewAudioSignature = useMemo(() => {
    const audioCfg = storyboard.audio;
    const isBgmOff = audioCfg?.bgmEnabled === false || audioCfg?.bgmMode === 'none';
    const effectiveBgmMode: BgmMode = isBgmOff
      ? 'none'
      : ((audioCfg?.bgmMode as BgmMode | undefined) ?? 'auto_match');
    const shotAudioSig = compiledPreview.scenes
      .map((sc) => {
        const bp = sc.scene.customAnim?.blueprintShot;
        return `${bp?.audioMood ?? ''}|${bp?.sfx ?? bp?.sfxCue ?? ''}|${bp?.sfxVolume ?? ''}|${sc.startSec.toFixed(2)}:${sc.endSec.toFixed(2)}`;
      })
      .join(';');
    return JSON.stringify({
      voiceLen: previewVoiceBuffer?.length ?? 0,
      voiceSr: previewVoiceBuffer?.sampleRate ?? 0,
      totalDur: Number(previewDisplayTotalSec.toFixed(2)),
      leadIn: Number(effectivePreviewLeadIn.toFixed(3)),
      bgmMode: effectiveBgmMode,
      bgmStartSec: audioCfg?.bgmStartSec ?? 0,
      cinemaSfx: audioCfg?.cinemaSfx ?? true,
      masteringCurve: audioCfg?.masteringCurve ?? 'transparent_broadcast_14lufs',
      sfxEvents: audioCfg?.sfxEvents ?? null,
      ambientBed: audioCfg?.ambientBed ?? null,
      ducking: audioCfg?.ducking ?? null,
      preset: brand.visualPreset,
      shotAudioSig,
    });
  }, [
    storyboard.audio,
    compiledPreview.scenes,
    previewVoiceBuffer,
    previewDisplayTotalSec,
    effectivePreviewLeadIn,
    brand.visualPreset,
  ]);

  const stopPreviewAudioSourceOnly = () => {
    const src = previewAudioSourceRef.current;
    previewAudioSourceRef.current = null;
    if (src) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // Already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Already disconnected
      }
    }
  };

  const stopPreviewPlayback = () => {
    if (previewPlayRafRef.current !== null) {
      cancelAnimationFrame(previewPlayRafRef.current);
      previewPlayRafRef.current = null;
    }
    previewPlayAnchorRef.current = null;
    stopPreviewAudioSourceOnly();
    setIsPreviewPlaying(false);
  };

  const ensurePreviewAudioContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === 'closed') {
      previewAudioCtxRef.current = new AudioCtx();
    }
    if (previewAudioCtxRef.current.state === 'suspended') {
      void previewAudioCtxRef.current.resume().catch(() => {});
    }
    return previewAudioCtxRef.current;
  };

  const getOrBuildPreviewAudioBuffer = async (): Promise<AudioBuffer | null> => {
    if (previewAudioCacheRef.current.sig === previewAudioSignature) {
      return previewAudioCacheRef.current.buffer;
    }
    const audioCfg = storyboard.audio;
    const isBgmOff = audioCfg?.bgmEnabled === false || audioCfg?.bgmMode === 'none';
    const effectiveBgmMode: BgmMode = isBgmOff
      ? 'none'
      : ((audioCfg?.bgmMode as BgmMode | undefined) ?? 'auto_match');
    const effBrand = resolveEffectiveBlueprintBrand(brand, storyboard.brand);
    const effectiveSfxEnabled = resolveEffectiveSfxEnabled(undefined, audioCfg);
    const baseSfxCues = effectiveSfxEnabled
      ? buildAutoSfxCuesForTimeline(compiledPreview.scenes, effBrand.visualPreset === 'vedic_astrology')
      : [];
    const explicitShotSfx = effectiveSfxEnabled
      ? collectExplicitShotSfxCues(compiledPreview.scenes)
      : [];
    const resolvedSfxEvents = collectResolvedBlueprintSfxEvents(
      storyboard,
      compiledPreview.scenes,
      previewDisplayTotalSec,
    );
    const hasPerShotAudioMood =
      !isBgmOff &&
      compiledPreview.scenes.some((sc) => Boolean(sc.scene?.customAnim?.blueprintShot?.audioMood));
    const shotBgmSegments = hasPerShotAudioMood
      ? compiledPreview.scenes.map((sc) => ({
          startSec: sc.startSec,
          endSec: sc.endSec,
          audioMood: sc.scene?.customAnim?.blueprintShot?.audioMood,
        }))
      : undefined;

    const mixed = await buildMasterStudioAudioMix({
      voiceBuffer: previewVoiceBuffer,
      bgmMode: effectiveBgmMode,
      bgmEnabled: !isBgmOff,
      bgmStartSec: audioCfg?.bgmStartSec,
      masteringCurve: audioCfg?.masteringCurve,
      speechCadence: previewSpeechCadence,
      enableAutoSfx: effectiveSfxEnabled,
      sfxCues: effectiveSfxEnabled ? [...baseSfxCues, ...explicitShotSfx] : [],
      sfxEvents: resolvedSfxEvents,
      ambientBed: audioCfg?.ambientBed,
      ducking: audioCfg?.ducking,
      totalDurationSec: Math.max(0.1, previewDisplayTotalSec),
      leadInSec: effectivePreviewLeadIn,
      visualPreset: effBrand.visualPreset,
      narrationText: storyboard.narration || compiledPreview.scenes.map((s) => s.cleanNarration).join(' '),
      shotBgmSegments,
    });
    previewAudioCacheRef.current = { sig: previewAudioSignature, buffer: mixed };
    previewBgmEnvelopeRef.current = {
      sig: previewAudioSignature,
      env:
        !isBgmOff && mixed
          ? extractVoiceAmplitudeEnvelope(mixed, Math.max(0.1, previewDisplayTotalSec), 0, 60)
          : null,
    };
    return mixed;
  };

  const launchPreviewAudioAtSec = (buffer: AudioBuffer | null, offsetSec: number) => {
    stopPreviewAudioSourceOnly();
    if (!buffer) return;
    const ctx = ensurePreviewAudioContext();
    if (!ctx) return;
    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.02, offsetSec));
    if (safeOffset >= buffer.duration - 0.02) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.onended = () => {
      if (previewAudioSourceRef.current === src) {
        try {
          src.disconnect();
        } catch {
          // ignore
        }
        previewAudioSourceRef.current = null;
      }
    };
    previewAudioSourceRef.current = src;
    try {
      src.start(0, safeOffset);
    } catch {
      stopPreviewAudioSourceOnly();
    }
  };

  const restartPreviewAudioAtSec = (nextSec: number) => {
    const totalSec = Math.max(0.1, previewDisplayTotalSec);
    previewPlayAnchorRef.current = {
      wallMs: performance.now(),
      startSec: Math.max(0, Math.min(totalSec, nextSec)),
      totalSec,
    };
    if (previewAudioCacheRef.current.sig === previewAudioSignature) {
      launchPreviewAudioAtSec(previewAudioCacheRef.current.buffer, nextSec);
    }
  };

  const startPreviewPlayback = async () => {
    if (isRendering || isPreviewAudioLoading) return;
    const totalSec = Math.max(0.1, previewDisplayTotalSec);
    const startSec =
      previewScrubPct >= 99.5 ? 0 : (previewScrubPct / 100) * totalSec;
    if (previewScrubPct >= 99.5) setPreviewScrubPct(0);
    setIsPreviewAudioLoading(true);
    let mixBuf: AudioBuffer | null = null;
    try {
      mixBuf = await getOrBuildPreviewAudioBuffer();
    } catch {
      mixBuf = null;
    } finally {
      setIsPreviewAudioLoading(false);
    }
    setIsPreviewPlaying(true);
    previewPlayAnchorRef.current = {
      wallMs: performance.now(),
      startSec,
      totalSec,
    };
    launchPreviewAudioAtSec(mixBuf, startSec);

    const tick = () => {
      const anchor = previewPlayAnchorRef.current;
      if (!anchor) return;
      const elapsedSec = (performance.now() - anchor.wallMs) / 1000;
      const curSec = anchor.startSec + elapsedSec;
      if (curSec >= anchor.totalSec) {
        setPreviewScrubPct(100);
        stopPreviewPlayback();
        return;
      }
      setPreviewScrubPct((curSec / anchor.totalSec) * 100);
      previewPlayRafRef.current = requestAnimationFrame(tick);
    };
    previewPlayRafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (isRendering && isPreviewPlaying) {
      stopPreviewPlayback();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRendering]);

  useEffect(() => {
    return () => {
      if (previewPlayRafRef.current !== null) {
        cancelAnimationFrame(previewPlayRafRef.current);
        previewPlayRafRef.current = null;
      }
      previewPlayAnchorRef.current = null;
      stopPreviewAudioSourceOnly();
      if (previewAudioCtxRef.current && previewAudioCtxRef.current.state !== 'closed') {
        void previewAudioCtxRef.current.close().catch(() => {});
        previewAudioCtxRef.current = null;
      }
    };
  }, []);

  const showManualPanels = Boolean(manualOverrideOpen);
  const thumbDims = resolveThumbnailDimensions(aspectRatio);

  const handleDownloadThumbnailPng = async () => {
    if (exportingThumbnail || compiledPreview.scenes.length === 0) return;
    setExportingThumbnail(true);
    try {
      const target = document.createElement('canvas');
      target.width = thumbDims.width;
      target.height = thumbDims.height;
      const ctx = target.getContext('2d', { alpha: false });
      if (!ctx) return;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, target.width, target.height);
      const assets = previewAssetsRef.current;
      const firstScene = compiledPreview.scenes[0];
      const shot1Dur = Math.max(0.5, firstScene?.durationSec || 4);
      const tSec = shot1Dur * 0.05;
      const previewTotalSec =
        compiledPreview.totalDurationSec + (enableOutro ? OUTRO_DURATION_SEC : 0);
      drawBrowserMotionFrame({
        ctx,
        width: thumbDims.width,
        height: thumbDims.height,
        timeSec: tSec,
        totalDurationSec: Math.max(shot1Dur, previewTotalSec),
        scenes: compiledPreview.scenes,
        theme: motionTheme,
        brand: resolveEffectiveBlueprintBrand(brand, storyboard.brand),
        logoImage: assets.logoImg,
        globalBgImage: assets.globalBgImg,
        sceneImages: assets.sceneImages,
        sceneVideos: assets.sceneVideos,
        audioPulse: 0,
        hasVoiceAudio: false,
        lipSyncTrack: null,
        enableOutro,
        tickerText,
        enableLowerThird,
        styleVariant,
        visualStyleMode,
        enable3dCharacter,
        rich2dSceneEngineEnabled,
        renderMode: resolveEffectiveRenderModeParity({
          explicitRenderMode: volumetricRenderMode,
          docRenderMode: storyboard.renderMode,
          blueprintConfigRenderMode: storyboard.blueprintConfig?.renderMode,
        }),
        activeVisualSkill,
        customGraphics,
        customOverlayImages: assets.customOverlayImages,
        assetLibraryMedia:
          (storyboard as { assetLibrary?: { media?: Record<string, unknown> } }).assetLibrary?.media ?? null,
      });
      const triggerDownload = (href: string) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = `${buildFileSlug()}-thumbnail-${thumbDims.width}x${thumbDims.height}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      };
      if (typeof target.toBlob === 'function') {
        const blob = await new Promise<Blob | null>((resolve) =>
          target.toBlob((b) => resolve(b), 'image/png'),
        );
        if (blob) {
          const url = URL.createObjectURL(blob);
          triggerDownload(url);
          window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          return;
        }
      }
      triggerDownload(target.toDataURL('image/png'));
    } finally {
      setExportingThumbnail(false);
    }
  };

  const motionThemePanelNode = (
      <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/65 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-semibold text-white">
              Detected Scene Visuals &amp; Global Fallback Backdrop
            </h3>
          </div>
          <span className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-300">
            Controlled by Direct JSON Blueprint Controls · 60fps 2.5D Engine
          </span>
        </div>

        {/* Detected Scene Context Vector Badges */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2">
          <span className="text-[10.5px] font-medium text-zinc-400">Auto-Detected Visuals:</span>
          {detectedContexts.map((ctx) => {
            const meta = CONTEXT_LABELS[ctx];
            return (
              <span
                key={ctx}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${meta.colorClass}`}
              >
                {meta.label}
              </span>
            );
          })}
          {perShotArtCount > 0 && (
            <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              {perShotArtCount}/{storyboard.scenes.length} Per-Shot AI Art
            </span>
          )}
        </div>

        {/* Optional Global AI Image Background with 2.5D Ken Burns */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/65 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            {backgroundImageUrl ? (
              <img
                src={backgroundImageUrl}
                alt="Ken Burns backdrop"
                className="h-11 w-11 shrink-0 rounded-lg border border-zinc-700 object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-500">
                <ImagePlus className="h-4.5 w-4.5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-zinc-200">
                Global Fallback AI / Custom Backdrop (2.5D Float &amp; Particles)
              </div>
              <p className="text-[10.5px] text-zinc-400">
                {backgroundImageUrl
                  ? 'Active behind shots without custom per-shot AI visuals.'
                  : 'Use per-shot AI visuals in Section 2 or add a global backdrop here.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={bgUploadInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadBackdrop}
              className="hidden"
            />
            <button
              type="button"
              disabled={isRendering}
              onClick={() => bgUploadInputRef.current?.click()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
            {backgroundImageUrl && (
              <button
                type="button"
                disabled={isRendering}
                onClick={() => onChangeBackgroundImageUrl(null)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
        {backdropError && <p className="text-[11px] text-rose-300">{backdropError}</p>}
      </div>
  );

  return (
    <div className="space-y-4">
      {/* 4B. Video Format, Resolution, FPS, Custom Presets & Auto-Memory Guard */}
      <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/65 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-semibold text-white">
              Video Format, Resolution &amp; Frame Rate
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10.5px] text-emerald-300">
              {activeCustomPreset?.mode === 'audio_wav'
                ? 'Audio-Only WAV · 48kHz PCM'
                : `${dims.width}×${dims.height} · ${dims.fps}fps`}
            </span>
            <button
              type="button"
              disabled={isRendering}
              onClick={() => setShowCustomPresetForm((v) => !v)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-sky-500/45 bg-sky-500/15 px-2.5 text-[10.5px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 disabled:opacity-50"
            >
              {showCustomPresetForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
              <span>{showCustomPresetForm ? 'Close' : '+ Custom Preset'}</span>
            </button>
          </div>
        </div>

        {/* Inline + Custom Export Preset Creator */}
        {showCustomPresetForm && (
          <div className="space-y-2.5 rounded-xl border border-sky-500/35 bg-zinc-950/90 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-sky-200">
                Create Custom Export Preset (Saved Locally &amp; Included in Backup JSON)
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
                {(
                  [
                    { id: 'mp4' as CustomExportMode, label: 'MP4 Video' },
                    { id: 'audio_wav' as CustomExportMode, label: 'Audio-Only WAV' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPresetModeDraft(m.id)}
                    className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                      presetModeDraft === m.id
                        ? 'bg-sky-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                value={presetNameDraft}
                onChange={(e) => setPresetNameDraft(e.target.value)}
                placeholder={
                  presetModeDraft === 'audio_wav'
                    ? 'e.g. Podcast Master WAV'
                    : 'e.g. IG Feed 4:5 HQ'
                }
                className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none sm:col-span-2"
              />
              {presetModeDraft === 'mp4' && (
                <>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={320}
                      max={3840}
                      step={2}
                      value={presetWidthDraft}
                      onChange={(e) => setPresetWidthDraft(e.target.value)}
                      placeholder="Width"
                      aria-label="Custom width"
                      className="min-h-[34px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                    <span className="text-[11px] text-zinc-500">×</span>
                    <input
                      type="number"
                      min={320}
                      max={3840}
                      step={2}
                      value={presetHeightDraft}
                      onChange={(e) => setPresetHeightDraft(e.target.value)}
                      placeholder="Height"
                      aria-label="Custom height"
                      className="min-h-[34px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <select
                    value={presetFpsDraft}
                    onChange={(e) => setPresetFpsDraft(Number(e.target.value) as CustomExportFps)}
                    aria-label="Custom FPS"
                    className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value={24}>24 fps (Cinema)</option>
                    <option value={30}>30 fps (Standard)</option>
                    <option value={60}>60 fps (Smooth)</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1.5}
                      max={24}
                      step={0.5}
                      value={presetBitrateDraft}
                      onChange={(e) => setPresetBitrateDraft(e.target.value)}
                      aria-label="Bitrate Mbps"
                      className="min-h-[34px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                    <span className="shrink-0 text-[10px] text-zinc-400">Mbps</span>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                <button
                  type="button"
                  onClick={() => {
                    setPresetModeDraft('mp4');
                    setPresetNameDraft('Instagram Feed 4:5');
                    setPresetWidthDraft('1080');
                    setPresetHeightDraft('1350');
                    setPresetFpsDraft(60);
                    setPresetBitrateDraft('8');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500 hover:text-zinc-200"
                >
                  4:5 IG (1080×1350)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresetModeDraft('mp4');
                    setPresetNameDraft('Cinema 24fps 16:9');
                    setPresetWidthDraft('1920');
                    setPresetHeightDraft('1080');
                    setPresetFpsDraft(24);
                    setPresetBitrateDraft('10');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500 hover:text-zinc-200"
                >
                  Cinema 24fps
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresetModeDraft('audio_wav');
                    setPresetNameDraft('Podcast Audio WAV');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500 hover:text-zinc-200"
                >
                  Audio-Only WAV
                </button>
              </div>
              <button
                type="button"
                onClick={handleCreateCustomPreset}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-[11px] font-bold text-zinc-950 hover:bg-sky-400"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span>Save Preset</span>
              </button>
            </div>
          </div>
        )}

        {/* Saved Custom Export Presets Bar */}
        {customPresets.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-[10.5px] font-medium text-zinc-400">
              Saved Custom Export Presets
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {customPresets.map((preset) => {
                const isSelected = activeCustomPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] transition-colors ${
                      isSelected
                        ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                        : 'border-zinc-700/90 bg-zinc-950/80 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => {
                        if (isSelected) {
                          setActiveCustomPresetId(null);
                        } else {
                          setActiveCustomPresetId(preset.id);
                          if (preset.mode === 'mp4') {
                            onChangeFps(preset.fps);
                          }
                        }
                      }}
                      className="flex items-center gap-1.5 text-left font-medium"
                    >
                      {preset.mode === 'audio_wav' ? (
                        <Music className="h-3 w-3 text-amber-300" />
                      ) : (
                        <Film className="h-3 w-3 text-sky-300" />
                      )}
                      <span>{preset.name}</span>
                      <span className="font-mono text-[9.5px] text-zinc-400">
                        {preset.mode === 'audio_wav'
                          ? 'WAV'
                          : `${preset.width}×${preset.height}·${preset.fps}fps·${preset.bitrateMbps}M`}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => handleDeleteCustomPreset(preset.id)}
                      title="Delete custom preset"
                      className="ml-0.5 rounded p-0.5 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <UnifiedExportSettingsBar
          variant="pro"
          aspectRatio={aspectRatio}
          onChangeAspectRatio={onChangeAspectRatio}
          aspectRatioLocked={aspectRatioLocked}
          onToggleAspectRatioLock={onToggleAspectRatioLock}
          hasLoadedBlueprint={hasLoadedBlueprint}
          detectedJsonAspectRatio={detectedJsonAspectRatio}
          resolution={resolution}
          onChangeResolution={onChangeResolution}
          fps={fps}
          onChangeFps={onChangeFps}
          disabled={isRendering}
          hasCustomPresetOverride={Boolean(activeCustomPreset)}
          onClearCustomPreset={() => setActiveCustomPresetId(null)}
          studioTier={studioTier}
          onChangeStudioTier={onChangeStudioTier}
          exportFullRes3d={exportFullRes3d}
          onToggleExportFullRes3d={onToggleExportFullRes3d}
        />

        {/* Auto-Memory Guard Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-zinc-300">
            <ShieldCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                memoryGuard.memoryGuardActive ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            <span>
              {activeCustomPreset?.mode === 'audio_wav'
                ? `Audio-Only WAV Preset active ("${activeCustomPreset.name}" · Uncompressed 16-bit PCM Master)`
                : memoryGuard.advisory}
            </span>
          </div>
          <span className="font-mono text-[10px] text-zinc-400">
            {activeCustomPreset?.mode === 'audio_wav'
              ? 'RIFF PCM WAV · Auto-Ducked Mix'
              : 'H.264 + AAC · 0.25s Lead-In'}
          </span>
        </div>
      </div>

      {/* 4C. Direct MP4 Export, Cover PNG, Audio WAV, Live Progress & Inline Video Player */}
      <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-semibold text-white">4. Browser MP4 Export &amp; Player</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${
              exportProgress.state === 'done'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : exportProgress.state === 'rendering'
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : exportProgress.state === 'error'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-300'
            }`}
          >
            {isRendering && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{exportProgress.state}</span>
          </span>
        </div>

        {/* Export Buttons (Custom Preset + Fast Draft + Master + Download Cover PNG + Download Audio WAV) */}
        <div className="flex flex-wrap items-center gap-2">
          {activeCustomPreset && (
            <button
              type="button"
              disabled={
                activeCustomPreset.mode === 'audio_wav'
                  ? exportingAudioWav || isRendering
                  : !canExport || isRendering
              }
              onClick={() => {
                if (activeCustomPreset.mode === 'audio_wav') {
                  void onDownloadAudioWav?.();
                } else {
                  onStartExport(resolution, activeCustomPreset.fps, activeCustomPreset);
                }
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {activeCustomPreset.mode === 'audio_wav' ? (
                <>
                  {exportingAudioWav ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Music className="h-4 w-4" />
                  )}
                  <span>
                    {exportingAudioWav ? 'Mixing WAV...' : `Export "${activeCustomPreset.name}" (.wav)`}
                  </span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>
                    Render "{activeCustomPreset.name}" ({activeCustomPreset.width}×{activeCustomPreset.height} ·{' '}
                    {activeCustomPreset.fps}fps)
                  </span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={!canExport || isRendering}
            onClick={() => onStartExport('480p', 30)}
            title="Render a fast 480p constant-30fps mobile preview draft to verify lip-sync & animation timing in seconds"
            className="inline-flex min-h-[44px] flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/55 bg-amber-500/20 px-4 text-xs font-bold text-amber-100 transition-colors hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            {isRendering ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>Encoding ({exportProgress.percent}%)...</span>
              </>
            ) : (
              <>
                <Zap className="h-4 w-4 shrink-0 text-amber-300" />
                <span>480p 30fps Fast Draft</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!canExport || isRendering}
            onClick={() => onChangeFps(fps === 30 ? 60 : 30)}
            title="Toggle 30fps Safe Mode for long 80-90s videos on low-memory devices"
            className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              fps === 30
                ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <span>{fps === 30 ? '🛡️ 30fps Safe: ON' : '30fps Safe'}</span>
          </button>

          <button
            type="button"
            disabled={!canExport || isRendering}
            onClick={() => onStartExport(resolution, fps)}
            title={`Render final broadcast ${resolution} H.264 + AAC Master MP4`}
            className="inline-flex min-h-[44px] flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            {isRendering ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>Encoding MP4 ({exportProgress.percent}%)...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 shrink-0" />
                <span>🎬 {resolution} {fps}fps Master</span>
              </>
            )}
          </button>

          {isRendering && (
            <button
              type="button"
              onClick={onCancelExport}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          )}

          {exportVideoUrl && exportResult && !isRendering && (
            <>
              <button
                type="button"
                onClick={handleDownloadMp4}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-sky-400"
              >
                <Download className="h-4 w-4" />
                <span>Download {exportResult.extension.toUpperCase()}</span>
              </button>
              {canNativeShareFile && (
                <button
                  type="button"
                  onClick={() => void handleNativeShareMp4()}
                  title="Share or save video directly to Photos / Files on mobile"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/25"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share / Save</span>
                </button>
              )}
            </>
          )}

          {/* 1-Click High-Contrast Cover Thumbnail (PNG) Export */}
          {!isRendering && (
            <button
              type="button"
              disabled={exportingCover}
              onClick={() => void handleDownloadCoverPng()}
              title={`Export high-contrast ${
                aspectRatio === '16:9'
                  ? '1920×1080'
                  : aspectRatio === '4:5'
                    ? '1080×1350'
                    : aspectRatio === '1:1'
                      ? '1080×1080'
                      : '1080×1920'
              } Cover Thumbnail PNG`}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-50"
            >
              {exportingCover ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImageIcon className="h-4 w-4" />
              )}
              <span>{exportingCover ? 'Exporting...' : 'Download Cover PNG'}</span>
            </button>
          )}

          {/* 1-Click Master Audio (.wav) Export right next to Download Cover PNG */}
          {!isRendering && onDownloadAudioWav && (
            <button
              type="button"
              disabled={exportingAudioWav}
              onClick={() => void onDownloadAudioWav()}
              title="Export mixed voiceover + BGM + SFX master track as an uncompressed 16-bit PCM .wav file"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-violet-500/45 bg-violet-500/15 px-3.5 text-xs font-bold text-violet-200 transition-colors hover:bg-violet-500/25 disabled:opacity-50"
            >
              {exportingAudioWav ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Music className="h-4 w-4" />
              )}
              <span>{exportingAudioWav ? 'Mixing WAV...' : 'Download Audio (.wav)'}</span>
            </button>
          )}

          {exportProgress.state !== 'idle' && !isRendering && (
            <button
              type="button"
              onClick={onResetExport}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Preview Canvas</span>
            </button>
          )}
        </div>

        {coverError && <p className="text-[11px] text-rose-300">{coverError}</p>}

        {!canExport && exportBlockingReason && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            {exportBlockingReason}
          </p>
        )}

        {/* Live 0%–100% Progress Bar */}
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate text-zinc-300">{exportProgress.message}</span>
            <span className="shrink-0 font-mono font-semibold text-zinc-200">
              {exportProgress.percent}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-150 ${
                exportProgress.state === 'done'
                  ? 'bg-emerald-500'
                  : exportProgress.state === 'error'
                    ? 'bg-rose-500'
                    : 'bg-sky-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, exportProgress.percent))}%` }}
            />
          </div>
        </div>

        {/* Inline Rendered MP4 Video Player (when DONE) OR Interactive Live Canvas Preview */}
        <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-3">
          {exportProgress.state === 'done' && exportVideoUrl && exportResult ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Ready to Play · {(exportResult.sizeBytes / (1024 * 1024)).toFixed(2)} MB ·{' '}
                    {exportResult.durationSec.toFixed(1)}s
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {exportResult.voiceStatusBadge && (
                    <span
                      data-testid="mp4-voice-status-badge"
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                        exportResult.voiceStatusState === 'failed'
                          ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                          : exportResult.voiceStatusState === 'fallback'
                            ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                            : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      <span>{exportResult.voiceStatusBadge}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                    <Cpu className="h-3 w-3 text-sky-400" />
                    <span>
                      {(() => {
                        const vCodec = exportResult.videoCodecUsed || 'H.264';
                        const aCodec =
                          exportResult.audioCodecUsed === 'opus'
                            ? '+Opus'
                            : exportResult.audioCodecUsed === 'aac'
                              ? '+AAC'
                              : '';
                        const enginePrefix =
                          exportResult.engineUsed === 'webcodecs_mp4'
                            ? `WebCodecs ${vCodec}${aCodec}`
                            : `MediaRecorder ${vCodec}${aCodec}`;
                        const srcSuffix = exportResult.audioSourceLabel
                          ? ` • ${exportResult.audioSourceLabel}`
                          : '';
                        return `${enginePrefix}${srcSuffix}`;
                      })()}
                    </span>
                  </span>
                </div>
              </div>
              <div className="flex justify-center">
                <video
                  key={exportVideoUrl}
                  src={exportVideoUrl}
                  controls
                  playsInline
                  loop
                  className={`w-full rounded-xl border border-zinc-800 bg-black object-contain ${
                    aspectRatio === '9:16'
                      ? 'max-h-[500px] max-w-[300px]'
                      : aspectRatio === '4:5'
                        ? 'max-h-[480px] max-w-[380px]'
                        : 'max-h-[420px]'
                  }`}
                />
              </div>

              {/* Collapsible Cross-Platform YouTube / Instagram / Facebook SEO Kit */}
              <SocialSeoKitCard
                seoPack={socialSeoPack}
                defaultExpanded
                syncedToJson
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span>
                  {isRendering
                    ? `Live Encoding Frame ${exportProgress.frameIndex} / ${exportProgress.totalFrames}`
                    : 'Live Canvas Preview (2.5D Motion, Lighting & Transitions)'}
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {dims.width}×{dims.height} @ {dims.fps}fps
                </span>
              </div>

              <div className="flex justify-center">
                <canvas
                  ref={previewCanvasRef}
                  width={previewW}
                  height={previewH}
                  className={`rounded-xl border border-zinc-800 bg-black shadow-lg ${
                    previewH > previewW
                      ? 'max-h-[460px] w-auto max-w-full'
                      : previewH === previewW
                        ? 'max-h-[420px] w-auto max-w-full'
                        : 'max-h-[380px] w-full max-w-[680px]'
                  }`}
                />
              </div>

              {!isRendering && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPreviewPlaying) {
                        stopPreviewPlayback();
                      } else {
                        void startPreviewPlayback();
                      }
                    }}
                    disabled={isPreviewAudioLoading}
                    title={isPreviewPlaying ? 'Pause Live Preview with Audio' : 'Play Live Preview with Mastered Audio'}
                    className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 text-[10.5px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:opacity-60"
                  >
                    {isPreviewAudioLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isPreviewPlaying ? (
                      <Pause className="h-3 w-3" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    <span>{isPreviewPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <span className="shrink-0 text-[10.5px] font-medium text-zinc-400">
                    Scrub Preview · Scene #{currentPreviewShotIndex + 1}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={previewScrubPct}
                    onChange={(e) => {
                      const nextPct = Number(e.target.value);
                      setPreviewScrubPct(nextPct);
                      if (isPreviewPlaying) {
                        const nextSec = (nextPct / 100) * Math.max(0.1, previewDisplayTotalSec);
                        restartPreviewAudioAtSec(nextSec);
                      }
                    }}
                    className="h-1.5 min-w-[120px] flex-1 cursor-pointer accent-emerald-400"
                  />
                  <span className="w-12 shrink-0 text-right font-mono text-[10.5px] text-zinc-300">
                    {((previewScrubPct / 100) * previewDisplayTotalSec).toFixed(1)}s
                  </span>
                  {onEditCurrentScene && compiledPreview.scenes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onEditCurrentScene(currentPreviewShotIndex)}
                      className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/15 px-2.5 text-[10.5px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/25"
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>Edit Current Scene</span>
                    </button>
                  )}
                </div>
              )}
              <StudioQolToolsDrawer
                jsonReport={qolJsonReport}
                onRunAutoFix={onRunQolAutoFix}
                voiceAudioBlob={voiceAudioBlob ?? null}
                activeShotIndex={currentPreviewShotIndex}
                activeShotStartSec={compiledPreview.scenes[currentPreviewShotIndex]?.startSec ?? 0}
                previewTimeSec={(previewScrubPct / 100) * previewDisplayTotalSec}
                onMarkShotEnd={onMarkShotEnd}
                lastSyncNotice={lastSyncNotice}
                onDownloadThumbnailPng={handleDownloadThumbnailPng}
                thumbnailLabel={`${thumbDims.width}×${thumbDims.height}`}
                exportingThumbnail={exportingThumbnail}
                fps={fps}
                onChangeFps={onChangeFps}
                autoSavedAtMs={autoSavedAtMs}
                hasAutoSaveBackup={hasAutoSaveBackup}
                onRestoreAutoSave={onRestoreAutoSave}
                disabled={isRendering}
              />
            </div>
          )}
        </div>
      </div>

      {/* Collapsible 🛠️ Manual Override & Advanced Controls Drawer (collapsed by default in Auto-Pilot Mode) */}
      <div
        ref={manualOverrideRef}
        className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/65"
      >
        <button
          type="button"
          onClick={() => onToggleManualOverride?.()}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-zinc-800/45"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-white">
                  🛠️ Manual Override &amp; Advanced Controls
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    showManualPanels
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  {showManualPanels
                    ? 'Expanded · Advanced Controls Open'
                    : autoPilotEnabled
                      ? 'Collapsed · Auto-Sync Active'
                      : 'Collapsed · Click to Customize'}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                Brand Profile · Custom Visual Skills · Global Backdrop · Optional 3D Mode &amp; Shot Inspector
              </p>
            </div>
          </div>
          {showManualPanels ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
        </button>

        {showManualPanels && (
          <div className="space-y-4 border-t border-zinc-800/80 p-3.5 sm:p-4">
            {manualOverrideSlot}
            {motionThemePanelNode}
            {onChangeVisualStyleMode && onUpdateSceneAt && (
              <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/70">
                <button
                  type="button"
                  onClick={() => setOptional3dInspectorOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-900/80"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      Optional 3D Avatar &amp; Per-Shot Filmstrip Inspector
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        enable3dCharacter
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {enable3dCharacter ? '3D Avatar: ON' : '3D Avatar: OFF (2D/2.5D Scene Active)'}
                    </span>
                  </div>
                  {optional3dInspectorOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  )}
                </button>
                {optional3dInspectorOpen && (
                  <div className="border-t border-zinc-800/80 p-3">
                    <CinemaMixInspectorPanel
                      storyboard={storyboard}
                      brand={brand}
                      topicHint={topicHint}
                      aspectRatio={aspectRatio}
                      resolution={resolution}
                      apiKeys={apiKeys}
                      onKeyHealthUpdate={onKeyHealthUpdate}
                      visualStyleMode={visualStyleMode}
                      onChangeVisualStyleMode={onChangeVisualStyleMode}
                      enable3dCharacter={enable3dCharacter}
                      onToggleEnable3dCharacter={onToggleEnable3dCharacter}
                      onUpdateSceneAt={onUpdateSceneAt}
                      onApplyAuditRepair={onApplyAuditRepair}
                      onJumpPreviewToShot={(shotIdx) => {
                        const target = compiledPreview.scenes[shotIdx];
                        if (!target || compiledPreview.totalDurationSec <= 0) return;
                        const midSec = target.startSec + target.durationSec * 0.45;
                        const pct = Math.max(
                          0,
                          Math.min(100, Math.round((midSec / compiledPreview.totalDurationSec) * 100)),
                        );
                        setPreviewScrubPct(pct);
                      }}
                      auditReport={auditReport}
                      disabled={isRendering}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
