import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Video,
} from 'lucide-react';
import {
  buildTimestampedReelFilename,
  detectExportCapabilities,
  estimateExportSizeBytes,
  estimateRemainingExportSeconds,
  EXPORT_QUALITY_PRESETS,
  formatExportErrorMessage,
  formatFileSizeMB,
  getExportQualityPreset,
  resolveActiveExporterPipeline,
} from './exportEngine';
import {
  runOfflineWebCodecsMp4Export,
  selectSupportedWebCodecsVideoConfig,
} from './offlineMp4Exporter';
import {
  CanvasDrawableMedia,
  computeAudioMixSchedule,
  computeClipAudioSegmentsSchedule,
  formatTimeMMSS,
  getCanvasDimensions,
  renderQuickReelFrame,
  resolveActiveClipStatesAtTime,
  VISUAL_FILTER_OPTIONS,
} from './reelEngine';
import { TimelineStripEditor } from './TimelineStripEditor';
import {
  AiDirectorStatus,
  AiHookSuggestionsResult,
  AudioMixConfig,
  CaptionStyleConfig,
  ExportedReelArtifact,
  ExportQualityPresetId,
  QuickReelAspectRatio,
  QuickReelResolution,
  ReelAudioTrack,
  ReelMediaClip,
  ReelWatermarkConfig,
  TimedCaptionCue,
  TimelineSegment,
  VisualFilterId,
} from './types';

interface PreviewExportSectionProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  aspectRatio: QuickReelAspectRatio;
  resolution: QuickReelResolution;
  exportQualityPreset: ExportQualityPresetId;
  onChangeExportQualityPreset: (preset: ExportQualityPresetId) => void;
  clips: ReelMediaClip[];
  segments: TimelineSegment[];
  totalDurationSec: number;
  voiceover: ReelAudioTrack | null;
  voiceoverVolume: number;
  bgm: ReelAudioTrack | null;
  bgmVolume: number;
  audioMix: AudioMixConfig;
  watermark: ReelWatermarkConfig | null;
  captionCues: TimedCaptionCue[];
  captionStyle: CaptionStyleConfig;
  visualFilter: VisualFilterId;
  onChangeVisualFilter: (filter: VisualFilterId) => void;
  vignetteEnabled: boolean;
  onToggleVignette: (enabled: boolean) => void;
  showSafeZoneOverlay: boolean;
  onToggleSafeZoneOverlay: (enabled: boolean) => void;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (
    id: string,
    patch: Partial<
      Pick<
        ReelMediaClip,
        'durationSec' | 'motionPreset' | 'transitionToNext' | 'cardTitle' | 'framingMode'
      >
    >,
  ) => void;
  onMoveClip: (index: number, direction: -1 | 1) => void;
  onDuplicateClip: (id: string) => void;
  onRemoveClip: (id: string) => void;
  onSaveClipToLibrary?: (clip: ReelMediaClip) => void;
  aiStatus: AiDirectorStatus;
  aiHooksBusy: boolean;
  aiHooksResult: AiHookSuggestionsResult | null;
  aiHooksNotice: string | null;
  onAiGenerateHooks: () => void;
}

