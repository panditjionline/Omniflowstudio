import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Music,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateImageWithFallback,
  IMAGE_ENGINE_OPTIONS,
  isCloudflareConfigured,
  renderProceduralStudioBackdropBlob,
} from '../../services/imageService';
import { generateVideoStoryboardWithFallback } from '../../services/llmClient';
import { trackEvent } from '../../services/analytics';
import {
  CAPTION_ANIMATION_OPTIONS,
  decodeAudioDurationSec,
  DEFAULT_REEL_VFX,
  DEFAULT_VIDEO_FPS,
  drawCompositeTimelineFrame,
  isWebCodecsMp4Supported,
  KEN_BURNS_OPTIONS,
  LoadedSceneAsset,
  MAX_REEL_SCENES,
  MAX_TOTAL_VIDEO_DURATION_SEC,
  preloadSceneAssets,
  releaseLoadedSceneAssets,
  RenderMp4Result,
  renderStoryboardToMp4,
  SCENE_TRANSITION_OPTIONS,
  VIDEO_ASPECT_DIMENSIONS,
  VIDEO_GRADIENTS,
} from '../../services/mp4Renderer';
import {
  loadMediaEnginePrefs,
  saveMediaEnginePrefs,
} from '../../services/storage';
import { generateAiVideoClip, VIDEO_PROVIDER_PRESETS } from '../../services/videoApiClient';
import { SelectableModelOption } from '../../services/modelRouter';
import {
  ApiKeyEntry,
  CaptionAnimationStyle,
  CloudflareConfig,
  ImageGenerationEngine,
  KeyHealthStatus,
  ReelVfxOptions,
  SceneTransitionEffect,
  StickyModelLock,
  VideoApiKeyEntry,
  VideoAspectRatio,
  VideoScene,
  VideoTransition,
} from '../../types/studio';
import { StickyModelLockBar } from '../StickyModelLockBar';
import { SavedCustomCharacterSelector } from './SavedCustomCharacterSelector';

const CLOUDFLARE_IMAGE_ONLY_MODELS = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/stabilityai/stable-diffusion-xl-base-1.0',
];

function normalizeVisualEngine(engine: ImageGenerationEngine): ImageGenerationEngine {
  if (engine === 'cloudflare' || engine === 'huggingface' || engine === 'pollinations') {
    return engine;
  }
  return 'auto';
}

export interface IncomingReelImage {
  id: string;
  imageUrl: string;
  title: string;
  prompt: string;
}

interface VideoStudioMp4Props {
  apiKeys: ApiKeyEntry[];
  videoApiKeys: VideoApiKeyEntry[];
  cloudflareConfig?: CloudflareConfig;
  lockedImageModel?: StickyModelLock | null;
  onLockImageModel?: (option: SelectableModelOption) => void;
  onUnlockImageModel?: () => void;
  onSwitchKeyModel?: (keyId: string, model: string) => void;
  onChangeCloudflareModel?: (model: string) => void;
  onRecordCloudflareUsage?: () => void;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  sharedAudioBlob: Blob | null;
  sharedAudioLabel: string | null;
  onClearSharedAudio: () => void;
  incomingReelImages?: IncomingReelImage[];
  onConsumeIncomingReelImages?: () => void;
  onNavigateKeys: () => void;
}

const STARTER_SCENES: VideoScene[] = [
  {
    id: 'starter_scene_1',
    title: 'OmniFlow Reel Studio',
    subtitle: 'अपने मोबाइल ब्राउज़र से सीधा एनिमेटेड Reel बनाएं',
    durationSec: 4,
    transition: 'zoom_in',
    gradientId: 'emerald',
    imagePrompt: 'Futuristic minimal dark creator studio workspace with soft emerald ambient light, 8k cinematic',
    mediaKind: 'gradient',
  },
  {
    id: 'starter_scene_2',
    title: 'Ken Burns + Voiceover',
    subtitle: 'Zoom, Pan, Pulse और Hindi/English Subtitles एक ही जगह',
    durationSec: 4,
    transition: 'pan_left',
    gradientId: 'indigo',
    imagePrompt: 'Sleek smartphone displaying holographic audio waveforms and video editing timeline, dark studio lighting',
    mediaKind: 'gradient',
  },
  {
    id: 'starter_scene_3',
    title: '100% Free Browser Export',
    subtitle: 'Zero Paid Video API · HTML5 Canvas + MediaRecorder',
    durationSec: 4,
    transition: 'pulse',
    gradientId: 'slate',
    imagePrompt: 'Abstract glowing emerald light streaks in dark obsidian space, crisp minimal cinematic look',
    mediaKind: 'gradient',
  },
];

const ASPECT_OPTIONS: Array<{ id: VideoAspectRatio; label: string; size: string }> = [
  { id: '9:16', label: '9:16 Reels', size: '720×1280' },
  { id: '16:9', label: '16:9 YouTube', size: '1280×720' },
  { id: '1:1', label: '1:1 Square', size: '720×720' },
];

