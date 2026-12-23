import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, History, Layers, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { AssetLibrarySection, LibraryTabId } from './AssetLibrarySection';
import {
  clearAutoDraftSnapshot,
  clearUnusedLibraryCache,
  countRecoverablePersistedClips,
  deleteBrandPreset,
  deleteReusableScene,
  deleteSavedProject,
  duplicateSavedProject,
  estimateQuickReelLibraryStorage,
  formatStorageBytesLabel,
  listBrandPresets,
  listReusableScenes,
  listSavedProjects,
  loadAutoDraftSnapshot,
  readObjectUrlAsCompactDataUrl,
  renameBrandPreset,
  sanitizeClipsForPersistence,
  saveAutoDraftSnapshot,
  saveBrandPreset,
  saveReelProject,
  saveReusableScene,
  summarizeRestoredProjectAssets,
} from './assetLibraryDb';
import { AutoDirectorCaptionsSection } from './AutoDirectorCaptionsSection';
import { MediaUploadSection } from './MediaUploadSection';
import { PreviewExportSection } from './PreviewExportSection';
import {
  applyCaptionVisualPreset,
  buildTimelineSegments,
  DEFAULT_AUDIO_MIX_CONFIG,
  DEFAULT_CLIP_DURATION_SEC,
  generateSmartEdlClips,
  matchClipsDurationToTarget,
  MOTION_PRESET_SEQUENCE,
  parseSrtOrLines,
  serializeCuesToSrt,
  shiftCaptionCueTiming,
} from './reelEngine';
import {
  DEFAULT_EXPORT_QUALITY_PRESET,
  EXPORT_QUALITY_PRESETS,
  getExportQualityPreset,
  reconcilePresetWithResolution,
} from './exportEngine';
import {
  buildJsonReelClipsFromRawJson,
  generateJsonSceneThumbnailDataUrl,
} from './jsonSceneBridge';
import {
  alignCaptionLinesToSrt,
  getAiDirectorStatus,
  requestAiAudioToSrt,
  requestAiCaptionsFromScript,
  requestAiHookSuggestions,
  requestAiReelPlan,
} from './aiDirectorBridge';
import {
  AiDirectorStatus,
  AiHookSuggestionsResult,
  AudioMixConfig,
  CaptionStyleConfig,
  CaptionVisualPreset,
  DirectorPresetId,
  ExportQualityPresetId,
  FramingMode,
  PersistedReelClipRecord,
  QuickReelAspectRatio,
  QuickReelDraft,
  QuickReelResolution,
  ReelAudioTrack,
  ReelMediaClip,
  ReelWatermarkConfig,
  ReusableSceneTemplate,
  SavedBrandPreset,
  SavedReelProject,
  StorageUsageSummary,
  TransitionPreset,
  VisualFilterId,
  WatermarkPosition,
} from './types';

const DRAFT_STORAGE_KEY_V2 = 'omniflow_quick_reel_draft_v2';
const LEGACY_DRAFT_STORAGE_KEY_V1 = 'omniflow_quick_reel_draft_v1';

const DEFAULT_CAPTION_STYLE: CaptionStyleConfig = {
  fontSizePx: 30,
  textColor: '#ffffff',
  highlightPill: true,
  verticalPosition: 'bottom',
  animationStyle: 'karaoke',
  visualPreset: 'clean_dark_pill',
};

function loadSavedDraft(): Partial<QuickReelDraft> {
  try {
    const rawV2 = localStorage.getItem(DRAFT_STORAGE_KEY_V2);
    if (rawV2) {
      return JSON.parse(rawV2) as Partial<QuickReelDraft>;
    }
    const rawV1 = localStorage.getItem(LEGACY_DRAFT_STORAGE_KEY_V1);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Partial<QuickReelDraft>;
      return {
        ...legacy,
        directorPreset: 'balanced_story',
        includeIntroCard: false,
        introTitleText: '',
        includeOutroCard: false,
        outroCtaText: 'Follow / Subscribe',
        defaultFramingMode: 'cover',
        defaultTransition: 'crossfade',
        visualFilter: 'normal',
        vignetteEnabled: false,
        audioMix: DEFAULT_AUDIO_MIX_CONFIG,
      };
    }
    return {};
  } catch {
    return {};
  }
}

function readAudioDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (val: number) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      resolve(val);
    };
    audio.onloadedmetadata = () => {
      done(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    audio.onerror = () => done(0);
    audio.src = objectUrl;
  });
}

function readVideoDuration(objectUrl: string): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (val: number | null) => {
      video.onloadedmetadata = null;
      video.onerror = null;
      resolve(val);
    };
    video.onloadedmetadata = () => {
      done(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
    };
    video.onerror = () => done(null);
    video.src = objectUrl;
  });
}

function restorePersistedJsonClipsFromDraft(draft: Partial<QuickReelDraft>): ReelMediaClip[] {
  if (!Array.isArray(draft.clipTweaks)) return [];
  const restored: ReelMediaClip[] = [];
  draft.clipTweaks.forEach((tweak, idx) => {
    if (tweak?.kind === 'json_scene' && tweak.jsonScene) {
      const thumb = tweak.jsonScene.thumbnailDataUrl || '';
      restored.push({
        id: tweak.id || `qjson_restored_${idx}_${Date.now()}`,
        name: tweak.name || `JSON Scene ${idx + 1}`,
        kind: 'json_scene',
        mimeType: 'application/json',
        objectUrl: thumb,
        nativeDurationSec: tweak.jsonScene.defaultDurationSec ?? tweak.durationSec,
        durationSec: typeof tweak.durationSec === 'number' ? tweak.durationSec : 4,
        framingMode: tweak.framingMode || draft.defaultFramingMode || 'cover',
        motionPreset: tweak.motionPreset || 'none',
        transitionToNext: tweak.transitionToNext || draft.defaultTransition || 'crossfade',
        caption: tweak.caption || '',
        cardTitle: tweak.cardTitle || tweak.name,
        jsonScene: tweak.jsonScene,
      });
    }
  });
  return restored;
}

