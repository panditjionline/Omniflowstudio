import { ChevronLeft, ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  BrowserExportFps,
  BrowserExportResolution,
  BrowserMotionThemeId,
  compileTimedStoryboard,
  drawBrowserMotionFrame,
  ensureStudioFontsReady,
  resolveBrowserExportDimensions,
} from '../../services/browserNativeMp4Engine';
import type {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
} from '../../services/customVisualSkillStore';
import {
  BlueprintRenderMode,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  resolveEffectiveBlueprintBrand,
} from '../../services/mp4DirectorService';
import type { CinemaVisualStyleMode } from '../../services/cinemaMixEngine';
import type { VideoStyleVariant } from '../../services/videoStyleVariantService';

const EMPTY_SCENE_IMAGES = new Map<number, HTMLImageElement>();
const EMPTY_SCENE_VIDEOS = new Map<number, HTMLVideoElement>();
const EMPTY_OVERLAY_IMAGES = new Map<string, HTMLImageElement>();

interface SimpleStaticPreviewCanvasProps {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  motionTheme: BrowserMotionThemeId;
  aspectRatio: RenderAspectRatio;
  resolution: BrowserExportResolution;
  fps: BrowserExportFps;
  styleVariant: VideoStyleVariant;
  visualStyleMode: CinemaVisualStyleMode;
  enable3dCharacter: boolean;
  rich2dSceneEngineEnabled: boolean;
  volumetricRenderMode: BlueprintRenderMode;
  enableOutro: boolean;
  tickerText: string;
  enableLowerThird: boolean;
  activeVisualSkill?: CustomVisualSkillProfile | null;
  customGraphics?: CustomUploadedGraphic[];
  totalDurationSec?: number;
  onQuickGenerate?: () => void;
  generateLabel?: string;
  isBusy?: boolean;
}

/**
 * Lightweight zero-rAF single-frame canvas preview for Simple Mode.
 * Redraws synchronously ONLY when storyboard/style/aspect inputs change,
 * keeping mobile idle CPU/GPU usage near 0% while showing real live output before export.
 */
export function SimpleStaticPreviewCanvas({
  storyboard,
  brand,
  motionTheme,
  aspectRatio,
  resolution,
  fps,
  styleVariant,
  visualStyleMode,
  enable3dCharacter,
  rich2dSceneEngineEnabled,
  volumetricRenderMode,
  enableOutro,
  tickerText,
  enableLowerThird,
  activeVisualSkill = null,
  customGraphics = [],
  totalDurationSec,
  onQuickGenerate,
  generateLabel,
  isBusy = false,
}: SimpleStaticPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shotIdx, setShotIdx] = useState(0);
  const [fontsReadyTick, setFontsReadyTick] = useState(0);

  const dims = useMemo(
    () => resolveBrowserExportDimensions(aspectRatio, resolution, fps),
    [aspectRatio, resolution, fps],
  );

  const compiled = useMemo(
    () => compileTimedStoryboard(storyboard, null),
    [storyboard],
  );

  const shotCount = compiled.scenes.length;
  const safeShotIdx = shotCount > 0 ? Math.min(Math.max(0, shotIdx), shotCount - 1) : 0;

  useEffect(() => {
    setShotIdx((prev) => (shotCount > 0 && prev >= shotCount ? 0 : prev));
  }, [shotCount]);

  useEffect(() => {
    let active = true;
    void ensureStudioFontsReady().then(() => {
      if (active) setFontsReadyTick((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  const previewSize = useMemo(() => {
    const ratio = dims.width / Math.max(1, dims.height);
    if (ratio >= 1.2) {
      return { w: 640, h: Math.round(640 / ratio) };
    }
    if (ratio >= 0.9) {
      return { w: 480, h: Math.round(480 / ratio) };
    }
    return { w: Math.round(540 * ratio), h: 540 };
  }, [dims.width, dims.height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || compiled.scenes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetScene = compiled.scenes[safeShotIdx];
    const sampleTimeSec = targetScene
      ? targetScene.startSec + Math.min(1.4, Math.max(0.45, targetScene.durationSec * 0.45))
      : 0.5;
    const exportW = Math.max(1, dims.width);
    const exportH = Math.max(1, dims.height);

    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(canvas.width / exportW, canvas.height / exportH);
      drawBrowserMotionFrame({
        ctx,
        width: exportW,
        height: exportH,
        timeSec: sampleTimeSec,
        totalDurationSec: Math.max(1, compiled.totalDurationSec),
        scenes: compiled.scenes,
        theme: motionTheme,
        brand: resolveEffectiveBlueprintBrand(brand, storyboard.brand),
        logoImage: null,
        globalBgImage: null,
        sceneImages: EMPTY_SCENE_IMAGES,
        sceneVideos: EMPTY_SCENE_VIDEOS,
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
        renderMode: volumetricRenderMode,
        activeVisualSkill,
        customGraphics,
        customOverlayImages: EMPTY_OVERLAY_IMAGES,
        assetLibraryMedia:
          (storyboard as { assetLibrary?: { media?: Record<string, unknown> } }).assetLibrary?.media ?? null,
      });
    } catch (err) {
      console.warn('Simple static preview render recovered safely:', err);
    } finally {
      ctx.restore();
    }
  }, [
    compiled,
    safeShotIdx,
    dims.width,
    dims.height,
    motionTheme,
    brand,
    storyboard.brand,
    enableOutro,
    tickerText,
    enableLowerThird,
    styleVariant,
    visualStyleMode,
    enable3dCharacter,
    rich2dSceneEngineEnabled,
    volumetricRenderMode,
    activeVisualSkill,
    customGraphics,
    fontsReadyTick,
    previewSize.w,
    previewSize.h,
  ]);

  if (shotCount === 0) return null;

  const displayDurSec = totalDurationSec ?? compiled.totalDurationSec;

  return (
    <div className="mt-3 space-y-2.5">
      <div className="flex justify-center rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-2.5">
        <canvas
          ref={canvasRef}
          width={previewSize.w}
          height={previewSize.h}
          aria-label={`Live starter preview frame for scene ${safeShotIdx + 1} of ${shotCount}`}
          className="max-h-[420px] w-auto max-w-full rounded-lg border border-zinc-800 bg-black shadow-lg"
        />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-[11px]">
        <div className="min-w-0">
          <span className="font-semibold text-emerald-300">
            Ready Preview · Scene #{safeShotIdx + 1}/{shotCount}
          </span>
          <span className="ml-1.5 text-zinc-400">
            ({displayDurSec.toFixed(1)}s · {aspectRatio})
          </span>
        </div>
        {shotCount > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setShotIdx((prev) => (prev - 1 + shotCount) % shotCount)}
              aria-label="Previous scene preview"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 transition-colors hover:border-emerald-400/50 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShotIdx((prev) => (prev + 1) % shotCount)}
              aria-label="Next scene preview"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 transition-colors hover:border-emerald-400/50 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {onQuickGenerate && (
        <button
          type="button"
          disabled={isBusy}
          onClick={onQuickGenerate}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>{isBusy ? 'Creating Video...' : generateLabel || `Generate ${resolution} ${fps}fps Video`}</span>
        </button>
      )}

      <p className="text-center text-[11px] leading-relaxed text-zinc-400">
        Your active starter script is already loaded. Edit the topic or style on the left, then tap{' '}
        <span className="font-semibold text-zinc-200">Generate Video</span> for full 60fps MP4 with voice.
      </p>
    </div>
  );
}