export function VideoStudioMp4({
  apiKeys,
  videoApiKeys,
  cloudflareConfig,
  lockedImageModel = null,
  onLockImageModel,
  onUnlockImageModel,
  onSwitchKeyModel,
  onChangeCloudflareModel,
  onRecordCloudflareUsage,
  onKeyHealthUpdate,
  sharedAudioBlob,
  sharedAudioLabel,
  onClearSharedAudio,
  incomingReelImages = [],
  onConsumeIncomingReelImages,
  onNavigateKeys,
}: VideoStudioMp4Props) {
  const [aspect, setAspect] = useState<VideoAspectRatio>('9:16');
  const [scenes, setScenes] = useState<VideoScene[]>(STARTER_SCENES);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(STARTER_SCENES[0].id);

  // AI Storyboard Generator state
  const [storyTopic, setStoryTopic] = useState('');
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);

  // Audio track state + Auto-detected Voiceover Duration
  const [uploadedAudioBlob, setUploadedAudioBlob] = useState<Blob | null>(null);
  const [uploadedAudioName, setUploadedAudioName] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null);
  const [includeAmbientBed, setIncludeAmbientBed] = useState(true);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const lastAutoSyncedBlobRef = useRef<Blob | null>(null);

  // 60fps Captions, Scene Transitions & Cinematic VFX state
  const [captionStyle, setCaptionStyle] = useState<CaptionAnimationStyle>('word_pop');
  const [sceneTransition, setSceneTransition] = useState<SceneTransitionEffect>('crossfade');
  const [vfx, setVfx] = useState<ReelVfxOptions>(DEFAULT_REEL_VFX);
  const [exportFps, setExportFps] = useState<60 | 30>(DEFAULT_VIDEO_FPS);

  // Mobile collapsible accordions (keep canvas front-and-center)
  const [openStoryPanel, setOpenStoryPanel] = useState(false);
  const [openVfxPanel, setOpenVfxPanel] = useState(true);

  // Export engine mode: Canvas + MediaRecorder (synced audio) default, optional Fast WebCodecs .mp4
  const [exportEngineMode, setExportEngineMode] = useState<'mediarecorder' | 'webcodecs'>(
    'mediarecorder',
  );

  // BYOK Generative Video API & Strict Image-Only Visual Engine state
  const [selectedVideoKeyId, setSelectedVideoKeyId] = useState<string>(
    () => videoApiKeys[0]?.id || '',
  );
  const [visualEngine, setVisualEngine] = useState<ImageGenerationEngine>(() =>
    normalizeVisualEngine(loadMediaEnginePrefs().videoImageEngine),
  );
  const [hdPromptEnhance, setHdPromptEnhance] = useState(true);
  const [generatingClipForScene, setGeneratingClipForScene] = useState<string | null>(null);
  const [fetchingImageForScene, setFetchingImageForScene] = useState<string | null>(null);
  const [batchVisualProgress, setBatchVisualProgress] = useState<string | null>(null);
  const [visualTelemetry, setVisualTelemetry] = useState<string | null>(null);
  const batchVisualAbortRef = useRef<AbortController | null>(null);
  const cloudflareReady = useMemo(
    () => isCloudflareConfigured(cloudflareConfig),
    [cloudflareConfig],
  );

  // Live 60fps Canvas Preview playback state
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const loadedAssetsRef = useRef<Map<string, LoadedSceneAsset>>(new Map());

  // Render Video state
  const [isRendering, setIsRendering] = useState(false);
  const [renderFrame, setRenderFrame] = useState(0);
  const [renderTotalFrames, setRenderTotalFrames] = useState(0);
  const [renderPhase, setRenderPhase] = useState('');
  const [renderedResult, setRenderedResult] = useState<RenderMp4Result | null>(null);
  const [renderedUrl, setRenderedUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const renderAbortRef = useRef<AbortController | null>(null);
  const sceneFileInputRef = useRef<HTMLInputElement>(null);
  const batchImagesInputRef = useRef<HTMLInputElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);

  const webCodecsReady = useMemo(() => isWebCodecsMp4Supported(), []);
  const dims = VIDEO_ASPECT_DIMENSIONS[aspect];
  const totalDurationSec = useMemo(
    () => Number(scenes.reduce((sum, s) => sum + Math.max(0.5, s.durationSec), 0).toFixed(1)),
    [scenes],
  );
  const activeScene = scenes.find((s) => s.id === selectedSceneId) || scenes[0];

  // Absorb images sent from Image Generator ("Add to Reel Scene") cleanly up to MAX_REEL_SCENES (6)
  useEffect(() => {
    if (!incomingReelImages || incomingReelImages.length === 0) return;
    const motions: VideoTransition[] = ['zoom_in', 'pan_left', 'zoom_out', 'pan_right', 'pulse'];
    setScenes((prev) => {
      const hasOnlyStarterGradients = prev.every(
        (s) => s.id.startsWith('starter_scene_') && s.mediaKind === 'gradient',
      );
      const base = hasOnlyStarterGradients ? [] : [...prev];
      const available = Math.max(0, MAX_REEL_SCENES - base.length);
      const toAdd = incomingReelImages.slice(0, available);
      const added: VideoScene[] = toAdd.map((item, idx) => ({
        id: `scene_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        title: item.title || `Scene ${base.length + idx + 1}`,
        subtitle: '',
        durationSec: 4,
        transition: motions[(base.length + idx) % motions.length],
        gradientId: 'emerald',
        imagePrompt: item.prompt,
        mediaKind: 'image',
        mediaUrl: item.imageUrl,
      }));
      const next = [...base, ...added];
      if (added.length > 0) {
        setSelectedSceneId(added[added.length - 1].id);
      }
      return next.length > 0 ? next : prev;
    });
    setNotice({
      ok: true,
      text: `Added ${incomingReelImages.length} generated image(s) to Reel Timeline (max ${MAX_REEL_SCENES} scenes).`,
    });
    onConsumeIncomingReelImages?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingReelImages]);

  useEffect(() => {
    if (videoApiKeys.length > 0 && !videoApiKeys.some((k) => k.id === selectedVideoKeyId)) {
      setSelectedVideoKeyId(videoApiKeys[0].id);
    }
  }, [videoApiKeys, selectedVideoKeyId]);

  // Preload media assets whenever scenes change for smooth live canvas preview
  useEffect(() => {
    let cancelled = false;
    void preloadSceneAssets(scenes).then((map) => {
      if (cancelled) {
        releaseLoadedSceneAssets(map);
        return;
      }
      const previous = loadedAssetsRef.current;
      loadedAssetsRef.current = map;
      releaseLoadedSceneAssets(previous);
      drawPreviewAt(previewTimeSec);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes, aspect]);

  useEffect(() => {
    return () => {
      releaseLoadedSceneAssets(loadedAssetsRef.current);
    };
  }, []);

  const drawPreviewAt = (tSec: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas || scenes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { scene, localSec } = drawCompositeTimelineFrame(
      ctx,
      scenes,
      loadedAssetsRef.current,
      dims.width,
      dims.height,
      tSec,
      { captionStyle, sceneTransition, vfx },
    );
    const asset = loadedAssetsRef.current.get(scene.id);
    if (asset?.video && asset.video.readyState >= 2) {
      const dur = Number.isFinite(asset.video.duration) && asset.video.duration > 0 ? asset.video.duration : 10;
      const target = localSec % dur;
      if (Math.abs(asset.video.currentTime - target) > 0.15) {
        asset.video.currentTime = target;
      }
    }
  };

  const previewTimeRef = useRef(0);

  // Redraw preview when scenes, captions, transitions, VFX, or scrubber changes
  useEffect(() => {
    previewTimeRef.current = previewTimeSec;
    drawPreviewAt(previewTimeSec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewTimeSec, scenes, aspect, captionStyle, sceneTransition, vfx]);

  // Smooth 60fps Live Canvas Preview animation loop (full display refresh rate, zero React stutter)
  useEffect(() => {
    if (!isPreviewPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSyncTs = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      let nextTime = previewTimeRef.current + dt;
      if (nextTime >= totalDurationSec) {
        nextTime = 0;
        const audioEl = previewAudioRef.current;
        if (audioEl) {
          try {
            audioEl.currentTime = 0;
          } catch {
            // ignore seek error
          }
        }
      }
      previewTimeRef.current = nextTime;
      drawPreviewAt(nextTime);

      if (now - lastUiSyncTs >= 100) {
        lastUiSyncTs = now;
        setPreviewTimeSec(nextTime);
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreviewPlaying, totalDurationSec, scenes, aspect, captionStyle, sceneTransition, vfx]);

  useEffect(() => {
    return () => {
      if (renderedUrl) URL.revokeObjectURL(renderedUrl);
    };
  }, [renderedUrl]);

  const updateScene = (id: string, patch: Partial<VideoScene>) => {
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleAddScene = () => {
    if (scenes.length >= MAX_REEL_SCENES) {
      setNotice({
        ok: false,
        text: `Reel Builder supports up to ${MAX_REEL_SCENES} scenes for smooth mobile rendering.`,
      });
      return;
    }
    if (totalDurationSec + 4 > MAX_TOTAL_VIDEO_DURATION_SEC) {
      setNotice({
        ok: false,
        text: `Mobile safety cap: total video length cannot exceed ${MAX_TOTAL_VIDEO_DURATION_SEC}s.`,
      });
      return;
    }
    const motions: VideoTransition[] = ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'pulse'];
    const next: VideoScene = {
      id: `scene_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `Scene ${scenes.length + 1}`,
      subtitle: 'Add your Hindi or English subtitle here',
      durationSec: 4,
      transition: motions[scenes.length % motions.length],
      gradientId: 'emerald',
      imagePrompt: 'Minimal modern creative studio lighting, crisp depth of field',
      mediaKind: 'gradient',
    };
    setScenes((prev) => [...prev, next]);
    setSelectedSceneId(next.id);
  };

  const handleBatchUploadImages = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const motions: VideoTransition[] = ['zoom_in', 'pan_left', 'zoom_out', 'pan_right', 'pulse'];
    const hasOnlyStarterGradients = scenes.every(
      (s) => s.id.startsWith('starter_scene_') && s.mediaKind === 'gradient',
    );
    const base = hasOnlyStarterGradients ? [] : [...scenes];
    const remainingSlots = Math.max(0, MAX_REEL_SCENES - base.length);
    if (remainingSlots === 0) {
      setNotice({
        ok: false,
        text: `Timeline already has ${MAX_REEL_SCENES} scenes. Remove a scene to add new images.`,
      });
      e.target.value = '';
      return;
    }

    const picked = files.slice(0, remainingSlots);
    const added: VideoScene[] = picked.map((file, idx) => ({
      id: `scene_upload_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      title: file.name.replace(/\.[^.]+$/, '').slice(0, 36),
      subtitle: '',
      durationSec: 4,
      transition: motions[(base.length + idx) % motions.length],
      gradientId: 'obsidian',
      imagePrompt: '',
      mediaKind: 'image',
      mediaUrl: URL.createObjectURL(file),
    }));

    const nextScenes = [...base, ...added];
    setScenes(nextScenes);
    setSelectedSceneId(added[0].id);
    setPreviewTimeSec(0);
    setNotice({
      ok: true,
      text: `Added ${added.length} photo scene(s) with smooth Ken Burns animations (${nextScenes.length}/${MAX_REEL_SCENES}).`,
    });
    e.target.value = '';
  };

  const handleMoveScene = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setScenes(copy);
  };

  const handleDeleteScene = (id: string) => {
    if (scenes.length <= 1) return;
    const next = scenes.filter((s) => s.id !== id);
    setScenes(next);
    if (selectedSceneId === id) setSelectedSceneId(next[0].id);
  };

  const handleGenerateStoryboard = async () => {
    const prompt = storyTopic.trim();
    if (!prompt || isGeneratingStory) return;
    setIsGeneratingStory(true);
    setNotice(null);
    try {
      const res = await generateVideoStoryboardWithFallback(prompt, apiKeys, onKeyHealthUpdate);
      setScenes(res.scenes);
      setSelectedSceneId(res.scenes[0].id);
      setPreviewTimeSec(0);
      setNotice({
        ok: true,
        text: `Generated ${res.scenes.length} storyboard scenes via ${res.usedLabel} (${res.latencyMs}ms).`,
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not generate AI storyboard.',
      });
    } finally {
      setIsGeneratingStory(false);
    }
  };

  const handleChangeVisualEngine = (next: ImageGenerationEngine) => {
    const clean = normalizeVisualEngine(next);
    setVisualEngine(clean);
    saveMediaEnginePrefs({ videoImageEngine: clean });
  };

  const handleFetchSceneAiImage = async (scene: VideoScene) => {
    const prompt = (scene.imagePrompt || `${scene.title}. ${scene.subtitle}`).trim();
    if (!prompt) return;
    setFetchingImageForScene(scene.id);
    setNotice(null);
    setVisualTelemetry(`Generating scene visual for "${scene.title}"...`);
    try {
      const result = await generateImageWithFallback({
        prompt,
        width: dims.width,
        height: dims.height,
        aspect,
        engine: visualEngine,
        apiKeys,
        videoApiKeys,
        cloudflareConfig,
        enhancePrompt: hdPromptEnhance,
        onStatus: (ev) => setVisualTelemetry(`${ev.engine}: ${ev.message}`),
        onKeyHealthUpdate,
      });
      if (scene.mediaUrl && scene.mediaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(scene.mediaUrl);
      }
      if (result.engineUsed === 'cloudflare') {
        onRecordCloudflareUsage?.();
      }
      URL.revokeObjectURL(result.objectUrl);
      updateScene(scene.id, { mediaKind: 'image', mediaUrl: result.dataUrl });
      setVisualTelemetry(`${result.providerLabel} · ${result.modelUsed}`);
      setNotice({
        ok: true,
        text:
          result.fallbackNote ||
          `Generated visual for "${scene.title}" via ${result.providerLabel}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scene AI image generation failed.';
      setVisualTelemetry(`Error: ${msg}`);
      setNotice({
        ok: false,
        text: `Could not generate scene visual (${msg}). Try uploading a photo or using Gradient.`,
      });
    } finally {
      setFetchingImageForScene(null);
    }
  };

  const handleGenerateAllSceneVisuals = async () => {
    if (batchVisualProgress || scenes.length === 0) return;
    const controller = new AbortController();
    batchVisualAbortRef.current = controller;
    setNotice(null);

    const snapshot = [...scenes];
    let cfHits = 0;
    let hfHits = 0;
    let pollinationsHits = 0;
    let proceduralHits = 0;

    const blobToDataUri = (b: Blob) =>
      new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onloadend = () =>
          typeof r.result === 'string' ? resolve(r.result) : reject(new Error('DataURL failed'));
        r.onerror = () => reject(new Error('FileReader failed'));
        r.readAsDataURL(b);
      });

    try {
      for (let i = 0; i < snapshot.length; i++) {
        if (controller.signal.aborted) break;
        const scene = snapshot[i];
        const stepTag = `${i + 1}/${snapshot.length}`;
        setFetchingImageForScene(scene.id);
        setBatchVisualProgress(stepTag);
        setVisualTelemetry(`Generating visual ${stepTag}: "${scene.title || `Scene ${i + 1}`}"...`);

        const basePrompt = (scene.imagePrompt || `${scene.title}. ${scene.subtitle}`).trim();
        const distinctPrompt =
          basePrompt || `Cinematic studio visual backdrop scene ${i + 1}, dramatic lighting`;

        try {
          const result = await generateImageWithFallback({
            prompt: distinctPrompt,
            width: dims.width,
            height: dims.height,
            aspect,
            engine: visualEngine,
            apiKeys,
            videoApiKeys,
            cloudflareConfig,
            enhancePrompt: hdPromptEnhance,
            variantIndex: i,
            onStatus: (ev) => setVisualTelemetry(`[${stepTag}] ${ev.engine}: ${ev.message}`),
            onKeyHealthUpdate,
            signal: controller.signal,
          });
          if (scene.mediaUrl && scene.mediaUrl.startsWith('blob:')) {
            URL.revokeObjectURL(scene.mediaUrl);
          }
          if (result.objectUrl.startsWith('blob:')) {
            URL.revokeObjectURL(result.objectUrl);
          }
          updateScene(scene.id, { mediaKind: 'image', mediaUrl: result.dataUrl });
          if (result.engineUsed === 'cloudflare') {
            cfHits += 1;
            onRecordCloudflareUsage?.();
          } else if (result.engineUsed === 'huggingface') {
            hfHits += 1;
          } else if (result.modelUsed.startsWith('procedural-')) {
            proceduralHits += 1;
          } else {
            pollinationsHits += 1;
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') break;
          // Guaranteed per-scene high-res Procedural Studio Backdrop so NO scene is left on flat gradient
          try {
            const proc = await renderProceduralStudioBackdropBlob(
              distinctPrompt,
              dims.width,
              dims.height,
              i,
            );
            const dataUrl = await blobToDataUri(proc.blob);
            if (scene.mediaUrl && scene.mediaUrl.startsWith('blob:')) {
              URL.revokeObjectURL(scene.mediaUrl);
            }
            updateScene(scene.id, { mediaKind: 'image', mediaUrl: dataUrl });
            proceduralHits += 1;
            setVisualTelemetry(`[${stepTag}] Studio Backdrop (${proc.themeLabel})`);
          } catch {
            // ignore unrecoverable canvas error
          }
        }
      }

      if (!controller.signal.aborted) {
        const breakdown: string[] = [];
        if (cfHits > 0) breakdown.push(`${cfHits} Cloudflare`);
        if (hfHits > 0) breakdown.push(`${hfHits} Hugging Face`);
        if (pollinationsHits > 0) breakdown.push(`${pollinationsHits} Pollinations`);
        if (proceduralHits > 0) breakdown.push(`${proceduralHits} Studio Backdrops`);

        const totalAssigned = cfHits + hfHits + pollinationsHits + proceduralHits;
        setVisualTelemetry(`All ${totalAssigned}/${snapshot.length} scene visuals assigned.`);
        setNotice({
          ok: totalAssigned > 0,
          text: `Assigned distinct visuals to ${totalAssigned}/${snapshot.length} scenes (${breakdown.join(', ')}).`,
        });
      }
    } finally {
      setFetchingImageForScene(null);
      setBatchVisualProgress(null);
      batchVisualAbortRef.current = null;
    }
  };

  const handleUploadSceneMedia = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeScene) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setNotice({ ok: false, text: 'Please pick an image (PNG/JPG/WebP) or video (MP4/WebM) file.' });
      e.target.value = '';
      return;
    }
    const url = URL.createObjectURL(file);
    updateScene(activeScene.id, {
      mediaKind: isVideo ? 'video' : 'image',
      mediaUrl: url,
    });
    setNotice({ ok: true, text: `Attached ${file.name} to "${activeScene.title}".` });
    e.target.value = '';
  };

  const handleGenerateByokVideoClip = async (scene: VideoScene) => {
    const selectedKey = videoApiKeys.find((k) => k.id === selectedVideoKeyId) || videoApiKeys[0];
    if (!selectedKey) {
      setNotice({
        ok: false,
        text: 'Add a BYOK Video API key (Veo, Fal.ai, Hugging Face, or Custom) in the API Keys tab first.',
      });
      return;
    }
    const prompt = (scene.imagePrompt || `${scene.title}. ${scene.subtitle}`).trim();
    setGeneratingClipForScene(scene.id);
    setNotice({ ok: true, text: `Submitting optional clip to ${selectedKey.label}...` });
    try {
      const clip = await generateAiVideoClip(selectedKey, prompt, aspect, (status) => {
        setNotice({ ok: true, text: status });
      });
      updateScene(scene.id, { mediaKind: 'video', mediaUrl: clip.objectUrl });
      setNotice({
        ok: true,
        text: `Generated real AI video clip via ${clip.providerLabel} for "${scene.title}".`,
      });
    } catch (err) {
      const clipErr = err instanceof Error ? err.message : 'BYOK clip request failed';

      // Strictly optional BYOK clips: immediately fall back to loaded/generated slide image with smooth Ken Burns zoom/pan
      if (scene.mediaKind === 'image' && scene.mediaUrl) {
        updateScene(scene.id, { transition: 'zoom' });
        setNotice({
          ok: true,
          text: `${selectedKey.label} unavailable (${clipErr.slice(0, 90)}) — kept slide image with Ken Burns zoom/pan.`,
        });
      } else {
        setNotice({
          ok: true,
          text: `${selectedKey.label} unavailable — loading crisp slide image with Ken Burns motion...`,
        });
        try {
          const fallbackImg = await generateImageWithFallback({
            prompt,
            width: dims.width,
            height: dims.height,
            aspect,
            engine: visualEngine === 'pollinations' ? 'pollinations' : 'auto',
            apiKeys,
            videoApiKeys,
            cloudflareConfig,
            enhancePrompt: hdPromptEnhance,
            onKeyHealthUpdate,
          });
          URL.revokeObjectURL(fallbackImg.objectUrl);
          updateScene(scene.id, {
            mediaKind: 'image',
            mediaUrl: fallbackImg.dataUrl,
            transition: 'zoom',
          });
          setNotice({
            ok: true,
            text: `${selectedKey.label} failed — auto-switched to ${fallbackImg.providerLabel} with smooth Ken Burns zoom/pan.`,
          });
        } catch {
          updateScene(scene.id, { mediaKind: 'gradient', mediaUrl: undefined, transition: 'zoom' });
          setNotice({
            ok: true,
            text: `${selectedKey.label} & image networks unavailable — animated cinematic procedural backdrop active (zero blank frames).`,
          });
        }
      }
    } finally {
      setGeneratingClipForScene(null);
    }
  };

  const syncScenesToAudioDuration = (
    durationSec: number,
    label?: string | null,
    mode: 'even' | 'proportional' = 'even',
  ) => {
    const clampedTotal = Math.max(1.5, Math.min(MAX_TOTAL_VIDEO_DURATION_SEC, durationSec));
    setScenes((prev) => {
      if (prev.length === 0) return prev;
      if (mode === 'proportional') {
        const weights = prev.map((s) => {
          const textLen = `${s.title} ${s.subtitle}`.trim().length;
          return Math.max(12, textLen);
        });
        const totalWeight = weights.reduce((a, b) => a + b, 0);
        let allocated = 0;
        return prev.map((s, idx) => {
          if (idx === prev.length - 1) {
            const rem = Math.max(1, Math.round((clampedTotal - allocated) * 10) / 10);
            return { ...s, durationSec: rem };
          }
          const share = Math.max(
            1,
            Math.round(((weights[idx] / totalWeight) * clampedTotal) * 10) / 10,
          );
          allocated += share;
          return { ...s, durationSec: share };
        });
      }
      const perScene = Math.max(1, Math.round((clampedTotal / prev.length) * 10) / 10);
      return prev.map((s) => ({ ...s, durationSec: perScene }));
    });
    setPreviewTimeSec(0);
    setNotice({
      ok: true,
      text: `Synced ${scenes.length} scene(s) ${mode === 'proportional' ? 'proportionally by caption length' : 'evenly'} to ${clampedTotal.toFixed(1)}s audio${label ? ` (${label})` : ''}.`,
    });
  };

  const handleManualSyncScenesToAudio = async (mode: 'even' | 'proportional') => {
    if (!activeAudioBlob) {
      setNotice({
        ok: false,
        text: 'Upload an audio file or send a voiceover from the Voice & Audio tab first.',
      });
      return;
    }
    let dur = audioDurationSec;
    if (!dur) {
      dur = await decodeAudioDurationSec(activeAudioBlob);
      if (dur) setAudioDurationSec(dur);
    }
    if (!dur || !Number.isFinite(dur)) {
      setNotice({
        ok: false,
        text: 'Could not read audio duration from this file. Try a standard .mp3 or .wav clip.',
      });
      return;
    }
    syncScenesToAudioDuration(dur, activeAudioLabel, mode);
  };

  const handleUploadAudioTrack = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedAudioBlob(file);
    setUploadedAudioName(file.name);
    setNotice({ ok: true, text: `Audio track ready: ${file.name}` });
    e.target.value = '';
  };

  const activeAudioBlob = uploadedAudioBlob || sharedAudioBlob;
  const activeAudioLabel = uploadedAudioName || sharedAudioLabel;

  // Keep preview <audio> URL in sync AND auto-decode duration to distribute scene timings cleanly
  useEffect(() => {
    if (!activeAudioBlob) {
      setAudioDurationSec(null);
      setPreviewAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    let cancelled = false;
    const url = URL.createObjectURL(activeAudioBlob);
    setPreviewAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });

    void decodeAudioDurationSec(activeAudioBlob).then((dur) => {
      if (cancelled || !dur) return;
      setAudioDurationSec(dur);
      if (lastAutoSyncedBlobRef.current !== activeAudioBlob) {
        lastAutoSyncedBlobRef.current = activeAudioBlob;
        syncScenesToAudioDuration(dur, activeAudioLabel);
      }
    });

    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAudioBlob]);

  // Sync attached audio playback with Live Canvas Preview Play / Pause
  useEffect(() => {
    const audioEl = previewAudioRef.current;
    if (!audioEl || !previewAudioUrl) return;
    if (isPreviewPlaying) {
      try {
        if (Math.abs(audioEl.currentTime - previewTimeSec) > 0.4) {
          audioEl.currentTime = Math.min(previewTimeSec, audioEl.duration || previewTimeSec);
        }
        void audioEl.play();
      } catch {
        // ignore autoplay restrictions
      }
    } else {
      audioEl.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreviewPlaying, previewAudioUrl]);

  const handleRenderMp4 = async () => {
    if (isRendering || scenes.length === 0) return;
    if (totalDurationSec > MAX_TOTAL_VIDEO_DURATION_SEC) {
      setNotice({
        ok: false,
        text: `Total duration (${totalDurationSec}s) exceeds the ${MAX_TOTAL_VIDEO_DURATION_SEC}s mobile export limit.`,
      });
      return;
    }

    setIsPreviewPlaying(false);
    setIsRendering(true);
    setRenderFrame(0);
    setRenderTotalFrames(Math.round(totalDurationSec * exportFps));
    setRenderPhase(`Preparing ${exportFps}fps ${scenes.length} scene(s)...`);
    setNotice(null);

    const controller = new AbortController();
    renderAbortRef.current = controller;

    try {
      trackEvent('video_generate_started', {
        studio: 'video_studio_mp4',
        aspect_ratio: aspect,
        fps: exportFps,
        shots: scenes.length,
      });
      const result = await renderStoryboardToMp4({
        scenes,
        aspect,
        fps: exportFps,
        audioBlob: activeAudioBlob,
        includeAmbientBed: !activeAudioBlob && includeAmbientBed,
        captionStyle,
        sceneTransition,
        vfx,
        preferMediaRecorder: exportEngineMode === 'mediarecorder',
        signal: controller.signal,
        onProgress: (frame, total, phase) => {
          setRenderFrame(frame);
          setRenderTotalFrames(total);
          setRenderPhase(phase);
        },
      });

      if (renderedUrl) URL.revokeObjectURL(renderedUrl);
      const nextUrl = URL.createObjectURL(result.blob);
      trackEvent('video_generate_completed', {
        studio: 'video_studio_mp4',
        aspect_ratio: aspect,
        fps: result.fps,
        extension: result.extension,
      });
      setRenderedResult(result);
      setRenderedUrl(nextUrl);
      setNotice({
        ok: true,
        text:
          result.engineUsed === 'webcodecs_mp4'
            ? `Exported ${result.fps}fps H.264/AAC .mp4 (${(result.blob.size / (1024 * 1024)).toFixed(2)} MB) directly in browser.`
            : `Exported ${result.fps}fps animated .${result.extension} video with synced audio via Canvas + MediaRecorder (${(result.blob.size / (1024 * 1024)).toFixed(2)} MB).`,
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Video rendering failed.',
      });
    } finally {
      setIsRendering(false);
      renderAbortRef.current = null;
    }
  };

  const handleCancelRender = () => {
    renderAbortRef.current?.abort();
  };

  const renderPct =
    renderTotalFrames > 0 ? Math.min(100, Math.round((renderFrame / renderTotalFrames) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Top Bar: Format Selector + 60fps Browser-Native Reel Engine */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Video className="h-4.5 w-4.5 text-emerald-400" />
            <span>60fps Reel &amp; Video Studio</span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-300">
              {exportFps} FPS
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            Auto-synced Voiceover · Word-Pop Karaoke Captions · 60fps Canvas VFX &amp; Transitions
          </p>
          <div className="pt-1">
            <SavedCustomCharacterSelector compact />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAspect(opt.id)}
              className={`min-h-[40px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                aspect === opt.id
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>{opt.label}</span>
              <span className="ml-1.5 font-mono text-[10.5px] text-zinc-500">{opt.size}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Hidden Audio element synced to Live Canvas Preview */}
      {previewAudioUrl && <audio ref={previewAudioRef} src={previewAudioUrl} className="hidden" />}

      {/* Collapsible AI Storyboard Generator */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
        <button
          type="button"
          onClick={() => setOpenStoryPanel((v) => !v)}
          className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-zinc-900/70"
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span>AI Storyboard Generator (Hindi / Hinglish / English)</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {scenes.length}/{MAX_REEL_SCENES} · {totalDurationSec}s
            </span>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 transition-transform ${openStoryPanel ? 'rotate-180 text-emerald-400' : ''}`}
            />
          </div>
        </button>

        {openStoryPanel && (
          <div className="flex flex-col gap-2 border-t border-zinc-800/80 p-4 sm:flex-row">
            <input
              type="text"
              value={storyTopic}
              onChange={(e) => setStoryTopic(e.target.value)}
              placeholder='e.g. "5 morning productivity habits in Hinglish for students" or "Product launch teaser"'
              className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleGenerateStoryboard()}
              disabled={!storyTopic.trim() || isGeneratingStory}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
            >
              <Wand2 className={`h-4 w-4 ${isGeneratingStory ? 'animate-spin' : ''}`} />
              <span>{isGeneratingStory ? 'Generating...' : 'Generate Storyboard'}</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            notice.ok
              ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
              : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-zinc-900/50"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Stage: Live Preview + Render (Left) & Scene Editor (Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Preview Stage & MP4 Export */}
        <div className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40 p-3.5">
            <div className="mb-2.5 flex items-center justify-between text-xs text-zinc-400">
              <span className="font-medium text-zinc-200">Live 60fps Canvas Preview</span>
              <span className="font-mono tabular-nums">
                {previewTimeSec.toFixed(1)}s / {totalDurationSec.toFixed(1)}s
              </span>
            </div>

            {visualTelemetry && (
              <div className="mb-2.5 truncate rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
                {visualTelemetry}
              </div>
            )}

            <div className="flex items-center justify-center rounded-xl bg-zinc-950 p-2">
              <canvas
                ref={previewCanvasRef}
                width={dims.width}
                height={dims.height}
                className={`rounded-lg border border-zinc-800/80 bg-zinc-950 object-contain ${
                  aspect === '9:16'
                    ? 'max-h-[380px] w-auto'
                    : aspect === '1:1'
                      ? 'max-h-[320px] w-auto'
                      : 'w-full max-w-full'
                }`}
              />
            </div>

            <div className="mt-3 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsPreviewPlaying((v) => !v)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-emerald-400 hover:bg-zinc-700"
                aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
              >
                {isPreviewPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0.5, totalDurationSec)}
                step={0.1}
                value={previewTimeSec}
                onChange={(e) => {
                  setIsPreviewPlaying(false);
                  setPreviewTimeSec(Number(e.target.value));
                }}
                className="flex-1 accent-emerald-500"
              />
            </div>
          </div>

          {/* Audio Track & Auto-Sync Controls */}
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Music className="h-3.5 w-3.5 text-emerald-400" />
                <span>Synced Voice &amp; Audio</span>
              </span>
              <button
                type="button"
                onClick={() => audioFileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Audio</span>
              </button>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleUploadAudioTrack}
                className="hidden"
              />
            </div>

            {activeAudioBlob ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <div className="min-w-0">
                    <div className="truncate font-mono">{activeAudioLabel || 'Attached Audio'}</div>
                    {audioDurationSec && (
                      <div className="font-mono text-[10.5px] text-emerald-300/80 tabular-nums">
                        Detected length: {audioDurationSec.toFixed(1)}s
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (uploadedAudioBlob) {
                        setUploadedAudioBlob(null);
                        setUploadedAudioName(null);
                      } else {
                        onClearSharedAudio();
                      }
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-emerald-300 hover:bg-emerald-950/60"
                    aria-label="Remove audio track"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleManualSyncScenesToAudio('even')}
                    className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-zinc-950 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Sync Scenes to Audio{audioDurationSec ? ` (${audioDurationSec.toFixed(1)}s Even)` : ' (Even)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleManualSyncScenesToAudio('proportional')}
                    className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>Proportional Split (By Text)</span>
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300">
                <span>Include synthesized studio ambient bed</span>
                <input
                  type="checkbox"
                  checked={includeAmbientBed}
                  onChange={(e) => setIncludeAmbientBed(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            )}
          </div>

          {/* Captions, Transitions & 60fps Cinematic VFX Overlays Accordion */}
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
            <button
              type="button"
              onClick={() => setOpenVfxPanel((v) => !v)}
              className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-zinc-900/70"
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Layers className="h-3.5 w-3.5 text-emerald-400" />
                <span>Karaoke Captions, Transitions &amp; 60fps VFX</span>
              </span>
              <ChevronDown
                className={`h-4 w-4 text-zinc-400 transition-transform ${openVfxPanel ? 'rotate-180 text-emerald-400' : ''}`}
              />
            </button>

            {openVfxPanel && (
              <div className="space-y-3 border-t border-zinc-800/80 p-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Animated Captions</span>
                    <select
                      value={captionStyle}
                      onChange={(e) => setCaptionStyle(e.target.value as CaptionAnimationStyle)}
                      className="min-h-[42px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    >
                      {CAPTION_ANIMATION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Scene Transition</span>
                    <select
                      value={sceneTransition}
                      onChange={(e) => setSceneTransition(e.target.value as SceneTransitionEffect)}
                      className="min-h-[42px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    >
                      {SCENE_TRANSITION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] text-zinc-400">Cinematic VFX Overlays (60fps Untainted)</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'goldenParticles', label: 'Golden Particles' },
                        { key: 'filmGrain', label: 'Subtle Film Grain' },
                        { key: 'vignette', label: 'Cinematic Vignette' },
                        { key: 'warmLightLeak', label: 'Warm Light Leak' },
                      ] as const
                    ).map((item) => {
                      const active = vfx[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setVfx((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                          }
                          className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                            active
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Render 60fps Video Action Card */}
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setExportFps(60)}
                  className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                    exportFps === 60
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  60 FPS (Pro)
                </button>
                <button
                  type="button"
                  onClick={() => setExportFps(30)}
                  className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                    exportFps === 30
                      ? 'bg-zinc-800 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  30 FPS
                </button>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setExportEngineMode('mediarecorder')}
                  className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium transition-colors ${
                    exportEngineMode === 'mediarecorder'
                      ? 'bg-zinc-800 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  MediaRecorder
                </button>
                {webCodecsReady && (
                  <button
                    type="button"
                    onClick={() => setExportEngineMode('webcodecs')}
                    className={`min-h-[30px] rounded-md px-2 text-[11px] font-medium transition-colors ${
                      exportEngineMode === 'webcodecs'
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    WebCodecs .MP4
                  </button>
                )}
              </div>
            </div>

            {isRendering ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate text-emerald-300">{renderPhase}</span>
                  <span className="font-mono tabular-nums text-zinc-300">{renderPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${renderPct}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelRender}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Cancel Export</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleRenderMp4()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <Film className="h-4.5 w-4.5" />
                <span>
                  Export {exportFps}fps Reel Video ({totalDurationSec}s)
                </span>
              </button>
            )}

            {renderedUrl && renderedResult && (
              <div className="space-y-2.5 border-t border-zinc-800 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-emerald-400">
                    Ready · {renderedResult.width}×{renderedResult.height} · {renderedResult.fps}fps
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    {(renderedResult.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <video
                  src={renderedUrl}
                  controls
                  playsInline
                  className="max-h-[260px] w-full rounded-xl border border-zinc-800 bg-black"
                />
                <a
                  href={renderedUrl}
                  download={`omniflow-reel-${exportFps}fps-${aspect.replace(':', 'x')}-${Date.now()}.${renderedResult.extension}`}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                >
                  <Download className="h-4 w-4" />
                  <span>Download {renderedResult.fps}fps Video (.{renderedResult.extension.toUpperCase()})</span>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Scene Timeline + Active Scene Editor */}
        <div className="space-y-4 lg:col-span-7">
          {/* Scene Strip */}
          <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                Scene Timeline ({scenes.length}/{MAX_REEL_SCENES})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => batchImagesInputRef.current?.click()}
                  disabled={scenes.length >= MAX_REEL_SCENES}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 disabled:opacity-45 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Upload 1–6 Images</span>
                </button>
                <input
                  ref={batchImagesInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleBatchUploadImages}
                  className="hidden"
                />

                {batchVisualProgress ? (
                  <button
                    type="button"
                    onClick={() => batchVisualAbortRef.current?.abort()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/30 whitespace-nowrap"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop ({batchVisualProgress})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerateAllSceneVisuals()}
                    disabled={Boolean(fetchingImageForScene)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Generate All Visuals</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAddScene}
                  disabled={scenes.length >= MAX_REEL_SCENES}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 disabled:opacity-45 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Scene</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {scenes.map((scene, idx) => {
                const selected = scene.id === activeScene?.id;
                return (
                  <div
                    key={scene.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2 transition-colors ${
                      selected
                        ? 'border-emerald-500/45 bg-emerald-500/10'
                        : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSceneId(scene.id);
                        const startOffset = scenes
                          .slice(0, idx)
                          .reduce((acc, s) => acc + s.durationSec, 0);
                        setPreviewTimeSec(startOffset + 0.6);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1 text-left"
                    >
                      {scene.mediaKind === 'image' && scene.mediaUrl ? (
                        <img
                          src={scene.mediaUrl}
                          alt={scene.title || `Scene ${idx + 1}`}
                          className="h-10 w-10 shrink-0 rounded-lg border border-zinc-700 object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-[10px] text-zinc-500">
                          #{idx + 1}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {scene.title || `Scene ${idx + 1}`}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-500">
                          <span>{scene.durationSec}s</span>
                          <span aria-hidden="true">·</span>
                          <span className={scene.mediaKind === 'image' ? 'text-emerald-400' : ''}>
                            {scene.mediaKind}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{scene.transition}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveScene(idx, -1)}
                        disabled={idx === 0}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        aria-label="Move scene up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveScene(idx, 1)}
                        disabled={idx === scenes.length - 1}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        aria-label="Move scene down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteScene(scene.id)}
                        disabled={scenes.length <= 1}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400 disabled:opacity-30"
                        aria-label="Delete scene"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Scene Inspector */}
          {activeScene && (
            <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
              <div className="text-xs font-semibold text-zinc-200">
                Edit Selected Scene
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs text-zinc-400">Headline (Hindi / English)</span>
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) => updateScene(activeScene.id, { title: e.target.value })}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-zinc-400">Subtitle / Caption</span>
                  <input
                    type="text"
                    value={activeScene.subtitle}
                    onChange={(e) => updateScene(activeScene.id, { subtitle: e.target.value })}
                    className="min-h-[42px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <div className="flex justify-between text-xs text-zinc-400">
                    <span>Duration</span>
                    <span className="font-mono tabular-nums">{activeScene.durationSec}s</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={12}
                    step={1}
                    value={activeScene.durationSec}
                    onChange={(e) =>
                      updateScene(activeScene.id, { durationSec: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-zinc-400">Ken Burns Animation</span>
                  <select
                    value={activeScene.transition === 'zoom' ? 'zoom_in' : activeScene.transition}
                    onChange={(e) =>
                      updateScene(activeScene.id, {
                        transition: e.target.value as VideoTransition,
                      })
                    }
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {KEN_BURNS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-zinc-400">Backdrop Theme</span>
                  <select
                    value={activeScene.gradientId}
                    onChange={(e) => updateScene(activeScene.id, { gradientId: e.target.value })}
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {Object.entries(VIDEO_GRADIENTS).map(([gid, g]) => (
                      <option key={gid} value={gid}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Scene Background Media Source */}
              <div className="space-y-2.5 border-t border-zinc-800 pt-3.5">
                {onLockImageModel && onUnlockImageModel && (
                  <StickyModelLockBar
                    category="image"
                    lock={lockedImageModel}
                    apiKeys={apiKeys}
                    cloudflareConfig={cloudflareConfig}
                    videoApiKeys={videoApiKeys}
                    onLockModel={(opt) => {
                      onLockImageModel(opt);
                      if (visualEngine !== 'auto') handleChangeVisualEngine('auto');
                    }}
                    onUnlockModel={() => {
                      onUnlockImageModel();
                      if (visualEngine !== 'auto') handleChangeVisualEngine('auto');
                    }}
                    compact
                  />
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-xs text-zinc-400">
                      Image Engine (Strict Image-Only ·{' '}
                      {cloudflareReady ? 'Cloudflare Ready' : 'HF / Pollinations Blob'})
                    </span>
                    <select
                      aria-label="Scene visual image engine"
                      value={visualEngine}
                      onChange={(e) =>
                        handleChangeVisualEngine(e.target.value as ImageGenerationEngine)
                      }
                      className="min-h-[42px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    >
                      {IMAGE_ENGINE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label htmlFor="video-scene-visual-prompt" className="text-xs text-zinc-400">
                        Visual Prompt
                      </label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={hdPromptEnhance}
                        onClick={() => setHdPromptEnhance((prev) => !prev)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          hdPromptEnhance
                            ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                        title="Automatically enrich visual prompts with 8k editorial photography, dramatic rim lighting, and clean composition"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>HD Prompt Enhance: {hdPromptEnhance ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                    <input
                      id="video-scene-visual-prompt"
                      type="text"
                      value={activeScene.imagePrompt}
                      onChange={(e) => updateScene(activeScene.id, { imagePrompt: e.target.value })}
                      placeholder="Cinematic English description of scene background..."
                      className="min-h-[42px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Strict Cloudflare Image-Only Model Selector */}
                {(visualEngine === 'cloudflare' ||
                  (visualEngine === 'auto' && cloudflareReady)) &&
                  cloudflareConfig &&
                  onChangeCloudflareModel && (
                    <label className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span className="shrink-0">Cloudflare Model</span>
                      <select
                        aria-label="Select Cloudflare image model for video scenes"
                        value={cloudflareConfig.modelId}
                        onChange={(e) => onChangeCloudflareModel(e.target.value)}
                        className="min-h-[38px] min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-950 px-2 font-mono text-[11px] text-emerald-300 focus:border-emerald-500 focus:outline-none sm:max-w-sm"
                      >
                        {CLOUDFLARE_IMAGE_ONLY_MODELS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFetchSceneAiImage(activeScene)}
                    disabled={fetchingImageForScene === activeScene.id || Boolean(batchVisualProgress)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>
                      {fetchingImageForScene === activeScene.id
                        ? 'Generating Visual...'
                        : 'Generate Scene Visual'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sceneFileInputRef.current?.click()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Photo / MP4</span>
                  </button>
                  <input
                    ref={sceneFileInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleUploadSceneMedia}
                    className="hidden"
                  />

                  {activeScene.mediaKind !== 'gradient' && (
                    <button
                      type="button"
                      onClick={() =>
                        updateScene(activeScene.id, { mediaKind: 'gradient', mediaUrl: undefined })
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-400 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Use Gradient</span>
                    </button>
                  )}
                </div>

                {/* Optional Paid/External BYOK Video API (collapsed by default — zero paid keys needed for Reel Builder) */}
                <details className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 px-3 py-2">
                  <summary className="cursor-pointer select-none text-[11px] font-medium text-zinc-400 hover:text-zinc-200">
                    Optional: External BYOK AI Video Clip Generator (Not required)
                  </summary>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    {videoApiKeys.length > 0 ? (
                      <>
                        <select
                          aria-label="BYOK Video API Key"
                          value={selectedVideoKeyId}
                          onChange={(e) => setSelectedVideoKeyId(e.target.value)}
                          className="min-h-[38px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                        >
                          {videoApiKeys.map((vk) => (
                            <option key={vk.id} value={vk.id}>
                              {vk.label} · {VIDEO_PROVIDER_PRESETS[vk.provider].shortName} ({vk.model})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleGenerateByokVideoClip(activeScene)}
                          disabled={generatingClipForScene === activeScene.id}
                          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-800 px-3.5 text-xs font-medium text-emerald-300 hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Video className="h-3.5 w-3.5" />
                          <span>
                            {generatingClipForScene === activeScene.id
                              ? 'Generating Clip...'
                              : 'Generate AI Video Clip'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-xs text-zinc-400">
                          Optional: connect Veo, Fal.ai, or Hugging Face video keys in API Keys.
                        </span>
                        <button
                          type="button"
                          onClick={onNavigateKeys}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-emerald-300 hover:bg-zinc-800 whitespace-nowrap"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Add Video Key</span>
                        </button>
                      </>
                    )}
                  </div>
                </details>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