function hydratePersistedClips(records: PersistedReelClipRecord[]): ReelMediaClip[] {
  const result: ReelMediaClip[] = [];
  records.forEach((rec, idx) => {
    let objectUrl = rec.mediaDataUrl || '';
    let jsonScene = rec.jsonScene;
    if (rec.kind === 'json_scene' && jsonScene) {
      const thumb = jsonScene.thumbnailDataUrl || generateJsonSceneThumbnailDataUrl(jsonScene);
      if (thumb) {
        objectUrl = thumb;
        jsonScene = { ...jsonScene, thumbnailDataUrl: thumb };
      }
    }
    // Skip stale local video/image records whose session blob is gone and no data URL was saved
    if ((rec.kind === 'image' || rec.kind === 'video') && !objectUrl) {
      return;
    }
    result.push({
      id: `qrest_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      name: rec.name,
      kind: rec.kind,
      mimeType: rec.mimeType,
      objectUrl,
      nativeDurationSec: rec.nativeDurationSec,
      durationSec: rec.durationSec,
      framingMode: rec.framingMode || 'cover',
      motionPreset: rec.motionPreset || 'none',
      transitionToNext: rec.transitionToNext || 'crossfade',
      caption: rec.caption || '',
      cardTitle: rec.cardTitle,
      cardSubtitle: rec.cardSubtitle,
      jsonScene,
    });
  });
  return result;
}

export const QuickReelStudioView: React.FC = () => {
  const initialDraft = useMemo(() => loadSavedDraft(), []);
  const restoredInitialJsonClips = useMemo(
    () => restorePersistedJsonClipsFromDraft(initialDraft),
    [initialDraft],
  );

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTab, setLibraryTab] = useState<LibraryTabId>('projects');
  const [mediaOpen, setMediaOpen] = useState(true);
  const [directorOpen, setDirectorOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(true);

  const [savedProjects, setSavedProjects] = useState<SavedReelProject[]>([]);
  const [brandPresets, setBrandPresets] = useState<SavedBrandPreset[]>([]);
  const [reusableScenes, setReusableScenes] = useState<ReusableSceneTemplate[]>([]);
  const [selectedBrandPresetId, setSelectedBrandPresetId] = useState<string>('');
  const [pendingAutoDraft, setPendingAutoDraft] = useState<SavedReelProject | null>(null);
  const [storageUsage, setStorageUsage] = useState<StorageUsageSummary>({
    available: true,
    usingFallbackMemory: false,
    estimatedBytes: 0,
    projectCount: 0,
    brandPresetCount: 0,
    reusableSceneCount: 0,
  });
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  const [clips, setClips] = useState<ReelMediaClip[]>(restoredInitialJsonClips);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => restoredInitialJsonClips[0]?.id ?? null,
  );

  const [voiceover, setVoiceover] = useState<ReelAudioTrack | null>(null);
  const [voiceoverVolume, setVoiceoverVolume] = useState<number>(
    typeof initialDraft.voiceoverVolume === 'number' ? initialDraft.voiceoverVolume : 100,
  );
  const [bgm, setBgm] = useState<ReelAudioTrack | null>(null);
  const [bgmVolume, setBgmVolume] = useState<number>(
    typeof initialDraft.bgmVolume === 'number' ? initialDraft.bgmVolume : 25,
  );
  const [audioMix, setAudioMix] = useState<AudioMixConfig>(() => ({
    ...DEFAULT_AUDIO_MIX_CONFIG,
    ...(initialDraft.audioMix || {}),
  }));

  const [watermark, setWatermark] = useState<ReelWatermarkConfig | null>(null);
  const [watermarkPosition, setWatermarkPosition] = useState<WatermarkPosition>(
    initialDraft.watermarkPosition || 'bottom-right',
  );
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(
    typeof initialDraft.watermarkOpacity === 'number' ? initialDraft.watermarkOpacity : 80,
  );
  const [watermarkSizePercent, setWatermarkSizePercent] = useState<number>(
    typeof initialDraft.watermarkSizePercent === 'number'
      ? initialDraft.watermarkSizePercent
      : 14,
  );

  const [aspectRatio, setAspectRatio] = useState<QuickReelAspectRatio>(
    initialDraft.aspectRatio || '9:16',
  );
  const [exportQualityPreset, setExportQualityPreset] = useState<ExportQualityPresetId>(() => {
    if (
      initialDraft.version === 6 &&
      initialDraft.exportQualityPreset &&
      EXPORT_QUALITY_PRESETS.some((p) => p.id === initialDraft.exportQualityPreset)
    ) {
      return initialDraft.exportQualityPreset;
    }
    return DEFAULT_EXPORT_QUALITY_PRESET;
  });
  const [resolution, setResolution] = useState<QuickReelResolution>(() => {
    if (
      initialDraft.version === 6 &&
      initialDraft.exportQualityPreset &&
      EXPORT_QUALITY_PRESETS.some((p) => p.id === initialDraft.exportQualityPreset)
    ) {
      return getExportQualityPreset(initialDraft.exportQualityPreset).resolution;
    }
    return getExportQualityPreset(DEFAULT_EXPORT_QUALITY_PRESET).resolution;
  });
  const [defaultFramingMode, setDefaultFramingMode] = useState<FramingMode>(
    initialDraft.defaultFramingMode || 'cover',
  );
  const [defaultTransition, setDefaultTransition] = useState<TransitionPreset>(
    initialDraft.defaultTransition || 'crossfade',
  );
  const [visualFilter, setVisualFilter] = useState<VisualFilterId>(
    initialDraft.visualFilter || 'normal',
  );
  const [vignetteEnabled, setVignetteEnabled] = useState<boolean>(
    Boolean(initialDraft.vignetteEnabled),
  );
  const [showSafeZoneOverlay, setShowSafeZoneOverlay] = useState<boolean>(false);

  const [directorPreset, setDirectorPreset] = useState<DirectorPresetId>(
    initialDraft.directorPreset || 'balanced_story',
  );
  const [includeIntroCard, setIncludeIntroCard] = useState<boolean>(
    Boolean(initialDraft.includeIntroCard),
  );
  const [introTitleText, setIntroTitleText] = useState<string>(
    typeof initialDraft.introTitleText === 'string' ? initialDraft.introTitleText : '',
  );
  const [includeOutroCard, setIncludeOutroCard] = useState<boolean>(
    Boolean(initialDraft.includeOutroCard),
  );
  const [outroCtaText, setOutroCtaText] = useState<string>(
    typeof initialDraft.outroCtaText === 'string'
      ? initialDraft.outroCtaText
      : 'Follow / Subscribe',
  );

  const [scriptRawText, setScriptRawText] = useState<string>(
    typeof initialDraft.scriptRawText === 'string' ? initialDraft.scriptRawText : '',
  );
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleConfig>(() => ({
    ...DEFAULT_CAPTION_STYLE,
    ...(initialDraft.captionStyle || {}),
  }));

  const [timelineStatusNote, setTimelineStatusNote] = useState<string | null>(() => {
    if (restoredInitialJsonClips.length > 0) {
      return `Restored ${restoredInitialJsonClips.length} OmniFlow JSON scene(s) & studio preferences.`;
    }
    return initialDraft.scriptRawText ||
      (initialDraft.clipTweaks && initialDraft.clipTweaks.length > 0) ||
      initialDraft.directorPreset ||
      initialDraft.visualFilter ||
      initialDraft.audioMix
      ? 'Restored saved audio sync, look & caption preferences.'
      : null;
  });

  const [aiStatus, setAiStatus] = useState<AiDirectorStatus>(() => getAiDirectorStatus());
  const [aiPlanningBusy, setAiPlanningBusy] = useState(false);
  const [aiDirectorNotice, setAiDirectorNotice] = useState<string | null>(null);
  const [aiCaptionBusy, setAiCaptionBusy] = useState(false);
  const [aiCaptionNotice, setAiCaptionNotice] = useState<string | null>(null);
  const [aiHooksBusy, setAiHooksBusy] = useState(false);
  const [aiHooksResult, setAiHooksResult] = useState<AiHookSuggestionsResult | null>(null);
  const [aiHooksNotice, setAiHooksNotice] = useState<string | null>(null);

  const createdUrlsRef = useRef<Set<string>>(new Set());
  const voiceoverUrlRef = useRef<string | null>(null);
  const bgmUrlRef = useRef<string | null>(null);
  const watermarkUrlRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const hasMountedAutoSaveRef = useRef(false);
  const autoSaveAllowedRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);

  voiceoverUrlRef.current = voiceover?.objectUrl ?? null;
  bgmUrlRef.current = bgm?.objectUrl ?? null;
  watermarkUrlRef.current = watermark?.objectUrl ?? null;

  const registerUrl = (url: string) => {
    createdUrlsRef.current.add(url);
    return url;
  };
  const revokeTrackedUrl = useCallback((url: string | undefined | null) => {
    if (url && createdUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      createdUrlsRef.current.delete(url);
    }
  }, []);
  const revokeUrlIfUnused = useCallback((url: string | undefined | null, remainingClips: ReelMediaClip[]) => {
    if (!url) return;
    const stillReferenced = remainingClips.some((c) => c.objectUrl === url);
    if (!stillReferenced && createdUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      createdUrlsRef.current.delete(url);
    }
  }, []);

  // Keep connected API key badge synced reactively when user visits API Keys tab or edits keys
  useEffect(() => {
    const syncKeys = () => setAiStatus(getAiDirectorStatus());
    window.addEventListener('focus', syncKeys);
    window.addEventListener('storage', syncKeys);
    window.addEventListener('hashchange', syncKeys);
    return () => {
      window.removeEventListener('focus', syncKeys);
      window.removeEventListener('storage', syncKeys);
      window.removeEventListener('hashchange', syncKeys);
    };
  }, []);

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  // Lazily regenerate compact preview thumbnails for restored JSON Scene clips
  useEffect(() => {
    if (restoredInitialJsonClips.length === 0) return;
    let changed = false;
    const withThumbs = restoredInitialJsonClips.map((clip) => {
      if (clip.kind === 'json_scene' && clip.jsonScene && !clip.objectUrl) {
        const thumb = generateJsonSceneThumbnailDataUrl(clip.jsonScene);
        if (thumb) {
          changed = true;
          return {
            ...clip,
            objectUrl: thumb,
            jsonScene: { ...clip.jsonScene, thumbnailDataUrl: thumb },
          };
        }
      }
      return clip;
    });
    if (changed) {
      setClips(withThumbs);
    }
  }, [restoredInitialJsonClips]);

  const { segments, totalDurationSec } = useMemo(() => buildTimelineSegments(clips), [clips]);
  const { modeDetected, cues: parsedCues } = useMemo(
    () =>
      parseSrtOrLines(scriptRawText, totalDurationSec || voiceover?.durationSec || 0, {
        voiceoverDurationSec: voiceover?.durationSec ?? null,
        voiceoverStartDelaySec: audioMix.voiceoverStartDelaySec,
      }),
    [scriptRawText, totalDurationSec, voiceover?.durationSec, audioMix.voiceoverStartDelaySec],
  );

  // Persist upgraded EDL, JSON scene metadata, audio mix, 60fps export preset, and caption settings safely
  useEffect(() => {
    const draft: QuickReelDraft = {
      version: 6,
      aspectRatio,
      resolution,
      exportQualityPreset,
      defaultFramingMode,
      defaultTransition,
      visualFilter,
      vignetteEnabled,
      voiceoverVolume,
      bgmVolume,
      audioMix,
      watermarkPosition,
      watermarkOpacity,
      watermarkSizePercent,
      directorPreset,
      includeIntroCard,
      introTitleText,
      includeOutroCard,
      outroCtaText,
      scriptRawText,
      captionInputMode: modeDetected,
      captionStyle,
      clipTweaks: clips.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
        durationSec: c.durationSec,
        framingMode: c.framingMode,
        motionPreset: c.motionPreset,
        transitionToNext: c.transitionToNext,
        caption: c.caption,
        cardTitle: c.cardTitle,
        jsonScene: c.jsonScene
          ? {
              ...c.jsonScene,
              // Omit base64 thumbnails in localStorage so even large blueprints fit comfortably
              thumbnailDataUrl: undefined,
            }
          : undefined,
      })),
    };
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY_V2, JSON.stringify(draft));
    } catch {
      try {
        const compactDraft: QuickReelDraft = {
          ...draft,
          clipTweaks: draft.clipTweaks.map((t) => ({ ...t, jsonScene: undefined })),
        };
        localStorage.setItem(DRAFT_STORAGE_KEY_V2, JSON.stringify(compactDraft));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [
    aspectRatio,
    resolution,
    exportQualityPreset,
    defaultFramingMode,
    defaultTransition,
    visualFilter,
    vignetteEnabled,
    voiceoverVolume,
    bgmVolume,
    audioMix,
    watermarkPosition,
    watermarkOpacity,
    watermarkSizePercent,
    directorPreset,
    includeIntroCard,
    introTitleText,
    includeOutroCard,
    outroCtaText,
    scriptRawText,
    modeDetected,
    captionStyle,
    clips,
  ]);

  const handleChangeResolution = useCallback((nextRes: QuickReelResolution) => {
    setResolution(nextRes);
    setExportQualityPreset((prev) => reconcilePresetWithResolution(prev, nextRes));
  }, []);

  const handleChangeExportQualityPreset = useCallback((presetId: ExportQualityPresetId) => {
    setExportQualityPreset(presetId);
    const config = getExportQualityPreset(presetId);
    setResolution(config.resolution);
  }, []);

  const handleChangeDefaultFramingMode = useCallback((mode: FramingMode) => {
    setDefaultFramingMode(mode);
    setClips((prev) =>
      prev.map((c) =>
        c.kind === 'image' || c.kind === 'video' ? { ...c, framingMode: mode } : c,
      ),
    );
  }, []);

  const handleChangeDefaultTransition = useCallback((transition: TransitionPreset) => {
    setDefaultTransition(transition);
    setClips((prev) =>
      prev.map((c, idx) =>
        idx < prev.length - 1 || c.kind !== 'outro_card'
          ? { ...c, transitionToNext: transition }
          : c,
      ),
    );
  }, []);

  const handleAddClips = useCallback(
    async (fileList: FileList) => {
      const incoming = Array.from(fileList);
      const created: ReelMediaClip[] = [];

      for (let i = 0; i < incoming.length; i += 1) {
        const file = incoming[i];
        const isVideo =
          file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);
        const isImage =
          file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
        if (!isVideo && !isImage) continue;

        const objectUrl = registerUrl(URL.createObjectURL(file));
        const nativeDurationSec = isVideo ? await readVideoDuration(objectUrl) : null;
        const defaultDur =
          nativeDurationSec && nativeDurationSec > 0.5
            ? Math.round(Math.min(nativeDurationSec, 30) * 10) / 10
            : DEFAULT_CLIP_DURATION_SEC;

        created.push({
          id: `qclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          kind: isVideo ? 'video' : 'image',
          mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
          objectUrl,
          nativeDurationSec,
          durationSec: defaultDur,
          framingMode: defaultFramingMode,
          motionPreset: MOTION_PRESET_SEQUENCE[i % MOTION_PRESET_SEQUENCE.length],
          transitionToNext: defaultTransition,
          caption: '',
        });
      }

      if (created.length > 0) {
        setClips((prev) => [...prev, ...created]);
        setSelectedClipId((prev) => prev || created[0].id);
        setTimelineStatusNote(null);
      }
    },
    [defaultFramingMode, defaultTransition],
  );

  const handleImportJsonScene = useCallback(
    (rawJson: string, sourceLabel?: string) => {
      const result = buildJsonReelClipsFromRawJson(rawJson, {
        sourceLabel,
        defaultFramingMode,
        defaultTransition,
        defaultMotionPreset: 'none',
      });
      if (!result.ok || result.clips.length === 0) {
        return {
          ok: false,
          error: result.error || 'Could not parse any animation scenes from JSON.',
          addedCount: 0,
        };
      }

      setClips((prev) => [...prev, ...result.clips]);
      setSelectedClipId((prev) => prev || result.clips[0].id);
      setTimelineStatusNote(
        `Imported ${result.clips.length} OmniFlow JSON scene${result.clips.length === 1 ? '' : 's'} from "${result.blueprintTitle}".`,
      );
      return {
        ok: true,
        addedCount: result.clips.length,
        blueprintTitle: result.blueprintTitle,
      };
    },
    [defaultFramingMode, defaultTransition],
  );

  const handleMoveClip = useCallback((index: number, direction: -1 | 1) => {
    setClips((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const handleDuplicateClip = useCallback((id: string) => {
    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      if (idx === -1) return prev;
      const source = prev[idx];
      const clone: ReelMediaClip = {
        ...source,
        id: `qclip_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      setSelectedClipId(clone.id);
      return next;
    });
  }, []);

  const handleRemoveClip = useCallback(
    (id: string) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === id);
        const remaining = prev.filter((c) => c.id !== id);
        if (target) revokeUrlIfUnused(target.objectUrl, remaining);
        setSelectedClipId((curr) =>
          curr === id ? (remaining[0]?.id ?? null) : curr,
        );
        return remaining;
      });
    },
    [revokeUrlIfUnused],
  );

  const handleUploadVoiceover = useCallback(
    async (file: File) => {
      if (voiceover && createdUrlsRef.current.has(voiceover.objectUrl)) {
        URL.revokeObjectURL(voiceover.objectUrl);
        createdUrlsRef.current.delete(voiceover.objectUrl);
      }
      const objectUrl = registerUrl(URL.createObjectURL(file));
      const durationSec = await readAudioDuration(objectUrl);
      setVoiceover({
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        objectUrl,
        durationSec,
      });
    },
    [voiceover],
  );

  const handleClearVoiceover = useCallback(() => {
    if (voiceover && createdUrlsRef.current.has(voiceover.objectUrl)) {
      URL.revokeObjectURL(voiceover.objectUrl);
      createdUrlsRef.current.delete(voiceover.objectUrl);
    }
    setVoiceover(null);
  }, [voiceover]);

  const handleUploadBgm = useCallback(
    async (file: File) => {
      if (bgm && createdUrlsRef.current.has(bgm.objectUrl)) {
        URL.revokeObjectURL(bgm.objectUrl);
        createdUrlsRef.current.delete(bgm.objectUrl);
      }
      const objectUrl = registerUrl(URL.createObjectURL(file));
      const durationSec = await readAudioDuration(objectUrl);
      setBgm({
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        objectUrl,
        durationSec,
      });
    },
    [bgm],
  );

  const handleClearBgm = useCallback(() => {
    if (bgm && createdUrlsRef.current.has(bgm.objectUrl)) {
      URL.revokeObjectURL(bgm.objectUrl);
      createdUrlsRef.current.delete(bgm.objectUrl);
    }
    setBgm(null);
  }, [bgm]);

  const handleUploadWatermark = useCallback(
    (file: File) => {
      if (watermark && createdUrlsRef.current.has(watermark.objectUrl)) {
        URL.revokeObjectURL(watermark.objectUrl);
        createdUrlsRef.current.delete(watermark.objectUrl);
      }
      const objectUrl = registerUrl(URL.createObjectURL(file));
      setWatermark({
        name: file.name,
        objectUrl,
        position: watermarkPosition,
        opacity: watermarkOpacity,
        sizePercent: watermarkSizePercent,
      });
    },
    [watermark, watermarkPosition, watermarkOpacity, watermarkSizePercent],
  );

  const handleClearWatermark = useCallback(() => {
    if (watermark && createdUrlsRef.current.has(watermark.objectUrl)) {
      URL.revokeObjectURL(watermark.objectUrl);
      createdUrlsRef.current.delete(watermark.objectUrl);
    }
    setWatermark(null);
  }, [watermark]);

  const activeWatermark: ReelWatermarkConfig | null = useMemo(() => {
    if (!watermark) return null;
    return {
      ...watermark,
      position: watermarkPosition,
      opacity: watermarkOpacity,
      sizePercent: watermarkSizePercent,
    };
  }, [watermark, watermarkPosition, watermarkOpacity, watermarkSizePercent]);

  const handleMatchReelToVoiceover = useCallback(() => {
    if (!voiceover || voiceover.durationSec <= 0.5 || clips.length === 0) return;
    const targetTotalSec = voiceover.durationSec + audioMix.voiceoverStartDelaySec;
    setClips((prev) => matchClipsDurationToTarget(prev, targetTotalSec));
    setTimelineStatusNote(`Matched Reel timeline to ${targetTotalSec.toFixed(1)}s (Voiceover + delay).`);
  }, [voiceover, audioMix.voiceoverStartDelaySec, clips.length]);

  const handleApplyCaptionPreset = useCallback((preset: CaptionVisualPreset) => {
    setCaptionStyle((prev) => applyCaptionVisualPreset(preset, prev));
  }, []);

  const handleUpdateCaptionCue = useCallback(
    (
      cueIndex: number,
      patch: { text?: string; startDeltaSec?: number; endDeltaSec?: number },
    ) => {
      const updatedCues = shiftCaptionCueTiming(parsedCues, cueIndex, patch);
      const timingChanged = patch.startDeltaSec !== undefined || patch.endDeltaSec !== undefined;
      if (modeDetected === 'srt' || timingChanged) {
        setScriptRawText(serializeCuesToSrt(updatedCues));
      } else {
        setScriptRawText(updatedCues.map((c) => c.text).join('\n'));
      }
    },
    [parsedCues, modeDetected],
  );

  const handleAutoCreateTimeline = useCallback(() => {
    const firstLine = scriptRawText
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean);
    const derivedIntro = introTitleText.trim() || firstLine || 'Quick Reel Story';

    setClips((prev) => {
      const next = generateSmartEdlClips(prev, {
        directorPreset,
        voiceoverDurationSec:
          voiceover && voiceover.durationSec > 0.5
            ? voiceover.durationSec + audioMix.voiceoverStartDelaySec
            : null,
        hasLogo: Boolean(watermark),
        includeIntroCard,
        introTitleText: derivedIntro,
        includeOutroCard,
        outroCtaText,
        defaultFramingMode,
        defaultTransition,
      });
      setSelectedClipId(next[0]?.id ?? null);
      return next;
    });

    const presetName =
      directorPreset === 'fast_reel'
        ? 'Fast Reel / Hook'
        : directorPreset === 'calm_info'
          ? 'Calm / Informational'
          : 'Balanced Story';
    setTimelineStatusNote(
      voiceover && voiceover.durationSec > 0.5
        ? `Built ${presetName} EDL synced to ${(voiceover.durationSec + audioMix.voiceoverStartDelaySec).toFixed(1)}s timeline.`
        : `Built ${presetName} EDL timeline.`,
    );
  }, [
    scriptRawText,
    introTitleText,
    directorPreset,
    voiceover,
    audioMix.voiceoverStartDelaySec,
    watermark,
    includeIntroCard,
    includeOutroCard,
    outroCtaText,
    defaultFramingMode,
    defaultTransition,
  ]);

  const handleUpdateClip = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          ReelMediaClip,
          | 'durationSec'
          | 'motionPreset'
          | 'transitionToNext'
          | 'caption'
          | 'cardTitle'
          | 'framingMode'
        >
      >,
    ) => {
      setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    },
    [],
  );

  const handleUploadSrtFile = useCallback(async (file: File) => {
    const text = await file.text();
    setScriptRawText(text);
    setTimelineStatusNote(`Loaded subtitles from ${file.name}`);
  }, []);

  const refreshLibraryState = useCallback(async () => {
    const [projRes, brandRes, sceneRes, usage] = await Promise.all([
      listSavedProjects(),
      listBrandPresets(),
      listReusableScenes(),
      estimateQuickReelLibraryStorage(),
    ]);
    setSavedProjects(projRes.data);
    setBrandPresets(brandRes.data);
    setReusableScenes(sceneRes.data);
    setStorageUsage(usage);
    const notice =
      projRes.errorMessage ||
      brandRes.errorMessage ||
      sceneRes.errorMessage ||
      usage.noticeMessage ||
      null;
    setStorageNotice(notice);
  }, []);

  // Load IndexedDB library & check for recoverable unsaved auto-draft on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      await refreshLibraryState();
      const autoDraftRes = await loadAutoDraftSnapshot();
      if (!active) return;
      const draft = autoDraftRes.data;
      const draftStats = draft ? countRecoverablePersistedClips(draft.clips) : null;
      const isMeaningful =
        draft &&
        ((draftStats ? draftStats.recoverableCount > 0 : false) ||
          draft.scriptRawText.trim().length > 0 ||
          Boolean(draft.logoDataUrl) ||
          Boolean(draft.introTitleText.trim()));
      if (isMeaningful) {
        setPendingAutoDraft(draft);
      } else {
        autoSaveAllowedRef.current = true;
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshLibraryState]);

  const buildCurrentProjectPayload = useCallback(
    async (
      id: string,
      title: string,
      createdAt?: number,
    ): Promise<SavedReelProject> => {
      const logoDataUrl = watermark?.objectUrl
        ? await readObjectUrlAsCompactDataUrl(watermark.objectUrl, 512)
        : undefined;
      const basePersisted = sanitizeClipsForPersistence(clips);
      const persistedWithImages = await Promise.all(
        basePersisted.map(async (rec, idx) => {
          const orig = clips[idx];
          if (orig?.kind === 'image' && orig.objectUrl) {
            const imgDataUrl = await readObjectUrlAsCompactDataUrl(orig.objectUrl, 640);
            if (imgDataUrl && imgDataUrl.length < 450_000) {
              return { ...rec, mediaDataUrl: imgDataUrl };
            }
          }
          return rec;
        }),
      );
      const now = Date.now();
      return {
        id,
        title: title.trim() || `Quick Reel ${new Date(now).toLocaleDateString()}`,
        createdAt: createdAt || now,
        updatedAt: now,
        aspectRatio,
        resolution,
        exportQualityPreset,
        fps: getExportQualityPreset(exportQualityPreset).fps,
        defaultFramingMode,
        defaultTransition,
        visualFilter,
        vignetteEnabled,
        directorPreset,
        includeIntroCard,
        introTitleText,
        includeOutroCard,
        outroCtaText,
        voiceoverVolume,
        bgmVolume,
        audioMix,
        watermarkPosition,
        watermarkOpacity,
        watermarkSizePercent,
        logoDataUrl,
        logoName: watermark?.name,
        scriptRawText,
        captionStyle,
        clips: persistedWithImages,
        voiceoverName: voiceover?.name,
        bgmName: bgm?.name,
      };
    },
    [
      watermark,
      clips,
      aspectRatio,
      resolution,
      exportQualityPreset,
      defaultFramingMode,
      defaultTransition,
      visualFilter,
      vignetteEnabled,
      directorPreset,
      includeIntroCard,
      introTitleText,
      includeOutroCard,
      outroCtaText,
      voiceoverVolume,
      bgmVolume,
      audioMix,
      watermarkPosition,
      watermarkOpacity,
      watermarkSizePercent,
      scriptRawText,
      captionStyle,
      voiceover?.name,
      bgm?.name,
    ],
  );

  // Debounced (~5s) Auto-Draft Recovery Snapshot into IndexedDB
  useEffect(() => {
    if (!hasMountedAutoSaveRef.current) {
      hasMountedAutoSaveRef.current = true;
      return;
    }
    // Wait until user interacts/dismisses pending recovery prompt before overwriting IDB draft
    if (!autoSaveAllowedRef.current && pendingAutoDraft) {
      return;
    }
    autoSaveAllowedRef.current = true;

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      void (async () => {
        const snapshot = await buildCurrentProjectPayload('__autosave_draft__', 'Auto-Saved Draft');
        const res = await saveAutoDraftSnapshot(snapshot);
        if (!res.ok && res.errorMessage) {
          setStorageNotice(res.errorMessage);
        } else {
          const usage = await estimateQuickReelLibraryStorage();
          setStorageUsage(usage);
        }
      })();
    }, 5000);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    pendingAutoDraft,
    buildCurrentProjectPayload,
    clips,
    scriptRawText,
    captionStyle,
    audioMix,
    voiceoverVolume,
    bgmVolume,
    watermarkPosition,
    watermarkOpacity,
    watermarkSizePercent,
    directorPreset,
    visualFilter,
    vignetteEnabled,
    aspectRatio,
    exportQualityPreset,
  ]);

  const applySavedProjectToState = useCallback(
    (proj: SavedReelProject, labelPrefix: string) => {
      revokeTrackedUrl(voiceoverUrlRef.current);
      revokeTrackedUrl(bgmUrlRef.current);
      revokeTrackedUrl(watermarkUrlRef.current);
      setVoiceover(null);
      setBgm(null);

      const hydrated = hydratePersistedClips(proj.clips);
      setClips(hydrated);
      setSelectedClipId(hydrated[0]?.id ?? null);
      setAspectRatio(proj.aspectRatio || '9:16');
      const presetValid = EXPORT_QUALITY_PRESETS.some((p) => p.id === proj.exportQualityPreset);
      const nextPreset = presetValid ? proj.exportQualityPreset : DEFAULT_EXPORT_QUALITY_PRESET;
      setExportQualityPreset(nextPreset);
      setResolution(getExportQualityPreset(nextPreset).resolution);
      setDefaultFramingMode(proj.defaultFramingMode || 'cover');
      setDefaultTransition(proj.defaultTransition || 'crossfade');
      setVisualFilter(proj.visualFilter || 'normal');
      setVignetteEnabled(Boolean(proj.vignetteEnabled));
      setDirectorPreset(proj.directorPreset || 'balanced_story');
      setIncludeIntroCard(Boolean(proj.includeIntroCard));
      setIntroTitleText(proj.introTitleText || '');
      setIncludeOutroCard(Boolean(proj.includeOutroCard));
      setOutroCtaText(proj.outroCtaText || 'Follow / Subscribe');
      setVoiceoverVolume(typeof proj.voiceoverVolume === 'number' ? proj.voiceoverVolume : 100);
      setBgmVolume(typeof proj.bgmVolume === 'number' ? proj.bgmVolume : 25);
      setAudioMix({ ...DEFAULT_AUDIO_MIX_CONFIG, ...(proj.audioMix || {}) });
      setWatermarkPosition(proj.watermarkPosition || 'bottom-right');
      setWatermarkOpacity(typeof proj.watermarkOpacity === 'number' ? proj.watermarkOpacity : 80);
      setWatermarkSizePercent(
        typeof proj.watermarkSizePercent === 'number' ? proj.watermarkSizePercent : 14,
      );
      if (proj.logoDataUrl) {
        setWatermark({
          name: proj.logoName || 'brand-logo.png',
          objectUrl: proj.logoDataUrl,
          position: proj.watermarkPosition || 'bottom-right',
          opacity: proj.watermarkOpacity ?? 80,
          sizePercent: proj.watermarkSizePercent ?? 14,
        });
      } else {
        setWatermark(null);
      }
      setScriptRawText(proj.scriptRawText || '');
      setCaptionStyle({ ...DEFAULT_CAPTION_STYLE, ...(proj.captionStyle || {}) });

      const restoration = summarizeRestoredProjectAssets({
        persistedClips: proj.clips,
        restoredCount: hydrated.length,
        voiceoverName: proj.voiceoverName,
        bgmName: proj.bgmName,
      });
      setTimelineStatusNote(
        `${labelPrefix} "${proj.title}" (${hydrated.length} clips restored).${restoration.noticeSuffix}`,
      );
    },
    [revokeTrackedUrl],
  );

  const handleRestoreAutoDraft = useCallback(() => {
    if (!pendingAutoDraft) return;
    applySavedProjectToState(pendingAutoDraft, 'Resumed draft');
    setPendingAutoDraft(null);
    autoSaveAllowedRef.current = true;
  }, [pendingAutoDraft, applySavedProjectToState]);

  const handleStartFresh = useCallback(async () => {
    setPendingAutoDraft(null);
    autoSaveAllowedRef.current = true;
    revokeTrackedUrl(voiceoverUrlRef.current);
    revokeTrackedUrl(bgmUrlRef.current);
    revokeTrackedUrl(watermarkUrlRef.current);
    setClips((prev) => {
      prev.forEach((c) => revokeTrackedUrl(c.objectUrl));
      return [];
    });
    setVoiceover(null);
    setBgm(null);
    setSelectedClipId(null);
    setScriptRawText('');
    setWatermark(null);
    setIncludeIntroCard(false);
    setIntroTitleText('');
    setIncludeOutroCard(false);
    setSelectedBrandPresetId('');
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY_V2);
    } catch {
      // ignore storage restrictions
    }
    await clearAutoDraftSnapshot();
    await refreshLibraryState();
    setTimelineStatusNote('Started a clean Quick Reel workspace.');
  }, [refreshLibraryState, revokeTrackedUrl]);

  const handleSaveProject = useCallback(
    async (title: string) => {
      const id = `qproj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload = await buildCurrentProjectPayload(id, title);
      const res = await saveReelProject(payload);
      if (!res.ok && res.errorMessage) {
        setStorageNotice(res.errorMessage);
      } else {
        setTimelineStatusNote(`Saved project "${payload.title}" to Local Library.`);
      }
      await refreshLibraryState();
    },
    [buildCurrentProjectPayload, refreshLibraryState],
  );

  const handleLoadProject = useCallback(
    (proj: SavedReelProject) => {
      autoSaveAllowedRef.current = true;
      setPendingAutoDraft(null);
      applySavedProjectToState(proj, 'Loaded project');
    },
    [applySavedProjectToState],
  );

  const handleDuplicateProject = useCallback(
    async (projectId: string) => {
      const res = await duplicateSavedProject(projectId);
      if (!res.ok && res.errorMessage) {
        setStorageNotice(res.errorMessage);
      } else if (res.data) {
        setTimelineStatusNote(`Duplicated "${res.data.title}" — ready to swap audio or clips.`);
      }
      await refreshLibraryState();
    },
    [refreshLibraryState],
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      await deleteSavedProject(projectId);
      await refreshLibraryState();
      setTimelineStatusNote('Removed project from Local Library.');
    },
    [refreshLibraryState],
  );

  const handleSaveBrandPreset = useCallback(
    async (name: string) => {
      const logoDataUrl = watermark?.objectUrl
        ? await readObjectUrlAsCompactDataUrl(watermark.objectUrl, 512)
        : undefined;
      const now = Date.now();
      const preset: SavedBrandPreset = {
        id: `qbrand_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || `Brand Kit ${brandPresets.length + 1}`,
        createdAt: now,
        updatedAt: now,
        logoDataUrl,
        logoName: watermark?.name,
        watermarkPosition,
        watermarkOpacity,
        watermarkSizePercent,
        captionStyle,
        visualFilter,
        vignetteEnabled,
        includeIntroCard,
        introTitleText,
        includeOutroCard,
        outroCtaText,
      };
      const res = await saveBrandPreset(preset);
      if (!res.ok && res.errorMessage) {
        setStorageNotice(res.errorMessage);
      } else {
        setSelectedBrandPresetId(res.data.id);
        setTimelineStatusNote(`Saved Brand Preset "${res.data.name}".`);
      }
      await refreshLibraryState();
    },
    [
      watermark,
      brandPresets.length,
      watermarkPosition,
      watermarkOpacity,
      watermarkSizePercent,
      captionStyle,
      visualFilter,
      vignetteEnabled,
      includeIntroCard,
      introTitleText,
      includeOutroCard,
      outroCtaText,
      refreshLibraryState,
    ],
  );

  const handleApplyBrandPreset = useCallback((preset: SavedBrandPreset) => {
    setSelectedBrandPresetId(preset.id);
    setWatermarkPosition(preset.watermarkPosition);
    setWatermarkOpacity(preset.watermarkOpacity);
    setWatermarkSizePercent(preset.watermarkSizePercent);
    setCaptionStyle({ ...DEFAULT_CAPTION_STYLE, ...preset.captionStyle });
    setVisualFilter(preset.visualFilter || 'normal');
    setVignetteEnabled(Boolean(preset.vignetteEnabled));
    setIncludeIntroCard(Boolean(preset.includeIntroCard));
    setIntroTitleText(preset.introTitleText || '');
    setIncludeOutroCard(Boolean(preset.includeOutroCard));
    setOutroCtaText(preset.outroCtaText || 'Follow / Subscribe');
    if (preset.logoDataUrl) {
      setWatermark({
        name: preset.logoName || `${preset.name}-logo.png`,
        objectUrl: preset.logoDataUrl,
        position: preset.watermarkPosition,
        opacity: preset.watermarkOpacity,
        sizePercent: preset.watermarkSizePercent,
      });
    }
    setTimelineStatusNote(`Applied Brand Preset "${preset.name}".`);
  }, []);

  const handleRenameBrandPreset = useCallback(
    async (id: string, nextName: string) => {
      const res = await renameBrandPreset(id, nextName);
      if (!res.ok && res.errorMessage) {
        setStorageNotice(res.errorMessage);
      } else if (res.data) {
        setTimelineStatusNote(`Renamed preset to "${res.data.name}".`);
      }
      await refreshLibraryState();
    },
    [refreshLibraryState],
  );

  const handleDeleteBrandPreset = useCallback(
    async (id: string) => {
      await deleteBrandPreset(id);
      setSelectedBrandPresetId((curr) => (curr === id ? '' : curr));
      await refreshLibraryState();
      setTimelineStatusNote('Deleted Brand Preset.');
    },
    [refreshLibraryState],
  );

  const handleSaveClipToLibrary = useCallback(
    async (clip: ReelMediaClip, customName?: string) => {
      const [sanitized] = sanitizeClipsForPersistence([clip]);
      let mediaDataUrl: string | undefined;
      if (clip.kind === 'image' && clip.objectUrl) {
        const compact = await readObjectUrlAsCompactDataUrl(clip.objectUrl, 640);
        if (compact && compact.length < 450_000) {
          mediaDataUrl = compact;
        }
      }
      const { id: _omittedId, ...clipTemplate } = sanitized;
      const now = Date.now();
      const category =
        clip.kind === 'json_scene'
          ? 'json_scene'
          : clip.kind === 'intro_card'
            ? 'intro_card'
            : clip.kind === 'outro_card'
              ? 'outro_card'
              : 'clip_template';

      const tpl: ReusableSceneTemplate = {
        id: `qtpl_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: (customName || '').trim() || clip.cardTitle || clip.name,
        category,
        createdAt: now,
        updatedAt: now,
        clipTemplate: {
          ...clipTemplate,
          mediaDataUrl,
        },
      };

      const res = await saveReusableScene(tpl);
      if (!res.ok && res.errorMessage) {
        setStorageNotice(res.errorMessage);
      } else {
        setTimelineStatusNote(`Saved "${tpl.name}" to Reusable Scenes Library.`);
      }
      await refreshLibraryState();
    },
    [refreshLibraryState],
  );

  const handleAddLibrarySceneToTimeline = useCallback((tpl: ReusableSceneTemplate) => {
    const hydrated = hydratePersistedClips([
      {
        id: `tpl_inst_${Date.now()}`,
        ...tpl.clipTemplate,
      },
    ]);
    if (hydrated.length === 0) {
      setTimelineStatusNote(`"${tpl.name}" media asset is unavailable — please re-upload source media.`);
      return;
    }
    const added = hydrated[0];
    setClips((prev) => [...prev, added]);
    setSelectedClipId(added.id);
    setTimelineStatusNote(`Added "${tpl.name}" from Library to timeline.`);
  }, []);

  const handleDeleteLibraryScene = useCallback(
    async (id: string) => {
      await deleteReusableScene(id);
      await refreshLibraryState();
      setTimelineStatusNote('Removed template from Library.');
    },
    [refreshLibraryState],
  );

  const handleClearUnusedCache = useCallback(async () => {
    const { freedBytes, summary } = await clearUnusedLibraryCache();
    setStorageUsage(summary);
    setStorageNotice(summary.noticeMessage || null);
    setTimelineStatusNote(
      freedBytes > 0
        ? `Cleared unused cache (~${formatStorageBytesLabel(freedBytes)} freed).`
        : 'Library cache is already clean.',
    );
  }, []);

  const createAiSignal = useCallback(() => {
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    return ctrl.signal;
  }, []);

  const handleAiAutoPlanReel = useCallback(async () => {
    const statusSnapshot = getAiDirectorStatus();
    setAiStatus(statusSnapshot);
    if (!statusSnapshot.ready) {
      setAiDirectorNotice(
        'Zero-API Mode active hai — optional AI Reel Plan ke liye API Keys tab mein free Gemini/Groq/OpenRouter key connect karein, ya niche Auto-Create Reel Timeline use karein.',
      );
      return;
    }

    setAiPlanningBusy(true);
    setAiDirectorNotice(null);
    const signal = createAiSignal();
    try {
      const res = await requestAiReelPlan({
        scriptText: scriptRawText,
        voiceoverDurationSec: voiceover?.durationSec ?? null,
        clips,
        keys: statusSnapshot.connectedKeys,
        signal,
      });
      if (!res.ok) {
        setAiDirectorNotice(res.errorMessage);
        return;
      }

      const { plan, providerLabel } = res;
      if (plan.hookTitle) {
        setIncludeIntroCard(true);
        setIntroTitleText(plan.hookTitle);
      }
      if (plan.outroCtaText) {
        setIncludeOutroCard(true);
        setOutroCtaText(plan.outroCtaText);
      }
      if (plan.clipSuggestions.length > 0 && clips.length > 0) {
        setClips((prev) => {
          const byIdx = new Map(plan.clipSuggestions.map((s) => [s.clipIndex, s]));
          return prev.map((c, idx) => {
            const match = byIdx.get(idx);
            if (!match) return c;
            return {
              ...c,
              motionPreset: match.motionPreset,
              caption: match.caption || c.caption,
            };
          });
        });
      }
      if (plan.captionLines.length > 0) {
        const targetSpan =
          voiceover && voiceover.durationSec > 0.5
            ? voiceover.durationSec
            : Math.max(6, totalDurationSec || plan.captionLines.length * 2.2);
        setScriptRawText(
          alignCaptionLinesToSrt(
            plan.captionLines,
            targetSpan,
            audioMix.voiceoverStartDelaySec,
          ),
        );
      }
      setAiDirectorNotice(
        `${providerLabel} ne Hook, Outro CTA, motion presets aur ${plan.captionLines.length} captions plan kiye.`,
      );
      setTimelineStatusNote(`Applied optional AI Reel Plan via ${providerLabel}.`);
    } finally {
      setAiPlanningBusy(false);
    }
  }, [
    createAiSignal,
    scriptRawText,
    voiceover,
    clips,
    totalDurationSec,
    audioMix.voiceoverStartDelaySec,
  ]);

  const handleAiGenerateCaptions = useCallback(async () => {
    const statusSnapshot = getAiDirectorStatus();
    setAiStatus(statusSnapshot);
    setAiCaptionBusy(true);
    setAiCaptionNotice(null);
    const signal = createAiSignal();
    try {
      const res = await requestAiCaptionsFromScript({
        scriptText: scriptRawText,
        voiceoverDurationSec: voiceover?.durationSec ?? null,
        voiceoverStartDelaySec: audioMix.voiceoverStartDelaySec,
        totalDurationSec,
        keys: statusSnapshot.connectedKeys,
        signal,
      });
      if (res.ok && res.srtOrLinesText.trim()) {
        setScriptRawText(res.srtOrLinesText);
      }
      if (res.noticeMessage) {
        setAiCaptionNotice(res.noticeMessage);
      }
    } finally {
      setAiCaptionBusy(false);
    }
  }, [
    createAiSignal,
    scriptRawText,
    voiceover?.durationSec,
    audioMix.voiceoverStartDelaySec,
    totalDurationSec,
  ]);

  const handleAiTranscribeAudioToSrt = useCallback(async () => {
    if (!voiceover?.objectUrl) {
      setAiCaptionNotice('Pehle Step 1 mein Voiceover audio file upload karein.');
      return;
    }
    const statusSnapshot = getAiDirectorStatus();
    setAiStatus(statusSnapshot);
    setAiCaptionBusy(true);
    setAiCaptionNotice(null);
    const signal = createAiSignal();
    try {
      const res = await requestAiAudioToSrt({
        audioObjectUrl: voiceover.objectUrl,
        audioName: voiceover.name,
        audioMimeType: voiceover.mimeType,
        voiceoverStartDelaySec: audioMix.voiceoverStartDelaySec,
        keys: statusSnapshot.connectedKeys,
        signal,
      });
      if (res.ok && res.srtOrLinesText.trim()) {
        setScriptRawText(res.srtOrLinesText);
      }
      if (res.noticeMessage) {
        setAiCaptionNotice(res.noticeMessage);
      }
    } finally {
      setAiCaptionBusy(false);
    }
  }, [createAiSignal, voiceover, audioMix.voiceoverStartDelaySec]);

  const handleAiGenerateHooks = useCallback(async () => {
    const statusSnapshot = getAiDirectorStatus();
    setAiStatus(statusSnapshot);
    if (!statusSnapshot.ready) {
      setAiHooksNotice(
        'Optional AI Hook & Title suggestions ke liye API Keys tab (#/keys) mein free Gemini/Groq/OpenRouter key add karein.',
      );
      return;
    }

    setAiHooksBusy(true);
    setAiHooksNotice(null);
    const signal = createAiSignal();
    try {
      const res = await requestAiHookSuggestions({
        scriptText: scriptRawText,
        introTitleText,
        clips,
        keys: statusSnapshot.connectedKeys,
        signal,
      });
      if (!res.ok) {
        setAiHooksNotice(res.errorMessage);
        return;
      }
      setAiHooksResult(res.data);
      setAiHooksNotice(`Generated via ${res.providerLabel} — ready to copy.`);
    } finally {
      setAiHooksBusy(false);
    }
  }, [createAiSignal, scriptRawText, introTitleText, clips]);

  return (
    <div className="min-w-0 space-y-4 text-zinc-100">
      {/* Clean Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-100 sm:text-2xl">
            Quick Reel Studio
          </h1>
          <p className="text-xs text-zinc-400 sm:text-sm">
            Zero API key · 60 FPS default, OmniFlow JSON scenes & offline Local Library
          </p>
        </div>
        {timelineStatusNote && (
          <p className="text-xs font-medium text-emerald-300">{timelineStatusNote}</p>
        )}
      </header>

      {/* Auto-Draft Recovery Banner */}
      {pendingAutoDraft && (
        <div
          role="region"
          aria-label="Auto-draft recovery"
          data-testid="auto-draft-recovery-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/45 bg-emerald-500/10 px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <History className="h-5 w-5 shrink-0 text-emerald-300" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-100">Resume last draft?</p>
              <p className="truncate text-xs text-emerald-200/80 tabular-nums">
                {(() => {
                  const stats = countRecoverablePersistedClips(pendingAutoDraft.clips);
                  return stats.sessionOnlyCount > 0
                    ? `${stats.recoverableCount} recoverable clips (${stats.sessionOnlyCount} session-only) · `
                    : `${stats.recoverableCount} clips saved · `;
                })()}
                {new Date(pendingAutoDraft.updatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreAutoDraft}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 touch-manipulation"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore</span>
            </button>
            <button
              type="button"
              onClick={() => void handleStartFresh()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 touch-manipulation"
            >
              <span>Start Fresh</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Brand Presets & Library Quick-Action Bar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-zinc-800/85 bg-zinc-900/75 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Palette className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Brand Presets:</span>
          </div>
          <select
            value={selectedBrandPresetId}
            onChange={(e) => {
              const found = brandPresets.find((b) => b.id === e.target.value);
              if (found) handleApplyBrandPreset(found);
            }}
            aria-label="Quick apply Brand Preset"
            className="min-h-[38px] min-w-[140px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none sm:w-[195px] sm:flex-none"
          >
            <option value="">
              {brandPresets.length > 0 ? 'Apply a Brand Kit...' : 'No saved brand kits yet'}
            </option>
            {brandPresets.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setLibraryTab('brands');
              setLibraryOpen(true);
            }}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap touch-manipulation"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Save Brand Kit</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              setLibraryTab('projects');
              setLibraryOpen((v) => (libraryTab === 'projects' ? !v : true));
            }}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>My Projects ({savedProjects.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLibraryTab('scenes');
              setLibraryOpen((v) => (libraryTab === 'scenes' ? !v : true));
            }}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-indigo-400/45 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-200 transition-colors hover:bg-indigo-500/25 whitespace-nowrap touch-manipulation"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Library ({reusableScenes.length})</span>
          </button>
        </div>
      </div>

      {/* Responsive 2-Column Desktop / Stacked Mobile Layout (min-w-0 prevents horizontal overflow) */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <AssetLibrarySection
            isOpen={libraryOpen}
            onToggleOpen={() => setLibraryOpen((v) => !v)}
            activeTab={libraryTab}
            onChangeTab={setLibraryTab}
            clips={clips}
            selectedClipId={selectedClipId}
            projects={savedProjects}
            brandPresets={brandPresets}
            reusableScenes={reusableScenes}
            storageUsage={storageUsage}
            storageNotice={storageNotice}
            onSaveProject={handleSaveProject}
            onLoadProject={handleLoadProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onSaveBrandPreset={handleSaveBrandPreset}
            onApplyBrandPreset={handleApplyBrandPreset}
            onRenameBrandPreset={handleRenameBrandPreset}
            onDeleteBrandPreset={handleDeleteBrandPreset}
            onSaveClipToLibrary={handleSaveClipToLibrary}
            onAddLibrarySceneToTimeline={handleAddLibrarySceneToTimeline}
            onDeleteLibraryScene={handleDeleteLibraryScene}
            onClearUnusedCache={handleClearUnusedCache}
          />
          <MediaUploadSection
            isOpen={mediaOpen}
            onToggleOpen={() => setMediaOpen((v) => !v)}
            clips={clips}
            totalDurationSec={totalDurationSec}
            onAddClips={handleAddClips}
            onImportJsonScene={handleImportJsonScene}
            onMoveClip={handleMoveClip}
            onRemoveClip={handleRemoveClip}
            voiceover={voiceover}
            voiceoverVolume={voiceoverVolume}
            onUploadVoiceover={handleUploadVoiceover}
            onClearVoiceover={handleClearVoiceover}
            onChangeVoiceoverVolume={setVoiceoverVolume}
            bgm={bgm}
            bgmVolume={bgmVolume}
            onUploadBgm={handleUploadBgm}
            onClearBgm={handleClearBgm}
            onChangeBgmVolume={setBgmVolume}
            audioMix={audioMix}
            onChangeAudioMix={(patch) =>
              setAudioMix((prev) => ({ ...prev, ...patch }))
            }
            onMatchReelToVoiceover={handleMatchReelToVoiceover}
            watermark={activeWatermark}
            watermarkPosition={watermarkPosition}
            watermarkOpacity={watermarkOpacity}
            watermarkSizePercent={watermarkSizePercent}
            onUploadWatermark={handleUploadWatermark}
            onClearWatermark={handleClearWatermark}
            onChangeWatermarkPosition={setWatermarkPosition}
            onChangeWatermarkOpacity={setWatermarkOpacity}
            onChangeWatermarkSizePercent={setWatermarkSizePercent}
          />

          <AutoDirectorCaptionsSection
            isOpen={directorOpen}
            onToggleOpen={() => setDirectorOpen((v) => !v)}
            aspectRatio={aspectRatio}
            resolution={resolution}
            onChangeAspectRatio={setAspectRatio}
            onChangeResolution={handleChangeResolution}
            defaultFramingMode={defaultFramingMode}
            onChangeDefaultFramingMode={handleChangeDefaultFramingMode}
            defaultTransition={defaultTransition}
            onChangeDefaultTransition={handleChangeDefaultTransition}
            clips={clips}
            voiceoverDurationSec={voiceover?.durationSec ?? null}
            hasVoiceover={Boolean(voiceover)}
            voiceoverStartDelaySec={audioMix.voiceoverStartDelaySec}
            totalDurationSec={totalDurationSec}
            directorPreset={directorPreset}
            onChangeDirectorPreset={setDirectorPreset}
            includeIntroCard={includeIntroCard}
            onToggleIntroCard={setIncludeIntroCard}
            introTitleText={introTitleText}
            onChangeIntroTitleText={setIntroTitleText}
            includeOutroCard={includeOutroCard}
            onToggleOutroCard={setIncludeOutroCard}
            outroCtaText={outroCtaText}
            onChangeOutroCtaText={setOutroCtaText}
            onAutoCreateTimeline={handleAutoCreateTimeline}
            onUpdateClip={handleUpdateClip}
            scriptRawText={scriptRawText}
            onChangeScriptRawText={setScriptRawText}
            onUploadSrtFile={handleUploadSrtFile}
            parsedCues={parsedCues}
            captionModeDetected={modeDetected}
            captionStyle={captionStyle}
            onChangeCaptionStyle={(patch) =>
              setCaptionStyle((prev) => ({ ...prev, ...patch }))
            }
            onApplyCaptionPreset={handleApplyCaptionPreset}
            onUpdateCaptionCue={handleUpdateCaptionCue}
            aiStatus={aiStatus}
            aiPlanningBusy={aiPlanningBusy}
            aiDirectorNotice={aiDirectorNotice}
            onAiAutoPlanReel={() => void handleAiAutoPlanReel()}
            aiCaptionBusy={aiCaptionBusy}
            aiCaptionNotice={aiCaptionNotice}
            onAiGenerateCaptions={() => void handleAiGenerateCaptions()}
            onAiTranscribeAudioToSrt={() => void handleAiTranscribeAudioToSrt()}
          />
        </div>

        <div className="min-w-0 lg:sticky lg:top-4 lg:col-span-5">
          <PreviewExportSection
            isOpen={previewOpen}
            onToggleOpen={() => setPreviewOpen((v) => !v)}
            aspectRatio={aspectRatio}
            resolution={resolution}
            exportQualityPreset={exportQualityPreset}
            onChangeExportQualityPreset={handleChangeExportQualityPreset}
            clips={clips}
            segments={segments}
            totalDurationSec={totalDurationSec}
            voiceover={voiceover}
            voiceoverVolume={voiceoverVolume}
            bgm={bgm}
            bgmVolume={bgmVolume}
            audioMix={audioMix}
            watermark={activeWatermark}
            captionCues={parsedCues}
            captionStyle={captionStyle}
            visualFilter={visualFilter}
            onChangeVisualFilter={setVisualFilter}
            vignetteEnabled={vignetteEnabled}
            onToggleVignette={setVignetteEnabled}
            showSafeZoneOverlay={showSafeZoneOverlay}
            onToggleSafeZoneOverlay={setShowSafeZoneOverlay}
            selectedClipId={selectedClipId}
            onSelectClip={setSelectedClipId}
            onUpdateClip={handleUpdateClip}
            onMoveClip={handleMoveClip}
            onDuplicateClip={handleDuplicateClip}
            onRemoveClip={handleRemoveClip}
            onSaveClipToLibrary={(clip) => {
              setLibraryTab('scenes');
              setLibraryOpen(true);
              void handleSaveClipToLibrary(clip);
            }}
            aiStatus={aiStatus}
            aiHooksBusy={aiHooksBusy}
            aiHooksResult={aiHooksResult}
            aiHooksNotice={aiHooksNotice}
            onAiGenerateHooks={() => void handleAiGenerateHooks()}
          />
        </div>
      </div>
    </div>
  );
};