export const PreviewExportSection: React.FC<PreviewExportSectionProps> = ({
  isOpen,
  onToggleOpen,
  aspectRatio,
  resolution,
  exportQualityPreset,
  onChangeExportQualityPreset,
  clips,
  segments,
  totalDurationSec,
  voiceover,
  voiceoverVolume,
  bgm,
  bgmVolume,
  audioMix,
  watermark,
  captionCues,
  captionStyle,
  visualFilter,
  onChangeVisualFilter,
  vignetteEnabled,
  onToggleVignette,
  showSafeZoneOverlay,
  onToggleSafeZoneOverlay,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onSaveClipToLibrary,
  aiStatus,
  aiHooksBusy,
  aiHooksResult,
  aiHooksNotice,
  onAiGenerateHooks,
}) => {
  const [copiedHooksField, setCopiedHooksField] = useState<'all' | 'title' | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaCacheRef = useRef<Map<string, CanvasDrawableMedia>>(new Map());
  const blurCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const watermarkCacheRef = useRef<{ url: string; media: CanvasDrawableMedia } | null>(null);
  const decodedAudioRef = useRef<Map<string, AudioBuffer>>(new Map());
  const failedAudioUrlsRef = useRef<Set<string>>(new Set());
  const exportedBlobUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeAudioNodesRef = useRef<{
    sources: AudioBufferSourceNode[];
    voiceGain: GainNode | null;
    bgmGain: GainNode | null;
    bgmMasterGain: GainNode | null;
  }>({ sources: [], voiceGain: null, bgmGain: null, bgmMasterGain: null });

  const rafIdRef = useRef<number | null>(null);
  const playbackStateRef = useRef<{ lastTickMs: number; cursorSec: number }>({
    lastTickMs: 0,
    cursorSec: 0,
  });

  const exporterRef = useRef<{
    cancelled: boolean;
    abortController: AbortController | null;
    recorder: MediaRecorder | null;
    rafId: number | null;
    timerId: number | null;
    audioCtx: AudioContext | null;
    sources: AudioBufferSourceNode[];
    oscillator: OscillatorNode | null;
    stream: MediaStream | null;
    canvasStream: MediaStream | null;
  } | null>(null);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaRevision, setMediaRevision] = useState(0);
  const [webCodecsMp4Supported, setWebCodecsMp4Supported] = useState(false);

  const [exportStatus, setExportStatus] = useState<'idle' | 'exporting' | 'done' | 'error'>('idle');
  const [exportProgressPct, setExportProgressPct] = useState(0);
  const [exportElapsedSec, setExportElapsedSec] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [exportedVideo, setExportedVideo] = useState<ExportedReelArtifact | null>(null);

  const dims = useMemo(() => getCanvasDimensions(aspectRatio, resolution), [aspectRatio, resolution]);
  const capability = useMemo(() => detectExportCapabilities(), []);
  const activeQualityConfig = useMemo(
    () => getExportQualityPreset(exportQualityPreset),
    [exportQualityPreset],
  );
  const pipelineDecision = useMemo(
    () => resolveActiveExporterPipeline({ webCodecsMp4Supported, capability }),
    [webCodecsMp4Supported, capability],
  );
  const estimatedBytes = useMemo(
    () => estimateExportSizeBytes(totalDurationSec, activeQualityConfig),
    [totalDurationSec, activeQualityConfig],
  );
  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    let active = true;
    void (async () => {
      const cfg = await selectSupportedWebCodecsVideoConfig(
        dims.width,
        dims.height,
        activeQualityConfig.fps,
        activeQualityConfig.videoBitsPerSecond,
      );
      if (active) {
        setWebCodecsMp4Supported(Boolean(cfg));
      }
    })();
    return () => {
      active = false;
    };
  }, [dims.width, dims.height, activeQualityConfig.fps, activeQualityConfig.videoBitsPerSecond]);

  // Load Image / Video HTML elements into cache for instant 30fps canvas drawing
  useEffect(() => {
    let cancelled = false;
    const activeIds = new Set(clips.map((c) => c.id));

    for (const [key, entry] of mediaCacheRef.current.entries()) {
      if (!activeIds.has(key)) {
        if (entry.element instanceof HTMLVideoElement) {
          entry.element.pause();
          entry.element.removeAttribute('src');
          entry.element.load();
        }
        mediaCacheRef.current.delete(key);
        blurCacheRef.current.delete(key);
      }
    }

    clips.forEach((clip) => {
      if (
        clip.kind === 'intro_card' ||
        clip.kind === 'outro_card' ||
        clip.kind === 'json_scene'
      ) {
        return;
      }
      const existing = mediaCacheRef.current.get(clip.id);
      if (existing) {
        const src =
          existing.element instanceof HTMLImageElement
            ? existing.element.src
            : existing.element instanceof HTMLVideoElement
              ? existing.element.src
              : '';
        if (src === clip.objectUrl) return;
      }

      if (clip.kind === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (cancelled) return;
          blurCacheRef.current.delete(clip.id);
          mediaCacheRef.current.set(clip.id, {
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            element: img,
          });
          setMediaRevision((v) => v + 1);
        };
        img.src = clip.objectUrl;
      } else {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.loop = true;
        video.preload = 'auto';
        video.crossOrigin = 'anonymous';
        video.onloadeddata = () => {
          if (cancelled) return;
          blurCacheRef.current.delete(clip.id);
          mediaCacheRef.current.set(clip.id, {
            width: video.videoWidth || 720,
            height: video.videoHeight || 1280,
            element: video,
          });
          setMediaRevision((v) => v + 1);
        };
        video.src = clip.objectUrl;
      }
    });

    return () => {
      cancelled = true;
    };
  }, [clips]);

  // Clear offscreen blur backdrop cache cleanly when canvas aspect ratio or quality changes
  useEffect(() => {
    blurCacheRef.current.clear();
  }, [aspectRatio, resolution]);

  // Clamp preview scrubber cursor cleanly when clips are deleted or shortened
  useEffect(() => {
    setCurrentTimeSec((prev) => (prev > totalDurationSec ? totalDurationSec : prev));
  }, [totalDurationSec]);

  // Load Watermark PNG into cache
  useEffect(() => {
    if (!watermark) {
      watermarkCacheRef.current = null;
      setMediaRevision((v) => v + 1);
      return;
    }
    if (watermarkCacheRef.current?.url === watermark.objectUrl) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      watermarkCacheRef.current = {
        url: watermark.objectUrl,
        media: {
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          element: img,
        },
      };
      setMediaRevision((v) => v + 1);
    };
    img.src = watermark.objectUrl;

    return () => {
      cancelled = true;
    };
  }, [watermark]);

  // Evict removed audio/video track AudioBuffers to keep RAM usage low on mobile
  useEffect(() => {
    const activeAudioUrls = new Set<string>();
    if (voiceover?.objectUrl) activeAudioUrls.add(voiceover.objectUrl);
    if (bgm?.objectUrl) activeAudioUrls.add(bgm.objectUrl);
    clips.forEach((c) => {
      if (c.kind === 'video' && c.objectUrl) activeAudioUrls.add(c.objectUrl);
    });
    for (const url of decodedAudioRef.current.keys()) {
      if (!activeAudioUrls.has(url)) {
        decodedAudioRef.current.delete(url);
      }
    }
    for (const url of failedAudioUrlsRef.current.values()) {
      if (!activeAudioUrls.has(url)) {
        failedAudioUrlsRef.current.delete(url);
      }
    }
  }, [clips, voiceover, bgm]);

  const stopPreviewAudio = useCallback(() => {
    activeAudioNodesRef.current.sources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore stopped source
      }
    });
    activeAudioNodesRef.current.sources = [];
    activeAudioNodesRef.current.voiceGain = null;
    activeAudioNodesRef.current.bgmGain = null;
    activeAudioNodesRef.current.bgmMasterGain = null;
  }, []);

  // Update live voiceover and BGM volumes cleanly during preview playback without interrupting scheduled fade/ducking ramps
  useEffect(() => {
    if (activeAudioNodesRef.current.voiceGain && audioCtxRef.current) {
      activeAudioNodesRef.current.voiceGain.gain.setValueAtTime(
        voiceoverVolume / 100,
        audioCtxRef.current.currentTime,
      );
    }
  }, [voiceoverVolume]);

  useEffect(() => {
    if (activeAudioNodesRef.current.bgmMasterGain && audioCtxRef.current) {
      activeAudioNodesRef.current.bgmMasterGain.gain.setValueAtTime(
        bgmVolume / 100,
        audioCtxRef.current.currentTime,
      );
    }
  }, [bgmVolume]);

  const getOrDecodeAudioBuffer = useCallback(
    async (ctx: BaseAudioContext, objectUrl: string): Promise<AudioBuffer | null> => {
      if (!objectUrl || failedAudioUrlsRef.current.has(objectUrl)) return null;
      const cached = decodedAudioRef.current.get(objectUrl);
      if (cached) return cached;
      try {
        const res = await fetch(objectUrl);
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf);
        decodedAudioRef.current.set(objectUrl, decoded);
        return decoded;
      } catch {
        failedAudioUrlsRef.current.add(objectUrl);
        return null;
      }
    },
    [],
  );

  const syncVideoElementsToTime = useCallback(
    (timeSec: number, playing: boolean) => {
      const activeStates = resolveActiveClipStatesAtTime(segments, timeSec);
      const activeIds = new Set(activeStates.map((s) => s.segment.clip.id));

      for (const state of activeStates) {
        const entry = mediaCacheRef.current.get(state.segment.clip.id);
        if (!entry || !(entry.element instanceof HTMLVideoElement)) continue;
        const vid = entry.element;
        const vidDuration = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 1;
        const targetPos = state.localTimeSec % vidDuration;
        if (!playing || Math.abs(vid.currentTime - targetPos) > 0.35) {
          try {
            vid.currentTime = targetPos;
          } catch {
            // ignore seek on unbuffered video
          }
        }
        if (playing && vid.paused) {
          void vid.play().catch(() => {});
        } else if (!playing && !vid.paused) {
          vid.pause();
        }
      }

      for (const [id, entry] of mediaCacheRef.current.entries()) {
        if (!activeIds.has(id) && entry.element instanceof HTMLVideoElement && !entry.element.paused) {
          entry.element.pause();
        }
      }
    },
    [segments],
  );

  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      renderQuickReelFrame({
        ctx,
        canvasWidth: dims.width,
        canvasHeight: dims.height,
        segments,
        timeSec,
        mediaMap: mediaCacheRef.current,
        blurCache: blurCacheRef.current,
        watermarkMedia: watermarkCacheRef.current?.media ?? null,
        watermarkPosition: watermark?.position ?? 'bottom-right',
        watermarkOpacity: watermark?.opacity ?? 80,
        watermarkSizePercent: watermark?.sizePercent ?? 14,
        captionCues,
        captionStyle,
        visualFilter,
        vignetteEnabled,
      });
    },
    [dims, segments, watermark, captionCues, captionStyle, visualFilter, vignetteEnabled],
  );

  // Redraw canvas whenever parameters, time, or loaded media change while paused
  useEffect(() => {
    if (!isPlaying && exportStatus !== 'exporting') {
      syncVideoElementsToTime(currentTimeSec, false);
      drawFrameAt(currentTimeSec);
    }
  }, [
    isPlaying,
    exportStatus,
    currentTimeSec,
    mediaRevision,
    drawFrameAt,
    syncVideoElementsToTime,
  ]);

  const stopPreview = useCallback(() => {
    setIsPlaying(false);
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    stopPreviewAudio();
    for (const entry of mediaCacheRef.current.values()) {
      if (entry.element instanceof HTMLVideoElement && !entry.element.paused) {
        entry.element.pause();
      }
    }
  }, [stopPreviewAudio]);

  const startMixedAudioForTarget = useCallback(
    async (
      ctx: BaseAudioContext,
      destination: AudioNode,
      offsetSec: number,
      durationLimitSec: number,
    ): Promise<{
      sources: AudioBufferSourceNode[];
      voiceGain: GainNode;
      bgmGain: GainNode;
      bgmMasterGain: GainNode;
    }> => {
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = voiceoverVolume / 100;
      voiceGain.connect(destination);

      const bgmMasterGain = ctx.createGain();
      bgmMasterGain.gain.value = bgmVolume / 100;
      bgmMasterGain.connect(destination);

      const bgmGain = ctx.createGain();
      bgmGain.gain.value = 1;
      bgmGain.connect(bgmMasterGain);

      const clipAudioMasterGain = ctx.createGain();
      clipAudioMasterGain.gain.value = 1;
      clipAudioMasterGain.connect(destination);

      const videoSegments = segments.filter(
        (s) => s.clip.kind === 'video' && Boolean(s.clip.objectUrl),
      );
      const uniqueVideoUrls = Array.from(new Set(videoSegments.map((s) => s.clip.objectUrl)));

      const sources: AudioBufferSourceNode[] = [];
      const [voBuffer, bgmBuffer, decodedVideoPairs] = await Promise.all([
        voiceover ? getOrDecodeAudioBuffer(ctx, voiceover.objectUrl) : Promise.resolve(null),
        bgm ? getOrDecodeAudioBuffer(ctx, bgm.objectUrl) : Promise.resolve(null),
        Promise.all(
          uniqueVideoUrls.map(async (url) => ({
            url,
            buffer: await getOrDecodeAudioBuffer(ctx, url),
          })),
        ),
      ]);

      const videoBufferByUrl = new Map<string, AudioBuffer>();
      decodedVideoPairs.forEach((pair) => {
        if (pair.buffer && pair.buffer.duration > 0.05) {
          videoBufferByUrl.set(pair.url, pair.buffer);
        }
      });

      const clipAudioDurations = new Map<string, number>();
      videoSegments.forEach((s) => {
        const buf = videoBufferByUrl.get(s.clip.objectUrl);
        if (buf) {
          clipAudioDurations.set(s.clip.id, buf.duration);
        }
      });

      // Use normalized base gain (100%) on bgmGain envelope keyframes so bgmMasterGain scales volume live
      const plan = computeAudioMixSchedule({
        offsetSec,
        totalDurationSec: durationLimitSec,
        voiceoverDurationSec: voBuffer ? voBuffer.duration : voiceover?.durationSec ?? null,
        bgmDurationSec: bgmBuffer ? bgmBuffer.duration : bgm?.durationSec ?? null,
        voiceoverVolume,
        bgmVolume: 100,
        audioMix,
      });

      const baseNow = ctx.currentTime;

      if (voBuffer && plan.voiceover.shouldPlay) {
        const src = ctx.createBufferSource();
        src.buffer = voBuffer;
        src.connect(voiceGain);
        src.start(
          baseNow + plan.voiceover.delayFromNowSec,
          plan.voiceover.bufferOffsetSec,
          plan.voiceover.playDurationSec,
        );
        sources.push(src);
      }

      if (bgmBuffer && plan.bgm.shouldPlay) {
        const src = ctx.createBufferSource();
        src.buffer = bgmBuffer;
        src.loop = true;
        src.connect(bgmGain);

        if (plan.bgm.gainKeyframes.length > 0) {
          bgmGain.gain.cancelScheduledValues(baseNow);
          const first = plan.bgm.gainKeyframes[0];
          bgmGain.gain.setValueAtTime(first.gain, baseNow + first.atRelSec);
          for (let i = 1; i < plan.bgm.gainKeyframes.length; i += 1) {
            const kf = plan.bgm.gainKeyframes[i];
            bgmGain.gain.linearRampToValueAtTime(kf.gain, baseNow + kf.atRelSec);
          }
        }

        src.start(baseNow, plan.bgm.loopOffsetSec);
        src.stop(baseNow + plan.bgm.playDurationSec);
        sources.push(src);
      }

      const clipAudioSchedule = computeClipAudioSegmentsSchedule({
        segments,
        offsetSec,
        totalDurationSec: durationLimitSec,
        clipAudioDurations,
      });
      for (const item of clipAudioSchedule) {
        const buf = videoBufferByUrl.get(item.objectUrl);
        if (!buf) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(clipAudioMasterGain);
        src.start(baseNow + item.delayFromNowSec, item.bufferOffsetSec);
        src.stop(baseNow + item.delayFromNowSec + item.playDurationSec);
        sources.push(src);
      }

      return { sources, voiceGain, bgmGain, bgmMasterGain };
    },
    [segments, voiceover, bgm, voiceoverVolume, bgmVolume, audioMix, getOrDecodeAudioBuffer],
  );

  // Refs prevent stale closures during live playback when filters/captions/watermark change mid-play
  const drawFrameRef = useRef(drawFrameAt);
  const syncVideoRef = useRef(syncVideoElementsToTime);
  const fpsRef = useRef(activeQualityConfig.fps);
  const totalDurationRef = useRef(totalDurationSec);
  const stopPreviewRef = useRef(stopPreview);
  drawFrameRef.current = drawFrameAt;
  syncVideoRef.current = syncVideoElementsToTime;
  fpsRef.current = activeQualityConfig.fps;
  totalDurationRef.current = totalDurationSec;
  stopPreviewRef.current = stopPreview;

  const handleTogglePlayPause = useCallback(async () => {
    if (segments.length === 0 || totalDurationSec <= 0 || exportStatus === 'exporting') return;

    if (isPlaying) {
      stopPreview();
      return;
    }

    const startOffset = currentTimeSec >= totalDurationSec - 0.05 ? 0 : currentTimeSec;
    setCurrentTimeSec(startOffset);

    const hasVideoClip = segments.some(
      (s) => s.clip.kind === 'video' && Boolean(s.clip.objectUrl),
    );
    if (typeof AudioContext !== 'undefined' && (voiceover || bgm || hasVideoClip)) {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContext();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      stopPreviewAudio();
      const mixed = await startMixedAudioForTarget(
        audioCtxRef.current,
        audioCtxRef.current.destination,
        startOffset,
        totalDurationSec,
      );
      activeAudioNodesRef.current = mixed;
    }

    playbackStateRef.current = {
      lastTickMs: performance.now(),
      cursorSec: startOffset,
    };
    setIsPlaying(true);

    let lastDrawMs = 0;
    const tick = (nowMs: number) => {
      // Clamp frame delta to <= 0.1s so tab switches or mobile frame hiccups don't jump ahead wildly
      const rawDeltaSec = (nowMs - playbackStateRef.current.lastTickMs) / 1000;
      const clampedDeltaSec = Math.min(0.1, Math.max(0, rawDeltaSec));
      playbackStateRef.current.lastTickMs = nowMs;
      playbackStateRef.current.cursorSec += clampedDeltaSec;

      const latestTotal = totalDurationRef.current;
      const latestFps = fpsRef.current;
      const nextTime = playbackStateRef.current.cursorSec;
      if (nextTime >= latestTotal) {
        setCurrentTimeSec(latestTotal);
        syncVideoRef.current(latestTotal, false);
        drawFrameRef.current(latestTotal);
        stopPreviewRef.current();
        return;
      }

      // Render canvas preview smoothly at active FPS (60 FPS default)
      const previewIntervalMs =
        latestFps >= 60 ? 14 : Math.max(16, Math.floor(1000 / latestFps) - 2);
      if (nowMs - lastDrawMs >= previewIntervalMs) {
        lastDrawMs = nowMs;
        setCurrentTimeSec(nextTime);
        syncVideoRef.current(nextTime, true);
        drawFrameRef.current(nextTime);
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [
    segments,
    totalDurationSec,
    exportStatus,
    isPlaying,
    currentTimeSec,
    voiceover,
    bgm,
    stopPreview,
    stopPreviewAudio,
    startMixedAudioForTarget,
  ]);

  const handleSeek = useCallback(
    (nextTime: number) => {
      if (isPlaying) {
        stopPreview();
      }
      setCurrentTimeSec(nextTime);
      syncVideoElementsToTime(nextTime, false);
      drawFrameAt(nextTime);
    },
    [isPlaying, stopPreview, syncVideoElementsToTime, drawFrameAt],
  );

  // Guard tab close while actively recording an export
  useEffect(() => {
    if (exportStatus !== 'exporting') return;
    const handleBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [exportStatus]);

  const releaseExportedBlob = useCallback(() => {
    if (exportedBlobUrlRef.current) {
      URL.revokeObjectURL(exportedBlobUrlRef.current);
      exportedBlobUrlRef.current = null;
    }
    setExportedVideo(null);
    setShareNote(null);
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const cleanupExporter = useCallback(() => {
    const exp = exporterRef.current;
    if (exp) {
      if (exp.rafId !== null) cancelAnimationFrame(exp.rafId);
      if (exp.timerId !== null) window.clearInterval(exp.timerId);
      exp.sources.forEach((s) => {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // ignore
        }
      });
      if (exp.oscillator) {
        try {
          exp.oscillator.stop();
          exp.oscillator.disconnect();
        } catch {
          // ignore
        }
      }
      if (exp.stream) {
        exp.stream.getTracks().forEach((t) => t.stop());
      }
      if (exp.canvasStream) {
        exp.canvasStream.getTracks().forEach((t) => t.stop());
      }
      if (exp.audioCtx && exp.audioCtx.state !== 'closed') {
        void exp.audioCtx.close().catch(() => {});
      }
      exporterRef.current = null;
    }
    releaseWakeLock();
  }, [releaseWakeLock]);

  const handleCancelExport = useCallback(() => {
    if (exporterRef.current) {
      exporterRef.current.cancelled = true;
      exporterRef.current.abortController?.abort();
      if (exporterRef.current.recorder && exporterRef.current.recorder.state !== 'inactive') {
        try {
          exporterRef.current.recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanupExporter();
    }
    setExportStatus('idle');
    setExportProgressPct(0);
    setExportElapsedSec(0);
  }, [cleanupExporter]);

  const handleReeditTimeline = useCallback(() => {
    releaseExportedBlob();
    setExportError(null);
    setExportStatus('idle');
    setExportProgressPct(0);
    setExportElapsedSec(0);
  }, [releaseExportedBlob]);

  const handleShareVideo = useCallback(async () => {
    if (!exportedVideo || !canUseNativeShare) return;
    setShareNote(null);
    try {
      const file = new File([exportedVideo.blob], exportedVideo.filename, {
        type: exportedVideo.mimeType,
      });
      const navWithCanShare = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (typeof navWithCanShare.canShare === 'function' && !navWithCanShare.canShare({ files: [file] })) {
        setShareNote('Direct file share is not enabled in this browser — tap Download Video to save & share.');
        return;
      }
      await navigator.share({
        files: [file],
        title: 'Quick Reel Video',
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setShareNote('Could not open share sheet here — use Download Video to share from your gallery.');
    }
  }, [exportedVideo, canUseNativeShare]);

  const handleStartExport = useCallback(async () => {
    if (segments.length === 0 || totalDurationSec <= 0 || !canvasRef.current) return;

    stopPreview();
    releaseExportedBlob();
    setExportError(null);
    setExportProgressPct(0);
    setExportElapsedSec(0);
    setExportStatus('exporting');

    const canvas = canvasRef.current;
    const cap = detectExportCapabilities();
    if (pipelineDecision.pipeline === 'unavailable') {
      setExportStatus('error');
      setExportError(
        'Is browser mein live canvas video recording support nahi hai. Chrome ya Safari par open karein.',
      );
      return;
    }

    const navAny = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (navAny.wakeLock?.request) {
      try {
        wakeLockRef.current = await navAny.wakeLock.request('screen');
      } catch {
        // Wake lock optional on restricted contexts
      }
    }

    const exportDims = getCanvasDimensions(aspectRatio, activeQualityConfig.resolution);
    const abortController = new AbortController();
    const exportStartMs = performance.now();
    const elapsedTimerId = window.setInterval(() => {
      setExportElapsedSec(Math.floor((performance.now() - exportStartMs) / 1000));
    }, 250);

    const sessionState = {
      cancelled: false,
      abortController,
      recorder: null as MediaRecorder | null,
      rafId: null as number | null,
      timerId: elapsedTimerId as number | null,
      audioCtx: null as AudioContext | null,
      sources: [] as AudioBufferSourceNode[],
      oscillator: null as OscillatorNode | null,
      stream: null as MediaStream | null,
      canvasStream: null as MediaStream | null,
    };
    exporterRef.current = sessionState;

    const hasPotentialAudio = Boolean(
      voiceover ||
        bgm ||
        segments.some((s) => s.clip.kind === 'video' && Boolean(s.clip.objectUrl)),
    );

    // 1. Primary Path: Deterministic frame-by-frame WebCodecs H.264 + AAC/Opus MP4 muxer
    if (pipelineDecision.pipeline === 'webcodecs_mp4' || cap.hasWebCodecs) {
      try {
        const offlineRes = await runOfflineWebCodecsMp4Export({
          canvas,
          width: exportDims.width,
          height: exportDims.height,
          fps: activeQualityConfig.fps,
          videoBitsPerSecond: activeQualityConfig.videoBitsPerSecond,
          audioBitsPerSecond: activeQualityConfig.audioBitsPerSecond,
          totalDurationSec,
          segments,
          mediaMap: mediaCacheRef.current,
          renderFrameAtTime: drawFrameAt,
          hasPotentialAudio,
          scheduleAudioOnContext: startMixedAudioForTarget,
          onProgress: (pct, sec) => {
            setExportProgressPct(pct);
            setCurrentTimeSec(sec);
          },
          signal: abortController.signal,
        });

        if (offlineRes.ok) {
          if (sessionState.cancelled) {
            cleanupExporter();
            return;
          }
          cleanupExporter();
          const url = URL.createObjectURL(offlineRes.blob);
          exportedBlobUrlRef.current = url;
          setExportedVideo({
            url,
            blob: offlineRes.blob,
            filename: buildTimestampedReelFilename('mp4'),
            mimeType: 'video/mp4',
            formatLabel: 'MP4',
            extension: 'mp4',
            sizeBytes: offlineRes.blob.size,
            durationSec: totalDurationSec,
            width: offlineRes.width,
            height: offlineRes.height,
          });
          setExportProgressPct(100);
          setExportStatus('done');
          return;
        }

        if (offlineRes.cancelled || sessionState.cancelled) {
          cleanupExporter();
          return;
        }

        if (!offlineRes.fallbackRecommended) {
          throw offlineRes.error || new Error('WebCodecs offline export failed');
        }
      } catch (webCodecsErr) {
        if (sessionState.cancelled) {
          cleanupExporter();
          return;
        }
        // If MediaRecorder is unavailable, surface the WebCodecs failure directly
        if (!cap.hasMediaRecorder || !cap.hasCanvasCaptureStream) {
          cleanupExporter();
          setExportStatus('error');
          setExportError(formatExportErrorMessage(webCodecsErr));
          return;
        }
      }
    }

    // 2. Safe Fallback Path: Real-time Canvas.captureStream + MediaRecorder
    if (!cap.hasMediaRecorder || !cap.hasCanvasCaptureStream) {
      cleanupExporter();
      setExportStatus('error');
      setExportError(
        'Is browser mein video export support unavailable hai. Chrome ya Safari par retry karein.',
      );
      return;
    }

    let canvasStream: MediaStream | null = null;
    let exportAudioCtx: AudioContext | null = null;
    let audioSources: AudioBufferSourceNode[] = [];
    let silentOsc: OscillatorNode | null = null;
    let combinedStream: MediaStream | null = null;

    try {
      const targetFps = activeQualityConfig.fps;
      const frameStepMs =
        targetFps >= 60 ? 14 : Math.max(16, Math.floor(1000 / targetFps) - 2);

      canvasStream = canvas.captureStream(targetFps);
      sessionState.canvasStream = canvasStream;
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      if (typeof AudioContext !== 'undefined') {
        exportAudioCtx = new AudioContext();
        sessionState.audioCtx = exportAudioCtx;
        if (exportAudioCtx.state === 'suspended') {
          await exportAudioCtx.resume().catch(() => {});
        }
        const audioDest = exportAudioCtx.createMediaStreamDestination();

        // Keep audio stream alive cleanly even during silent gaps or image-only reels
        const silentGain = exportAudioCtx.createGain();
        silentGain.gain.value = 0;
        silentOsc = exportAudioCtx.createOscillator();
        silentOsc.connect(silentGain);
        silentGain.connect(audioDest);
        silentOsc.start();
        sessionState.oscillator = silentOsc;

        const mixed = await startMixedAudioForTarget(exportAudioCtx, audioDest, 0, totalDurationSec);
        audioSources = mixed.sources;
        sessionState.sources = audioSources;
        tracks.push(...audioDest.stream.getAudioTracks());
      }

      combinedStream = new MediaStream(tracks);
      sessionState.stream = combinedStream;

      let recorder: MediaRecorder;
      try {
        recorder = cap.mimeType
          ? new MediaRecorder(combinedStream, {
              mimeType: cap.mimeType,
              videoBitsPerSecond: activeQualityConfig.videoBitsPerSecond,
              audioBitsPerSecond: activeQualityConfig.audioBitsPerSecond,
            })
          : new MediaRecorder(combinedStream, {
              videoBitsPerSecond: activeQualityConfig.videoBitsPerSecond,
            });
      } catch {
        try {
          recorder = cap.mimeType
            ? new MediaRecorder(combinedStream, {
                mimeType: cap.mimeType,
                videoBitsPerSecond: activeQualityConfig.videoBitsPerSecond,
              })
            : new MediaRecorder(combinedStream);
        } catch {
          recorder = new MediaRecorder(combinedStream);
        }
      }

      sessionState.recorder = recorder;
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = sessionState.cancelled;
        cleanupExporter();
        if (wasCancelled) return;

        try {
          const outputMime = recorder.mimeType || cap.mimeType || 'video/webm';
          const isMp4 = outputMime.toLowerCase().includes('mp4');
          const ext: 'mp4' | 'webm' = isMp4 ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: outputMime });
          if (blob.size === 0) {
            setExportStatus('error');
            setExportError(formatExportErrorMessage('Empty export buffer'));
            return;
          }
          const url = URL.createObjectURL(blob);
          exportedBlobUrlRef.current = url;

          setExportedVideo({
            url,
            blob,
            filename: buildTimestampedReelFilename(ext),
            mimeType: outputMime,
            formatLabel: isMp4 ? 'MP4' : 'WebM',
            extension: ext,
            sizeBytes: blob.size,
            durationSec: totalDurationSec,
            width: exportDims.width,
            height: exportDims.height,
          });
          setExportProgressPct(100);
          setExportStatus('done');
        } catch (finishErr) {
          setExportStatus('error');
          setExportError(formatExportErrorMessage(finishErr));
        }
      };

      recorder.onerror = (ev) => {
        cleanupExporter();
        setExportStatus('error');
        const errDetail = (ev as unknown as { error?: unknown })?.error ?? 'Recording error';
        setExportError(formatExportErrorMessage(errDetail));
      };

      drawFrameAt(0);
      recorder.start(250);

      const recStartMs = performance.now();
      let lastRenderMs = 0;
      let lastUiUpdateMs = 0;
      const step = (nowMs: number) => {
        if (sessionState.cancelled) return;
        const elapsedSec = (nowMs - recStartMs) / 1000;

        if (elapsedSec >= totalDurationSec) {
          syncVideoElementsToTime(totalDurationSec, false);
          drawFrameAt(totalDurationSec);
          setCurrentTimeSec(totalDurationSec);
          setExportProgressPct(99);
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
          return;
        }

        if (nowMs - lastRenderMs >= frameStepMs) {
          lastRenderMs = nowMs;
          syncVideoElementsToTime(elapsedSec, true);
          drawFrameAt(elapsedSec);
        }

        if (nowMs - lastUiUpdateMs >= 200) {
          lastUiUpdateMs = nowMs;
          setCurrentTimeSec(elapsedSec);
          setExportProgressPct(Math.min(99, Math.round((elapsedSec / totalDurationSec) * 100)));
        }

        sessionState.rafId = requestAnimationFrame(step);
      };

      sessionState.rafId = requestAnimationFrame(step);
    } catch (err) {
      if (combinedStream) {
        combinedStream.getTracks().forEach((t) => t.stop());
      }
      if (canvasStream) {
        canvasStream.getTracks().forEach((t) => t.stop());
      }
      if (exportAudioCtx && exportAudioCtx.state !== 'closed') {
        void exportAudioCtx.close().catch(() => {});
      }
      cleanupExporter();
      setExportStatus('error');
      setExportError(formatExportErrorMessage(err));
    }
  }, [
    segments,
    totalDurationSec,
    stopPreview,
    releaseExportedBlob,
    pipelineDecision,
    activeQualityConfig,
    aspectRatio,
    voiceover,
    bgm,
    startMixedAudioForTarget,
    cleanupExporter,
    drawFrameAt,
    syncVideoElementsToTime,
  ]);

  // Cleanup all playback, cached video elements, blur canvases, AudioContext, and blob downloads on unmount
  useEffect(() => {
    const mediaCache = mediaCacheRef.current;
    const blurCache = blurCacheRef.current;
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      stopPreview();
      if (exporterRef.current) {
        exporterRef.current.cancelled = true;
        cleanupExporter();
      }
      if (exportedBlobUrlRef.current) {
        URL.revokeObjectURL(exportedBlobUrlRef.current);
        exportedBlobUrlRef.current = null;
      }
      for (const entry of mediaCache.values()) {
        if (entry.element instanceof HTMLVideoElement) {
          entry.element.pause();
          entry.element.removeAttribute('src');
          entry.element.load();
        }
      }
      mediaCache.clear();
      blurCache.clear();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPreview, cleanupExporter]);

  const handleCopyHooks = useCallback(async (mode: 'all' | 'title') => {
    if (!aiHooksResult || typeof navigator === 'undefined' || !navigator.clipboard) return;
    const payload =
      mode === 'title'
        ? `${aiHooksResult.shortsTitle}\n\n${aiHooksResult.hashtags.join(' ')}`
        : [
            `Shorts Title: ${aiHooksResult.shortsTitle}`,
            '',
            'Hooks:',
            ...aiHooksResult.hooks.map((h, i) => `${i + 1}. ${h}`),
            '',
            aiHooksResult.hashtags.join(' '),
          ].join('\n');
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedHooksField(mode);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedHooksField(null), 1800);
    } catch {
      // ignore clipboard permission restriction cleanly
    }
  }, [aiHooksResult]);

  const estimatedRemainingSec = estimateRemainingExportSeconds(
    exportProgressPct,
    exportElapsedSec,
    totalDurationSec,
  );

  return (
    <section
      aria-labelledby="quick-reel-preview-heading"
      className="min-w-0 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/75"
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-900 touch-manipulation"
      >
        <div>
          <h2 id="quick-reel-preview-heading" className="text-base font-semibold text-zinc-100">
            3. Preview & Export
          </h2>
          <p className="text-xs text-zinc-400 tabular-nums">
            {activeQualityConfig.fps} FPS · {pipelineDecision.badgeLabel}
          </p>
        </div>
        {isOpen ? (
          <ChevronUp className="h-5 w-5 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-zinc-800/80 p-4">
          {/* Canvas Stage with Optional Preview-Only Safe-Zone Guide */}
          <div className="flex items-center justify-center rounded-xl border border-zinc-800/90 bg-zinc-950 p-3">
            <div className="relative inline-flex max-h-[420px] items-center justify-center overflow-hidden rounded-lg">
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                data-testid="quick-reel-canvas"
                className="max-h-[420px] w-auto max-w-full rounded-lg bg-black shadow-lg"
              />

              {showSafeZoneOverlay && (
                <div
                  aria-hidden="true"
                  data-testid="safe-zone-overlay"
                  className="pointer-events-none absolute inset-0 rounded-lg border border-amber-400/50"
                >
                  {/* Top Shorts/Reels UI Danger Band */}
                  <div className="absolute inset-x-0 top-0 h-[12%] border-b border-dashed border-amber-400/70 bg-amber-500/10" />
                  {/* Right Action Buttons Danger Zone */}
                  <div className="absolute right-0 bottom-[22%] top-[36%] w-[15%] border-l border-dashed border-amber-400/70 bg-amber-500/10" />
                  {/* Bottom Caption & Title Danger Band */}
                  <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-amber-400/70 bg-amber-500/10" />
                  {/* Inner Recommended Safe Area */}
                  <div className="absolute left-[6%] right-[16%] top-[13%] bottom-[23%] rounded border border-emerald-400/60" />
                  <span className="absolute left-2 top-1.5 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-300">
                    SAFE ZONE · NOT EXPORTED
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Visual Look, Vignette & Preview-Only Safe-Zone Controls */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-zinc-300">Visual Style</span>
              <select
                value={visualFilter}
                onChange={(e) => onChangeVisualFilter(e.target.value as VisualFilterId)}
                aria-label="Visual Style filter"
                className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {VISUAL_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/80 px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-zinc-200">Subtle Vignette</span>
                  <span className="block text-[11px] text-zinc-400">
                    Softly darkens frame corners in preview & export
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={vignetteEnabled}
                  onClick={() => onToggleVignette(!vignetteEnabled)}
                  aria-label="Toggle Subtle Vignette"
                  className={`min-h-[36px] min-w-[54px] shrink-0 rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                    vignetteEnabled
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                  }`}
                >
                  {vignetteEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/80 px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-zinc-200">
                    Safe-Zone Overlay
                  </span>
                  <span className="block text-[11px] text-amber-300/90">
                    Preview Guide (Not Exported)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSafeZoneOverlay}
                  onClick={() => onToggleSafeZoneOverlay(!showSafeZoneOverlay)}
                  aria-label="Toggle Safe-Zone Overlay Preview Guide (Not Exported)"
                  className={`min-h-[36px] min-w-[54px] shrink-0 rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                    showSafeZoneOverlay
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                  }`}
                >
                  {showSafeZoneOverlay ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>

          {/* Scrubber + Play/Pause Controls */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTogglePlayPause()}
                disabled={segments.length === 0 || exportStatus === 'exporting'}
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-zinc-100 px-3.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 touch-manipulation"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSeek(0)}
                disabled={segments.length === 0 || exportStatus === 'exporting'}
                aria-label="Restart preview to beginning"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-40 touch-manipulation"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <div className="flex-1 px-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, totalDurationSec)}
                  step={0.05}
                  value={Math.min(currentTimeSec, totalDurationSec)}
                  disabled={segments.length === 0 || exportStatus === 'exporting'}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek timeline scrubber"
                  className="h-2 w-full accent-emerald-500"
                />
              </div>

              <span className="shrink-0 font-mono text-xs text-zinc-300 tabular-nums">
                {formatTimeMMSS(Math.min(currentTimeSec, totalDurationSec))} /{' '}
                {formatTimeMMSS(totalDurationSec)}
              </span>
            </div>
          </div>

          {/* Visual Horizontal Timeline Strip + Selected Clip Quick Editor */}
          <TimelineStripEditor
            clips={clips}
            segments={segments}
            totalDurationSec={totalDurationSec}
            currentTimeSec={Math.min(currentTimeSec, totalDurationSec)}
            selectedClipId={selectedClipId}
            onSelectClip={(clipId, seekStartSec) => {
              onSelectClip(clipId);
              handleSeek(seekStartSec);
            }}
            onUpdateClip={onUpdateClip}
            onMoveClip={onMoveClip}
            onDuplicateClip={onDuplicateClip}
            onRemoveClip={onRemoveClip}
            onSaveClipToLibrary={onSaveClipToLibrary}
          />

          {/* Export Engine Controls */}
          <div className="space-y-3.5 border-t border-zinc-800/80 pt-4">
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-zinc-200">
                    Export Quality & Encoder
                  </span>
                  <span className="text-[11px] text-zinc-400 tabular-nums">
                    {dims.width}×{dims.height} · {activeQualityConfig.fps}fps
                    {webCodecsMp4Supported ? ' · WebCodecs Offline MP4' : ''}
                  </span>
                </div>
                <span
                  data-testid="export-capability-badge"
                  className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    pipelineDecision.extension === 'mp4'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : pipelineDecision.pipeline === 'unavailable'
                        ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                        : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {pipelineDecision.badgeLabel}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Export Quality Preset"
                className="space-y-2"
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  {EXPORT_QUALITY_PRESETS.filter((p) => !p.isFallback).map((preset) => {
                    const selected = exportQualityPreset === preset.id;
                    const isDefaultPreset = preset.id === 'ultra_smooth_1080p60';
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={exportStatus === 'exporting'}
                        onClick={() => onChangeExportQualityPreset(preset.id)}
                        className={`flex min-h-[60px] flex-col justify-center rounded-xl border px-3 py-2.5 text-left transition-colors touch-manipulation disabled:opacity-50 ${
                          selected
                            ? 'border-emerald-500/75 bg-emerald-500/15 text-emerald-100'
                            : 'border-zinc-800 bg-zinc-900/85 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold leading-snug">{preset.label}</span>
                          {isDefaultPreset && (
                            <span className="shrink-0 whitespace-nowrap rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-emerald-200">
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] font-medium text-emerald-300/95 tabular-nums">
                          {preset.shortTag}
                        </span>
                        <span className="mt-0.5 text-[10px] leading-tight text-zinc-400">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-lg border border-zinc-800/70 bg-zinc-900/50 p-2">
                  <span className="mb-1.5 block text-[10px] font-medium tracking-wide text-zinc-400">
                    Optional Lower FPS Fallback (Lighter Devices)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {EXPORT_QUALITY_PRESETS.filter((p) => p.isFallback).map((preset) => {
                      const selected = exportQualityPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={exportStatus === 'exporting'}
                          onClick={() => onChangeExportQualityPreset(preset.id)}
                          className={`flex min-h-[44px] flex-col justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors touch-manipulation disabled:opacity-50 ${
                            selected
                              ? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                              : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <span className="text-[11px] font-semibold">{preset.label}</span>
                          <span className="text-[10px] text-zinc-400 tabular-nums">
                            {preset.shortTag}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-3 py-2 text-xs">
                <span className="text-zinc-400">Est. File Size</span>
                <span
                  data-testid="estimated-export-size"
                  className="font-mono font-semibold text-zinc-100 tabular-nums"
                >
                  {totalDurationSec > 0
                    ? `~${formatFileSizeMB(estimatedBytes)} (${formatTimeMMSS(totalDurationSec)} • .${pipelineDecision.extension})`
                    : 'Add clips to estimate'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleStartExport()}
              disabled={
                segments.length === 0 ||
                exportStatus === 'exporting' ||
                pipelineDecision.pipeline === 'unavailable'
              }
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 touch-manipulation"
            >
              <Video className="h-4 w-4 shrink-0" />
              <span>Export {pipelineDecision.extension.toUpperCase()} Video</span>
            </button>

            {exportError && (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <p>{exportError}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {exportQualityPreset === 'ultra_smooth_1080p60' && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeExportQualityPreset('balanced_720p60');
                        setExportError(null);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/30 touch-manipulation"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Switch to Balanced 720p (60fps)</span>
                    </button>
                  )}
                  {exportQualityPreset !== 'fast_draft' && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeExportQualityPreset('fast_draft');
                        setExportError(null);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/20 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/30 touch-manipulation"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Switch to Low-RAM 24fps (720p)</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Post-Export Result Card */}
            {exportedVideo && exportStatus === 'done' && (
              <div
                data-testid="exported-result-card"
                className="space-y-3 rounded-xl border border-emerald-500/40 bg-zinc-950 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-emerald-300">
                      Export Ready ({exportedVideo.formatLabel})
                    </p>
                    <p className="text-xs text-zinc-400">{exportedVideo.filename}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-zinc-200 tabular-nums">
                    <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5">
                      {formatFileSizeMB(exportedVideo.sizeBytes)}
                    </span>
                    <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5">
                      {formatTimeMMSS(exportedVideo.durationSec)}
                    </span>
                    <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5">
                      {exportedVideo.width}×{exportedVideo.height}
                    </span>
                    <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                      .{exportedVideo.extension.toUpperCase()}
                    </span>
                  </div>
                </div>

                <video
                  src={exportedVideo.url}
                  controls
                  playsInline
                  data-testid="exported-video-player"
                  className="max-h-[280px] w-full rounded-lg bg-black"
                />

                {shareNote && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {shareNote}
                  </p>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <a
                    href={exportedVideo.url}
                    download={exportedVideo.filename}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap touch-manipulation"
                  >
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Download Video</span>
                  </a>

                  {canUseNativeShare && (
                    <button
                      type="button"
                      onClick={() => void handleShareVideo()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap touch-manipulation"
                    >
                      <Share2 className="h-4 w-4 shrink-0" />
                      <span>Share Video</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleReeditTimeline}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation ${
                      canUseNativeShare ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" />
                    <span>Re-edit Timeline</span>
                  </button>
                </div>
              </div>
            )}

            {/* Optional AI Hook & Title Suggestions Helper (Ready to Copy for Upload/Share) */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800/85 bg-zinc-950/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-zinc-200">
                    Reels / Shorts Title, Hooks & Tags
                  </span>
                  <span className="block text-[11px] text-zinc-400">
                    Optional • Uses Your Connected Free API Key
                    {aiStatus.ready ? ` (${aiStatus.providerSummary})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="ai-hook-title-btn"
                  onClick={onAiGenerateHooks}
                  disabled={aiHooksBusy}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/25 disabled:opacity-50 whitespace-nowrap touch-manipulation"
                >
                  {aiHooksBusy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                  )}
                  <span>✨ AI Hook & Title Suggestions</span>
                </button>
              </div>

              {aiHooksNotice && (
                <p
                  role="status"
                  data-testid="ai-hooks-notice"
                  className="rounded-lg border border-indigo-400/35 bg-indigo-500/10 px-2.5 py-1.5 text-xs text-indigo-100"
                >
                  {aiHooksNotice}
                </p>
              )}

              {aiHooksResult && (
                <div
                  data-testid="ai-hooks-result-card"
                  className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-zinc-900/90 p-3"
                >
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                      YouTube Shorts Title
                    </span>
                    <p className="text-xs font-semibold text-zinc-100">
                      {aiHooksResult.shortsTitle}
                    </p>
                  </div>

                  {aiHooksResult.hooks.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                        3 Hindi/Hinglish Reel Hooks
                      </span>
                      <ol className="list-inside list-decimal space-y-1 text-xs text-zinc-200">
                        {aiHooksResult.hooks.map((hook, idx) => (
                          <li key={idx}>{hook}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <p className="text-xs font-medium text-emerald-300/95">
                    {aiHooksResult.hashtags.join(' ')}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyHooks('title')}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 touch-manipulation"
                    >
                      {copiedHooksField === 'title' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedHooksField === 'title' ? 'Copied Title & Tags!' : 'Copy Title + Tags'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyHooks('all')}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 touch-manipulation"
                    >
                      {copiedHooksField === 'all' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedHooksField === 'all' ? 'Copied All!' : 'Copy All Ideas'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active Export Modal with Wake/Tab Guard & Cancel */}
      {exportStatus === 'exporting' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-reel-export-modal-title"
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="quick-reel-export-modal-title"
                  className="text-base font-semibold text-zinc-100"
                >
                  Exporting Reel ({pipelineDecision.extension.toUpperCase()})
                </h3>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {activeQualityConfig.label} · {activeQualityConfig.shortTag}
                </p>
              </div>
              <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                {pipelineDecision.badgeLabel}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-emerald-200 tabular-nums">
                <span>Progress: {exportProgressPct}%</span>
                <span>
                  {exportElapsedSec}s elapsed · ~{estimatedRemainingSec}s left
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={exportProgressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Reel export progress"
                className="h-3 w-full overflow-hidden rounded-full bg-zinc-900"
              >
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                  style={{ width: `${exportProgressPct}%` }}
                />
              </div>
            </div>

            <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
              Keep this tab open until export finishes.
            </p>

            <button
              type="button"
              onClick={handleCancelExport}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 touch-manipulation"
            >
              <Square className="h-4 w-4 shrink-0" />
              <span>Cancel Export</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
